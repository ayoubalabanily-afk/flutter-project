import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import {
  CompanyAccountTransactionType,
  DriverStatus,
  PaymentStatus,
  RideStatus,
  UserRole,
  UserStatus,
  VehicleType,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

interface AdminReportsInput {
  dateFrom?: Date;
  dateTo?: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REPORT_DAYS = 366;

@Injectable()
export class AdminReportsService {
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
        'هذه التقارير متاحة للمدير النشط فقط',
      );
    }
  }

  private normalizeDateRange(
    input: AdminReportsInput,
  ) {
    const dateTo = input.dateTo
      ? new Date(input.dateTo)
      : new Date();

    const dateFrom = input.dateFrom
      ? new Date(input.dateFrom)
      : new Date(
          dateTo.getTime() - 29 * DAY_MS,
        );

    if (
      Number.isNaN(dateFrom.getTime()) ||
      Number.isNaN(dateTo.getTime())
    ) {
      throw new Error(
        'نطاق تاريخ التقارير غير صالح',
      );
    }

    if (dateFrom > dateTo) {
      throw new Error(
        'تاريخ البداية يجب ألا يكون بعد تاريخ النهاية',
      );
    }

    const difference =
      Math.ceil(
        (dateTo.getTime() - dateFrom.getTime()) /
          DAY_MS,
      ) + 1;

    if (difference > MAX_REPORT_DAYS) {
      throw new Error(
        'الفترة القصوى للتقرير هي 366 يوماً',
      );
    }

    return {
      dateFrom,
      dateTo,
    };
  }

  private formatDecimal(
    value: { toString(): string } | null | undefined,
  ): string {
    return value?.toString() ?? '0';
  }

  private getDateLabel(date: Date): string {
    return new Intl.DateTimeFormat('ar-LY', {
      timeZone: 'Africa/Tripoli',
      day: '2-digit',
      month: '2-digit',
    }).format(date);
  }

  private getDayRange(
    dateFrom: Date,
    dateTo: Date,
  ) {
    const days: Date[] = [];

    const current = new Date(dateFrom);
    current.setUTCHours(0, 0, 0, 0);

    const end = new Date(dateTo);
    end.setUTCHours(0, 0, 0, 0);

    while (
      current.getTime() <= end.getTime() &&
      days.length < MAX_REPORT_DAYS
    ) {
      days.push(new Date(current));
      current.setUTCDate(
        current.getUTCDate() + 1,
      );
    }

    return days;
  }

  async getOverview(
    adminId: string,
    input: AdminReportsInput = {},
  ) {
    await this.ensureActiveAdmin(adminId);

    const {
      dateFrom,
      dateTo,
    } = this.normalizeDateRange(input);

    const rideDateFilter = {
      requestedAt: {
        gte: dateFrom,
        lte: dateTo,
      },
    };

    const paymentDateFilter = {
      paidAt: {
        gte: dateFrom,
        lte: dateTo,
      },
    };

    const accountDateFilter = {
      createdAt: {
        gte: dateFrom,
        lte: dateTo,
      },
    };

    const [
      totalRides,
      completedRides,
      cancelledByRider,
      cancelledByDriver,
      ridesWithoutDrivers,
      activeRides,
      completedFareAggregate,
      paidPayments,
      pendingPayments,
      failedPayments,
      categoryGroups,
      totalRiders,
      newRiders,
      totalDrivers,
      newDrivers,
      approvedDrivers,
      activeDrivers,
      topDriverGroups,
      topRiderGroups,
      ratingsAggregate,
      commissionCollections,
      expenses,
      adjustmentCredits,
      adjustmentDebits,
      pendingCommissions,
    ] = await Promise.all([
      this.prisma.ride.count({
        where: rideDateFilter,
      }),

      this.prisma.ride.count({
        where: {
          ...rideDateFilter,
          status: RideStatus.COMPLETED,
        },
      }),

      this.prisma.ride.count({
        where: {
          ...rideDateFilter,
          status: RideStatus.CANCELLED_BY_RIDER,
        },
      }),

      this.prisma.ride.count({
        where: {
          ...rideDateFilter,
          status: RideStatus.CANCELLED_BY_DRIVER,
        },
      }),

      this.prisma.ride.count({
        where: {
          ...rideDateFilter,
          status: RideStatus.NO_DRIVERS_FOUND,
        },
      }),

      this.prisma.ride.count({
        where: {
          ...rideDateFilter,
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

      this.prisma.ride.aggregate({
        where: {
          ...rideDateFilter,
          status: RideStatus.COMPLETED,
        },
        _sum: {
          finalFare: true,
        },
        _count: {
          _all: true,
        },
      }),

      this.prisma.payment.aggregate({
        where: {
          status: PaymentStatus.PAID,
          ...paymentDateFilter,
        },
        _sum: {
          amount: true,
        },
        _count: {
          _all: true,
        },
      }),

      this.prisma.payment.count({
        where: {
          status: PaymentStatus.PENDING,
          createdAt: {
            gte: dateFrom,
            lte: dateTo,
          },
        },
      }),

      this.prisma.payment.count({
        where: {
          status: PaymentStatus.FAILED,
          createdAt: {
            gte: dateFrom,
            lte: dateTo,
          },
        },
      }),

      this.prisma.ride.groupBy({
        by: ['vehicleType'],
        where: rideDateFilter,
        _count: {
          _all: true,
        },
        _sum: {
          finalFare: true,
        },
      }),

      this.prisma.user.count({
        where: {
          role: UserRole.USER,
        },
      }),

      this.prisma.user.count({
        where: {
          role: UserRole.USER,
          createdAt: {
            gte: dateFrom,
            lte: dateTo,
          },
        },
      }),

      this.prisma.driverProfile.count(),

      this.prisma.driverProfile.count({
        where: {
          createdAt: {
            gte: dateFrom,
            lte: dateTo,
          },
        },
      }),

      this.prisma.driverProfile.count({
        where: {
          status: DriverStatus.APPROVED,
        },
      }),

      this.prisma.driverProfile.count({
        where: {
          status: DriverStatus.APPROVED,
          isOnline: true,
        },
      }),

      this.prisma.ride.groupBy({
        by: ['driverId'],
        where: {
          ...rideDateFilter,
          status: RideStatus.COMPLETED,
          driverId: {
            not: null,
          },
        },
        _count: {
          _all: true,
        },
        orderBy: {
          _count: {
            driverId: 'desc',
          },
        },
        take: 10,
      }),

      this.prisma.ride.groupBy({
        by: ['riderId'],
        where: {
          ...rideDateFilter,
          status: RideStatus.COMPLETED,
        },
        _count: {
          _all: true,
        },
        orderBy: {
          _count: {
            riderId: 'desc',
          },
        },
        take: 10,
      }),

      this.prisma.rating.aggregate({
        where: {
          createdAt: {
            gte: dateFrom,
            lte: dateTo,
          },
        },
        _avg: {
          stars: true,
        },
        _count: {
          _all: true,
        },
      }),

      this.prisma.companyAccountTransaction.aggregate({
        where: {
          type:
            CompanyAccountTransactionType.COMMISSION_COLLECTION,
          ...accountDateFilter,
        },
        _sum: {
          amount: true,
        },
        _count: {
          _all: true,
        },
      }),

      this.prisma.companyAccountTransaction.aggregate({
        where: {
          type:
            CompanyAccountTransactionType.EXPENSE,
          ...accountDateFilter,
        },
        _sum: {
          amount: true,
        },
        _count: {
          _all: true,
        },
      }),

      this.prisma.companyAccountTransaction.aggregate({
        where: {
          type:
            CompanyAccountTransactionType.ADJUSTMENT_CREDIT,
          ...accountDateFilter,
        },
        _sum: {
          amount: true,
        },
      }),

      this.prisma.companyAccountTransaction.aggregate({
        where: {
          type:
            CompanyAccountTransactionType.ADJUSTMENT_DEBIT,
          ...accountDateFilter,
        },
        _sum: {
          amount: true,
        },
      }),

      this.prisma.commissionLedger.aggregate({
        where: {
          type: 'COMMISSION_CHARGED',
          amount: {
            gt: 0,
          },
          createdAt: {
            gte: dateFrom,
            lte: dateTo,
          },
          companyAccountTransactions: {
            none: {},
          },
        },
        _sum: {
          amount: true,
        },
        _count: {
          _all: true,
        },
      }),
    ]);

    const driverIds = topDriverGroups
      .map((item) => item.driverId)
      .filter(
        (id): id is string => id !== null,
      );

    const riderIds = topRiderGroups.map(
      (item) => item.riderId,
    );

    const [
      driverProfiles,
      riderUsers,
    ] = await Promise.all([
      this.prisma.driverProfile.findMany({
        where: {
          id: {
            in: driverIds,
          },
        },
        select: {
          id: true,
          ratingAvg: true,
          ratingCount: true,
          user: {
            select: {
              fullName: true,
              phone: true,
            },
          },
        },
      }),

      this.prisma.user.findMany({
        where: {
          id: {
            in: riderIds,
          },
        },
        select: {
          id: true,
          fullName: true,
          phone: true,
        },
      }),
    ]);

    const driverMap = new Map(
      driverProfiles.map((driver) => [
        driver.id,
        driver,
      ]),
    );

    const riderMap = new Map(
      riderUsers.map((rider) => [
        rider.id,
        rider,
      ]),
    );

    const days = this.getDayRange(
      dateFrom,
      dateTo,
    );

    const dailyRideCounts =
      await Promise.all(
        days.map((day) => {
          const nextDay = new Date(
            day.getTime() + DAY_MS,
          );

          return this.prisma.ride.count({
            where: {
              requestedAt: {
                gte: day,
                lt: nextDay,
              },
            },
          });
        }),
      );

    const completedFare =
      completedFareAggregate._sum.finalFare;

    const completedFareTotal = Number(
      this.formatDecimal(completedFare),
    );

    const completedFareCount =
      completedFareAggregate._count._all;

    const averageFare =
      completedFareCount > 0
        ? completedFareTotal / completedFareCount
        : 0;

    const cancelledRides =
      cancelledByRider + cancelledByDriver;

    const cancellationRate =
      totalRides > 0
        ? (cancelledRides / totalRides) * 100
        : 0;

    const completionRate =
      totalRides > 0
        ? (completedRides / totalRides) * 100
        : 0;

    const categories = Object.values(
      VehicleType,
    ).map((vehicleType) => {
      const group = categoryGroups.find(
        (item) =>
          item.vehicleType === vehicleType,
      );

      return {
        vehicleType,
        rideCount: group?._count._all ?? 0,
        completedFare:
          this.formatDecimal(
            group?._sum.finalFare,
          ),
      };
    });

    const topDrivers = topDriverGroups.map(
      (group) => {
        const driver = group.driverId
          ? driverMap.get(group.driverId)
          : undefined;

        return {
          id: group.driverId,
          fullName:
            driver?.user.fullName ?? 'غير معروف',
          phone: driver?.user.phone ?? null,
          completedRides: group._count._all,
          ratingAverage:
            driver?.ratingAvg ?? 0,
          ratingCount:
            driver?.ratingCount ?? 0,
        };
      },
    );

    const topRiders = topRiderGroups.map(
      (group) => {
        const rider = riderMap.get(
          group.riderId,
        );

        return {
          id: group.riderId,
          fullName:
            rider?.fullName ?? 'غير معروف',
          phone: rider?.phone ?? null,
          completedRides: group._count._all,
        };
      },
    );

    const collectedCommissions =
      Number(
        this.formatDecimal(
          commissionCollections._sum.amount,
        ),
      );

    const totalExpenses =
      Number(
        this.formatDecimal(
          expenses._sum.amount,
        ),
      );

    return {
      generatedAt: new Date().toISOString(),

      period: {
        dateFrom: dateFrom.toISOString(),
        dateTo: dateTo.toISOString(),
        days: days.length,
      },

      rides: {
        total: totalRides,
        completed: completedRides,
        cancelled: cancelledRides,
        cancelledByRider,
        cancelledByDriver,
        withoutDrivers: ridesWithoutDrivers,
        active: activeRides,
        completionRate:
          Number(completionRate.toFixed(2)),
        cancellationRate:
          Number(cancellationRate.toFixed(2)),
        averageFare:
          Number(averageFare.toFixed(2)),
        completedFareTotal:
          this.formatDecimal(completedFare),
      },

      dailyRides: days.map(
        (day, index) => ({
          date: day.toISOString(),
          label: this.getDateLabel(day),
          count: dailyRideCounts[index],
        }),
      ),

      categories,

      payments: {
        paidCount:
          paidPayments._count._all,
        paidAmount:
          this.formatDecimal(
            paidPayments._sum.amount,
          ),
        pendingCount: pendingPayments,
        failedCount: failedPayments,
      },

      riders: {
        total: totalRiders,
        newDuringPeriod: newRiders,
        topRiders,
      },

      drivers: {
        total: totalDrivers,
        approved: approvedDrivers,
        online: activeDrivers,
        newDuringPeriod: newDrivers,
        topDrivers,
      },

      ratings: {
        count: ratingsAggregate._count._all,
        average:
          Number(
            (
              ratingsAggregate._avg.stars ?? 0
            ).toFixed(2),
          ),
      },

      finance: {
        commissionCollections: {
          amount:
            this.formatDecimal(
              commissionCollections._sum.amount,
            ),
          count:
            commissionCollections._count._all,
        },

        expenses: {
          amount:
            this.formatDecimal(
              expenses._sum.amount,
            ),
          count:
            expenses._count._all,
        },

        adjustmentCredits:
          this.formatDecimal(
            adjustmentCredits._sum.amount,
          ),

        adjustmentDebits:
          this.formatDecimal(
            adjustmentDebits._sum.amount,
          ),

        pendingCommissions: {
          amount:
            this.formatDecimal(
              pendingCommissions._sum.amount,
            ),
          count:
            pendingCommissions._count._all,
        },

        netRecordedMovement:
          Number(
            (
              collectedCommissions -
              totalExpenses +
              Number(
                this.formatDecimal(
                  adjustmentCredits._sum.amount,
                ),
              ) -
              Number(
                this.formatDecimal(
                  adjustmentDebits._sum.amount,
                ),
              )
            ).toFixed(2),
          ),
      },
    };
  }
}
