
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import {
  DriverStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  RideStatus,
  UserStatus,
  WalletTxType,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { CreateRideDto } from './dto/create-ride.dto';
import { PricingService } from './pricing.service';
import { RidesService } from './rides.service';

describe('RidesService', () => {
  let service: RidesService;
  let prisma: jest.Mocked<PrismaService>;
  let pricingService: jest.Mocked<PricingService>;
  let tx: any;

  const riderId = 'rider-1';
  const driverUserId = 'driver-user-1';
  const driverProfileId = 'driver-profile-1';
  const rideId = 'ride-1';

  const decimal = (value: number) =>
    new Prisma.Decimal(value);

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

  const createAssignedRide = (
    overrides: Record<string, any> = {},
  ) => ({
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
    appliedPricePerKm: decimal(2),
    appliedMinimumFare: decimal(5),
    appliedCommissionPercent: decimal(10),
    driver: {
      id: driverProfileId,
      userId: driverUserId,
    },
    ...overrides,
  });

  const configureTransaction = () => {
    tx = {
      user: {
        findUnique: jest.fn(),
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
      walletTransaction: {
        create: jest.fn(),
      },
      payment: {
        create: jest.fn(),
      },
    };

    (prisma.$transaction as jest.Mock).mockImplementation(
      async (callback: (transaction: any) => any) =>
        callback(tx),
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

    service = new RidesService(prisma, pricingService);

    configureTransaction();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // -------------------------------------------------------------------------
  // Create ride
  // -------------------------------------------------------------------------

  describe('createRide', () => {
    it('should create a ride for an active rider', async () => {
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
        distanceKm: decimal(1),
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

      const result = await service.createRide(
        riderId,
        createRideDto,
      );

      expect(result).toEqual(createdRide);

      expect(pricingService.calculateFare).toHaveBeenCalledWith(
        createRideDto.vehicleType,
        expect.any(Number),
      );

      expect(tx.ride.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            riderId,
            status: RideStatus.REQUESTED,
            paymentMethod: PaymentMethod.CASH,
            appliedPricePerKm: decimal(2),
            appliedMinimumFare: decimal(5),
            appliedCommissionPercent: decimal(10),
          }),
        }),
      );
    });

    it('should reject an unauthenticated rider', async () => {
      await expect(
        service.createRide('', createRideDto),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('should reject a rider whose account is not active', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: riderId,
        status: UserStatus.DELETED,
      });

      await expect(
        service.createRide(riderId, createRideDto),
      ).rejects.toThrow(ForbiddenException);

      expect(pricingService.calculateFare).not.toHaveBeenCalled();
    });

    it('should reject a very short ride', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: riderId,
        status: UserStatus.ACTIVE,
      });

      const shortRide = {
        ...createRideDto,
        dropoffLat: createRideDto.pickupLat,
        dropoffLng: createRideDto.pickupLng + 0.0001,
      } as CreateRideDto;

      await expect(
        service.createRide(riderId, shortRide),
      ).rejects.toThrow(BadRequestException);

      expect(pricingService.calculateFare).not.toHaveBeenCalled();
    });

    it('should reject a rider who already has an active ride', async () => {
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
  // Accept ride
  // -------------------------------------------------------------------------

  describe('acceptRide', () => {
    const requestedRide = {
      id: rideId,
      riderId,
      driverId: null,
      status: RideStatus.REQUESTED,
      vehicleType: 'ECONOMY',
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

      // The service reads the accepted ride after the conditional update.
      tx.ride.findUniqueOrThrow.mockResolvedValue(acceptedRide);
    };

    it('should allow an eligible driver to accept a ride', async () => {
      configureEligibleDriver();

      tx.ride.findUnique
        .mockResolvedValueOnce(requestedRide);

      const result = await service.acceptRide(
        driverUserId,
        rideId,
      );

      expect(result.status).toBe(RideStatus.ACCEPTED);

      expect(tx.ride.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: rideId,
            status: RideStatus.REQUESTED,
            driverId: null,
          }),
          data: expect.objectContaining({
            driverId: driverProfileId,
            status: RideStatus.ACCEPTED,
            acceptedAt: expect.any(Date),
          }),
        }),
      );

      expect(tx.ride.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: rideId },
      });
    });

    it('should reject accepting a ride created by the same account', async () => {
      tx.ride.findUnique.mockResolvedValue({
        ...requestedRide,
        riderId: driverUserId,
      });

      await expect(
        service.acceptRide(driverUserId, rideId),
      ).rejects.toThrow(ForbiddenException);

      expect(tx.user.findUnique).not.toHaveBeenCalled();
    });

    it('should reject a ride that does not exist', async () => {
      tx.ride.findUnique.mockResolvedValue(null);

      await expect(
        service.acceptRide(driverUserId, rideId),
      ).rejects.toThrow();

      expect(tx.user.findUnique).not.toHaveBeenCalled();
    });

    it('should reject a driver who is not approved', async () => {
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

    it('should reject an offline driver', async () => {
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

    it('should reject a driver without a matching active vehicle', async () => {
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

    it('should reject when the financial credit limit is not configured', async () => {
      tx.ride.findUnique.mockResolvedValue(requestedRide);

      tx.user.findUnique.mockResolvedValue(eligibleDriver);

      tx.platformFinancialSettings.findUnique.mockResolvedValue({
        driverCreditLimit: null,
      });

      await expect(
        service.acceptRide(driverUserId, rideId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject a driver whose balance is below the credit limit', async () => {
      tx.ride.findUnique.mockResolvedValue(requestedRide);

      tx.user.findUnique.mockResolvedValue({
        ...eligibleDriver,
        driverProfile: {
          ...eligibleDriver.driverProfile,
          walletBalance: decimal(-31),
        },
      });

      tx.platformFinancialSettings.findUnique.mockResolvedValue({
        driverCreditLimit: decimal(-30),
      });

      await expect(
        service.acceptRide(driverUserId, rideId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow a driver whose balance equals the credit limit', async () => {
      tx.user.findUnique.mockResolvedValue({
        ...eligibleDriver,
        driverProfile: {
          ...eligibleDriver.driverProfile,
          walletBalance: decimal(-30),
        },
      });

      tx.platformFinancialSettings.findUnique.mockResolvedValue({
        driverCreditLimit: decimal(-30),
      });

      tx.ride.findFirst.mockResolvedValue(null);

      tx.ride.updateMany.mockResolvedValue({
        count: 1,
      });

      tx.ride.findUnique.mockResolvedValue(requestedRide);

      // Required because acceptRide uses findUniqueOrThrow after updating.
      tx.ride.findUniqueOrThrow.mockResolvedValue(acceptedRide);

      const result = await service.acceptRide(
        driverUserId,
        rideId,
      );

      expect(result.status).toBe(RideStatus.ACCEPTED);
    });
  });

  // -------------------------------------------------------------------------
  // Driver arrival
  // -------------------------------------------------------------------------

  describe('markDriverArrived', () => {
    it('should move an accepted ride to DRIVER_ARRIVED', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.ACCEPTED,
        }),
      );

      tx.ride.updateMany.mockResolvedValue({
        count: 1,
      });

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.DRIVER_ARRIVED,
      });

      const result = await service.markDriverArrived(
        driverUserId,
        rideId,
      );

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

    it('should reject arrival when the ride is not ACCEPTED', async () => {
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
    it('should move a DRIVER_ARRIVED ride to IN_PROGRESS', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.DRIVER_ARRIVED,
        }),
      );

      tx.ride.updateMany.mockResolvedValue({
        count: 1,
      });

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.IN_PROGRESS,
      });

      const result = await service.startRide(
        driverUserId,
        rideId,
      );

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

    it('should reject starting before driver arrival', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.ACCEPTED,
        }),
      );

      await expect(
        service.startRide(driverUserId, rideId),
      ).rejects.toThrow(ConflictException);

      expect(tx.ride.updateMany).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Cancel ride
  // -------------------------------------------------------------------------

  describe('cancelRide', () => {
    it('should allow the rider to cancel a requested ride', async () => {
      tx.ride.findUnique.mockResolvedValue({
        ...createAssignedRide({
          status: RideStatus.REQUESTED,
          driver: null,
          driverId: null,
        }),
        riderId,
      });

      tx.ride.updateMany.mockResolvedValue({
        count: 1,
      });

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
    });

    it('should allow the assigned driver to cancel an eligible ride', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.ACCEPTED,
        }),
      );

      tx.ride.updateMany.mockResolvedValue({
        count: 1,
      });

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.CANCELLED_BY_DRIVER,
      });

      const result = await service.cancelRide(
        driverUserId,
        rideId,
        'ظرف طارئ',
      );

      expect(result.status).toBe(RideStatus.CANCELLED_BY_DRIVER);
    });

    it('should reject a cancellation reason shorter than 3 characters', async () => {
      await expect(
        service.cancelRide(riderId, rideId, 'لا'),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('should reject a cancellation reason longer than 500 characters', async () => {
      await expect(
        service.cancelRide(
          riderId,
          rideId,
          'س'.repeat(501),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject cancellation by an unrelated user', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide(),
      );

      await expect(
        service.cancelRide(
          'unrelated-user',
          rideId,
          'سبب صحيح',
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(tx.ride.updateMany).not.toHaveBeenCalled();
    });

    it('should reject cancellation after the ride has started', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.IN_PROGRESS,
        }),
      );

      await expect(
        service.cancelRide(
          riderId,
          rideId,
          'سبب صحيح',
        ),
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
      });

      tx.driverProfile.update.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(18),
      });

      tx.walletTransaction.create.mockResolvedValue({
        id: 'wallet-tx-1',
        type: WalletTxType.COMMISSION,
      });

      tx.payment.create.mockResolvedValue({
        id: 'payment-1',
        rideId,
        method: PaymentMethod.CASH,
        status: PaymentStatus.PENDING,
      });

      tx.ride.updateMany.mockResolvedValue({
        count: 1,
      });

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.COMPLETED,
        payment: {
          id: 'payment-1',
          status: PaymentStatus.PENDING,
        },
      });
    };

    it('should complete a cash ride and settle the commission', async () => {
      configureCompletion();

      const result = await service.completeRide(
        driverUserId,
        rideId,
      );

      expect(result.status).toBe(RideStatus.COMPLETED);

      expect(tx.driverProfile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: driverProfileId,
          },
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

      expect(tx.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            rideId,
            method: PaymentMethod.CASH,
            status: PaymentStatus.PENDING,
          }),
        }),
      );

      expect(tx.ride.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: RideStatus.COMPLETED,
            actualDistanceKm: expect.any(Number),
            finalFare: expect.any(Prisma.Decimal),
            commissionAmount: expect.any(Prisma.Decimal),
            driverEarning: expect.any(Prisma.Decimal),
          }),
        }),
      );
    });

    it('should allow the commission deduction to make the wallet negative', async () => {
      tx.ride.findUnique.mockResolvedValue(inProgressRide);

      tx.driverProfile.findUnique.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(1),
      });

      tx.driverProfile.update.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(-1),
      });

      tx.walletTransaction.create.mockResolvedValue({});
      tx.payment.create.mockResolvedValue({});

      tx.ride.updateMany.mockResolvedValue({
        count: 1,
      });

      tx.ride.findUniqueOrThrow.mockResolvedValue({
        id: rideId,
        status: RideStatus.COMPLETED,
      });

      const result = await service.completeRide(
        driverUserId,
        rideId,
      );

      expect(result.status).toBe(RideStatus.COMPLETED);

      expect(tx.driverProfile.update).toHaveBeenCalled();
    });

    it('should reject completion before the ride starts', async () => {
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

    it('should reject wallet payment because passenger wallet settlement is not enabled', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.IN_PROGRESS,
          paymentMethod: PaymentMethod.WALLET,
        }),
      );

      await expect(
        service.completeRide(driverUserId, rideId),
      ).rejects.toThrow(BadRequestException);

      expect(tx.payment.create).not.toHaveBeenCalled();
      expect(tx.walletTransaction.create).not.toHaveBeenCalled();
    });

    it('should reject completion when pricing snapshots are incomplete', async () => {
      tx.ride.findUnique.mockResolvedValue(
        createAssignedRide({
          status: RideStatus.IN_PROGRESS,
          appliedPricePerKm: null,
        }),
      );

      await expect(
        service.completeRide(driverUserId, rideId),
      ).rejects.toThrow(ConflictException);

      expect(tx.driverProfile.update).not.toHaveBeenCalled();
    });

    it('should reject an invalid saved commission percentage', async () => {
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

    it('should reject completion when the driver profile does not exist', async () => {
      tx.ride.findUnique.mockResolvedValue(inProgressRide);
      tx.driverProfile.findUnique.mockResolvedValue(null);

      await expect(
        service.completeRide(driverUserId, rideId),
      ).rejects.toThrow();

      expect(tx.payment.create).not.toHaveBeenCalled();
    });

    it('should not create financial transactions when the ride update loses a race', async () => {
      tx.ride.findUnique.mockResolvedValue(inProgressRide);

      tx.driverProfile.findUnique.mockResolvedValue({
        id: driverProfileId,
        walletBalance: decimal(20),
      });

      tx.driverProfile.update.mockResolvedValue({});
      tx.walletTransaction.create.mockResolvedValue({});
      tx.payment.create.mockResolvedValue({});

      tx.ride.updateMany.mockResolvedValue({
        count: 0,
      });

      await expect(
        service.completeRide(driverUserId, rideId),
      ).rejects.toThrow(ConflictException);
    });
  });
});
