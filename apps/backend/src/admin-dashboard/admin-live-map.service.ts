
import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import {
  DriverStatus,
  RideStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

const LOCATION_FRESH_SECONDS = 90;

const ACTIVE_RIDE_STATUSES: RideStatus[] = [
  RideStatus.REQUESTED,
  RideStatus.ACCEPTED,
  RideStatus.DRIVER_ARRIVED,
  RideStatus.IN_PROGRESS,
];

@Injectable()
export class AdminLiveMapService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async ensureActiveAdmin(adminId: string): Promise<void> {
    const admin = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (
      !admin ||
      admin.role !== UserRole.ADMIN ||
      admin.status !== UserStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'هذه البيانات متاحة للمدير النشط فقط.',
      );
    }
  }

  private isValidCoordinates(
    lat: number | null,
    lng: number | null,
  ): boolean {
    return (
      lat !== null &&
      lng !== null &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    );
  }

  async getLiveMap(adminId: string) {
    await this.ensureActiveAdmin(adminId);

    const now = new Date();

    const freshLocationThreshold = new Date(
      now.getTime() -
        LOCATION_FRESH_SECONDS * 1000,
    );

    const [drivers, rides] = await Promise.all([
      this.prisma.driverProfile.findMany({
        where: {
          status: DriverStatus.APPROVED,
          isOnline: true,
        },
        orderBy: {
          lastSeenAt: 'desc',
        },
        select: {
          id: true,
          isOnline: true,
          lastLat: true,
          lastLng: true,
          lastSeenAt: true,
          ratingAvg: true,
          ratingCount: true,
          totalRides: true,
          user: {
            select: {
              id: true,
              fullName: true,
              phone: true,
            },
          },
          vehicles: {
            where: {
              isActive: true,
            },
            take: 1,
            select: {
              id: true,
              make: true,
              model: true,
              year: true,
              color: true,
              plateNumber: true,
              vehicleType: true,
            },
          },
        },
      }),

      this.prisma.ride.findMany({
        where: {
          status: {
            in: ACTIVE_RIDE_STATUSES,
          },
        },
        orderBy: {
          requestedAt: 'asc',
        },
        select: {
          id: true,
          status: true,
          vehicleType: true,

          pickupLat: true,
          pickupLng: true,
          pickupAddress: true,

          dropoffLat: true,
          dropoffLng: true,
          dropoffAddress: true,

          estimatedFare: true,
          requestedAt: true,
          acceptedAt: true,
          arrivedAt: true,
          startedAt: true,

          rider: {
            select: {
              id: true,
              fullName: true,
              phone: true,
            },
          },

          driver: {
            select: {
              id: true,
              lastLat: true,
              lastLng: true,
              lastSeenAt: true,
              user: {
                select: {
                  id: true,
                  fullName: true,
                  phone: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const onlineDrivers = drivers.map((driver) => {
      const locationAvailable = this.isValidCoordinates(
        driver.lastLat,
        driver.lastLng,
      );

      const locationFresh =
        locationAvailable &&
        driver.lastSeenAt !== null &&
        driver.lastSeenAt >= freshLocationThreshold;

      const locationAgeSeconds =
        driver.lastSeenAt !== null
          ? Math.max(
              0,
              Math.floor(
                (now.getTime() -
                  driver.lastSeenAt.getTime()) /
                  1000,
              ),
            )
          : null;

      return {
        id: driver.id,

        user: {
          id: driver.user.id,
          fullName: driver.user.fullName,
          phone: driver.user.phone,
        },

        isOnline: driver.isOnline,

        location: locationAvailable
          ? {
              lat: driver.lastLat,
              lng: driver.lastLng,
            }
          : null,

        locationAvailable,
        locationFresh,
        lastSeenAt:
          driver.lastSeenAt?.toISOString() ?? null,
        locationAgeSeconds,

        ratingAvg: driver.ratingAvg,
        ratingCount: driver.ratingCount,
        totalRides: driver.totalRides,

        vehicle: driver.vehicles[0] ?? null,
      };
    });

    const activeRides = rides.map((ride) => {
      const driverLocationAvailable =
        ride.driver !== null &&
        this.isValidCoordinates(
          ride.driver.lastLat,
          ride.driver.lastLng,
        );

      const driverLocationFresh =
        driverLocationAvailable &&
        ride.driver?.lastSeenAt !== null &&
        ride.driver?.lastSeenAt !== undefined &&
        ride.driver.lastSeenAt >= freshLocationThreshold;

      return {
        id: ride.id,
        status: ride.status,
        vehicleType: ride.vehicleType,

        pickup: {
          lat: ride.pickupLat,
          lng: ride.pickupLng,
          address: ride.pickupAddress,
        },

        dropoff: {
          lat: ride.dropoffLat,
          lng: ride.dropoffLng,
          address: ride.dropoffAddress,
        },

        estimatedFare: ride.estimatedFare.toString(),

        requestedAt: ride.requestedAt.toISOString(),
        acceptedAt:
          ride.acceptedAt?.toISOString() ?? null,
        arrivedAt:
          ride.arrivedAt?.toISOString() ?? null,
        startedAt:
          ride.startedAt?.toISOString() ?? null,

        rider: {
          id: ride.rider.id,
          fullName: ride.rider.fullName,
          phone: ride.rider.phone,
        },

        driver: ride.driver
          ? {
              id: ride.driver.id,
              user: {
                id: ride.driver.user.id,
                fullName: ride.driver.user.fullName,
                phone: ride.driver.user.phone,
              },
              location: driverLocationAvailable
                ? {
                    lat: ride.driver.lastLat,
                    lng: ride.driver.lastLng,
                  }
                : null,
              locationFresh: driverLocationFresh,
              lastSeenAt:
                ride.driver.lastSeenAt?.toISOString() ??
                null,
            }
          : null,
      };
    });

    const waitingRides = activeRides.filter(
      (ride) => ride.status === RideStatus.REQUESTED,
    );

    const ridesInProgress = activeRides.filter(
      (ride) =>
        ride.status === RideStatus.IN_PROGRESS,
    );

    const driversWithFreshLocations =
      onlineDrivers.filter(
        (driver) => driver.locationFresh,
      );

    return {
      generatedAt: now.toISOString(),

      locationFreshnessSeconds:
        LOCATION_FRESH_SECONDS,

      summary: {
        onlineDrivers: onlineDrivers.length,

        driversWithFreshLocations:
          driversWithFreshLocations.length,

        driversWithoutFreshLocations:
          onlineDrivers.length -
          driversWithFreshLocations.length,

        activeRides: activeRides.length,

        waitingRides: waitingRides.length,

        ridesInProgress: ridesInProgress.length,
      },

      drivers: onlineDrivers,

      rides: activeRides,

      waitingRides,
    };
  }
}
