import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  CompanyAccountTransactionType,
  CommissionLedgerType,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';

import { createHash } from 'crypto';

import { PrismaService } from '../prisma/prisma.service';

type CompanyAccountBalanceOperationType = Extract<
  CompanyAccountTransactionType,
  | 'EXPENSE'
  | 'ADJUSTMENT_CREDIT'
  | 'ADJUSTMENT_DEBIT'
>;

interface CompanyAccountTransactionsInput {
  page?: number;
  limit?: number;
  type?: CompanyAccountTransactionType;
  dateFrom?: Date;
  dateTo?: Date;
  search?: string;
}

interface CompanyAccountPendingCommissionsInput {
  page?: number;
  limit?: number;
  dateFrom?: Date;
  dateTo?: Date;
  search?: string;
}

export interface CompanyAccountOperationInput {
  amount: string | number;
  note: string;
  reference?: string;
  idempotencyKey: string;
}

@Injectable()
export class CompanyAccountService {
  private readonly accountId = 'mishwar';

  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async ensureAdmin(
    adminId: string,
  ) {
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

  private validateOperationInput(
    input: CompanyAccountOperationInput,
  ) {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input)
    ) {
      throw new BadRequestException(
        'بيانات العملية المالية غير صالحة',
      );
    }

    const amountText = String(
      input.amount ?? '',
    ).trim();

    if (
      !/^\d{1,9}(\.\d{1,2})?$/.test(amountText)
    ) {
      throw new BadRequestException(
        'مبلغ العملية غير صالح',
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
        'يجب أن يكون المبلغ أكبر من صفر ولا يتجاوز مليون دينار',
      );
    }

    if (
      typeof input.note !== 'string' ||
      input.note.trim().length < 3 ||
      input.note.trim().length > 500
    ) {
      throw new BadRequestException(
        'سبب العملية مطلوب ويجب ألا يتجاوز 500 حرف',
      );
    }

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

    return {
      amount,
      note: input.note.trim(),
      reference,
      idempotencyKey,
    };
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

  private createRequestHash(
    data: Record<string, string>,
  ) {
    return createHash('sha256')
      .update(JSON.stringify(data))
      .digest('hex');
  }

  private createTransactionIdempotencyKey(
    adminId: string,
    scope: string,
    idempotencyKey: string,
  ) {
    return createHash('sha256')
      .update(
        JSON.stringify({
          adminId,
          scope,
          idempotencyKey,
        }),
      )
      .digest('hex');
  }

  private async lockAndVerifyAdmin(
    tx: Prisma.TransactionClient,
    adminId: string,
  ) {
    const lockedAdmin =
      await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`
          SELECT "id"
          FROM "User"
          WHERE "id" = ${adminId}
          FOR UPDATE
        `,
      );

    if (lockedAdmin.length !== 1) {
      throw new ForbiddenException(
        'هذه العملية متاحة للمدير النشط فقط',
      );
    }

    const admin = await tx.user.findUnique({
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
  }

  private async lockAccount(
    tx: Prisma.TransactionClient,
  ) {
    const lockedAccount =
      await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`
          SELECT "id"
          FROM "CompanyAccount"
          WHERE "id" = ${this.accountId}
          FOR UPDATE
        `,
      );

    if (lockedAccount.length !== 1) {
      throw new NotFoundException(
        'حساب إدارة مشوار غير موجود',
      );
    }

    const account =
      await tx.companyAccount.findUnique({
        where: {
          id: this.accountId,
        },
      });

    if (!account) {
      throw new NotFoundException(
        'حساب إدارة مشوار غير موجود',
      );
    }

    return account;
  }

  private async checkIdempotency(
    tx: Prisma.TransactionClient,
    adminId: string,
    scope: string,
    idempotencyKey: string,
    requestHash: string,
  ) {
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

    if (!existing) {
      return null;
    }

    if (existing.requestHash !== requestHash) {
      throw new ConflictException(
        'مفتاح العملية مستخدم لطلب مختلف',
      );
    }

    if (existing.responseBody) {
      return existing.responseBody;
    }

    throw new ConflictException(
      'العملية مسجلة مسبقاً ولا تتوفر نتيجة محفوظة. راجع كشف حساب الإدارة قبل إنشاء عملية جديدة.',
    );
  }

