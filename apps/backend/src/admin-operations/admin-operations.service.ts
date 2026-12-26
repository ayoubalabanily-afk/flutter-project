import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';

import {
  CommissionLedgerType,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  RideStatus,
  UserRole,
  UserStatus,
  WalletTxType,
} from '@prisma/client';

import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

interface PaginationInput {
  page?: number;
  limit?: number;
}

interface DateRangeInput extends PaginationInput {
  dateFrom?: Date;
  dateTo?: Date;
  search?: string;
}

interface CashPaymentsInput extends DateRangeInput {
  status?: PaymentStatus;
}

interface WalletTransactionsInput extends DateRangeInput {
  driverId?: string;
  type?: WalletTxType;
}

interface AuditLogsInput extends DateRangeInput {
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
}

interface TopUpInput {
  amount: string | number;
  note: string;
  reference?: string;
  idempotencyKey: string;
}

@Injectable()
export class AdminOperationsService {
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
    input: PaginationInput = {},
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

  private validateDateRange(
    dateFrom?: Date,
    dateTo?: Date,
  ) {
    if (
      dateFrom &&
      Number.isNaN(dateFrom.getTime())
    ) {
      throw new BadRequestException(
        'تاريخ البداية غير صالح',
      );
    }

    if (
      dateTo &&
      Number.isNaN(dateTo.getTime())
    ) {
      throw new BadRequestException(
        'تاريخ النهاية غير صالح',
      );
    }

    if (
      dateFrom &&
      dateTo &&
      dateFrom > dateTo
    ) {
      throw new BadRequestException(
        'تاريخ البداية يجب ألا يكون بعد تاريخ النهاية',
      );
    }
  }

  private validateId(
    value: string,
    fieldName: string,
  ) {
    if (
      typeof value !== 'string' ||
      value.trim().length === 0 ||
      value.length > 128
    ) {
      throw new BadRequestException(
        `${fieldName} غير صالح`,
      );
    }

    return value.trim();
  }

  private validateSearch(
    value?: string,
  ) {
    if (
      value !== undefined &&
      (
        typeof value !== 'string' ||
        value.length > 120
      )
    ) {
      throw new BadRequestException(
        'عبارة البحث غير صالحة',
      );
    }

    return value?.trim();
  }

  private validateDateInput(
    input: DateRangeInput,
  ) {
    this.validateDateRange(
      input.dateFrom,
      input.dateTo,
    );

    this.validateSearch(input.search);
  }

  private decimalToString(
    value: Prisma.Decimal | null | undefined,
  ) {
    return value?.toString() ?? '0';
  }

