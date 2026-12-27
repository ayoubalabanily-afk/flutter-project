import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
  RiderWalletTxType,
  UserRole,
  UserStatus,
} from '@prisma/client';

import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

export type RiderWalletAdminOperation =
  | 'TOP_UP'
  | 'ADJUSTMENT_CREDIT'
  | 'ADJUSTMENT_DEBIT'
  | 'REFUND';

export interface RiderWalletAdminInput {
  amount: string | number;
  note: string;
  reference?: string;
  idempotencyKey: string;
}

interface LockedWalletRow {
  id: string;
  walletBalance: Prisma.Decimal;
}

@Injectable()
export class RiderWalletAdminService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private validateId(
    value: string,
    fieldName: string,
  ): void {
    if (
      typeof value !== 'string' ||
      value.trim().length < 1 ||
      value.trim().length > 128
    ) {
      throw new BadRequestException(
        `${fieldName} غير صالح`,
      );
    }
  }

  private validateInput(
    input: RiderWalletAdminInput,
  ) {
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

    return {
      amount,
      note,
      reference,
      idempotencyKey,
    };
  }

  private getOperationDetails(
    operation: RiderWalletAdminOperation,
  ) {
    switch (operation) {
      case 'TOP_UP':
        return {
          type: RiderWalletTxType.TOP_UP,
          direction: 'CREDIT' as const,
          auditAction: 'RIDER_WALLET_TOP_UP',
          scope: 'ADMIN_RIDER_WALLET_TOP_UP',
        };

      case 'ADJUSTMENT_CREDIT':
        return {
          type: RiderWalletTxType.ADJUSTMENT_CREDIT,
          direction: 'CREDIT' as const,
          auditAction: 'RIDER_WALLET_ADJUSTMENT_CREDIT',
          scope: 'ADMIN_RIDER_WALLET_ADJUSTMENT_CREDIT',
        };

      case 'ADJUSTMENT_DEBIT':
        return {
          type: RiderWalletTxType.ADJUSTMENT_DEBIT,
          direction: 'DEBIT' as const,
          auditAction: 'RIDER_WALLET_ADJUSTMENT_DEBIT',
          scope: 'ADMIN_RIDER_WALLET_ADJUSTMENT_DEBIT',
        };

      case 'REFUND':
        return {
          type: RiderWalletTxType.REFUND,
          direction: 'CREDIT' as const,
          auditAction: 'RIDER_WALLET_REFUND',
          scope: 'ADMIN_RIDER_WALLET_REFUND',
        };

      default:
        throw new BadRequestException(
          'نوع عملية المحفظة غير صالح',
        );
    }
  }

  async executeOperation(
    adminId: string,
    riderId: string,
    operation: RiderWalletAdminOperation,
    input: RiderWalletAdminInput,
  ) {
    this.validateId(
      adminId,
      'معرّف المدير',
    );

    this.validateId(
      riderId,
      'معرّف الراكب',
    );

    const {
      amount,
      note,
      reference,
      idempotencyKey,
    } = this.validateInput(input);

    const details =
      this.getOperationDetails(operation);

    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          riderId,
          operation,
          amount: amount.toFixed(2),
          note,
          reference,
        }),
      )
      .digest('hex');

    // مفتاح مستقل وفريد عالمياً لحركة المحفظة.
    // المفتاح الأصلي يبقى محفوظاً في IdempotencyRecord.
    const walletTransactionIdempotencyKey =
      createHash('sha256')
        .update(
          JSON.stringify({
            adminId,
            scope: details.scope,
            idempotencyKey,
          }),
        )
        .digest('hex');

    return this.prisma.$transaction(
      async (tx) => {
        // قفل سجل المدير والتحقق من صلاحياته داخل المعاملة.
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

        // فحص مفتاح منع التكرار الأصلي.
        const existing =
          await tx.idempotencyRecord.findUnique({
            where: {
              userId_scope_idempotencyKey: {
                userId: adminId,
                scope: details.scope,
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

          if (existing.responseBody) {
            return existing.responseBody;
          }

          throw new ConflictException(
            'العملية مسجلة مسبقاً ولا تتوفر نتيجة محفوظة. راجع كشف المحفظة قبل إنشاء عملية جديدة.',
          );
        }

        // قفل سجل الراكب لمنع تعارض عمليات المحفظة المتزامنة.
        const lockedRider =
          await tx.$queryRaw<LockedWalletRow[]>(
            Prisma.sql`
              SELECT "id", "walletBalance"
              FROM "User"
              WHERE "id" = ${riderId}
              FOR UPDATE
            `,
          );

        if (lockedRider.length !== 1) {
          throw new NotFoundException(
            'الراكب غير موجود',
          );
        }

        const balanceBefore =
          new Prisma.Decimal(
            lockedRider[0].walletBalance,
          );

        const balanceAfter =
          details.direction === 'CREDIT'
            ? balanceBefore.add(amount)
            : balanceBefore.sub(amount);

        if (balanceAfter.lessThan(0)) {
          throw new BadRequestException(
            'رصيد الراكب غير كافٍ لتنفيذ عملية الخصم',
          );
        }

        // تحديث الرصيد وتسجيل الحركة ضمن المعاملة نفسها.
        await tx.user.update({
          where: {
            id: riderId,
          },
          data: {
            walletBalance: balanceAfter,
          },
        });

        const transaction =
          await tx.riderWalletTransaction.create({
            data: {
              riderId,
              type: details.type,
              amount,
              balanceAfter,
              note,
              reference: reference || null,
              createdBy: adminId,
              idempotencyKey:
                walletTransactionIdempotencyKey,
            },
          });

        // تسجيل التدقيق المالي ضمن المعاملة نفسها.
        const auditMeta: Prisma.InputJsonObject = {
          operation,
          amount: amount.toString(),
          balanceBefore: balanceBefore.toString(),
          balanceAfter: balanceAfter.toString(),
          note,
          reference,
          transactionId: transaction.id,
          idempotencyKey,
        };

        await tx.auditLog.create({
          data: {
            actorId: adminId,
            action: details.auditAction,
            entityType: 'User',
            entityId: riderId,
            meta: auditMeta,
          },
        });

        const response = {
          success: true,
          riderId,
          transactionId: transaction.id,
          operation,
          amount: amount.toString(),
          balanceBefore: balanceBefore.toString(),
          balanceAfter: balanceAfter.toString(),
          createdAt:
            transaction.createdAt.toISOString(),
        };

        // حفظ نتيجة العملية بالمفتاح الأصلي لمنع تكرارها.
        await tx.idempotencyRecord.create({
          data: {
            userId: adminId,
            scope: details.scope,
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

        return response;
      },
      {
        maxWait: 10000,
        timeout: 20000,
      },
    );
  }
}
