import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PaymentStatus,
  Prisma,
  RideStatus,
  VehicleType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

interface ListAdminRidesOptions {
  search?: string;
  status?: RideStatus;
  cancelledOnly?: boolean;
  paymentStatus?: PaymentStatus;
  vehicleType?: VehicleType;
  dateFrom?: Date;
  dateTo?: Date;
  page?: number;
  limit?: number;
}

@Injectable()
export class AdminRidesService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async ensureAdmin(adminId: string) {
    const admin = await this.prisma.user.findUnique({
      where: {
        id: adminId,
      },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (
      !admin ||
      admin.role !== 'ADMIN' ||
      admin.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'هذه العملية متاحة للإدارة فقط',
      );
    }

    return admin;
  }

  async listRides(
    adminId: string,
    options: ListAdminRidesOptions,
  ) {
    await this.ensureAdmin(adminId);

    const page = Math.max(
      1,
      Math.floor(options.page ?? 1),
    );

    const limit = Math.min(
      100,
      Math.max(1, Math.floor(options.limit ?? 20)),
    );

    const search = options.search?.trim();

    const where: Prisma.RideWhereInput = {
      ...(options.cancelledOnly
        ? {
            status: {
              in: [
                RideStatus.CANCELLED_BY_RIDER,
                RideStatus.CANCELLED_BY_DRIVER,
              ],
            },
          }
        : options.status
          ? {
              status: options.status,
            }
          : {}),

      ...(options.vehicleType
        ? {
            vehicleType: options.vehicleType,
          }
        : {}),

      ...(options.paymentStatus
        ? {
            payment: {
              is: {
                status: options.paymentStatus,
              },
            },
          }
        : {}),

      ...(options.dateFrom || options.dateTo
        ? {
            requestedAt: {
              ...(options.dateFrom
                ? {
                    gte: options.dateFrom,
                  }
                : {}),
              ...(options.dateTo
                ? {
                    lte: options.dateTo,
                  }
                : {}),
            },
          }
        : {}),

      ...(search
        ? {
            OR: [
              {
                id: {
                  contains: search,
                  mode: 'insensitive',
                },
              },
              {
                rider: {
                  OR: [
                    {
                      fullName: {
                        contains: search,
                        mode: 'insensitive',
                      },
                    },
                    {
                      phone: {
                        contains: search,
                      },
                    },
                  ],
                },
              },
              {
                driver: {
                  is: {
                    user: {
                      OR: [
                        {
                          fullName: {
                            contains: search,
                            mode: 'insensitive',
                          },
                        },
                        {
                          phone: {
                            contains: search,
                          },
                        },
                      ],
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [rides, total] = await this.prisma.$transaction([
      this.prisma.ride.findMany({
        where,
        orderBy: {
          requestedAt: 'desc',
        },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          status: true,
          vehicleType: true,
          pickupAddress: true,
          dropoffAddress: true,
          estimatedDistanceKm: true,
          estimatedDurationMin: true,
          estimatedFare: true,
          finalFare: true,
          paymentMethod: true,
          requestedAt: true,
          acceptedAt: true,
          startedAt: true,
          completedAt: true,
          cancelledAt: true,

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
              user: {
                select: {
                  id: true,
                  fullName: true,
                  phone: true,
                },
              },
            },
          },

          payment: {
            select: {
              id: true,
              amount: true,
              method: true,
              status: true,
              paidAt: true,
            },
          },
        },
      }),

      this.prisma.ride.count({
        where,
      }),
    ]);

    return {
      items: rides,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getRideDetails(
    adminId: string,
    rideId: string,
  ) {
    await this.ensureAdmin(adminId);

    const ride = await this.prisma.ride.findUnique({
      where: {
        id: rideId,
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

        estimatedDistanceKm: true,
        estimatedDurationMin: true,
        estimatedFare: true,

        appliedPricePerKm: true,
        appliedMinimumFare: true,
        appliedCommissionPercent: true,

        actualDistanceKm: true,
        actualDurationMin: true,
        finalFare: true,
        commissionAmount: true,
        driverEarning: true,

        paymentMethod: true,
        cancelReason: true,

        requestedAt: true,
        acceptedAt: true,
        arrivedAt: true,
        startedAt: true,
        completedAt: true,
        cancelledAt: true,

        rider: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            status: true,
          },
        },

        driver: {
          select: {
            id: true,
            status: true,
            user: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                status: true,
              },
            },
            vehicles: {
              where: {
                isActive: true,
              },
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
        },

        payment: {
          select: {
            id: true,
            amount: true,
            method: true,
            status: true,
            paidAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (!ride) {
      throw new NotFoundException(
        'الرحلة غير موجودة',
      );
    }

    return ride;
  }
}
