import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import {
  UserRole,
  UserStatus,
  VehicleType,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

interface ListVehiclesOptions {
  search?: string;
  vehicleType?: VehicleType;
  isActive?: boolean;
  page?: number;
  limit?: number;
}

@Injectable()
export class AdminVehiclesService {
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
    input: ListVehiclesOptions,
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

  async listVehicles(
    adminId: string,
    options: ListVehiclesOptions = {},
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
      options.vehicleType !== undefined &&
      !Object.values(VehicleType).includes(
        options.vehicleType,
      )
    ) {
      throw new BadRequestException(
        'فئة المركبة غير صالحة',
      );
    }

    if (
      options.isActive !== undefined &&
      typeof options.isActive !== 'boolean'
    ) {
      throw new BadRequestException(
        'حالة المركبة غير صالحة',
      );
    }

    const pagination = this.normalizePagination(
      options,
    );

    const search = options.search?.trim();

    const where = {
      ...(options.vehicleType !== undefined
        ? {
            vehicleType: options.vehicleType,
          }
        : {}),

      ...(options.isActive !== undefined
        ? {
            isActive: options.isActive,
          }
        : {}),

      ...(search
        ? {
            OR: [
              {
                make: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                model: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                color: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                plateNumber: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                driver: {
                  is: {
                    user: {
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
                },
              },
            ],
          }
        : {}),
    };

    const [vehicles, total] =
      await this.prisma.$transaction([
        this.prisma.vehicle.findMany({
          where,
          orderBy: {
            createdAt: 'desc',
          },
          skip: pagination.skip,
          take: pagination.limit,
          select: {
            id: true,
            driverId: true,
            make: true,
            model: true,
            year: true,
            color: true,
            plateNumber: true,
            vehicleType: true,
            isActive: true,
            createdAt: true,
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
              },
            },
          },
        }),

        this.prisma.vehicle.count({
          where,
        }),
      ]);

    return {
      items: vehicles.map((vehicle) => ({
        ...vehicle,
        createdAt: vehicle.createdAt.toISOString(),
      })),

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
