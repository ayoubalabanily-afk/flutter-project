import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import {
  CompanyAccountTransactionType,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

interface CompanyAccountTransactionsInput {
  page?: number;
  limit?: number;
  type?: CompanyAccountTransactionType;
  dateFrom?: Date;
  dateTo?: Date;
  search?: string;
}

@Injectable()
export class CompanyAccountService {
  private readonly accountId = 'mishwar';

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
    input: CompanyAccountTransactionsInput,
  ) {
    const page = Math.max(
      1,
      Math.floor(input.page ?? 1),
    );

    const limit = Math.min(
      100,
      Math.max(
        1,
        Math.floor(input.limit ?? 20),
      ),
    );

    return {
      page,
      limit,
      skip: (page - 1) * limit,
    };
  }

  private validateInput(
    input: CompanyAccountTransactionsInput,
  ) {
    if (
      input.dateFrom &&
      Number.isNaN(input.dateFrom.getTime())
    ) {
      throw new BadRequestException(
        'تاريخ البداية غير صالح',
      );
    }

    if (
      input.dateTo &&
      Number.isNaN(input.dateTo.getTime())
    ) {
      throw new BadRequestException(
        'تاريخ النهاية غير صالح',
      );
    }

    if (
      input.dateFrom &&
      input.dateTo &&
      input.dateFrom > input.dateTo
    ) {
      throw new BadRequestException(
        'تاريخ البداية يجب ألا يكون بعد تاريخ النهاية',
      );
    }

    if (
      input.search !== undefined &&
      (
        typeof input.search !== 'string' ||
        input.search.length > 120
      )
    ) {
      throw new BadRequestException(
        'عبارة البحث غير صالحة',
      );
    }
  }

  private async ensureAccount() {
    return this.prisma.companyAccount.upsert({
      where: {
        id: this.accountId,
      },
      update: {},
      create: {
        id: this.accountId,
      },
    });
  }

  async getOverview(adminId: string) {
    await this.ensureAdmin(adminId);

    const account = await this.ensureAccount();

    const [
      commissionCollections,
      expenses,
      adjustmentCredits,
      adjustmentDebits,
      transactionCount,
    ] = await Promise.all([
      this.prisma.companyAccountTransaction.aggregate({
        where: {
          accountId: this.accountId,
          type:
            CompanyAccountTransactionType.COMMISSION_COLLECTION,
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
          accountId: this.accountId,
          type:
            CompanyAccountTransactionType.EXPENSE,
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
          accountId: this.accountId,
          type:
            CompanyAccountTransactionType.ADJUSTMENT_CREDIT,
        },
        _sum: {
          amount: true,
        },
      }),

      this.prisma.companyAccountTransaction.aggregate({
        where: {
          accountId: this.accountId,
          type:
            CompanyAccountTransactionType.ADJUSTMENT_DEBIT,
        },
        _sum: {
          amount: true,
        },
      }),

      this.prisma.companyAccountTransaction.count({
        where: {
          accountId: this.accountId,
        },
      }),
    ]);

    const decimalToString = (
      value: Prisma.Decimal | null,
    ) => value?.toString() ?? '0';

    return {
      account: {
        id: account.id,
        name: account.name,
        currency: account.currency,
        currentBalance:
          account.currentBalance.toString(),
        updatedAt: account.updatedAt.toISOString(),
      },

      totals: {
        commissionCollections: {
          amount: decimalToString(
            commissionCollections._sum.amount,
          ),
          count: commissionCollections._count._all,
        },

        expenses: {
          amount: decimalToString(
            expenses._sum.amount,
          ),
          count: expenses._count._all,
        },

        adjustmentCredits: decimalToString(
          adjustmentCredits._sum.amount,
        ),

        adjustmentDebits: decimalToString(
          adjustmentDebits._sum.amount,
        ),

        transactionCount,
      },

      generatedAt: new Date().toISOString(),
    };
  }

  async listTransactions(
    adminId: string,
    input: CompanyAccountTransactionsInput = {},
  ) {
    await this.ensureAdmin(adminId);

    this.validateInput(input);

    await this.ensureAccount();

    const pagination =
      this.normalizePagination(input);

    const search = input.search?.trim();

    const where: Prisma.CompanyAccountTransactionWhereInput = {
      accountId: this.accountId,

      ...(input.type
        ? {
            type: input.type,
          }
        : {}),

      ...(input.dateFrom || input.dateTo
        ? {
            createdAt: {
              ...(input.dateFrom
                ? {
                    gte: input.dateFrom,
                  }
                : {}),

              ...(input.dateTo
                ? {
                    lte: input.dateTo,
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
                reference: {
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
            ],
          }
        : {}),
    };

    const [items, total] =
      await this.prisma.$transaction([
        this.prisma.companyAccountTransaction.findMany({
          where,

          orderBy: {
            createdAt: 'desc',
          },

          skip: pagination.skip,
          take: pagination.limit,

          include: {
            sourceCommissionLedger: {
              select: {
                id: true,
                rideId: true,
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
            },
          },
        }),

        this.prisma.companyAccountTransaction.count({
          where,
        }),
      ]);

    return {
      items: items.map((item) => ({
        id: item.id,
        type: item.type,
        amount: item.amount.toString(),
        balanceAfter: item.balanceAfter.toString(),
        reference: item.reference,
        note: item.note,
        createdBy: item.createdBy,
        createdAt: item.createdAt.toISOString(),

        commission: item.sourceCommissionLedger
          ? {
              ledgerId:
                item.sourceCommissionLedger.id,

              rideId:
                item.sourceCommissionLedger.rideId,

              driver: {
                id:
                  item.sourceCommissionLedger.driver.id,

                fullName:
                  item.sourceCommissionLedger.driver.user.fullName,

                phone:
                  item.sourceCommissionLedger.driver.user.phone,
              },
            }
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
