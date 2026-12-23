
import { ConflictException } from '@nestjs/common';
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
import { randomInt } from 'node:crypto';

import { PrismaService } from '../prisma/prisma.service';
import { PricingService } from './pricing.service';
import { RouteDistanceService } from './route-distance.service';
import { RidesService } from './rides.service';
import { CreateRideDto } from './dto/create-ride.dto';

jest.setTimeout(30000);

describe('RidesService PostgreSQL concurrency integration', () => {
  const prisma = new PrismaService();

  let pricingService: PricingService;
  let routeDistanceService: RouteDistanceService;
  let ridesService: RidesService;

  const createdUserIds: string[] = [];
  const createdDriverProfileIds: string[] = [];

  const PRICING_CITY = 'طرابلس';
  const FINANCIAL_SETTINGS_ID = 'global';
  const TEST_DRIVER_CREDIT_LIMIT = new Prisma.Decimal(-30);

  let createdPricingRule = false;
  let financialSettingsExisted = false;
  let previousDriverCreditLimit: Prisma.Decimal | null = null;

  const ACTIVE_RIDE_STATUSES: RideStatus[] = [
    RideStatus.REQUESTED,
    RideStatus.ACCEPTED,
    RideStatus.DRIVER_ARRIVED,
    RideStatus.IN_PROGRESS,
  ];

  const createRideDto: CreateRideDto = {
    vehicleType: VehicleType.ECONOMY,
    pickupLat: 32.8872,
    pickupLng: 13.1913,
    pickupAddress: 'Test pickup',
    dropoffLat: 32.9,
    dropoffLng: 13.2,
    dropoffAddress: 'Test dropoff',
    paymentMethod: PaymentMethod.CASH,
  };

  function createTestPhone(): string {
    return `+2189${randomInt(
      100000000,
      1000000000,
    ).toString()}`;
  }

  async function createTestRider(): Promise<string> {
    const rider = await prisma.user.create({
      data: {
        phone: createTestPhone(),
        fullName: 'Concurrency Test Rider',
        status: UserStatus.ACTIVE,
      },
      select: {
        id: true,
      },
    });

    createdUserIds.push(rider.id);

    return rider.id;
  }

  async function createTestDriver(): Promise<{
    userId: string;
    driverId: string;
  }> {
    const driverUser = await prisma.user.create({
      data: {
        phone: createTestPhone(),
        fullName: 'Concurrency Test Driver',
        status: UserStatus.ACTIVE,
      },
      select: {
        id: true,
      },
    });

    createdUserIds.push(driverUser.id);

    const driverProfile = await prisma.driverProfile.create({
      data: {
        userId: driverUser.id,
        status: DriverStatus.APPROVED,
        isOnline: true,
        vehicles: {
          create: {
            make: 'Toyota',
            model: 'Corolla',
            year: 2022,
            color: 'White',
            plateNumber: `TEST-${randomInt(100000, 1000000)}`,
            vehicleType: VehicleType.ECONOMY,
            isActive: true,
          },
        },
      },
      select: {
        id: true,
      },
    });

    createdDriverProfileIds.push(driverProfile.id);

    return {
      userId: driverUser.id,
      driverId: driverProfile.id,
    };
  }

  async function createTestRide(
    riderId: string,
  ): Promise<string> {
    const ride = await ridesService.createRide(
      riderId,
      createRideDto,
    );

    return ride.id;
  }

  beforeAll(async () => {
    await prisma.$connect();

    pricingService = new PricingService(prisma);

    routeDistanceService = {
      calculateRouteDistanceKm: jest.fn().mockResolvedValue(1.5),
    } as unknown as RouteDistanceService;

    ridesService = new RidesService(
      prisma,
      pricingService,
      routeDistanceService,
    );

    const existingFinancialSettings =
      await prisma.platformFinancialSettings.findUnique({
        where: {
          id: FINANCIAL_SETTINGS_ID,
        },
        select: {
          driverCreditLimit: true,
        },
      });

    if (existingFinancialSettings) {
      financialSettingsExisted = true;
      previousDriverCreditLimit =
        existingFinancialSettings.driverCreditLimit;

      await prisma.platformFinancialSettings.update({
        where: {
          id: FINANCIAL_SETTINGS_ID,
        },
        data: {
          driverCreditLimit: TEST_DRIVER_CREDIT_LIMIT,
        },
      });
    } else {
      await prisma.platformFinancialSettings.create({
        data: {
          id: FINANCIAL_SETTINGS_ID,
          driverCreditLimit: TEST_DRIVER_CREDIT_LIMIT,
        },
      });
    }

    const existingRule =
      await prisma.pricingRule.findUnique({
        where: {
          city_vehicleType: {
            city: PRICING_CITY,
            vehicleType: VehicleType.ECONOMY,
          },
        },
        select: {
          id: true,
          isActive: true,
        },
      });

    if (!existingRule) {
      await prisma.pricingRule.create({
        data: {
          city: PRICING_CITY,
          vehicleType: VehicleType.ECONOMY,
          baseFare: new Prisma.Decimal(3),
          perKm: new Prisma.Decimal(1.2),
          perMinute: new Prisma.Decimal(0.25),
          minimumFare: new Prisma.Decimal(5),
          cancelFee: new Prisma.Decimal(0),
          surgeMultiplier: new Prisma.Decimal(1),
          commissionPercent: new Prisma.Decimal(10),
          isActive: true,
        },
      });

      createdPricingRule = true;
    } else if (!existingRule.isActive) {
      throw new Error(
        'The Tripoli ECONOMY pricing rule exists but is inactive. The integration test cannot create rides.',
      );
    }
  });

  afterEach(async () => {
    if (
      createdUserIds.length === 0 &&
      createdDriverProfileIds.length === 0
    ) {
      return;
    }

    const userIds = [...createdUserIds];
    const driverIds = [...createdDriverProfileIds];

    await prisma.$transaction(async (tx) => {
      const rides = await tx.ride.findMany({
        where: {
          OR: [
            ...(userIds.length > 0
              ? [
                  {
                    riderId: {
                      in: userIds,
                    },
                  },
                ]
              : []),
            ...(driverIds.length > 0
              ? [
                  {
                    driverId: {
                      in: driverIds,
                    },
                  },
                ]
              : []),
          ],
        },
        select: {
          id: true,
        },
      });

      const rideIds = rides.map((ride) => ride.id);

      if (rideIds.length > 0) {
        await tx.walletTransaction.deleteMany({
          where: {
            rideId: {
              in: rideIds,
            },
          },
        });

        await tx.commissionLedger.deleteMany({
          where: {
            rideId: {
              in: rideIds,
            },
          },
        });

        await tx.commissionReservation.deleteMany({
          where: {
            rideId: {
              in: rideIds,
            },
          },
        });

        await tx.payment.deleteMany({
          where: {
            rideId: {
              in: rideIds,
            },
          },
        });

        await tx.ride.deleteMany({
          where: {
            id: {
              in: rideIds,
            },
          },
        });
      }

      if (driverIds.length > 0) {
        await tx.vehicle.deleteMany({
          where: {
            driverId: {
              in: driverIds,
            },
          },
        });

        await tx.driverProfile.deleteMany({
          where: {
            id: {
              in: driverIds,
            },
          },
        });
      }

      if (userIds.length > 0) {
        await tx.user.deleteMany({
          where: {
            id: {
              in: userIds,
            },
          },
        });
      }
    });

    createdUserIds.length = 0;
    createdDriverProfileIds.length = 0;
  });

  afterAll(async () => {
    try {
      if (createdPricingRule) {
        await prisma.pricingRule.deleteMany({
          where: {
            city: PRICING_CITY,
            vehicleType: VehicleType.ECONOMY,
          },
        });
      }

      if (financialSettingsExisted) {
        await prisma.platformFinancialSettings.update({
          where: {
            id: FINANCIAL_SETTINGS_ID,
          },
          data: {
            driverCreditLimit: previousDriverCreditLimit,
          },
        });
      } else {
        await prisma.platformFinancialSettings.deleteMany({
          where: {
            id: FINANCIAL_SETTINGS_ID,
          },
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it(
    'should allow only one active ride when the same rider sends two simultaneous requests',
    async () => {
      const riderId = await createTestRider();

      const results = await Promise.allSettled([
        ridesService.createRide(riderId, createRideDto),
        ridesService.createRide(riderId, createRideDto),
      ]);

      const successfulResults = results.filter(
        (result) => result.status === 'fulfilled',
      );

      const rejectedResults = results.filter(
        (result) => result.status === 'rejected',
      );

      expect(successfulResults).toHaveLength(1);
      expect(rejectedResults).toHaveLength(1);

      const rejectedResult = rejectedResults[0];

      if (rejectedResult.status === 'rejected') {
        expect(rejectedResult.reason).toBeInstanceOf(
          ConflictException,
        );
      }

      const activeRideCount = await prisma.ride.count({
        where: {
          riderId,
          status: {
            in: ACTIVE_RIDE_STATUSES,
          },
        },
      });

      expect(activeRideCount).toBe(1);
    },
  );

  it(
    'should allow two different riders to create rides simultaneously',
    async () => {
      const firstRiderId = await createTestRider();
      const secondRiderId = await createTestRider();

      const results = await Promise.allSettled([
        ridesService.createRide(firstRiderId, createRideDto),
        ridesService.createRide(secondRiderId, createRideDto),
      ]);

      const successfulResults = results.filter(
        (result) => result.status === 'fulfilled',
      );

      const rejectedResults = results.filter(
        (result) => result.status === 'rejected',
      );

      expect(successfulResults).toHaveLength(2);
      expect(rejectedResults).toHaveLength(0);

      const activeRideCount = await prisma.ride.count({
        where: {
          riderId: {
            in: [firstRiderId, secondRiderId],
          },
          status: {
            in: ACTIVE_RIDE_STATUSES,
          },
        },
      });

      expect(activeRideCount).toBe(2);
    },
  );

  it(
    'should expose a recognized PostgreSQL unique constraint target through Prisma P2002',
    async () => {
      const riderId = await createTestRider();

      await ridesService.createRide(riderId, createRideDto);

      let capturedError: unknown;

      try {
        await prisma.ride.create({
          data: {
            riderId,
            vehicleType: VehicleType.ECONOMY,
            pickupLat: createRideDto.pickupLat,
            pickupLng: createRideDto.pickupLng,
            pickupAddress: createRideDto.pickupAddress,
            dropoffLat: createRideDto.dropoffLat,
            dropoffLng: createRideDto.dropoffLng,
            dropoffAddress: createRideDto.dropoffAddress,
            estimatedDistanceKm: 1.5,
            estimatedFare: new Prisma.Decimal(5),
            status: RideStatus.REQUESTED,
            paymentMethod: PaymentMethod.CASH,
          },
        });
      } catch (error: unknown) {
        capturedError = error;
      }

      expect(capturedError).toBeInstanceOf(
        Prisma.PrismaClientKnownRequestError,
      );

      if (
        !(
          capturedError instanceof
          Prisma.PrismaClientKnownRequestError
        )
      ) {
        throw new Error(
          'Expected PostgreSQL to reject the duplicate active ride with Prisma P2002.',
        );
      }

      expect(capturedError.code).toBe('P2002');

      const target = capturedError.meta?.target;

      const recognizedStringTarget =
        typeof target === 'string' &&
        target.includes('Ride_one_active_per_rider');

      const recognizedArrayTarget =
        Array.isArray(target) &&
        target.some(
          (item) =>
            typeof item === 'string' &&
            (
              item === 'riderId' ||
              item.includes('Ride_one_active_per_rider')
            ),
        );

      expect(
        recognizedStringTarget || recognizedArrayTarget,
      ).toBe(true);

      const activeRideCount = await prisma.ride.count({
        where: {
          riderId,
          status: {
            in: ACTIVE_RIDE_STATUSES,
          },
        },
      });

      expect(activeRideCount).toBe(1);
    },
  );

  it(
    'should allow only one driver to accept the same ride simultaneously',
    async () => {
      const riderId = await createTestRider();

      const firstDriver = await createTestDriver();
      const secondDriver = await createTestDriver();

      const rideId = await createTestRide(riderId);

      const results = await Promise.allSettled([
        ridesService.acceptRide(firstDriver.userId, rideId),
        ridesService.acceptRide(secondDriver.userId, rideId),
      ]);

      const successfulResults = results.filter(
        (result) => result.status === 'fulfilled',
      );

      const rejectedResults = results.filter(
        (result) => result.status === 'rejected',
      );

      expect(successfulResults).toHaveLength(1);
      expect(rejectedResults).toHaveLength(1);

      const rejectedResult = rejectedResults[0];

      if (rejectedResult.status === 'rejected') {
        expect(rejectedResult.reason).toBeInstanceOf(
          ConflictException,
        );
      }

      const acceptedRide = await prisma.ride.findUnique({
        where: {
          id: rideId,
        },
        select: {
          status: true,
          driverId: true,
        },
      });

      expect(acceptedRide).not.toBeNull();
      expect(acceptedRide?.status).toBe(RideStatus.ACCEPTED);

      expect([
        firstDriver.driverId,
        secondDriver.driverId,
      ]).toContain(acceptedRide?.driverId);

      const acceptedRideCount = await prisma.ride.count({
        where: {
          id: rideId,
          status: RideStatus.ACCEPTED,
          driverId: {
            not: null,
          },
        },
      });

      expect(acceptedRideCount).toBe(1);
    },
  );

  it(
    'should prevent one driver from accepting two different rides simultaneously',
    async () => {
      const firstRiderId = await createTestRider();
      const secondRiderId = await createTestRider();

      const driver = await createTestDriver();

      const firstRideId = await createTestRide(firstRiderId);
      const secondRideId = await createTestRide(secondRiderId);

      const results = await Promise.allSettled([
        ridesService.acceptRide(driver.userId, firstRideId),
        ridesService.acceptRide(driver.userId, secondRideId),
      ]);

      const successfulResults = results.filter(
        (result) => result.status === 'fulfilled',
      );

      const rejectedResults = results.filter(
        (result) => result.status === 'rejected',
      );

      expect(successfulResults).toHaveLength(1);
      expect(rejectedResults).toHaveLength(1);

      const rejectedResult = rejectedResults[0];

      if (rejectedResult.status === 'rejected') {
        expect(rejectedResult.reason).toBeInstanceOf(
          ConflictException,
        );
      }

      const activeDriverRideCount = await prisma.ride.count({
        where: {
          driverId: driver.driverId,
          status: {
            in: ACTIVE_RIDE_STATUSES,
          },
        },
      });

      expect(activeDriverRideCount).toBe(1);

      const firstRide = await prisma.ride.findUnique({
        where: {
          id: firstRideId,
        },
        select: {
          status: true,
          driverId: true,
        },
      });

      const secondRide = await prisma.ride.findUnique({
        where: {
          id: secondRideId,
        },
        select: {
          status: true,
          driverId: true,
        },
      });

      const acceptedRides = [firstRide, secondRide].filter(
        (ride) =>
          ride?.status === RideStatus.ACCEPTED &&
          ride.driverId === driver.driverId,
      );

      expect(acceptedRides).toHaveLength(1);
    },
  );

  it(
    'should settle a completed cash ride only once when completion requests arrive simultaneously',
    async () => {
      const riderId = await createTestRider();
      const driver = await createTestDriver();

      const rideId = await createTestRide(riderId);

      await ridesService.acceptRide(driver.userId, rideId);
      await ridesService.markDriverArrived(driver.userId, rideId);
      await ridesService.startRide(driver.userId, rideId);

      const driverBeforeCompletion =
        await prisma.driverProfile.findUniqueOrThrow({
          where: {
            id: driver.driverId,
          },
          select: {
            walletBalance: true,
          },
        });

      const results = await Promise.allSettled([
        ridesService.completeRide(driver.userId, rideId),
        ridesService.completeRide(driver.userId, rideId),
      ]);

      const successfulResults = results.filter(
        (result) => result.status === 'fulfilled',
      );

      const rejectedResults = results.filter(
        (result) => result.status === 'rejected',
      );

      expect(successfulResults).toHaveLength(2);
      expect(rejectedResults).toHaveLength(0);

      const completedRide = await prisma.ride.findUniqueOrThrow({
        where: {
          id: rideId,
        },
        include: {
          payment: true,
        },
      });

      expect(completedRide.status).toBe(RideStatus.COMPLETED);
      expect(completedRide.payment).not.toBeNull();
      expect(completedRide.payment?.method).toBe(PaymentMethod.CASH);
      expect(completedRide.payment?.status).toBe(PaymentStatus.PENDING);

      expect(completedRide.commissionAmount).not.toBeNull();

      const commissionTransactions =
        await prisma.walletTransaction.findMany({
          where: {
            rideId,
            type: WalletTxType.COMMISSION,
          },
        });

      expect(commissionTransactions).toHaveLength(1);

      const paymentCount = await prisma.payment.count({
        where: {
          rideId,
        },
      });

      expect(paymentCount).toBe(1);

      const driverAfterCompletion =
        await prisma.driverProfile.findUniqueOrThrow({
          where: {
            id: driver.driverId,
          },
          select: {
            walletBalance: true,
          },
        });

      const expectedBalance = driverBeforeCompletion.walletBalance.sub(
        completedRide.commissionAmount!,
      );

      expect(
        driverAfterCompletion.walletBalance.equals(expectedBalance),
      ).toBe(true);

      expect(
        commissionTransactions[0].amount.equals(
          completedRide.commissionAmount!,
        ),
      ).toBe(true);

      expect(
        commissionTransactions[0].balanceAfter.equals(
          driverAfterCompletion.walletBalance,
        ),
      ).toBe(true);
    },
  );
});
