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

const LIBYA_OFFSET_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AdminDashboardService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async ensureActiveAdmin(adminId: string) {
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
        'هذه البيانات متاحة للمدير النشط فقط',
      );
    }
  }

  private getTripoliDay(offset: number) {
    const now = new Date(Date.now() + LIBYA_OFFSET_MS);

    const timestamp =
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() + offset,
      ) - LIBYA_OFFSET_MS;

    const start = new Date(timestamp);

    return {
      start,
      end: new Date(timestamp + DAY_MS),
      date: new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Tripoli',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(start),
      label: new Intl.DateTimeFormat('ar-LY', {
        timeZone: 'Africa/Tripoli',
        weekday: 'short',
      }).format(start),
    };
  }

  async getOverview(adminId: string) {
    await this.ensureActiveAdmin(adminId);

    const days = Array.from(
      { length: 7 },
      (_, index) => this.getTripoliDay(index - 6),
    );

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
      waitingForDriver,
      completedRides,
      cancelledByRider,
      cancelledByDriver,
      ridesWithoutDrivers,
      paidPayments,
      pendingPayments,
      failedPayments,
      financialTotals,
      recentRides,
      weeklyRideCounts,
    ] = await Promise.all([
      this.prisma.user.count({
        where: { role: UserRole.USER },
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
        where: { status: DriverStatus.APPROVED },
      }),

      this.prisma.driverProfile.count({
        where: { status: DriverStatus.PENDING },
      }),

      this.prisma.driverProfile.count({
        where: { status: DriverStatus.REJECTED },
      }),

      this.prisma.driverProfile.count({
        where: { status: DriverStatus.SUSPENDED },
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
        where: { status: RideStatus.REQUESTED },
      }),

      this.prisma.ride.count({
        where: { status: RideStatus.COMPLETED },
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
        where: { status: PaymentStatus.PAID },
        _count: { _all: true },
        _sum: { amount: true },
      }),

      this.prisma.payment.count({
        where: { status: PaymentStatus.PENDING },
      }),

      this.prisma.payment.count({
        where: { status: PaymentStatus.FAILED },
      }),

      this.prisma.driverProfile.aggregate({
        _sum: {
          walletBalance: true,
          outstandingCommission: true,
          reservedCommission: true,
        },
      }),

      this.prisma.ride.findMany({
        orderBy: { requestedAt: 'desc' },
        take: 5,
        select: {
          id: true,
          status: true,
          estimatedFare: true,
          finalFare: true,
          requestedAt: true,
          rider: {
            select: {
              fullName: true,
              phone: true,
            },
          },
          driver: {
            select: {
              user: {
                select: {
                  fullName: true,
                  phone: true,
                },
              },
            },
          },
        },
      }),

      Promise.all(
        days.map((day) =>
          this.prisma.ride.count({
            where: {
              requestedAt: {
                gte: day.start,
                lt: day.end,
              },
            },
          }),
        ),
      ),
    ]);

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
        waitingForDriver,
        completed: completedRides,
        cancelled:
          cancelledByRider + cancelledByDriver,
        cancelledByRider,
        cancelledByDriver,
        withoutDrivers: ridesWithoutDrivers,
      },

      recentRides: recentRides.map((ride) => ({
        id: ride.id,
        status: ride.status,
        rider: {
          fullName: ride.rider.fullName,
          phone: ride.rider.phone,
        },
        driver: ride.driver
          ? {
              fullName: ride.driver.user.fullName,
              phone: ride.driver.user.phone,
            }
          : null,
        fare: (
          ride.finalFare ?? ride.estimatedFare
        ).toString(),
        requestedAt: ride.requestedAt.toISOString(),
      })),

      attention: {
        pendingDriverApplications: pendingApplications,
        pendingVehicleChanges,
        ridesWithoutDrivers,
      },

      weeklyRides: days.map((day, index) => ({
        date: day.date,
        label: day.label,
        count: weeklyRideCounts[index],
      })),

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
