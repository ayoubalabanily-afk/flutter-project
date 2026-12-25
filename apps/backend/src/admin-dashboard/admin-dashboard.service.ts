import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import {
  DriverApplicationStatus,
  DriverStatus,
  PaymentStatus,
  RideStatus,
  UserRole,
  UserStatus,
  VehicleChangeRequestStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminDashboardService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async ensureActiveAdmin(adminId: string) {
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
        'هذه البيانات متاحة للمدير النشط فقط',
      );
    }

    return admin;
  }

  async getOverview(adminId: string) {
    await this.ensureActiveAdmin(adminId);

    const [
      totalUsers,
      activeUsers,
      suspendedUsers,

      totalDrivers,
      approvedDrivers,
      pendingDrivers,
      rejectedDrivers,
      suspendedDrivers,
      onlineDrivers,

      pendingApplications,
      pendingVehicleChanges,

      totalRides,
      activeRides,
      completedRides,
      cancelledByRider,
      cancelledByDriver,
      ridesWithoutDrivers,

      paidPayments,
      pendingPayments,
      failedPayments,

      financialTotals,
    ] = await Promise.all([
      this.prisma.user.count({
        where: {
          role: UserRole.USER,
        },
      }),

      this.prisma.user.count({
        where: {
          role: UserRole.USER,
          status: UserStatus.ACTIVE,
        },
      }),

      this.prisma.user.count({
        where: {
          role: UserRole.USER,
          status: UserStatus.SUSPENDED,
        },
      }),

      this.prisma.driverProfile.count(),

      this.prisma.driverProfile.count({
        where: {
          status: DriverStatus.APPROVED,
        },
      }),

      this.prisma.driverProfile.count({
        where: {
          status: DriverStatus.PENDING,
        },
      }),

      this.prisma.driverProfile.count({
        where: {
          status: DriverStatus.REJECTED,
        },
      }),

      this.prisma.driverProfile.count({
        where: {
          status: DriverStatus.SUSPENDED,
        },
      }),

      this.prisma.driverProfile.count({
        where: {
          status: DriverStatus.APPROVED,
          isOnline: true,
        },
      }),

      this.prisma.driverApplicationHistory.count({
        where: {
          status: DriverApplicationStatus.PENDING,
        },
      }),

      this.prisma.vehicleChangeRequest.count({
        where: {
          status: VehicleChangeRequestStatus.PENDING,
        },
      }),

      this.prisma.ride.count(),

      this.prisma.ride.count({
        where: {
          status: {
            in: [
              RideStatus.REQUESTED,
              RideStatus.ACCEPTED,
              RideStatus.DRIVER_ARRIVED,
              RideStatus.IN_PROGRESS,
            ],
          },
        },
      }),

      this.prisma.ride.count({
        where: {
          status: RideStatus.COMPLETED,
        },
      }),

      this.prisma.ride.count({
        where: {
          status: RideStatus.CANCELLED_BY_RIDER,
        },
      }),

      this.prisma.ride.count({
        where: {
          status: RideStatus.CANCELLED_BY_DRIVER,
        },
      }),

      this.prisma.ride.count({
        where: {
          status: RideStatus.NO_DRIVERS_FOUND,
        },
      }),

      this.prisma.payment.aggregate({
        where: {
          status: PaymentStatus.PAID,
        },
        _count: {
          _all: true,
        },
        _sum: {
          amount: true,
        },
      }),

      this.prisma.payment.count({
        where: {
          status: PaymentStatus.PENDING,
        },
      }),

      this.prisma.payment.count({
        where: {
          status: PaymentStatus.FAILED,
        },
      }),

      this.prisma.driverProfile.aggregate({
        _sum: {
          walletBalance: true,
          outstandingCommission: true,
          reservedCommission: true,
        },
      }),
    ]);

    const cancelledRides =
      cancelledByRider + cancelledByDriver;

    return {
      generatedAt: new Date().toISOString(),

      users: {
        total: totalUsers,
        active: activeUsers,
        suspended: suspendedUsers,
      },

      drivers: {
        total: totalDrivers,
        approved: approvedDrivers,
        pending: pendingDrivers,
        rejected: rejectedDrivers,
        suspended: suspendedDrivers,
        online: onlineDrivers,
        pendingApplications,
        pendingVehicleChanges,
      },

      rides: {
        total: totalRides,
        active: activeRides,
        completed: completedRides,
        cancelled: cancelledRides,
        cancelledByRider,
        cancelledByDriver,
        withoutDrivers: ridesWithoutDrivers,
      },

      payments: {
        paidCount: paidPayments._count._all,
        paidAmount:
          paidPayments._sum.amount?.toString() ?? '0',
        pendingCount: pendingPayments,
        failedCount: failedPayments,
      },

      finance: {
        driverWalletBalances:
          financialTotals._sum.walletBalance?.toString() ?? '0',

        outstandingCommissions:
          financialTotals._sum.outstandingCommission?.toString() ?? '0',

        reservedCommissions:
          financialTotals._sum.reservedCommission?.toString() ?? '0',
      },
    };
  }
}
