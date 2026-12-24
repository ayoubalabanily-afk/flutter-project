import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

interface ListUsersOptions {
  search?: string;
  status?: UserStatus;
  page?: number;
  limit?: number;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async ensureAdmin(adminId: string) {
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
      admin.role !== 'ADMIN' ||
      admin.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'هذه العملية متاحة للإدارة فقط',
      );
    }

    return admin;
  }

  async listUsers(
    adminId: string,
    options: ListUsersOptions,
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

    const where = {
      role: 'USER' as const,
      ...(options.status
        ? { status: options.status }
        : {}),
      ...(search
        ? {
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
          }
        : {}),
    };

    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: {
          createdAt: 'desc',
        },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          phone: true,
          fullName: true,
          status: true,
          language: true,
          createdAt: true,
          driverProfile: {
            select: {
              status: true,
              isOnline: true,
              ratingAvg: true,
              totalRides: true,
            },
          },
          _count: {
            select: {
              ridesAsRider: true,
            },
          },
        },
      }),

      this.prisma.user.count({ where }),
    ]);

    return {
      items: users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getUserDetails(
    adminId: string,
    userId: string,
  ) {
    await this.ensureAdmin(adminId);

    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        role: 'USER',
      },
      select: {
        id: true,
        phone: true,
        fullName: true,
        email: true,
        avatarUrl: true,
        status: true,
        language: true,
        createdAt: true,
        updatedAt: true,
        driverProfile: {
          select: {
            id: true,
            status: true,
            isOnline: true,
            walletBalance: true,
            outstandingCommission: true,
            reservedCommission: true,
            ratingAvg: true,
            ratingCount: true,
            totalRides: true,
            approvedAt: true,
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
        _count: {
          select: {
            ridesAsRider: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException(
        'المستخدم غير موجود',
      );
    }

    return user;
  }

  async updateUserStatus(
    adminId: string,
    userId: string,
    status: UserStatus,
  ) {
    await this.ensureAdmin(adminId);

    if (
      status !== UserStatus.ACTIVE &&
      status !== UserStatus.SUSPENDED
    ) {
      throw new ForbiddenException(
        'حالة الحساب المطلوبة غير مسموح بها',
      );
    }

    const target = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!target) {
      throw new NotFoundException(
        'المستخدم غير موجود',
      );
    }

    if (target.role !== 'USER') {
      throw new ForbiddenException(
        'لا يمكن تعديل حسابات الإدارة من هذا القسم',
      );
    }

    if (target.status === UserStatus.DELETED) {
      throw new ForbiddenException(
        'لا يمكن إعادة تفعيل حساب محذوف',
      );
    }

    if (target.status === status) {
      return {
        success: true,
        message: 'الحساب بالفعل بالحالة المطلوبة',
        user: target,
      };
    }

    return this.prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: {
          id: userId,
        },
        data: {
          status,
        },
        select: {
          id: true,
          phone: true,
          fullName: true,
          role: true,
          status: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action:
            status === UserStatus.SUSPENDED
              ? 'USER_SUSPENDED'
              : 'USER_REACTIVATED',
          entityType: 'USER',
          entityId: userId,
          meta: {
            previousStatus: target.status,
            newStatus: status,
          },
        },
      });

      return {
        success: true,
        message:
          status === UserStatus.SUSPENDED
            ? 'تم إيقاف الحساب'
            : 'تمت إعادة تفعيل الحساب',
        user: updatedUser,
      };
    });
  }
}
