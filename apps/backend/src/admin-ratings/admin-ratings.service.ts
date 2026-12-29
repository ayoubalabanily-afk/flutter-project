import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import {
  UserRole,
  UserStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

interface ListRatingsOptions {
  search?: string;
  stars?: number;
  page?: number;
  limit?: number;
}

@Injectable()
export class AdminRatingsService {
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
      admin.role !== UserRole.ADMIN ||
      admin.status !== UserStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'هذه العملية متاحة للمدير النشط فقط',
      );
    }

    return admin;
  }

  private normalizePagination(
    input: ListRatingsOptions,
  ) {
    const page = Math.max(
      1,
      Math.floor(input.page ?? 1),
    );

    const limit = Math.min(
      100,
      Math.max(1, Math.floor(input.limit ?? 20)),
    );

    return {
      page,
      limit,
      skip: (page - 1) * limit,
    };
  }

  async listRatings(
    adminId: string,
    options: ListRatingsOptions = {},
  ) {
    await this.ensureAdmin(adminId);

    if (
      options.search !== undefined &&
      options.search.length > 120
    ) {
      throw new BadRequestException(
        'عبارة البحث طويلة جداً',
      );
    }

    if (
      options.stars !== undefined &&
      (
        !Number.isInteger(options.stars) ||
        options.stars < 1 ||
        options.stars > 5
      )
    ) {
      throw new BadRequestException(
        'عدد النجوم يجب أن يكون بين 1 و5',
      );
    }

    const pagination = this.normalizePagination(
      options,
    );

    const search = options.search?.trim();

    const where = {
      ...(options.stars !== undefined
        ? {
            stars: options.stars,
          }
        : {}),

      ...(search
        ? {
            OR: [
              {
                rideId: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                comment: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                from: {
                  is: {
                    OR: [
                      {
                        fullName: {
                          contains: search,
                          mode: 'insensitive' as const,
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
              {
                to: {
                  is: {
                    OR: [
                      {
                        fullName: {
                          contains: search,
                          mode: 'insensitive' as const,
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
            ],
          }
        : {}),
    };

    const [
      ratings,
      total,
      aggregate,
    ] = await this.prisma.$transaction([
      this.prisma.rating.findMany({
        where,
        orderBy: {
          createdAt: 'desc',
        },
        skip: pagination.skip,
        take: pagination.limit,
        select: {
          id: true,
          rideId: true,
          stars: true,
          comment: true,
          createdAt: true,
          from: {
            select: {
              id: true,
              fullName: true,
              phone: true,
            },
          },
          to: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              driverProfile: {
                select: {
                  id: true,
                },
              },
            },
          },
          ride: {
            select: {
              id: true,
              status: true,
              vehicleType: true,
              requestedAt: true,
            },
          },
        },
      }),

      this.prisma.rating.count({
        where,
      }),

      this.prisma.rating.aggregate({
        where,
        _avg: {
          stars: true,
        },
        _count: {
          _all: true,
        },
      }),
    ]);

    return {
      items: ratings.map((rating) => ({
        id: rating.id,
        rideId: rating.rideId,
        stars: rating.stars,
        comment: rating.comment,
        createdAt: rating.createdAt.toISOString(),

        from: rating.from,

        to: {
          id: rating.to.id,
          fullName: rating.to.fullName,
          phone: rating.to.phone,
          accountType: rating.to.driverProfile
            ? 'DRIVER'
            : 'USER',
        },

        ride: {
          id: rating.ride.id,
          status: rating.ride.status,
          vehicleType: rating.ride.vehicleType,
          requestedAt: rating.ride.requestedAt.toISOString(),
        },
      })),

      statistics: {
        total: aggregate._count._all,
        averageStars: aggregate._avg.stars ?? 0,
      },

      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        total,
        totalPages: Math.ceil(
          total / pagination.limit,
        ),
      },
    };
  }
}
