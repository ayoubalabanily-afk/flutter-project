import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CommissionLedgerType,
  CommissionReservationStatus,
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
import { RouteDistanceService } from './route-distance.service';
import { settleRiderPromotionRidePayment } from './rider-promotion-settlement';
import { settleRiderWalletRidePayment } from './rider-wallet-settlement';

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
    private readonly routeDistanceService: RouteDistanceService,
  ) {}

  private async createOutboxEvent(
    tx: Prisma.TransactionClient,
    rideId: string,
    eventType: string,
    payload: Prisma.InputJsonObject,
  ): Promise<void> {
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

  private isPrismaUniqueConstraintErrorFor(
    error: unknown,
    expectedTargets: string[],
  ): boolean {
    if (
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== 'P2002'
    ) {
      return false;
    }

    const target = error.meta?.target;
    const normalizedTargets = Array.isArray(target)
      ? target.map((value) => String(value).toLowerCase().trim())
      : typeof target === 'string'
        ? [target.toLowerCase().trim()]
        : [];

    return expectedTargets.some((expected) =>
      normalizedTargets.includes(expected.toLowerCase().trim()),
    );
  }

  /**
   * ترتيب الأقفال ثابت في عمليات الرحلة المالية:
   * Ride ثم DriverProfile ثم Vehicle/CommissionReservation.
   * هذا يقلل احتمالات التعارض الدائري بين الإكمال والإلغاء والقبول.
   */
  private async lockRideForUpdate(
    tx: Prisma.TransactionClient,
    rideId: string,
  ): Promise<void> {
    await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT "id" FROM "Ride" WHERE "id" = ${rideId} FOR UPDATE`,
    );
  }

  private async lockDriverProfileForUpdate(
    tx: Prisma.TransactionClient,
    driverId: string,
  ): Promise<void> {
    const rows = await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT "id" FROM "DriverProfile" WHERE "id" = ${driverId} FOR UPDATE`,
    );

    if (rows.length !== 1) {
      throw new NotFoundException('ملف السائق غير موجود.');
    }
  }

  private async lockDriverVehiclesForShare(
    tx: Prisma.TransactionClient,
    driverId: string,
  ): Promise<void> {
    await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT "id" FROM "Vehicle" WHERE "driverId" = ${driverId} ORDER BY "id" FOR SHARE`,
    );
  }

  private async lockCommissionReservationForUpdate(
    tx: Prisma.TransactionClient,
    rideId: string,
  ): Promise<void> {
    await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`SELECT "id" FROM "CommissionReservation" WHERE "rideId" = ${rideId} FOR UPDATE`,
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

  /**
   * حجز العمولة التقديرية دون خصمها من المحفظة.
   * reservedCommission هو المبلغ المحجوز، وليس خصماً مالياً.
   */
  private async reserveCommission(
    tx: Prisma.TransactionClient,
    options: {
      rideId: string;
      driverId: string;
      amount: Prisma.Decimal;
      reservedBefore: Prisma.Decimal;
      walletBalance: Prisma.Decimal;
    },
  ): Promise<void> {
    if (!options.amount.greaterThan(0)) {
      return;
    }

    const updatedDriver = await tx.driverProfile.update({
      where: { id: options.driverId },
      data: {
        reservedCommission: {
          increment: options.amount,
        },
      },
      select: {
        walletBalance: true,
        reservedCommission: true,
      },
    });

    const reservedAfter = updatedDriver.reservedCommission;

    await tx.commissionReservation.create({
      data: {
        rideId: options.rideId,
        driverId: options.driverId,
        amount: options.amount,
        status: CommissionReservationStatus.RESERVED,
      },
    });

    await tx.commissionLedger.create({
      data: {
        driverId: options.driverId,
        rideId: options.rideId,
        type: CommissionLedgerType.RESERVATION_CREATED,
        amount: options.amount,
        reservedAfter,
        walletBalanceAfter: updatedDriver.walletBalance,
        note: `حجز العمولة التقديرية للرحلة ${options.rideId}`,
      },
    });
  }

  /**
   * تحرير حجز العمولة عند إلغاء الرحلة.
   * لا يتم تعديل walletBalance لأن الحجز لم يكن خصماً.
   */
  private async releaseCommissionReservation(
    tx: Prisma.TransactionClient,
    rideId: string,
    driverId: string,
    now: Date,
  ): Promise<void> {
    await this.lockDriverProfileForUpdate(tx, driverId);
    await this.lockCommissionReservationForUpdate(tx, rideId);

    const reservation = await tx.commissionReservation.findUnique({
      where: { rideId },
    });

    if (
      !reservation ||
      reservation.status !== CommissionReservationStatus.RESERVED
    ) {
      return;
    }

    if (reservation.driverId !== driverId) {
      throw new ConflictException(
        'حجز العمولة مرتبط بملف سائق مختلف عن السائق المعيّن للرحلة.',
      );
    }

    const driver = await tx.driverProfile.findUnique({
      where: { id: driverId },
      select: {
        id: true,
        walletBalance: true,
        reservedCommission: true,
      },
    });

    if (!driver) {
      throw new NotFoundException(
        'ملف السائق غير موجود لتحرير حجز العمولة.',
      );
    }

    const reservedBefore = new Prisma.Decimal(
      driver.reservedCommission ?? 0,
    );

    if (reservedBefore.lessThan(reservation.amount)) {
      throw new ConflictException(
        'قيمة العمولة المحجوزة غير متطابقة مع رصيد الحجوزات.',
      );
    }

    const reservationUpdate =
      await tx.commissionReservation.updateMany({
        where: {
          id: reservation.id,
          status: CommissionReservationStatus.RESERVED,
        },
        data: {
          status: CommissionReservationStatus.RELEASED,
          releasedAt: now,
        },
      });

    if (reservationUpdate.count !== 1) {
      throw new ConflictException(
        'سبق تحرير حجز العمولة أو تغيرت حالته.',
      );
    }

    const updatedDriver = await tx.driverProfile.update({
      where: { id: driverId },
      data: {
        reservedCommission: {
          decrement: reservation.amount,
        },
      },
      select: {
        walletBalance: true,
        reservedCommission: true,
      },
    });

    const reservedAfter = updatedDriver.reservedCommission;

    await tx.commissionLedger.create({
      data: {
        driverId,
        rideId,
        type: CommissionLedgerType.RESERVATION_RELEASED,
        amount: reservation.amount,
        reservedAfter,
        walletBalanceAfter: updatedDriver.walletBalance,
        note: `تحرير حجز العمولة بسبب إلغاء الرحلة ${rideId}`,
      },
    });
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

    // حساب المسافة حسب مسار الشوارع عبر Mapbox Directions.
    // عند فشل الخدمة لا ننشئ الرحلة بمسافة تخمينية بديلة.
    const distanceKm =
      await this.routeDistanceService.calculateRouteDistanceKm(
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
      if (
        this.isPrismaUniqueConstraintErrorFor(error, [
          'riderId',
          'Ride_one_active_per_rider',
        ])
      ) {
        throw new ConflictException(
          'لديك رحلة نشطة بالفعل ولا يمكنك طلب رحلة أخرى.',
        );
      }

      throw error;
    }
  }

  async acceptRide(driverUserId: string, rideId: string) {
    if (!driverUserId?.trim()) {
      throw new ForbiddenException('يجب تسجيل الدخول كسائق لقبول الرحلة.');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockRideForUpdate(tx, rideId);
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

        if (ride.appliedCommissionPercent === null) {
          throw new ConflictException(
            'نسبة العمولة المحفوظة للرحلة غير متوفرة.',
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

        const driverIdentity = await tx.user.findUnique({
          where: { id: driverUserId },
          select: {
            id: true,
            status: true,
            driverProfile: {
              select: { id: true },
            },
          },
        });

        if (
          !driverIdentity ||
          driverIdentity.status !== UserStatus.ACTIVE ||
          !driverIdentity.driverProfile
        ) {
          throw new ForbiddenException(
            'يجب أن يكون حساب السائق معتمداً ونشطاً لقبول الرحلات.',
          );
        }

        await this.lockDriverProfileForUpdate(
          tx,
          driverIdentity.driverProfile.id,
        );
        await this.lockDriverVehiclesForShare(
          tx,
          driverIdentity.driverProfile.id,
        );

        // إعادة القراءة بعد الأقفال حتى لا نعتمد على حالة اتصال أو مركبة قديمة.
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

        // حد الائتمان يراقب الرصيد الفعلي فقط.
        // يسمح بإكمال الرحلة حتى لو تجاوز الخصم اللاحق الحد.
        if (driver.walletBalance.lessThan(creditLimit)) {
          throw new ForbiddenException(
            'تجاوز رصيدك حد الائتمان المسموح. يرجى تسوية جزء من المستحقات قبل قبول رحلة جديدة.',
          );
        }

        const estimatedCommission = new Prisma.Decimal(ride.estimatedFare)
          .mul(commissionPercent)
          .div(100)
          .toDecimalPlaces(2);

        if (estimatedCommission.lessThan(0)) {
          throw new ConflictException(
            'قيمة العمولة التقديرية غير صالحة.',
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

        await this.reserveCommission(tx, {
          rideId,
          driverId: driver.id,
          amount: estimatedCommission,
          reservedBefore: new Prisma.Decimal(
            driver.reservedCommission ?? 0,
          ),
          walletBalance: driver.walletBalance,
        });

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
            estimatedCommission: estimatedCommission.toString(),
            occurredAt: now.toISOString(),
          },
        );

        return tx.ride.findUniqueOrThrow({
          where: { id: rideId },
        });
      });
    } catch (error) {
      if (
        this.isPrismaUniqueConstraintErrorFor(error, [
          'driverId',
          'Ride_one_active_ride_per_driver',
        ])
      ) {
        throw new ConflictException(
          'لا يمكن قبول الرحلة؛ السائق أو الرحلة مرتبطان برحلة نشطة أخرى.',
        );
      }

      throw error;
    }
  }

  async markDriverArrived(driverUserId: string, rideId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockRideForUpdate(tx, rideId);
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

  async startRide(driverUserId: string, rideId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockRideForUpdate(tx, rideId);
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
      await this.lockRideForUpdate(tx, rideId);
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

      if (ride.driverId) {
        await this.releaseCommissionReservation(
          tx,
          rideId,
          ride.driverId,
          now,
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
   * إكمال الرحلة وتسوية العمولة من السعر الثابت المحفوظ.
   *
   * walletBalance هو الرصيد المالي الفعلي.
   * reservedCommission هو مجموع الحجوزات غير المسواة.
   * CommissionLedger سجل تدقيقي ولا يغيّر الرصيد.
   */
  async completeRide(driverUserId: string, rideId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockRideForUpdate(tx, rideId);
      const ride = await this.getAssignedDriverOrThrow(
        tx,
        driverUserId,
        rideId,
      );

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

      if (ride.appliedCommissionPercent === null) {
        throw new ConflictException(
          'نسبة العمولة المحفوظة للرحلة غير متوفرة ولا يمكن تسويتها.',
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

      await this.lockDriverProfileForUpdate(tx, ride.driverId);
      await this.lockCommissionReservationForUpdate(tx, rideId);

      const driver = await tx.driverProfile.findUnique({
        where: { id: ride.driverId },
        select: {
          id: true,
          walletBalance: true,
          reservedCommission: true,
        },
      });

      if (!driver) {
        throw new NotFoundException(
          'ملف السائق غير موجود ولا يمكن إتمام التسوية.',
        );
      }

      // السعر المعتمد عند إنشاء الرحلة هو السعر النهائي الثابت.
      // لا نعيد حسابه من المسافة أو من قواعد التسعير عند الإكمال.
      const finalFare = new Prisma.Decimal(ride.estimatedFare);

      if (!finalFare.greaterThan(0)) {
        throw new ConflictException(
          'السعر التقديري المحفوظ للرحلة غير صالح ولا يمكن تسويته.',
        );
      }

      const commissionAmount = finalFare
        .mul(commissionPercent)
        .div(100)
        .toDecimalPlaces(2);

      const driverEarning = finalFare.sub(commissionAmount);

      const reservation = await tx.commissionReservation.findUnique({
        where: { rideId },
      });

      const reservedBefore = new Prisma.Decimal(
        driver.reservedCommission ?? 0,
      );

      if (
        reservation &&
        reservation.driverId !== driver.id
      ) {
        throw new ConflictException(
          'حجز العمولة مرتبط بملف سائق مختلف عن السائق المعيّن للرحلة.',
        );
      }

      if (
        reservation &&
        reservation.status !== CommissionReservationStatus.RESERVED
      ) {
        throw new ConflictException(
          'حالة حجز العمولة لا تسمح بتسوية هذه الرحلة.',
        );
      }

      if (
        reservation &&
        reservation.status === CommissionReservationStatus.RESERVED
      ) {
        if (reservedBefore.lessThan(reservation.amount)) {
          throw new ConflictException(
            'قيمة حجز العمولة لا تتطابق مع إجمالي الحجوزات لدى السائق.',
          );
        }
      }

      const now = new Date();

      // لا تتم أي تسوية إلا بعد نجاح الانتقال المشروط إلى COMPLETED.
      const rideUpdate = await tx.ride.updateMany({
        where: {
          id: rideId,
          driverId: driver.id,
          status: RideStatus.IN_PROGRESS,
        },
        data: {
          status: RideStatus.COMPLETED,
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

      // تسوية الحجز السابق إن وجد.
      if (
        reservation &&
        reservation.status === CommissionReservationStatus.RESERVED
      ) {
        const reservationUpdate =
          await tx.commissionReservation.updateMany({
            where: {
              id: reservation.id,
              status: CommissionReservationStatus.RESERVED,
            },
            data: {
              status: CommissionReservationStatus.SETTLED,
              settledAt: now,
            },
          });

        if (reservationUpdate.count !== 1) {
          throw new ConflictException(
            'سبق تسوية حجز العمولة أو تغيرت حالته.',
          );
        }
      }

      // تحديث الرصيد الفعلي والحجز في عملية واحدة.
      const driverUpdateData: Prisma.DriverProfileUpdateInput = {};

      if (commissionAmount.greaterThan(0)) {
        driverUpdateData.walletBalance = {
          decrement: commissionAmount,
        };
      }

      if (
        reservation &&
        reservation.status === CommissionReservationStatus.RESERVED
      ) {
        driverUpdateData.reservedCommission = {
          decrement: reservation.amount,
        };
      }

      const updatedDriver =
        Object.keys(driverUpdateData).length > 0
          ? await tx.driverProfile.update({
              where: { id: driver.id },
              data: driverUpdateData,
              select: {
                walletBalance: true,
                reservedCommission: true,
              },
            })
          : driver;

      const walletBalanceAfter = updatedDriver.walletBalance;
      const reservedAfter = updatedDriver.reservedCommission;

      // إذا كانت العمولة الفعلية أقل من الحجز التقديري،
      // نسجل الفرق المحرر في الدفتر دون إجراء أي تعديل إضافي على الرصيد.
      if (
        reservation &&
        reservation.status === CommissionReservationStatus.RESERVED &&
        reservation.amount.greaterThan(commissionAmount)
      ) {
        const releasedDifference = reservation.amount.sub(commissionAmount);

        await tx.commissionLedger.create({
          data: {
            driverId: driver.id,
            rideId,
            type: CommissionLedgerType.RESERVATION_RELEASED,
            amount: releasedDifference,
            reservedAfter,
            walletBalanceAfter,
            note: `تحرير الفرق بين العمولة المحجوزة والفعلية للرحلة ${rideId}`,
          },
        });
      }

      // لا ننشئ حركة محفظة بقيمة صفر.
      if (commissionAmount.greaterThan(0)) {
        await tx.walletTransaction.create({
          data: {
            driverId: driver.id,
            type: WalletTxType.COMMISSION,
            amount: commissionAmount,
            balanceAfter: walletBalanceAfter,
            rideId,
            note: `عمولة رحلة ${rideId}`,
          },
        });

        // سجل تدقيقي فقط؛ لا يخصم من walletBalance.
        await tx.commissionLedger.create({
          data: {
            driverId: driver.id,
            rideId,
            type: CommissionLedgerType.COMMISSION_CHARGED,
            amount: commissionAmount,
            reservedAfter,
            walletBalanceAfter,
            note: `تسوية العمولة الفعلية للرحلة ${rideId}`,
          },
        });
      }

      // تسوية الرصيد الترويجي بعد خصم العمولة.
      // العمولة تبقى محسوبة على الأجرة الأصلية كاملة.
      const promotionSettlement =
        await settleRiderPromotionRidePayment(tx, {
          riderId: ride.riderId,
          driverId: driver.id,
          rideId,
          finalFare,
          occurredAt: now,
        });

      const riderPayableAmount =
        promotionSettlement.riderPayableAmount;

      // خصم المتبقي فقط من المحفظة النقدية للراكب.
      // إذا غطى الرصيد الترويجي كامل الأجرة فلا ننشئ خصماً نقدياً صفرياً.
      if (
        ride.paymentMethod === PaymentMethod.WALLET &&
        riderPayableAmount.greaterThan(0)
      ) {
        await settleRiderWalletRidePayment(tx, {
          riderId: ride.riderId,
          rideId,
          driverUserId,
          amount: riderPayableAmount,
          occurredAt: now,
        });
      }

      // المبلغ المسجل في Payment هو ما دفعه الراكب فعلياً،
      // وليس الأجرة الأصلية قبل استخدام الرصيد الترويجي.
      const payment = await tx.payment.create({
        data: {
          rideId,
          amount: riderPayableAmount,
          method: ride.paymentMethod,
          status: PaymentStatus.PAID,
          paidAt: now,
        },
      });

      if (ride.paymentMethod === PaymentMethod.CASH) {
        const paymentAuditMeta: Prisma.InputJsonObject = {
          rideId,
          driverProfileId: driver.id,
          driverUserId,
          amount: riderPayableAmount.toString(),
          originalFare: finalFare.toString(),
          promotionalAmount:
            promotionSettlement.promotionalAmount.toString(),
          method: PaymentMethod.CASH,
          confirmedAt: now.toISOString(),
        };

        await tx.auditLog.create({
          data: {
            actorId: driverUserId,
            action: 'CASH_PAYMENT_CONFIRMED',
            entityType: 'Payment',
            entityId: payment.id,
            meta: paymentAuditMeta,
          },
        });
      }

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
          promotionalAmount:
            promotionSettlement.promotionalAmount.toString(),
          riderPayableAmount: riderPayableAmount.toString(),
          commissionAmount: commissionAmount.toString(),
          driverEarning: driverEarning.toString(),
          paymentMethod: ride.paymentMethod,
          paymentStatus: PaymentStatus.PAID,
          paidAt: now.toISOString(),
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