  private async saveIdempotency(
    tx: Prisma.TransactionClient,
    adminId: string,
    scope: string,
    idempotencyKey: string,
    requestHash: string,
    response: Record<string, unknown>,
  ) {
    await tx.idempotencyRecord.create({
      data: {
        userId: adminId,
        scope,
        idempotencyKey,
        requestHash,
        responseStatus: 201,
        responseBody:
          response as Prisma.InputJsonObject,
        expiresAt: new Date(
          '9999-12-31T23:59:59.999Z',
        ),
      },
    });
  }

  private async createAccountTransaction(
    tx: Prisma.TransactionClient,
    data: {
      type: CompanyAccountTransactionType;
      amount: Prisma.Decimal;
      balanceAfter: Prisma.Decimal;
      reference: string;
      note: string;
      adminId: string;
      idempotencyKey: string;
      sourceCommissionLedgerId?: string;
    },
  ) {
    const transaction =
      await tx.companyAccountTransaction.create({
        data: {
          accountId: this.accountId,
          type: data.type,
          amount: data.amount,
          balanceAfter: data.balanceAfter,
          reference: data.reference || null,
          note: data.note,
          createdBy: data.adminId,
          idempotencyKey: data.idempotencyKey,
          sourceCommissionLedgerId:
            data.sourceCommissionLedgerId ?? null,
        },
      });

    await tx.companyAccount.update({
      where: {
        id: this.accountId,
      },
      data: {
        currentBalance: data.balanceAfter,
      },
    });

    return transaction;
  }

