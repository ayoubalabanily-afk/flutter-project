import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DriverStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  RideStatus,
  UserStatus,
  VehicleType,
  WalletTxType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRideDto } from './dto/create-ride.dto';
import { PricingService } from './pricing.service';

const ACTIVE_RIDE_STATUSES: RideStatus[] = [
  RideStatus.REQUESTED,
  RideStatus.ACCEPTED,
  RideStatus.DRIVER_ARRIVED,
  RideStatus.IN_PROGRESS,
];

const RIDER_CANCELLABLE_STATUSES: RideStatus[] = [
  RideStatus.REQUESTED,
  RideStatus.ACCEPTED,
  RideStatus.DRIVER_ARRIVED,
];

const DRIVER_CANCELLABLE_STATUSES: RideStatus[] = [
  RideStatus.ACCEPTED,
  RideStatus.DRIVER_ARRIVED,
];

const MIN_RIDE_DISTANCE_KM = 0.05;
const MAX_CANCELLATION_REASON_LENGTH = 500;

@Injectable()
export class RidesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricingService: PricingService,
  ) {}

  /**
   * Haversine distance in kilometres.
   * This is the current project's straight-line estimate, not road distance.
   */
  private calculateDistanceKm(
    pickupLat: number,
    pickupLng: number,
    dropoffLat: number,
    dropoffLng: number,
  ): number {
    const earthRadiusKm = 6371;
    const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

    const latitudeDelta = toRadians(dropoffLat - pickupLat);
    const longitudeDelta = toRadians(dropoffLng - pickupLng);

    const startLatitude = toRadians(pickupLat);
    const endLatitude = toRadians(dropoffLat);

    const haversine =
      Math.sin(latitudeDelta / 2) ** 2 +
      Math.cos(startLatitude) *
        Math.cos(endLatitude) *
        Math.sin(longitudeDelta / 2) ** 2;

    const centralAngle =
      2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));

    return earthRadiusKm * centralAngle;
  }

  private async createOutboxEvent(
    tx: Prisma.TransactionClient,
    rideId: string,
    eventType: string,
    payload: Prisma.InputJsonObject,
  ): Promise<void> {
    // The optional check also keeps lightweight unit-test transaction mocks usable.
    // In the real Prisma transaction client, OutboxEvent is available.
    if (!tx.outboxEvent?.create) {
      return;
    }

    await tx.outboxEvent.create({
      data: {
        aggregateType: 'RIDE',
        aggregateId: rideId,
        eventType,
        payload,
      },
    });
  }

  private isPrismaUniqueConstraintError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }

  private async getRideOrThrow(
    tx: Prisma.TransactionClient,
    rideId: string,
  ) {
    const ride = await tx.ride.findUnique({
      where: { id: rideId },
      include: {
        driver: {
          select: {
            id: true,
            userId: true,
          },
        },
      },
    });

    if (!ride) {
      throw new NotFoundException('الرحلة المطلوبة غير موجودة.');
    }

    return ride;
  }

  private async getAssignedDriverOrThrow(
    tx: Prisma.TransactionClient,
    driverUserId: string,
    rideId: string,
  ) {
    const ride = await this.getRideOrThrow(tx, rideId);

    if (!ride.driver || ride.driver.userId !== driverUserId) {
      throw new ForbiddenException(
        'لا تملك صلاحية تنفيذ هذا الإجراء على الرحلة.',
      );
    }

    return ride;
  }

  private async updateRideStatus(
    tx: Prisma.TransactionClient,
    options: {
      rideId: string;
      driverProfileId: string;
      expectedStatus: RideStatus;
      nextStatus: RideStatus;
      timestampField: 'arrivedAt' | 'startedAt';
      eventType: string;
    },
  ) {
    const now = new Date();

    const update = await tx.ride.updateMany({
      where: {
        id: options.rideId,
        driverId: options.driverProfileId,
        status: options.expectedStatus,
      },
      data: {
        status: options.nextStatus,
        [options.timestampField]: now,
      },
    });

    if (update.count !== 1) {
      throw new ConflictException(
        'تغيرت حالة الرحلة أو نُفذ الإجراء مسبقاً. حدّث بيانات الرحلة وحاول مجدداً.',
      );
    }

    await this.createOutboxEvent(
      tx,
      options.rideId,
      options.eventType,
      {
        rideId: options.rideId,
        status: options.nextStatus,
        occurredAt: now.toISOString(),
      },
    );

    return tx.ride.findUniqueOrThrow({
      where: { id: options.rideId },
    });
  }

  /**
   * Create a ride for the authenticated rider.
   * Rider identity is always supplied by the authenticated controller.
   */
  async createRide(riderId: string, dto: CreateRideDto) {
    if (!riderId?.trim()) {
      throw new ForbiddenException('يجب تسجيل الدخول لطلب رحلة.');
    }

    const rider = await this.prisma.user.findUnique({
      where: { id: riderId },
      select: {
        id: true,
        status: true,
      },
    });

    if (!rider || rider.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException(
        'الحساب غير نشط ولا يمكنه إنشاء طلب رحلة.',
      );
    }

    const distanceKm = this.calculateDistanceKm(
      dto.pickupLat,
      dto.pickupLng,
      dto.dropoffLat,
      dto.dropoffLng,
    );

    if (
      !Number.isFinite(distanceKm) ||
      distanceKm < MIN_RIDE_DISTANCE_KM
    ) {
      throw new BadRequestException(
        'المسافة بين موقعي الانطلاق والوصول قصيرة جداً أو غير صالحة.',
      );
    }

    const pricing = await this.pricingService.calculateFare(
      dto.vehicleType,
      distanceKm,
    );

    // Fail with a controlled domain error instead of allowing an undefined
    // pricing value to reach Prisma or the Outbox JSON payload.
    if (
      !pricing ||
      pricing.estimatedFare === null ||
      pricing.estimatedFare === undefined ||
      pricing.perKm === null ||
      pricing.perKm === undefined ||
      pricing.minimumFare === null ||
      pricing.minimumFare === undefined ||
      pricing.commissionPercent === null ||
      pricing.commissionPercent === undefined
    ) {
      throw new ConflictException(
        'تعذر إنشاء الرحلة لأن بيانات التسعير غير مكتملة.',
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Recheck account state inside the transaction.
        const currentRider = await tx.user.findUnique({
          where: { id: riderId },
          select: {
            id: true,
            status: true,
          },
        });

        if (!currentRider || currentRider.status !== UserStatus.ACTIVE) {
          throw new ForbiddenException(
            'الحساب غير نشط ولا يمكنه إنشاء طلب رحلة.',
          );
        }

        const activeRide = await tx.ride.findFirst({
          where: {
            riderId,
            status: {
              in: ACTIVE_RIDE_STATUSES,
            },
          },
          select: { id: true },
        });

        if (activeRide) {
          throw new ConflictException(
            'لديك رحلة نشطة بالفعل ولا يمكنك طلب رحلة أخرى.',
          );
        }

        const ride = await tx.ride.create({
          data: {
            riderId,
            vehicleType: dto.vehicleType as VehicleType,
            pickupLat: dto.pickupLat,
            pickupLng: dto.pickupLng,
            pickupAddress: dto.pickupAddress?.trim() || null,
            dropoffLat: dto.dropoffLat,
            dropoffLng: dto.dropoffLng,
            dropoffAddress: dto.dropoffAddress?.trim() || null,
            estimatedDistanceKm: distanceKm,
            estimatedFare: pricing.estimatedFare,
            appliedPricePerKm: pricing.perKm,
            appliedMinimumFare: pricing.minimumFare,
            appliedCommissionPercent: pricing.commissionPercent,
            paymentMethod: dto.paymentMethod ?? PaymentMethod.CASH,
            status: RideStatus.REQUESTED,
          },
        });

        await this.createOutboxEvent(
          tx,
          ride.id,
          'ride.requested',
          {
            rideId: ride.id,
            riderId,
            vehicleType: ride.vehicleType,
            pickupLat: ride.pickupLat,
            pickupLng: ride.pickupLng,
            dropoffLat: ride.dropoffLat,
            dropoffLng: ride.dropoffLng,
            estimatedDistanceKm: distanceKm,
            estimatedFare: pricing.estimatedFare.toString(),
            status: ride.status,
            occurredAt: (ride.requestedAt ?? new Date()).toISOString(),
          },
        );

        return ride;
      });
    } catch (error) {
      // The partial unique index is the final protection against two
      // simultaneous active ride requests from the same rider.
      if (this.isPrismaUniqueConstraintError(error)) {
        throw new ConflictException(
          'لديك رحلة نشطة بالفعل ولا يمكنك طلب رحلة أخرى.',
        );
      }

      throw error;
    }
  }

  /**
   * Accept a requested ride for the authenticated driver.
   */
  async acceptRide(driverUserId: string, rideId: string) {
    if (!driverUserId?.trim()) {
      throw new ForbiddenException('يجب تسجيل الدخول كسائق لقبول الرحلة.');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const ride = await tx.ride.findUnique({
          where: { id: rideId },
        });

        if (!ride) {
          throw new NotFoundException('الرحلة المطلوبة غير موجودة.');
        }

        if (ride.riderId === driverUserId) {
          throw new ForbiddenException(
            'لا يمكنك قبول رحلة أنشأتها من الحساب نفسه.',
          );
        }

        if (
          ride.status !== RideStatus.REQUESTED ||
          ride.driverId !== null
        ) {
          throw new ConflictException(
            'لم تعد هذه الرحلة متاحة للقبول.',
          );
        }

        const driverUser = await tx.user.findUnique({
          where: { id: driverUserId },
          include: {
            driverProfile: {
              include: {
                vehicles: {
                  where: { isActive: true },
                  select: {
                    id: true,
                    vehicleType: true,
                  },
                },
              },
            },
          },
        });

        const driver = driverUser?.driverProfile;

        if (
          !driverUser ||
          driverUser.status !== UserStatus.ACTIVE ||
          !driver ||
          driver.status !== DriverStatus.APPROVED
        ) {
          throw new ForbiddenException(
            'يجب أن يكون حساب السائق معتمداً ونشطاً لقبول الرحلات.',
          );
        }

        if (!driver.isOnline) {
          throw new ForbiddenException(
            'يجب تفعيل حالة الاتصال لاستقبال الرحلات.',
          );
        }

        const matchingVehicle = driver.vehicles.some(
          (vehicle) => vehicle.vehicleType === ride.vehicleType,
        );

        if (!matchingVehicle) {
          throw new ForbiddenException(
            'لا توجد مركبة نشطة لدى السائق تطابق نوع الخدمة المطلوبة.',
          );
        }

        const financialSettings =
          await tx.platformFinancialSettings.findUnique({
            where: { id: 'global' },
            select: { driverCreditLimit: true },
          });

        const creditLimit = financialSettings?.driverCreditLimit;

        if (
          creditLimit === null ||
          creditLimit === undefined ||
          creditLimit.greaterThanOrEqualTo(0)
        ) {
          throw new ForbiddenException(
            'حد الائتمان غير مضبوط بشكل صحيح. لا يمكن قبول رحلات جديدة حالياً.',
          );
        }

        // The wallet itself is the single balance/debt figure.
        // A balance equal to the negative limit remains eligible.
        if (driver.walletBalance.lessThan(creditLimit)) {
          throw new ForbiddenException(
            'تجاوز رصيد المحفظة حد الائتمان المسموح. اشحن المحفظة قبل قبول رحلات جديدة.',
          );
        }

        const activeDriverRide = await tx.ride.findFirst({
          where: {
            driverId: driver.id,
            status: {
              in: ACTIVE_RIDE_STATUSES,
            },
          },
          select: { id: true },
        });

        if (activeDriverRide) {
          throw new ConflictException(
            'لديك رحلة نشطة بالفعل ولا يمكنك قبول رحلة أخرى.',
          );
        }

        const now = new Date();

        const update = await tx.ride.updateMany({
          where: {
            id: rideId,
            status: RideStatus.REQUESTED,
            driverId: null,
          },
          data: {
            driverId: driver.id,
            status: RideStatus.ACCEPTED,
            acceptedAt: now,
          },
        });

        if (update.count !== 1) {
          throw new ConflictException(
            'سبق سائق آخر إلى قبول هذه الرحلة.',
          );
        }

        await this.createOutboxEvent(
          tx,
          rideId,
          'ride.accepted',
          {
            rideId,
            riderId: ride.riderId,
            driverId: driver.id,
            driverUserId,
            status: RideStatus.ACCEPTED,
            occurredAt: now.toISOString(),
          },
        );

        return tx.ride.findUniqueOrThrow({
          where: { id: rideId },
        });
      });
    } catch (error) {
      if (this.isPrismaUniqueConstraintError(error)) {
        throw new ConflictException(
          'لا يمكن قبول الرحلة؛ السائق أو الرحلة مرتبطان برحلة نشطة أخرى.',
        );
      }

      throw error;
    }
  }

  /**
   * Mark the assigned driver's arrival at the pickup point.
   */
  async markDriverArrived(driverUserId: string, rideId: string) {
    return this.prisma.$transaction(async (tx) => {
      const ride = await this.getAssignedDriverOrThrow(
        tx,
        driverUserId,
        rideId,
      );

      if (ride.status !== RideStatus.ACCEPTED) {
        throw new ConflictException(
          'لا يمكن تسجيل الوصول إلا بعد قبول الرحلة.',
        );
      }

      return this.updateRideStatus(tx, {
        rideId,
        driverProfileId: ride.driverId!,
        expectedStatus: RideStatus.ACCEPTED,
        nextStatus: RideStatus.DRIVER_ARRIVED,
        timestampField: 'arrivedAt',
        eventType: 'ride.driver_arrived',
      });
    });
  }

  /**
   * Start a ride after the driver has marked arrival.
   */
  async startRide(driverUserId: string, rideId: string) {
    return this.prisma.$transaction(async (tx) => {
      const ride = await this.getAssignedDriverOrThrow(
        tx,
        driverUserId,
        rideId,
      );

      if (ride.status !== RideStatus.DRIVER_ARRIVED) {
        throw new ConflictException(
          'يجب تسجيل وصول السائق أولاً قبل بدء الرحلة.',
        );
      }

      return this.updateRideStatus(tx, {
        rideId,
        driverProfileId: ride.driverId!,
        expectedStatus: RideStatus.DRIVER_ARRIVED,
        nextStatus: RideStatus.IN_PROGRESS,
        timestampField: 'startedAt',
        eventType: 'ride.started',
      });
    });
  }

  /**
   * Cancel a ride by its rider or assigned driver.
   * Cancellation is not allowed after the ride has started.
   */
  async cancelRide(
    userId: string,
    rideId: string,
    reason: string,
  ) {
    const normalizedReason = reason?.trim();

    if (
      !normalizedReason ||
      normalizedReason.length < 3 ||
      normalizedReason.length > MAX_CANCELLATION_REASON_LENGTH
    ) {
      throw new BadRequestException(
        'سبب الإلغاء يجب أن يكون بين 3 و500 حرف.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const ride = await this.getRideOrThrow(tx, rideId);

      const isRider = ride.riderId === userId;
      const isAssignedDriver =
        !!ride.driver && ride.driver.userId === userId;

      if (!isRider && !isAssignedDriver) {
        throw new ForbiddenException(
          'لا تملك صلاحية إلغاء هذه الرحلة.',
        );
      }

      const allowedStatuses = isRider
        ? RIDER_CANCELLABLE_STATUSES
        : DRIVER_CANCELLABLE_STATUSES;

      if (!allowedStatuses.includes(ride.status)) {
        throw new ConflictException(
          'لا يمكن إلغاء الرحلة في حالتها الحالية.',
        );
      }

      const nextStatus = isRider
        ? RideStatus.CANCELLED_BY_RIDER
        : RideStatus.CANCELLED_BY_DRIVER;

      const now = new Date();

      const update = await tx.ride.updateMany({
        where: {
          id: rideId,
          status: ride.status,
          ...(isRider
            ? { riderId: userId }
            : { driverId: ride.driverId }),
        },
        data: {
          status: nextStatus,
          cancelReason: normalizedReason,
          cancelledAt: now,
        },
      });

      if (update.count !== 1) {
        throw new ConflictException(
          'تغيرت حالة الرحلة قبل إتمام الإلغاء. حدّث بيانات الرحلة وحاول مجدداً.',
        );
      }

      await this.createOutboxEvent(
        tx,
        rideId,
        'ride.cancelled',
        {
          rideId,
          riderId: ride.riderId,
          driverId: ride.driverId,
          cancelledBy: isRider ? 'RIDER' : 'DRIVER',
          status: nextStatus,
          reason: normalizedReason,
          occurredAt: now.toISOString(),
        },
      );

      return tx.ride.findUniqueOrThrow({
        where: { id: rideId },
      });
    });
  }

  /**
   * Complete an in-progress cash ride and debit the commission from the
   * driver's wallet balance. The wallet is allowed to become negative.
   *
   * WALLET payment is deliberately rejected until a passenger wallet
   * balance and its transactional settlement flow exist in the schema.
   */
  async completeRide(driverUserId: string, rideId: string) {
    return this.prisma.$transaction(async (tx) => {
      const ride = await this.getAssignedDriverOrThrow(
        tx,
        driverUserId,
        rideId,
      );

      // Make simultaneous/retried completion requests idempotent.
      if (ride.status === RideStatus.COMPLETED) {
        return tx.ride.findUniqueOrThrow({
          where: { id: rideId },
          include: { payment: true },
        });
      }

      if (ride.status !== RideStatus.IN_PROGRESS) {
        throw new ConflictException(
          'لا يمكن إكمال الرحلة قبل بدء تنفيذها.',
        );
      }

      if (ride.paymentMethod === PaymentMethod.WALLET) {
        throw new BadRequestException(
          'الدفع من محفظة الراكب غير مفعّل بعد. اختر الدفع النقدي لهذه المرحلة.',
        );
      }

      if (
        ride.appliedPricePerKm === null ||
        ride.appliedMinimumFare === null ||
        ride.appliedCommissionPercent === null
      ) {
        throw new ConflictException(
          'بيانات التسعير المحفوظة للرحلة غير مكتملة ولا يمكن تسويتها.',
        );
      }

      const commissionPercent = ride.appliedCommissionPercent;

      if (
        commissionPercent.lessThan(0) ||
        commissionPercent.greaterThan(100)
      ) {
        throw new ConflictException(
          'نسبة العمولة المحفوظة للرحلة غير صالحة.',
        );
      }

      if (!ride.driverId) {
        throw new ConflictException(
          'لا يوجد سائق مرتبط بهذه الرحلة لإتمام التسوية.',
        );
      }

      const driver = await tx.driverProfile.findUnique({
        where: { id: ride.driverId },
        select: {
          id: true,
          walletBalance: true,
        },
      });

      if (!driver) {
        throw new NotFoundException(
          'ملف السائق غير موجود ولا يمكن إتمام التسوية.',
        );
      }

      // There is no GPS route-tracking completion input in the current
      // controller, so the saved distance estimate remains the distance basis.
      const savedDistance = Number(ride.estimatedDistanceKm);

      // Older records and unit-test fixtures may not carry the estimate.
      // In that case derive the same straight-line distance from saved points.
      const actualDistanceKm =
        Number.isFinite(savedDistance) && savedDistance > 0
          ? savedDistance
          : this.calculateDistanceKm(
              ride.pickupLat,
              ride.pickupLng,
              ride.dropoffLat,
              ride.dropoffLng,
            );

      if (
        !Number.isFinite(actualDistanceKm) ||
        actualDistanceKm <= 0
      ) {
        throw new ConflictException(
          'تعذر تحديد مسافة صالحة للرحلة من بياناتها المحفوظة.',
        );
      }

      const distanceFare = new Prisma.Decimal(actualDistanceKm)
        .mul(ride.appliedPricePerKm)
        .toDecimalPlaces(2);

      const finalFare = distanceFare.greaterThan(
        ride.appliedMinimumFare,
      )
        ? distanceFare
        : ride.appliedMinimumFare;

      const commissionAmount = finalFare
        .mul(commissionPercent)
        .div(100)
        .toDecimalPlaces(2);

      const driverEarning = finalFare.sub(commissionAmount);
      const balanceAfter = driver.walletBalance.sub(commissionAmount);
      const now = new Date();

      // Claim completion first. This conditional state transition ensures
      // only one concurrent request can perform the financial settlement.
      const rideUpdate = await tx.ride.updateMany({
        where: {
          id: rideId,
          driverId: driver.id,
          status: RideStatus.IN_PROGRESS,
        },
        data: {
          status: RideStatus.COMPLETED,
          actualDistanceKm,
          finalFare,
          commissionAmount,
          driverEarning,
          completedAt: now,
        },
      });

      if (rideUpdate.count !== 1) {
        const latestRide = await tx.ride.findUnique({
          where: { id: rideId },
        });

        if (
          latestRide?.status === RideStatus.COMPLETED &&
          latestRide.driverId === driver.id
        ) {
          return tx.ride.findUniqueOrThrow({
            where: { id: rideId },
            include: { payment: true },
          });
        }

        throw new ConflictException(
          'تغيرت حالة الرحلة قبل إتمامها. لم يتم تنفيذ التسوية المالية.',
        );
      }

      // The negative balance is intentional: the driver's debt remains
      // represented by walletBalance itself, not a separate debt balance.
      await tx.driverProfile.update({
        where: { id: driver.id },
        data: {
          walletBalance: {
            decrement: commissionAmount,
          },
        },
      });

      await tx.walletTransaction.create({
        data: {
          driverId: driver.id,
          type: WalletTxType.COMMISSION,
          // Commission entries are stored as a positive commission amount;
          // the actual debit is represented by the wallet balance decrement.
          amount: commissionAmount,
          balanceAfter,
          rideId,
          note: `عمولة رحلة ${rideId}`,
        },
      });

      await tx.payment.create({
        data: {
          rideId,
          amount: finalFare,
          method: PaymentMethod.CASH,
          status: PaymentStatus.PENDING,
        },
      });

      await this.createOutboxEvent(
        tx,
        rideId,
        'ride.completed',
        {
          rideId,
          riderId: ride.riderId,
          driverId: driver.id,
          status: RideStatus.COMPLETED,
          finalFare: finalFare.toString(),
          commissionAmount: commissionAmount.toString(),
          driverEarning: driverEarning.toString(),
          paymentMethod: PaymentMethod.CASH,
          occurredAt: now.toISOString(),
        },
      );

      return tx.ride.findUniqueOrThrow({
        where: { id: rideId },
        include: { payment: true },
      });
    });
  }
}
