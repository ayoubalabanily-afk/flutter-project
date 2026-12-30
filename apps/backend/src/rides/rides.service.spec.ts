import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import {
  CommissionLedgerType,
  CommissionReservationStatus,
  DriverStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  RideStatus,
  RiderWalletTxType,
  UserStatus,
  WalletTxType,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { CreateRideDto } from './dto/create-ride.dto';
import { PricingService } from './pricing.service';
import { RouteDistanceService } from './route-distance.service';
import { RidesService } from './rides.service';

describe('RidesService', () => {
  let service: RidesService;
  let prisma: jest.Mocked<PrismaService>;
  let pricingService: jest.Mocked<PricingService>;
  let routeDistanceService: jest.Mocked<RouteDistanceService>;
  let tx: any;

  const riderId = 'rider-1';
  const driverUserId = 'driver-user-1';
  const driverProfileId = 'driver-profile-1';
  const rideId = 'ride-1';

  const decimal = (value: number) => new Prisma.Decimal(value);

  const createRideDto = {
    vehicleType: 'ECONOMY',
    pickupLat: 32.8872,
    pickupLng: 13.1913,
    dropoffLat: 32.8972,
    dropoffLng: 13.2013,
    pickupAddress: 'نقطة الانطلاق',
    dropoffAddress: 'نقطة الوصول',
    paymentMethod: PaymentMethod.CASH,
  } as CreateRideDto;

  const createAssignedRide = (overrides: Record<string, any> = {}) => ({
    id: rideId,
    riderId,
    driverId: driverProfileId,
    status: RideStatus.ACCEPTED,
    vehicleType: 'ECONOMY',
    paymentMethod: PaymentMethod.CASH,
    pickupLat: 32.8872,
    pickupLng: 13.1913,
    dropoffLat: 32.8972,
    dropoffLng: 13.2013,
    estimatedDistanceKm: 1.5,
    estimatedFare: decimal(5),
    appliedPricePerKm: decimal(2),
    appliedMinimumFare: decimal(5),
    appliedCommissionPercent: decimal(10),
    driver: {
      id: driverProfileId,
      userId: driverUserId,
    },
    ...overrides,
  });

  const createReservation = (overrides: Record<string, any> = {}) => ({
    id: 'reservation-1',
    rideId,
    driverId: driverProfileId,
    amount: decimal(2),
    status: CommissionReservationStatus.RESERVED,
    reservedAt: new Date('2026-12-22T10:00:00.000Z'),
    releasedAt: null,
    settledAt: null,
    ...overrides,
  });

  const configureTransaction = () => {
    tx = {
      $queryRaw: jest.fn(async (query: any) => {
        if (query.sql.includes('"DriverProfile"')) {
          return [{ id: query.values[0] }];
        }

        if (query.sql.includes('"User"')) {
          return [
            {
              id: query.values[0],
              promotionalWalletBalance: decimal(0),
            },
          ];
        }

        return [];
      }),
      user: {
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      ride: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      platformFinancialSettings: {
        findUnique: jest.fn(),
      },
      driverProfile: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      commissionReservation: {
        findUnique: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
      commissionLedger: {
        create: jest.fn(),
      },
      walletTransaction: {
        create: jest.fn(),
      },
      riderWalletTransaction: {
        create: jest.fn(),
      },
      riderPromotionReward: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn(),
      },
      riderPromotionCampaign: {
        updateMany: jest.fn(),
      },
      riderPromotionWalletTransaction: {
        create: jest.fn(),
      },
      riderPromotionCost: {
        create: jest.fn(),
        update: jest.fn(),
      },
      payment: {
        create: jest.fn(),
      },
      auditLog: {
        create: jest.fn(),
      },
      outboxEvent: {
        create: jest.fn(),
      },
    };

    (prisma.$transaction as jest.Mock).mockImplementation(
      async (callback: (transaction: any) => any) => callback(tx),
    );
  };

  beforeEach(() => {
    const prismaMock = {
      user: {
        findUnique: jest.fn(),
      },
      ride: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    prisma = prismaMock as unknown as jest.Mocked<PrismaService>;

    pricingService = {
      calculateFare: jest.fn(),
    } as unknown as jest.Mocked<PricingService>;

    routeDistanceService = {
      calculateRouteDistanceKm: jest.fn().mockResolvedValue(1.5),
    } as unknown as jest.Mocked<RouteDistanceService>;

    service = new RidesService(prisma, pricingService, routeDistanceService);

    configureTransaction();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // -------------------------------------------------------------------------
  // Create ride
  // -------------------------------------------------------------------------

  describe('createRide', () => {
    it('creates a ride for an active rider', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: riderId,
        status: UserStatus.ACTIVE,
      });

      tx.user.findUnique.mockResolvedValue({
        id: riderId,
        status: UserStatus.ACTIVE,
      });

      tx.ride.findFirst.mockResolvedValue(null);

      pricingService.calculateFare.mockResolvedValue({
        city: 'طرابلس',
        vehicleType: 'ECONOMY',
        distanceKm: decimal(1.5),
        perKm: decimal(2),
        minimumFare: decimal(5),
        estimatedFare: decimal(5),
        commissionPercent: decimal(10),
        pricingRuleId: 'pricing-1',
      } as any);

      const createdRide = {
        id: rideId,
        riderId,
        status: RideStatus.REQUESTED,
      };

      tx.ride.create.mockResolvedValue(createdRide);

      const result = await service.createRide(riderId, createRideDto);

      expect(result).toEqual(createdRide);

      expect(
        routeDistanceService.calculateRouteDistanceKm,
      ).toHaveBeenCalledWith(
        createRideDto.pickupLat,
        createRideDto.pickupLng,
        createRideDto.dropoffLat,
        createRideDto.dropoffLng,
      );

      expect(pricingService.calculateFare).toHaveBeenCalledWith(
        createRideDto.vehicleType,
        1.5,
      );

      expect(tx.ride.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            riderId,
            status: RideStatus.REQUESTED,
            paymentMethod: PaymentMethod.CASH,
            estimatedDistanceKm: 1.5,
            estimatedFare: decimal(5),
            appliedPricePerKm: decimal(2),
            appliedMinimumFare: decimal(5),
            appliedCommissionPercent: decimal(10),
          }),
        }),
      );

      expect(tx.outboxEvent.create).toHaveBeenCalled();
    });

    it('rejects an unauthenticated rider', async () => {
      await expect(service.createRide('', createRideDto)).rejects.toThrow(
        ForbiddenException,
      );

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an inactive rider', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: riderId,
        status: UserStatus.DELETED,
      });

      await expect(
        service.createRide(riderId, createRideDto),
      ).rejects.toThrow(ForbiddenException);

      expect(pricingService.calculateFare).not.toHaveBeenCalled();

      expect(
        routeDistanceService.calculateRouteDistanceKm,
      ).not.toHaveBeenCalled();
    });

    it('rejects a very short route distance returned by Mapbox', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: riderId,
        status: UserStatus.ACTIVE,
      });

      routeDistanceService.calculateRouteDistanceKm.mockResolvedValue(0.01);

      const shortRide = {
        ...createRideDto,
        dropoffLat: createRideDto.pickupLat,
        dropoffLng: createRideDto.pickupLng + 0.0001,
      } as CreateRideDto;

      await expect(service.createRide(riderId, shortRide)).rejects.toThrow(
        BadRequestException,
      );

      expect(pricingService.calculateFare).not.toHaveBeenCalled();
    });

    it('rejects a rider who already has an active ride', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: riderId,
        status: UserStatus.ACTIVE,
      });

      tx.user.findUnique.mockResolvedValue({
        id: riderId,
        status: UserStatus.ACTIVE,
      });

      tx.ride.findFirst.mockResolvedValue({
        id: 'existing-ride',
      });

      pricingService.calculateFare.mockResolvedValue({
        estimatedFare: decimal(10),
        perKm: decimal(2),
        minimumFare: decimal(5),
        commissionPercent: decimal(10),
      } as any);

      await expect(
        service.createRide(riderId, createRideDto),
      ).rejects.toThrow(ConflictException);

      expect(tx.ride.create).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Accept ride and reserve commission
  // -------------------------------------------------------------------------

  describe('acceptRide', () => {
    const requestedRide = {
      id: rideId,
      riderId,
      driverId: null,
      status: RideStatus.REQUESTED,
      vehicleType: 'ECONOMY',
      estimatedFare: decimal(20),
      appliedCommissionPercent: decimal(10),
    };

    const acceptedRide = {
      ...requestedRide,
      driverId: driverProfileId,
      status: RideStatus.ACCEPTED,
    };

    const eligibleDriver = {
      id: driverUserId,
      status: UserStatus.ACTIVE,
      driverProfile: {
        id: driverProfileId,
        status: DriverStatus.APPROVED,
        isOnline: true,
        walletBalance: decimal(0),
        reservedCommission: decimal(0),
        vehicles: [
          {
            id: 'vehicle-1',
            vehicleType: 'ECONOMY',
          },
        ],
      },
    };

    const configureEligibleDriver = () => {
      tx.user.findUnique.mockResolvedValue(eligibleDriver);

      tx.platformFinancialSettings.findUnique.mockResolvedValue({
        driverCreditLimit: decimal(-30),
      });

      tx.ride.findFirst.mockResolvedValue(null);

      tx.ride.updateMany.mockResolvedValue({
        count: 1,
      });

      tx.ride.findUniqueOrThrow.mockResolvedValue(acceptedRide);

      tx.driverProfile.update.mockResolvedValue({
        id: driverProfileId,
        reservedCommission: decimal(2),
        walletBalance: decimal(0),
      });

      tx.commissionReservation.create.mockResolvedValue(createReservation());

      tx.commissionLedger.create.mockResolvedValue({
        id: 'ledger-1',
      });
    };

    it('accepts an eligible ride and reserves estimated commission', async () => {
      configureEligibleDriver();
      tx.ride.findUnique.mockResolvedValueOnce(requestedRide);

      const result = await service.acceptRide(driverUserId, rideId);

      expect(result.status).toBe(RideStatus.ACCEPTED);

      expect(tx.driverProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: driverProfileId },
          data: {
            reservedCommission: {
              increment: decimal(2),
            },
          },
        }),
      );

      expect(tx.commissionReservation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            rideId,
            driverId: driverProfileId,
            amount: decimal(2),
            status: CommissionReservationStatus.RESERVED,
          }),
        }),
      );

      expect(tx.commissionLedger.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            rideId,
            type: CommissionLedgerType.RESERVATION_CREATED,
            amount: decimal(2),
          }),
        }),
      );

      expect(tx.walletTransaction.create).not.toHaveBeenCalled();
    });

    it('does not create reservation or ledger for zero commission', async () => {
      configureEligibleDriver();

      tx.ride.findUnique.mockResolvedValueOnce({
        ...requestedRide,
        appliedCommissionPercent: decimal(0),
      });

      await service.acceptRide(driverUserId, rideId);

      expect(tx.commissionReservation.create).not.toHaveBeenCalled();
      expect(tx.commissionLedger.create).not.toHaveBeenCalled();

      expect(tx.driverProfile.update).not.toHaveBeenCalled();
    });

    it('rejects accepting a ride created by the same account', async () => {
      tx.ride.findUnique.mockResolvedValue({
        ...requestedRide,
        riderId: driverUserId,
      });

      await expect(
        service.acceptRide(driverUserId, rideId),
      ).rejects.toThrow(ForbiddenException);

      expect(tx.user.findUnique).not.toHaveBeenCalled();
    });

    it('rejects a ride that does not exist', async () => {
      tx.ride.findUnique.mockResolvedValue(null);

      await expect(
        service.acceptRide(driverUserId, rideId),
      ).rejects.toThrow();

      expect(tx.user.findUnique).not.toHaveBeenCalled();
    });

    it('rejects a driver who is not approved', async () => {
      tx.ride.findUnique.mockResolvedValue(requestedRide);

      tx.user.findUnique.mockResolvedValue({
        ...eligibleDriver,
        driverProfile: {
          ...eligibleDriver.driverProfile,
          status: DriverStatus.PENDING,
        },
      });

      await expect(
        service.acceptRide(driverUserId, rideId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects an offline driver', async () => {
      tx.ride.findUnique.mockResolvedValue(requestedRide);

      tx.user.findUnique.mockResolvedValue({
        ...eligibleDriver,
        driverProfile: {
          ...eligibleDriver.driverProfile,
          isOnline: false,
        },
      });

      await expect(
        service.acceptRide(driverUserId, rideId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects a driver without a matching active vehicle', async () => {
      tx.ride.findUnique.mockResolvedValue(requestedRide);

      tx.user.findUnique.mockResolvedValue({
        ...eligibleDriver,
        driverProfile: {
          ...eligibleDriver.driverProfile,
          vehicles: [],
        },
      });

      await expect(
        service.acceptRide(driverUserId, rideId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects when the credit limit is not configured', async () => {
      tx.ride.findUnique.mockResolvedValue(requestedRide);
      tx.user.findUnique.mockResolvedValue(eligibleDriver);

      tx.platformFinancialSettings.findUnique.mockResolvedValue({
        driverCreditLimit: null,
      });

      await expect(
        service.acceptRide(driverUserId, rideId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows a driver to accept a ride when current balance is above the credit limit, regardless of reserved commission', async () => {
      configureEligibleDriver();

      tx.ride.findUnique.mockResolvedValueOnce(requestedRide);

      tx.user.findUnique.mockResolvedValue({
        ...eligibleDriver,
        driverProfile: {
          ...eligibleDriver.driverProfile,
          walletBalance: decimal(-29),
          reservedCommission: decimal(2),
        },
      });

      await service.acceptRide(driverUserId, rideId);

      expect(tx.ride.updateMany).toHaveBeenCalled();
      expect(tx.commissionReservation.create).toHaveBeenCalled();
    });

    it('allows a driver when available balance equals the credit limit', async () => {
      configureEligibleDriver();

      tx.ride.findUnique.mockResolvedValueOnce({
        ...requestedRide,
        estimatedFare: decimal(0),
      });

      tx.user.findUnique.mockResolvedValue({
        ...eligibleDriver,
        driverProfile: {
          ...eligibleDriver.driverProfile,
          walletBalance: decimal(-30),
          reservedCommission: decimal(0),
        },
      });

      await service.acceptRide(driverUserId, rideId);

      expect(tx.ride.updateMany).toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Driver arrival
  // -------------------------------------------------------------------------

  describe('markDriverArrived', () => {
    it('moves an accepted ride to DRIVER_ARRIVED', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.ACCEPTED,
        }),
      );

      tx.ride.updateMany.mockResolvedValue({ count: 1 });

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.DRIVER_ARRIVED,
      });

      const result = await service.markDriverArrived(driverUserId, rideId);

      expect(result.status).toBe(RideStatus.DRIVER_ARRIVED);

      expect(tx.ride.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: RideStatus.DRIVER_ARRIVED,
            arrivedAt: expect.any(Date),
          }),
        }),
      );
    });

    it('rejects arrival when the ride is not ACCEPTED', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.REQUESTED,
        }),
      );

      await expect(
        service.markDriverArrived(driverUserId, rideId),
      ).rejects.toThrow(ConflictException);

      expect(tx.ride.updateMany).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Start ride
  // -------------------------------------------------------------------------

  describe('startRide', () => {
    it('moves a DRIVER_ARRIVED ride to IN_PROGRESS', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.DRIVER_ARRIVED,
        }),
      );

      tx.ride.updateMany.mockResolvedValue({ count: 1 });

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.IN_PROGRESS,
      });

      const result = await service.startRide(driverUserId, rideId);

      expect(result.status).toBe(RideStatus.IN_PROGRESS);

      expect(tx.ride.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: RideStatus.IN_PROGRESS,
            startedAt: expect.any(Date),
          }),
        }),
      );
    });

    it('rejects starting before driver arrival', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.ACCEPTED,
        }),
      );

      await expect(service.startRide(driverUserId, rideId)).rejects.toThrow(
        ConflictException,
      );

      expect(tx.ride.updateMany).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Cancel ride and release commission reservation
  // -------------------------------------------------------------------------

  describe('cancelRide', () => {
    it('allows the rider to cancel a requested ride', async () => {
      tx.ride.findUnique.mockResolvedValue({
        ...createAssignedRide({
          status: RideStatus.REQUESTED,
          driver: null,
          driverId: null,
        }),
        riderId,
      });

      tx.ride.updateMany.mockResolvedValue({ count: 1 });

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.CANCELLED_BY_RIDER,
        cancelReason: 'تغيير الخطة',
      });

      const result = await service.cancelRide(
        riderId,
        rideId,
        '  تغيير الخطة  ',
      );

      expect(result.status).toBe(RideStatus.CANCELLED_BY_RIDER);

      expect(tx.ride.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: RideStatus.CANCELLED_BY_RIDER,
            cancelReason: 'تغيير الخطة',
            cancelledAt: expect.any(Date),
          }),
        }),
      );

      expect(tx.commissionReservation.findUnique).not.toHaveBeenCalled();
    });

    it('allows the assigned driver to cancel an eligible ride', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.ACCEPTED,
        }),
      );

      tx.ride.updateMany.mockResolvedValue({ count: 1 });
      tx.commissionReservation.findUnique.mockResolvedValue(null);

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.CANCELLED_BY_DRIVER,
      });

      const result = await service.cancelRide(driverUserId, rideId, 'ظرف طارئ');

      expect(result.status).toBe(RideStatus.CANCELLED_BY_DRIVER);
    });

    it('releases a reserved commission when a ride is cancelled', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.ACCEPTED,
        }),
      );

      tx.ride.updateMany.mockResolvedValue({ count: 1 });

      tx.commissionReservation.findUnique.mockResolvedValue(createReservation());

      tx.driverProfile.findUnique.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(10),
        reservedCommission: decimal(2),
      });

      tx.commissionReservation.updateMany.mockResolvedValue({
        count: 1,
      });

      tx.driverProfile.update.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(10),
        reservedCommission: decimal(0),
      });

      tx.commissionLedger.create.mockResolvedValue({
        id: 'release-ledger-1',
      });

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.CANCELLED_BY_DRIVER,
      });

      await service.cancelRide(driverUserId, rideId, 'ظرف طارئ');

      expect(tx.commissionReservation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'reservation-1',
            status: CommissionReservationStatus.RESERVED,
          },
          data: expect.objectContaining({
            status: CommissionReservationStatus.RELEASED,
            releasedAt: expect.any(Date),
          }),
        }),
      );

      expect(tx.driverProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            reservedCommission: {
              decrement: decimal(2),
            },
          },
        }),
      );

      expect(tx.commissionLedger.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: CommissionLedgerType.RESERVATION_RELEASED,
            amount: decimal(2),
          }),
        }),
      );

      expect(tx.walletTransaction.create).not.toHaveBeenCalled();
    });

    it('rejects releasing a reservation larger than the reserved balance', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.ACCEPTED,
        }),
      );

      tx.ride.updateMany.mockResolvedValue({ count: 1 });

      tx.commissionReservation.findUnique.mockResolvedValue(createReservation());

      tx.driverProfile.findUnique.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(10),
        reservedCommission: decimal(1),
      });

      await expect(
        service.cancelRide(driverUserId, rideId, 'ظرف طارئ'),
      ).rejects.toThrow(ConflictException);

      expect(tx.commissionReservation.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a cancellation reason shorter than 3 characters', async () => {
      await expect(service.cancelRide(riderId, rideId, 'لا')).rejects.toThrow(
        BadRequestException,
      );

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects a cancellation reason longer than 500 characters', async () => {
      await expect(
        service.cancelRide(riderId, rideId, 'س'.repeat(501)),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects cancellation by an unrelated user', async () => {
      tx.ride.findUnique.mockResolvedValue(createAssignedRide());

      await expect(
        service.cancelRide('unrelated-user', rideId, 'سبب صحيح'),
      ).rejects.toThrow(ForbiddenException);

      expect(tx.ride.updateMany).not.toHaveBeenCalled();
    });

    it('rejects cancellation after the ride has started', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.IN_PROGRESS,
        }),
      );

      await expect(
        service.cancelRide(riderId, rideId, 'سبب صحيح'),
      ).rejects.toThrow(ConflictException);

      expect(tx.ride.updateMany).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Complete ride and financial settlement
  // -------------------------------------------------------------------------

  describe('completeRide', () => {
    const inProgressRide = createAssignedRide({
      status: RideStatus.IN_PROGRESS,
      paymentMethod: PaymentMethod.CASH,
    });

    const configureCompletion = () => {
      tx.ride.findUnique.mockResolvedValue(inProgressRide);

      tx.driverProfile.findUnique.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(20),
        reservedCommission: decimal(0),
      });

      tx.commissionReservation.findUnique.mockResolvedValue(null);

      tx.driverProfile.update.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(19.7),
        reservedCommission: decimal(0),
      });

      tx.walletTransaction.create.mockResolvedValue({
        id: 'wallet-tx-1',
        type: WalletTxType.COMMISSION,
      });

      tx.commissionLedger.create.mockResolvedValue({
        id: 'commission-ledger-1',
      });

      tx.payment.create.mockResolvedValue({
        id: 'payment-1',
        rideId,
        method: PaymentMethod.CASH,
        status: PaymentStatus.PAID,
        paidAt: new Date('2026-12-26T12:00:00.000Z'),
      });

      tx.ride.updateMany.mockResolvedValue({ count: 1 });

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.COMPLETED,
        payment: {
          id: 'payment-1',
          status: PaymentStatus.PAID,
          paidAt: new Date('2026-12-26T12:00:00.000Z'),
        },
      });
    };

    it('completes a cash ride and charges commission from the saved fixed fare once', async () => {
      configureCompletion();

      const result = await service.completeRide(driverUserId, rideId);

      expect(result.status).toBe(RideStatus.COMPLETED);

      expect(tx.ride.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: rideId,
            driverId: driverProfileId,
            status: RideStatus.IN_PROGRESS,
          },
          data: expect.objectContaining({
            status: RideStatus.COMPLETED,
            finalFare: decimal(5),
            commissionAmount: expect.any(Prisma.Decimal),
            driverEarning: expect.any(Prisma.Decimal),
          }),
        }),
      );

      expect(tx.driverProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: driverProfileId },
          data: {
            walletBalance: {
              decrement: expect.any(Prisma.Decimal),
            },
          },
        }),
      );

      expect(tx.walletTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            driverId: driverProfileId,
            type: WalletTxType.COMMISSION,
            rideId,
          }),
        }),
      );

      expect(tx.commissionLedger.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            driverId: driverProfileId,
            rideId,
            type: CommissionLedgerType.COMMISSION_CHARGED,
          }),
        }),
      );

      expect(tx.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            rideId,
            amount: decimal(5),
            method: PaymentMethod.CASH,
            status: PaymentStatus.PAID,
            paidAt: expect.any(Date),
          }),
        }),
      );

      expect(tx.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorId: driverUserId,
            action: 'CASH_PAYMENT_CONFIRMED',
            entityType: 'Payment',
            entityId: 'payment-1',
            meta: expect.objectContaining({
              rideId,
              driverProfileId,
              driverUserId,
              amount: '5',
              method: PaymentMethod.CASH,
              confirmedAt: expect.any(String),
            }),
          }),
        }),
      );
    });

    it('settles an existing reservation and releases its reserved amount', async () => {
      configureCompletion();

      tx.driverProfile.findUnique.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(20),
        reservedCommission: decimal(2),
      });

      tx.commissionReservation.findUnique.mockResolvedValue(
        createReservation({
          amount: decimal(2),
        }),
      );

      tx.commissionReservation.updateMany.mockResolvedValue({
        count: 1,
      });

      await service.completeRide(driverUserId, rideId);

      expect(tx.commissionReservation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'reservation-1',
            status: CommissionReservationStatus.RESERVED,
          },
          data: expect.objectContaining({
            status: CommissionReservationStatus.SETTLED,
            settledAt: expect.any(Date),
          }),
        }),
      );

      expect(tx.driverProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: driverProfileId },
          data: {
            walletBalance: {
              decrement: expect.any(Prisma.Decimal),
            },
            reservedCommission: {
              decrement: decimal(2),
            },
          },
        }),
      );

      expect(tx.commissionLedger.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: CommissionLedgerType.COMMISSION_CHARGED,
          }),
        }),
      );
    });

    it('does not create wallet or ledger entries when commission is zero', async () => {
      configureCompletion();

      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.IN_PROGRESS,
          appliedCommissionPercent: decimal(0),
        }),
      );

      await service.completeRide(driverUserId, rideId);

      expect(tx.walletTransaction.create).not.toHaveBeenCalled();
      expect(tx.commissionLedger.create).not.toHaveBeenCalled();

      expect(tx.payment.create).toHaveBeenCalled();
    });

    it('settles a legacy ride that has no commission reservation', async () => {
      configureCompletion();

      tx.commissionReservation.findUnique.mockResolvedValue(null);

      await service.completeRide(driverUserId, rideId);

      expect(tx.walletTransaction.create).toHaveBeenCalledTimes(1);

      expect(tx.commissionLedger.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: CommissionLedgerType.COMMISSION_CHARGED,
          }),
        }),
      );

      expect(tx.commissionReservation.updateMany).not.toHaveBeenCalled();
    });

    it('returns an already completed ride without charging again', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.COMPLETED,
        }),
      );

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.COMPLETED,
        payment: {
          id: 'payment-1',
        },
      });

      const result = await service.completeRide(driverUserId, rideId);

      expect(result.status).toBe(RideStatus.COMPLETED);

      expect(tx.ride.updateMany).not.toHaveBeenCalled();
      expect(tx.driverProfile.update).not.toHaveBeenCalled();
      expect(tx.walletTransaction.create).not.toHaveBeenCalled();
      expect(tx.commissionLedger.create).not.toHaveBeenCalled();
      expect(tx.payment.create).not.toHaveBeenCalled();
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    });

    it('allows the commission deduction to make the wallet negative', async () => {
      configureCompletion();

      tx.driverProfile.findUnique.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(1),
        reservedCommission: decimal(0),
      });

      await service.completeRide(driverUserId, rideId);

      expect(tx.driverProfile.update).toHaveBeenCalled();
      expect(tx.walletTransaction.create).toHaveBeenCalled();
    });

    it('rejects completion before the ride starts', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.ACCEPTED,
        }),
      );

      await expect(
        service.completeRide(driverUserId, rideId),
      ).rejects.toThrow(ConflictException);

      expect(tx.payment.create).not.toHaveBeenCalled();
      expect(tx.walletTransaction.create).not.toHaveBeenCalled();
    });

    it('debits the rider wallet atomically and records the wallet payment when completing a wallet ride', async () => {
      configureCompletion();

      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.IN_PROGRESS,
          paymentMethod: PaymentMethod.WALLET,
        }),
      );

      tx.user.updateMany.mockResolvedValue({ count: 1 });
      tx.user.findUnique.mockResolvedValue({
        walletBalance: decimal(15),
      });

      tx.riderWalletTransaction.create.mockResolvedValue({
        id: 'rider-wallet-tx-1',
      });

      await service.completeRide(driverUserId, rideId);

      expect(tx.user.updateMany).toHaveBeenCalledWith({
        where: {
          id: riderId,
          walletBalance: {
            gte: decimal(5),
          },
        },
        data: {
          walletBalance: {
            decrement: decimal(5),
          },
        },
      });

      expect(tx.riderWalletTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            riderId,
            type: RiderWalletTxType.RIDE_PAYMENT,
            amount: decimal(5),
            balanceAfter: decimal(15),
            rideId,
            reference: rideId,
            idempotencyKey: `ride-payment:${rideId}`,
          }),
        }),
      );

      expect(tx.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorId: driverUserId,
            action: 'RIDER_WALLET_RIDE_PAYMENT_DEBITED',
            entityType: 'RiderWalletTransaction',
            entityId: 'rider-wallet-tx-1',
          }),
        }),
      );

      expect(tx.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            rideId,
            amount: decimal(5),
            method: PaymentMethod.WALLET,
            status: PaymentStatus.PAID,
          }),
        }),
      );

      expect(tx.auditLog.create).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'CASH_PAYMENT_CONFIRMED',
          }),
        }),
      );
    });

    it('rejects wallet ride completion when the rider balance is insufficient', async () => {
      configureCompletion();

      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.IN_PROGRESS,
          paymentMethod: PaymentMethod.WALLET,
        }),
      );

      tx.user.updateMany.mockResolvedValue({ count: 0 });
      tx.user.findUnique.mockResolvedValue({
        id: riderId,
      });

      await expect(
        service.completeRide(driverUserId, rideId),
      ).rejects.toThrow(BadRequestException);

      expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
      expect(tx.payment.create).not.toHaveBeenCalled();
    });

    it('uses the saved estimated fare even when distance and pricing snapshots differ', async () => {
      configureCompletion();

      const fixedFare = decimal(17.25);

      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.IN_PROGRESS,
          estimatedDistanceKm: decimal(100),
          estimatedFare: fixedFare,
          appliedPricePerKm: decimal(999),
          appliedMinimumFare: decimal(999),
          appliedCommissionPercent: decimal(10),
        }),
      );

      tx.driverProfile.findUnique.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(50),
        reservedCommission: decimal(0),
      });

      await service.completeRide(driverUserId, rideId);

      const rideUpdate = tx.ride.updateMany.mock.calls[0][0];

      expect(rideUpdate.data.finalFare).toEqual(fixedFare);
      expect(rideUpdate.data).not.toHaveProperty('actualDistanceKm');
      expect(rideUpdate.data.commissionAmount).toEqual(decimal(1.73));
      expect(rideUpdate.data.driverEarning).toEqual(decimal(15.52));

      expect(tx.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            amount: fixedFare,
          }),
        }),
      );
    });

    it('rejects an invalid saved commission percentage', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.IN_PROGRESS,
          appliedCommissionPercent: decimal(101),
        }),
      );

      await expect(
        service.completeRide(driverUserId, rideId),
      ).rejects.toThrow(ConflictException);

      expect(tx.driverProfile.update).not.toHaveBeenCalled();
    });

    it('rejects completion when the driver profile does not exist', async () => {
      tx.ride.findUnique.mockResolvedValue(inProgressRide);
      tx.driverProfile.findUnique.mockResolvedValue(null);

      await expect(
        service.completeRide(driverUserId, rideId),
      ).rejects.toThrow();

      expect(tx.payment.create).not.toHaveBeenCalled();
    });

    it('rejects settlement when reserved balance is smaller than the reservation', async () => {
      configureCompletion();

      tx.driverProfile.findUnique.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(20),
        reservedCommission: decimal(1),
      });

      tx.commissionReservation.findUnique.mockResolvedValue(
        createReservation({
          amount: decimal(2),
        }),
      );

      await expect(
        service.completeRide(driverUserId, rideId),
      ).rejects.toThrow(ConflictException);

      expect(tx.commissionReservation.updateMany).not.toHaveBeenCalled();
      expect(tx.walletTransaction.create).not.toHaveBeenCalled();
    });

    it('does not create financial transactions when the ride update loses a race', async () => {
      configureCompletion();

      tx.ride.updateMany.mockResolvedValue({
        count: 0,
      });

      tx.ride.findUnique
        .mockResolvedValueOnce(inProgressRide)
        .mockResolvedValueOnce({
          ...inProgressRide,
          status: RideStatus.IN_PROGRESS,
        });

      await expect(
        service.completeRide(driverUserId, rideId),
      ).rejects.toThrow(ConflictException);

      expect(tx.walletTransaction.create).not.toHaveBeenCalled();
      expect(tx.commissionLedger.create).not.toHaveBeenCalled();
      expect(tx.payment.create).not.toHaveBeenCalled();
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    });
  });
});
