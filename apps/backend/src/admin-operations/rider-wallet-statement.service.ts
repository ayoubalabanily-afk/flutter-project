import {
  BadRequestException,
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

import { PrismaService } from '../prisma/prisma.service';

interface RiderStatementInput {
  dateFrom?: Date;
  dateTo?: Date;
  type?: RiderWalletTxType;
  page?: number;
  limit?: number;
}

@Injectable()
export class RiderWalletStatementService {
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
  }

  private validateId(value: string) {
    if (
      typeof value !== 'string' ||
      value.trim().length === 0 ||
      value.length > 128
    ) {
      throw new BadRequestException(
        'معرّف الراكب غير صالح',
      );
    }

    return value.trim();
  }

  private normalizePagination(
    input: RiderStatementInput,
  ) {
    const page = input.page ?? 1;
    const limit = input.limit ?? 20;

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException(
        'بيانات تقسيم النتائج غير صالحة',
      );
    }

    return {
      page,
      limit,
      skip: (page - 1) * limit,
    };
  }

  async getStatement(
    adminId: string,
    riderId: string,
    input: RiderStatementInput = {},
  ) {
    await this.ensureAdmin(adminId);

    const validatedRiderId =
      this.validateId(riderId);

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

    const pagination =
      this.normalizePagination(input);

    const rider = await this.prisma.user.findFirst({
      where: {
        id: validatedRiderId,
        role: UserRole.RIDER,
      },
      select: {
        id: true,
        fullName: true,
        phone: true,
        status: true,
        walletBalance: true,
        createdAt: true,
      },
    });

    if (!rider) {
      throw new NotFoundException(
        'الراكب غير موجود',
      );
    }

    const where: Prisma.RiderWalletTransactionWhereInput = {
      riderId: validatedRiderId,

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
    };

    const [transactions, total] =
      await this.prisma.$transaction([
        this.prisma.riderWalletTransaction.findMany({
          where,
          orderBy: [
            { createdAt: 'desc' },
            { id: 'desc' },
          ],
          skip: pagination.skip,
          take: pagination.limit,
          select: {
            id: true,
            type: true,
            amount: true,
            balanceAfter: true,
            rideId: true,
            note: true,
            reference: true,
            createdBy: true,
            idempotencyKey: true,
            createdAt: true,
            ride: {
              select: {
                id: true,
                status: true,
                estimatedFare: true,
                finalFare: true,
                paymentMethod: true,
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
            },
          },
        }),

        this.prisma.riderWalletTransaction.count({
          where,
        }),
      ]);

    return {
      rider: {
        id: rider.id,
        fullName: rider.fullName,
        phone: rider.phone,
        status: rider.status,
        walletBalance:
          rider.walletBalance.toString(),
        createdAt:
          rider.createdAt.toISOString(),
      },

      transactions: {
        items: transactions.map((item) => ({
          id: item.id,
          type: item.type,
          amount: item.amount.toString(),
          balanceAfter:
            item.balanceAfter.toString(),
          rideId: item.rideId,
          note: item.note,
          reference: item.reference,
          createdBy: item.createdBy,
          createdAt:
            item.createdAt.toISOString(),

          ride: item.ride
            ? {
                id: item.ride.id,
                status: item.ride.status,
                fare: (
                  item.ride.finalFare ??
                  item.ride.estimatedFare
                ).toString(),
                paymentMethod:
                  item.ride.paymentMethod,
                completedAt:
                  item.ride.completedAt
                    ?.toISOString() ?? null,
                payment: item.ride.payment
                  ? {
                      amount:
                        item.ride.payment.amount.toString(),
                      method:
                        item.ride.payment.method,
                      status:
                        item.ride.payment.status,
                      paidAt:
                        item.ride.payment.paidAt
                          ?.toISOString() ?? null,
                    }
                  : null,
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
      },
    };
  }
}