  private async createAuditLog(
    tx: Prisma.TransactionClient,
    data: {
      adminId: string;
      action: string;
      transactionId: string;
      amount: Prisma.Decimal;
      balanceBefore: Prisma.Decimal;
      balanceAfter: Prisma.Decimal;
      note: string;
      reference: string;
      idempotencyKey: string;
      sourceCommissionLedgerId?: string;
    },
  ) {
    const meta: Prisma.InputJsonObject = {
      amount: data.amount.toString(),
      balanceBefore: data.balanceBefore.toString(),
      balanceAfter: data.balanceAfter.toString(),
      note: data.note,
      reference: data.reference,
      transactionId: data.transactionId,
      idempotencyKey: data.idempotencyKey,
      ...(data.sourceCommissionLedgerId
        ? {
            sourceCommissionLedgerId:
              data.sourceCommissionLedgerId,
          }
        : {}),
    };

    await tx.auditLog.create({
      data: {
        actorId: data.adminId,
        action: data.action,
        entityType: 'CompanyAccountTransaction',
        entityId: data.transactionId,
        meta,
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

  async listPendingCommissions(
    adminId: string,
    input: CompanyAccountPendingCommissionsInput = {},
  ) {
    await this.ensureAdmin(adminId);

    this.validateInput(input);

    await this.ensureAccount();

    const pagination = this.normalizePagination(input);
    const search = input.search?.trim();

    const where: Prisma.CommissionLedgerWhereInput = {
      type: CommissionLedgerType.COMMISSION_CHARGED,

      amount: {
        gt: new Prisma.Decimal(0),
      },

      companyAccountTransactions: {
        none: {},
      },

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
                rideId: {
                  contains: search,
                  mode: 'insensitive',
                },
              },
              {
                driver: {
                  user: {
                    fullName: {
                      contains: search,
                      mode: 'insensitive',
                    },
                  },
                },
              },
              {
                driver: {
                  user: {
                    phone: {
                      contains: search,
                      mode: 'insensitive',
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total, aggregate] =
      await this.prisma.$transaction([
        this.prisma.commissionLedger.findMany({
          where,

          orderBy: {
            createdAt: 'desc',
          },

          skip: pagination.skip,
          take: pagination.limit,

          select: {
            id: true,
            rideId: true,
            amount: true,
            createdAt: true,
            note: true,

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

            ride: {
              select: {
                id: true,
                completedAt: true,
                finalFare: true,
                paymentMethod: true,
              },
            },
          },
        }),

        this.prisma.commissionLedger.count({
          where,
        }),

        this.prisma.commissionLedger.aggregate({
          where,
          _sum: {
            amount: true,
          },
        }),
      ]);

    return {
      items: items.map((item) => ({
        ledgerId: item.id,
        rideId: item.rideId,
        amount: item.amount.toString(),
        note: item.note,
        createdAt: item.createdAt.toISOString(),

        driver: {
          id: item.driver.id,
          fullName: item.driver.user.fullName,
          phone: item.driver.user.phone,
        },

        ride: item.ride
          ? {
              id: item.ride.id,
              completedAt:
                item.ride.completedAt?.toISOString() ?? null,
              finalFare:
                item.ride.finalFare?.toString() ?? null,
              paymentMethod: item.ride.paymentMethod,
            }
          : null,

        collectionStatus: 'PENDING',
      })),

      totals: {
        pendingAmount:
          aggregate._sum.amount?.toString() ?? '0',
        pendingCount: total,
      },

      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        total,
        totalPages: Math.ceil(
          total / pagination.limit,
        ),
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

  private async executeBalanceOperation(
    adminId: string,
    operation: CompanyAccountOperationInput,
    type: CompanyAccountBalanceOperationType,
  ) {
    await this.ensureAccount();

    const {
      amount,
      note,
      reference,
      idempotencyKey,
    } = this.validateOperationInput(operation);

    const scope = `COMPANY_ACCOUNT_${type}`;

    const requestHash = this.createRequestHash({
      type,
      amount: amount.toFixed(2),
      note,
      reference,
    });

    const transactionIdempotencyKey =
      this.createTransactionIdempotencyKey(
        adminId,
        scope,
        idempotencyKey,
      );

    return this.prisma.$transaction(
      async (tx) => {
        await this.lockAndVerifyAdmin(
          tx,
          adminId,
        );

        const account = await this.lockAccount(tx);

        const existing =
          await this.checkIdempotency(
            tx,
            adminId,
            scope,
            idempotencyKey,
            requestHash,
          );

        if (existing) {
          return existing;
        }

        const balanceBefore =
          new Prisma.Decimal(
            account.currentBalance,
          );

        const isCredit =
          type ===
          CompanyAccountTransactionType.ADJUSTMENT_CREDIT;

        const balanceAfter = isCredit
          ? balanceBefore.add(amount)
          : balanceBefore.sub(amount);

        if (balanceAfter.lessThan(0)) {
          throw new BadRequestException(
            'رصيد حساب إدارة مشوار غير كافٍ لتنفيذ هذه العملية',
          );
        }

        const transaction =
          await this.createAccountTransaction(
            tx,
            {
              type,
              amount,
              balanceAfter,
              reference,
              note,
              adminId,
              idempotencyKey:
                transactionIdempotencyKey,
            },
          );

        const auditAction =
          type === CompanyAccountTransactionType.EXPENSE
            ? 'COMPANY_ACCOUNT_EXPENSE'
            : isCredit
              ? 'COMPANY_ACCOUNT_ADJUSTMENT_CREDIT'
              : 'COMPANY_ACCOUNT_ADJUSTMENT_DEBIT';

        await this.createAuditLog(tx, {
          adminId,
          action: auditAction,
          transactionId: transaction.id,
          amount,
          balanceBefore,
          balanceAfter,
          note,
          reference,
          idempotencyKey,
        });

        const response = {
          success: true,
          transactionId: transaction.id,
          type,
          amount: amount.toString(),
          balanceBefore: balanceBefore.toString(),
          balanceAfter: balanceAfter.toString(),
          createdAt:
            transaction.createdAt.toISOString(),
        };

        await this.saveIdempotency(
          tx,
          adminId,
          scope,
          idempotencyKey,
          requestHash,
          response,
        );

        return response;
      },
      {
        maxWait: 10000,
        timeout: 20000,
      },
    );
  }

  async createExpense(
    adminId: string,
    input: CompanyAccountOperationInput,
  ) {
    return this.executeBalanceOperation(
      adminId,
      input,
      CompanyAccountTransactionType.EXPENSE,
    );
  }

  async adjustCredit(
    adminId: string,
    input: CompanyAccountOperationInput,
  ) {
    return this.executeBalanceOperation(
      adminId,
      input,
      CompanyAccountTransactionType.ADJUSTMENT_CREDIT,
    );
  }

  async adjustDebit(
    adminId: string,
    input: CompanyAccountOperationInput,
  ) {
    return this.executeBalanceOperation(
      adminId,
      input,
      CompanyAccountTransactionType.ADJUSTMENT_DEBIT,
    );
  }

  async collectCommission(
    adminId: string,
    ledgerId: string,
    input: CompanyAccountOperationInput,
  ) {
    if (
      typeof ledgerId !== 'string' ||
      ledgerId.trim().length === 0 ||
      ledgerId.length > 128
    ) {
      throw new BadRequestException(
        'معرّف قيد العمولة غير صالح',
      );
    }

    const normalizedLedgerId = ledgerId.trim();

    await this.ensureAccount();

    const {
      amount,
      note,
      reference,
      idempotencyKey,
    } = this.validateOperationInput(input);

    const scope =
      'COMPANY_ACCOUNT_COMMISSION_COLLECTION';

    const requestHash = this.createRequestHash({
      type:
        CompanyAccountTransactionType.COMMISSION_COLLECTION,
      ledgerId: normalizedLedgerId,
      amount: amount.toFixed(2),
      note,
      reference,
    });

    const transactionIdempotencyKey =
      this.createTransactionIdempotencyKey(
        adminId,
        scope,
        idempotencyKey,
      );

    return this.prisma.$transaction(
      async (tx) => {
        await this.lockAndVerifyAdmin(
          tx,
          adminId,
        );

        const account = await this.lockAccount(tx);

        const existing =
          await this.checkIdempotency(
            tx,
            adminId,
            scope,
            idempotencyKey,
            requestHash,
          );

        if (existing) {
          return existing;
        }

        const lockedLedger =
          await tx.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`
              SELECT "id"
              FROM "CommissionLedger"
              WHERE "id" = ${normalizedLedgerId}
              FOR UPDATE
            `,
          );

        if (lockedLedger.length !== 1) {
          throw new NotFoundException(
            'قيد العمولة غير موجود',
          );
        }

        const ledger =
          await tx.commissionLedger.findUnique({
            where: {
              id: normalizedLedgerId,
            },
            select: {
              id: true,
              type: true,
              amount: true,
              rideId: true,
            },
          });

        if (!ledger) {
          throw new NotFoundException(
            'قيد العمولة غير موجود',
          );
        }

        if (
          ledger.type !==
          CommissionLedgerType.COMMISSION_CHARGED
        ) {
          throw new BadRequestException(
            'لا يمكن تحصيل هذا النوع من قيود العمولات',
          );
        }

        const commissionAmount =
          new Prisma.Decimal(ledger.amount);

        if (
          !commissionAmount.greaterThan(0) ||
          !amount.equals(commissionAmount)
        ) {
          throw new BadRequestException(
            'مبلغ التحصيل يجب أن يساوي مبلغ قيد العمولة بالكامل',
          );
        }

        const alreadyCollected =
          await tx.companyAccountTransaction.findUnique({
            where: {
              sourceCommissionLedgerId:
                normalizedLedgerId,
            },
            select: {
              id: true,
            },
          });

        if (alreadyCollected) {
          throw new ConflictException(
            'تم تسجيل تحصيل هذه العمولة مسبقاً',
          );
        }

        const balanceBefore =
          new Prisma.Decimal(
            account.currentBalance,
          );

        const balanceAfter =
          balanceBefore.add(amount);

        const transaction =
          await this.createAccountTransaction(
            tx,
            {
              type:
                CompanyAccountTransactionType.COMMISSION_COLLECTION,
              amount,
              balanceAfter,
              reference,
              note,
              adminId,
              idempotencyKey:
                transactionIdempotencyKey,
              sourceCommissionLedgerId:
                normalizedLedgerId,
            },
          );

        await this.createAuditLog(tx, {
          adminId,
          action:
            'COMPANY_ACCOUNT_COMMISSION_COLLECTION',
          transactionId: transaction.id,
          amount,
          balanceBefore,
          balanceAfter,
          note,
          reference,
          idempotencyKey,
          sourceCommissionLedgerId:
            normalizedLedgerId,
        });

        const response = {
          success: true,
          transactionId: transaction.id,
          type:
            CompanyAccountTransactionType.COMMISSION_COLLECTION,
          commissionLedgerId: normalizedLedgerId,
          rideId: ledger.rideId,
          amount: amount.toString(),
          balanceBefore: balanceBefore.toString(),
          balanceAfter: balanceAfter.toString(),
          createdAt:
            transaction.createdAt.toISOString(),
        };

        await this.saveIdempotency(
          tx,
          adminId,
          scope,
          idempotencyKey,
          requestHash,
          response,
        );

        return response;
      },
      {
        maxWait: 10000,
        timeout: 20000,
      },
    );
  }
}