  async getOverview(adminId: string) {
    await this.ensureAdmin(adminId);

    const settings =
      await this.prisma.platformFinancialSettings.findUnique({
        where: { id: 'global' },
        select: {
          driverCreditLimit: true,
        },
      });

    const creditLimit =
      settings?.driverCreditLimit ?? null;

    const [
      paidPayments,
      pendingPayments,
      failedPayments,
      completedCashPayments,
      walletTotals,
      chargedCommissions,
      totalDrivers,
      driversBelowCreditLimit,
      recentTransactions,
    ] = await Promise.all([
      this.prisma.payment.aggregate({
        where: {
          method: PaymentMethod.CASH,
          status: PaymentStatus.PAID,
        },
        _count: { _all: true },
        _sum: { amount: true },
      }),

      this.prisma.payment.count({
        where: {
          method: PaymentMethod.CASH,
          status: PaymentStatus.PENDING,
        },
      }),

      this.prisma.payment.count({
        where: {
          method: PaymentMethod.CASH,
          status: PaymentStatus.FAILED,
        },
      }),

      this.prisma.payment.aggregate({
        where: {
          method: PaymentMethod.CASH,
          status: PaymentStatus.PAID,
          ride: {
            status: RideStatus.COMPLETED,
          },
        },
        _count: { _all: true },
        _sum: { amount: true },
      }),

      this.prisma.driverProfile.aggregate({
        _sum: {
          walletBalance: true,
        },
      }),

      this.prisma.commissionLedger.aggregate({
        where: {
          type: CommissionLedgerType.COMMISSION_CHARGED,
        },
        _sum: {
          amount: true,
        },
      }),

      this.prisma.driverProfile.count(),

      creditLimit === null
        ? Promise.resolve(0)
        : this.prisma.driverProfile.count({
            where: {
              walletBalance: {
                lt: creditLimit,
              },
            },
          }),

      this.prisma.walletTransaction.findMany({
        orderBy: {
          createdAt: 'desc',
        },
        take: 5,
        select: {
          id: true,
          type: true,
          amount: true,
          balanceAfter: true,
          note: true,
          createdAt: true,
          driver: {
            select: {
              id: true,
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
    ]);

    return {
      generatedAt: new Date().toISOString(),

      cashPayments: {
        paidCount: paidPayments._count._all,
        paidAmount: this.decimalToString(
          paidPayments._sum.amount,
        ),
        pendingCount: pendingPayments,
        failedCount: failedPayments,
        completedCount:
          completedCashPayments._count._all,
        completedAmount: this.decimalToString(
          completedCashPayments._sum.amount,
        ),
      },

      drivers: {
        total: totalDrivers,
        belowCreditLimit: driversBelowCreditLimit,
        creditLimit: this.decimalToString(
          creditLimit,
        ),
      },

      finance: {
        totalWalletBalance: this.decimalToString(
          walletTotals._sum.walletBalance,
        ),
        totalChargedCommissions:
          this.decimalToString(
            chargedCommissions._sum.amount,
          ),
      },

      recentTransactions:
        recentTransactions.map((transaction) => ({
          id: transaction.id,
          type: transaction.type,
          amount: transaction.amount.toString(),
          balanceAfter:
            transaction.balanceAfter.toString(),
          note: transaction.note,
          createdAt:
            transaction.createdAt.toISOString(),
          driver: {
            id: transaction.driver.id,
            fullName:
              transaction.driver.user.fullName,
            phone:
              transaction.driver.user.phone,
          },
        })),
    };
  }

  async listCashPayments(
    adminId: string,
    input: CashPaymentsInput = {},
  ) {
    await this.ensureAdmin(adminId);
    this.validateDateInput(input);

    const pagination =
      this.normalizePagination(input);

    const search = this.validateSearch(
      input.search,
    );

    const where: Prisma.PaymentWhereInput = {
      method: PaymentMethod.CASH,

      ...(input.status
        ? { status: input.status }
        : {}),

      ...(input.dateFrom || input.dateTo
        ? {
            createdAt: {
              ...(input.dateFrom
                ? { gte: input.dateFrom }
                : {}),
              ...(input.dateTo
                ? { lte: input.dateTo }
                : {}),
            },
          }
        : {}),

      ...(search
        ? {
            OR: [
              {
                ride: {
                  is: {
                    id: {
                      contains: search,
                      mode: 'insensitive',
                    },
                  },
                },
              },
              {
                ride: {
                  is: {
                    rider: {
                      is: {
                        fullName: {
                          contains: search,
                          mode: 'insensitive',
                        },
                      },
                    },
                  },
                },
              },
              {
                ride: {
                  is: {
                    rider: {
                      is: {
                        phone: {
                          contains: search,
                        },
                      },
                    },
                  },
                },
              },
              {
                ride: {
                  is: {
                    driver: {
                      is: {
                        user: {
                          is: {
                            fullName: {
                              contains: search,
                              mode: 'insensitive',
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
              {
                ride: {
                  is: {
                    driver: {
                      is: {
                        user: {
                          is: {
                            phone: {
                              contains: search,
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] =
      await this.prisma.$transaction([
        this.prisma.payment.findMany({
          where,
          orderBy: {
            createdAt: 'desc',
          },
          skip: pagination.skip,
          take: pagination.limit,
          include: {
            ride: {
              select: {
                id: true,
                status: true,
                estimatedFare: true,
                finalFare: true,
                commissionAmount: true,
                driverEarning: true,
                completedAt: true,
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
              },
            },
          },
        }),

        this.prisma.payment.count({ where }),
      ]);

    return {
      items: items.map((payment) => ({
        id: payment.id,
        amount: payment.amount.toString(),
        method: payment.method,
        status: payment.status,
        paidAt: payment.paidAt?.toISOString() ?? null,
        createdAt: payment.createdAt.toISOString(),

        ride: {
          id: payment.ride.id,
          status: payment.ride.status,
          fare: (
            payment.ride.finalFare ??
            payment.ride.estimatedFare
          ).toString(),
          commissionAmount:
            this.decimalToString(
              payment.ride.commissionAmount,
            ),
          driverEarning:
            this.decimalToString(
              payment.ride.driverEarning,
            ),
          completedAt:
            payment.ride.completedAt?.toISOString() ??
            null,

          rider: payment.ride.rider,

          driver: payment.ride.driver
            ? {
                id: payment.ride.driver.id,
                userId: payment.ride.driver.user.id,
                fullName: payment.ride.driver.user.fullName,
                phone: payment.ride.driver.user.phone,
              }
            : null,
        },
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

  async listDrivers(
    adminId: string,
    input: DateRangeInput = {},
  ) {
    await this.ensureAdmin(adminId);

    const pagination =
      this.normalizePagination(input);

    const search = this.validateSearch(
      input.search,
    );

    const [settings, total, drivers] =
      await this.prisma.$transaction([
        this.prisma.platformFinancialSettings.findUnique({
          where: { id: 'global' },
          select: {
            driverCreditLimit: true,
          },
        }),

        this.prisma.driverProfile.count({
          where: search
            ? {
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
              }
            : {},
        }),

        this.prisma.driverProfile.findMany({
          where: search
            ? {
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
              }
            : {},
          orderBy: {
            createdAt: 'desc',
          },
          skip: pagination.skip,
          take: pagination.limit,
          select: {
            id: true,
            status: true,
            isOnline: true,
            walletBalance: true,
            outstandingCommission: true,
            reservedCommission: true,
            totalRides: true,
            createdAt: true,
            user: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                status: true,
              },
            },
          },
        }),
      ]);

    const creditLimit =
      settings?.driverCreditLimit ?? null;

    return {
      items: drivers.map((driver) => ({
        id: driver.id,
        status: driver.status,
        isOnline: driver.isOnline,
        walletBalance:
          driver.walletBalance.toString(),

        outstandingCommission:
          driver.outstandingCommission.toString(),
        reservedCommission:
          driver.reservedCommission.toString(),

        totalRides: driver.totalRides,
        createdAt: driver.createdAt.toISOString(),

        belowCreditLimit:
          creditLimit !== null &&
          driver.walletBalance.lessThan(
            creditLimit,
          ),

        creditLimit:
          this.decimalToString(creditLimit),

        user: driver.user,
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

  async getDriverStatement(
    adminId: string,
    driverId: string,
    input: DateRangeInput = {},
  ) {
    await this.ensureAdmin(adminId);

    this.validateId(
      driverId,
      'معرّف السائق',
    );

    this.validateDateInput(input);

    const pagination =
      this.normalizePagination(input);

    const driver =
      await this.prisma.driverProfile.findUnique({
        where: { id: driverId },
        select: {
          id: true,
          status: true,
          walletBalance: true,
          outstandingCommission: true,
          reservedCommission: true,
          user: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              status: true,
            },
          },
        },
      });

    if (!driver) {
      throw new NotFoundException(
        'ملف السائق غير موجود',
      );
    }

    const settings =
      await this.prisma.platformFinancialSettings.findUnique({
        where: { id: 'global' },
        select: {
          driverCreditLimit: true,
        },
      });

    const transactionWhere:
      Prisma.WalletTransactionWhereInput = {
        driverId,

        ...(input.dateFrom || input.dateTo
          ? {
              createdAt: {
                ...(input.dateFrom
                  ? { gte: input.dateFrom }
                  : {}),
                ...(input.dateTo
                  ? { lte: input.dateTo }
                  : {}),
              },
            }
          : {}),
      };

    const ledgerWhere:
      Prisma.CommissionLedgerWhereInput = {
        driverId,

        ...(input.dateFrom || input.dateTo
          ? {
              createdAt: {
                ...(input.dateFrom
                  ? { gte: input.dateFrom }
                  : {}),
                ...(input.dateTo
                  ? { lte: input.dateTo }
                  : {}),
              },
            }
          : {}),
      };

    const rideWhere: Prisma.RideWhereInput = {
      driverId,

      ...(input.dateFrom || input.dateTo
        ? {
            completedAt: {
              ...(input.dateFrom
                ? { gte: input.dateFrom }
                : {}),
              ...(input.dateTo
                ? { lte: input.dateTo }
                : {}),
            },
          }
        : {}),
    };

    const [
      transactions,
      transactionCount,
      ledger,
      ledgerCount,
      rides,
      rideCount,
    ] = await Promise.all([
      this.prisma.walletTransaction.findMany({
        where: transactionWhere,
        orderBy: {
          createdAt: 'desc',
        },
        skip: pagination.skip,
        take: pagination.limit,
      }),

      this.prisma.walletTransaction.count({
        where: transactionWhere,
      }),

      this.prisma.commissionLedger.findMany({
        where: ledgerWhere,
        orderBy: {
          createdAt: 'desc',
        },
        skip: pagination.skip,
        take: pagination.limit,
      }),

      this.prisma.commissionLedger.count({
        where: ledgerWhere,
      }),

      this.prisma.ride.findMany({
        where: rideWhere,
        orderBy: {
          completedAt: 'desc',
        },
        skip: pagination.skip,
        take: pagination.limit,
        select: {
          id: true,
          status: true,
          estimatedFare: true,
          finalFare: true,
          commissionAmount: true,
          driverEarning: true,
          completedAt: true,
          payment: {
            select: {
              amount: true,
              method: true,
              status: true,
              paidAt: true,
            },
          },
        },
      }),

      this.prisma.ride.count({
        where: rideWhere,
      }),
    ]);

    const creditLimit =
      settings?.driverCreditLimit ?? null;

    return {
      driver: {
        id: driver.id,
        status: driver.status,
        user: driver.user,

        walletBalance:
          driver.walletBalance.toString(),

        outstandingCommission:
          driver.outstandingCommission.toString(),
        reservedCommission:
          driver.reservedCommission.toString(),

        creditLimit:
          this.decimalToString(creditLimit),

        belowCreditLimit:
          creditLimit !== null &&
          driver.walletBalance.lessThan(
            creditLimit,
          ),
      },

      walletTransactions: {
        items: transactions.map((item) => ({
          id: item.id,
          type: item.type,
          amount: item.amount.toString(),
          balanceAfter:
            item.balanceAfter.toString(),
          rideId: item.rideId,
          note: item.note,
          createdBy: item.createdBy,
          createdAt: item.createdAt.toISOString(),
        })),

        pagination: {
          page: pagination.page,
          limit: pagination.limit,
          total: transactionCount,
          totalPages: Math.ceil(
            transactionCount / pagination.limit,
          ),
        },
      },

      commissionLedger: {
        items: ledger.map((item) => ({
          id: item.id,
          rideId: item.rideId,
          type: item.type,
          amount: item.amount.toString(),
          outstandingAfter:
            this.decimalToString(
              item.outstandingAfter,
            ),
          reservedAfter:
            this.decimalToString(
              item.reservedAfter,
            ),
          walletBalanceAfter:
            this.decimalToString(
              item.walletBalanceAfter,
            ),
          note: item.note,
          createdAt: item.createdAt.toISOString(),
        })),

        pagination: {
          page: pagination.page,
          limit: pagination.limit,
          total: ledgerCount,
          totalPages: Math.ceil(
            ledgerCount / pagination.limit,
          ),
        },
      },

      rides: {
        items: rides.map((ride) => ({
          id: ride.id,
          status: ride.status,
          fare: (
            ride.finalFare ??
            ride.estimatedFare
          ).toString(),
          commissionAmount:
            this.decimalToString(
              ride.commissionAmount,
            ),
          driverEarning:
            this.decimalToString(
              ride.driverEarning,
            ),
          completedAt:
            ride.completedAt?.toISOString() ?? null,
          payment: ride.payment
            ? {
                amount:
                  ride.payment.amount.toString(),
                method: ride.payment.method,
                status: ride.payment.status,
                paidAt:
                  ride.payment.paidAt?.toISOString() ??
                  null,
              }
            : null,
        })),

        pagination: {
          page: pagination.page,
          limit: pagination.limit,
          total: rideCount,
          totalPages: Math.ceil(
            rideCount / pagination.limit,
          ),
        },
      },
    };
  }

  async listWalletTransactions(
    adminId: string,
    input: WalletTransactionsInput = {},
  ) {
    await this.ensureAdmin(adminId);

    this.validateDateInput(input);

    const pagination =
      this.normalizePagination(input);

    const search = this.validateSearch(
      input.search,
    );

    if (input.driverId) {
      this.validateId(
        input.driverId,
        'معرّف السائق',
      );
    }

    const where: Prisma.WalletTransactionWhereInput = {
      ...(input.driverId
        ? { driverId: input.driverId }
        : {}),

      ...(input.type
        ? { type: input.type }
        : {}),

      ...(input.dateFrom || input.dateTo
        ? {
            createdAt: {
              ...(input.dateFrom
                ? { gte: input.dateFrom }
                : {}),
              ...(input.dateTo
                ? { lte: input.dateTo }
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
                rideId: {
                  contains: search,
                  mode: 'insensitive',
                },
              },
              {
                note: {
                  contains: search,
                  mode: 'insensitive',
                },
              },
              {
                driver: {
                  is: {
                    user: {
                      is: {
                        fullName: {
                          contains: search,
                          mode: 'insensitive',
                        },
                      },
                    },
                  },
                },
              },
              {
                driver: {
                  is: {
                    user: {
                      is: {
                        phone: {
                          contains: search,
                        },
                      },
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] =
      await this.prisma.$transaction([
        this.prisma.walletTransaction.findMany({
          where,
          orderBy: {
            createdAt: 'desc',
          },
          skip: pagination.skip,
          take: pagination.limit,
          include: {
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
          },
        }),

        this.prisma.walletTransaction.count({
          where,
        }),
      ]);

    return {
      items: items.map((item) => ({
        id: item.id,
        type: item.type,
        amount: item.amount.toString(),
        balanceAfter:
          item.balanceAfter.toString(),
        rideId: item.rideId,
        note: item.note,
        createdBy: item.createdBy,
        createdAt: item.createdAt.toISOString(),

        driver: {
          id: item.driver.id,
          userId: item.driver.user.id,
          fullName: item.driver.user.fullName,
          phone: item.driver.user.phone,
        },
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

  async topUpDriverWallet(
    adminId: string,
    driverId: string,
    input: TopUpInput,
  ) {
    this.validateId(
      driverId,
      'معرّف السائق',
    );

    const amountText = String(
      input.amount ?? '',
    ).trim();

    if (
      !/^\d{1,9}(\.\d{1,2})?$/.test(amountText)
    ) {
      throw new BadRequestException(
        'مبلغ الشحن غير صالح',
      );
    }

    const amount = new Prisma.Decimal(
      amountText,
    );

    if (
      !amount.greaterThan(0) ||
      amount.greaterThan(1000000)
    ) {
      throw new BadRequestException(
        'يجب أن يكون مبلغ الشحن أكبر من صفر ولا يتجاوز مليون دينار',
      );
    }

    if (
      typeof input.note !== 'string' ||
      input.note.trim().length < 3 ||
      input.note.trim().length > 500
    ) {
      throw new BadRequestException(
        'سبب الشحن مطلوب ويجب ألا يتجاوز 500 حرف',
      );
    }

    const note = input.note.trim();

    const reference =
      input.reference?.trim() ?? '';

    if (reference.length > 120) {
      throw new BadRequestException(
        'مرجع العملية طويل جداً',
      );
    }

    const idempotencyKey =
      input.idempotencyKey?.trim();

    if (
      !idempotencyKey ||
      idempotencyKey.length > 128
    ) {
      throw new BadRequestException(
        'مفتاح منع تكرار العملية مطلوب وغير صالح',
      );
    }

    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          driverId,
          amount: amount.toFixed(2),
          note,
          reference,
        }),
      )
      .digest('hex');

    const scope = 'ADMIN_DRIVER_WALLET_TOP_UP';

    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`
            SELECT "id"
            FROM "User"
            WHERE "id" = ${adminId}
            FOR UPDATE
          `,
        );

        const admin = await tx.user.findUnique({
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
            'هذه العملية متاحة للمدير النشط فقط',
          );
        }

        const existing =
          await tx.idempotencyRecord.findUnique({
            where: {
              userId_scope_idempotencyKey: {
                userId: adminId,
                scope,
                idempotencyKey,
              },
            },
          });

        if (existing) {
          if (
            existing.requestHash !== requestHash
          ) {
            throw new ConflictException(
              'مفتاح العملية مستخدم لطلب مختلف',
            );
          }

          // عمليات الشحن المالية لا تنتهي صلاحية مفتاح منع تكرارها.
          // لا نحذف السجل ولا نسمح بإعادة تنفيذ الشحن بعد مرور الوقت.
          if (existing.responseBody) {
            return existing.responseBody;
          }

          throw new ConflictException(
            'مفتاح العملية مستخدم مسبقاً ولا تتوفر نتيجة محفوظة لإعادة عرضها. راجع سجل المحفظة قبل إنشاء عملية جديدة.',
          );
        }

        const lockedDriver =
          await tx.$queryRaw<
            Array<{
              id: string;
              walletBalance: Prisma.Decimal;
            }>
          >(
            Prisma.sql`
              SELECT "id", "walletBalance"
              FROM "DriverProfile"
              WHERE "id" = ${driverId}
              FOR UPDATE
            `,
          );

        if (lockedDriver.length !== 1) {
          throw new NotFoundException(
            'ملف السائق غير موجود',
          );
        }

        const driver = lockedDriver[0];

        const balanceBefore =
          new Prisma.Decimal(
            driver.walletBalance,
          );

        const balanceAfter =
          balanceBefore.add(amount);

        await tx.driverProfile.update({
          where: { id: driverId },
          data: {
            walletBalance: balanceAfter,
          },
        });

        const transaction =
          await tx.walletTransaction.create({
            data: {
              driverId,
              type: WalletTxType.TOP_UP,
              amount,
              balanceAfter,
              createdBy: adminId,
              note: reference
                ? `${note} | المرجع: ${reference}`
                : note,
            },
          });

        const auditMeta: Prisma.InputJsonObject = {
          amount: amount.toString(),
          balanceBefore: balanceBefore.toString(),
          balanceAfter: balanceAfter.toString(),
          note,
          reference,
          walletTransactionId: transaction.id,
          idempotencyKey,
        };

        await tx.auditLog.create({
          data: {
            actorId: adminId,
            action: 'DRIVER_WALLET_TOP_UP',
            entityType: 'DriverProfile',
            entityId: driverId,
            meta: auditMeta,
          },
        });

        const response = {
          success: true,
          driverId,
          walletTransactionId: transaction.id,
          amount: amount.toString(),
          balanceBefore: balanceBefore.toString(),
          balanceAfter: balanceAfter.toString(),
          createdAt:
            transaction.createdAt.toISOString(),
        };

        await tx.idempotencyRecord.create({
          data: {
            userId: adminId,
            scope,
            idempotencyKey,
            requestHash,
            responseStatus: 201,
            responseBody:
              response as Prisma.InputJsonObject,
            // نحتفظ بمفتاح الشحن كسجل دائم لمنع إعادة تنفيذ العملية.
            expiresAt: new Date('9999-12-31T23:59:59.999Z'),
          },
        });

        return response;
      },
      {
        maxWait: 10000,
        timeout: 20000,
      },
    );
  }

  async listAuditLogs(
    adminId: string,
    input: AuditLogsInput = {},
  ) {
    await this.ensureAdmin(adminId);

    this.validateDateInput(input);

    const pagination =
      this.normalizePagination(input);

    const where: Prisma.AuditLogWhereInput = {
      ...(input.action
        ? { action: input.action }
        : {}),

      ...(input.entityType
        ? { entityType: input.entityType }
        : {}),

      ...(input.entityId
        ? { entityId: input.entityId }
        : {}),

      ...(input.actorId
        ? { actorId: input.actorId }
        : {}),

      ...(input.dateFrom || input.dateTo
        ? {
            createdAt: {
              ...(input.dateFrom
                ? { gte: input.dateFrom }
                : {}),
              ...(input.dateTo
                ? { lte: input.dateTo }
                : {}),
            },
          }
        : {}),
    };

    const [items, total] =
      await this.prisma.$transaction([
        this.prisma.auditLog.findMany({
          where,
          orderBy: {
            createdAt: 'desc',
          },
          skip: pagination.skip,
          take: pagination.limit,
        }),

        this.prisma.auditLog.count({
          where,
        }),
      ]);

    const actorIds = [
      ...new Set(
        items
          .map((item) => item.actorId)
          .filter(
            (actorId): actorId is string =>
              actorId !== null,
          ),
      ),
    ];

    const actors = actorIds.length > 0
      ? await this.prisma.user.findMany({
          where: {
            id: {
              in: actorIds,
            },
          },
          select: {
            id: true,
            fullName: true,
            phone: true,
            role: true,
          },
        })
      : [];

    const actorsById = new Map(
      actors.map((actor) => [
        actor.id,
        {
          id: actor.id,
          fullName: actor.fullName,
          phone: actor.phone,
          role: actor.role,
        },
      ]),
    );

    return {
      items: items.map((item) => ({
        ...item,
        actor: item.actorId
          ? actorsById.get(item.actorId) ?? null
          : null,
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
