import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
  RiderWalletTxType,
} from '@prisma/client';

export interface RiderWalletRidePaymentInput {
  riderId: string;
  rideId: string;
  driverUserId: string;
  amount: Prisma.Decimal;
  occurredAt: Date;
}

export interface RiderWalletRidePaymentResult {
  transactionId: string;
  balanceAfter: Prisma.Decimal;
}

/**
 * خصم أجرة الرحلة من محفظة الراكب.
 *
 * يجب استدعاء هذه الدالة داخل معاملة Prisma قائمة،
 * حتى يكون الخصم وسجل المحفظة والتدقيق جزءاً من
 * المعاملة نفسها التي تكمل الرحلة وتسجل الدفع.
 *
 * updateMany مع شرط gte يجعل الخصم ذرياً:
 * لا يمكن أن يصبح الرصيد سالباً بسبب عمليتي خصم متزامنتين.
 */
export async function settleRiderWalletRidePayment(
  tx: Prisma.TransactionClient,
  input: RiderWalletRidePaymentInput,
): Promise<RiderWalletRidePaymentResult> {
  if (!input.amount.greaterThan(0)) {
    throw new BadRequestException(
      'قيمة الدفع من محفظة الراكب غير صالحة.',
    );
  }

  const debit = await tx.user.updateMany({
    where: {
      id: input.riderId,
      walletBalance: {
        gte: input.amount,
      },
    },
    data: {
      walletBalance: {
        decrement: input.amount,
      },
    },
  });

  if (debit.count !== 1) {
    const riderExists = await tx.user.findUnique({
      where: {
        id: input.riderId,
      },
      select: {
        id: true,
      },
    });

    if (!riderExists) {
      throw new NotFoundException(
        'حساب الراكب المرتبط بالرحلة غير موجود.',
      );
    }

    throw new BadRequestException(
      'رصيد محفظة الراكب غير كافٍ لإتمام دفع الرحلة.',
    );
  }

  const rider = await tx.user.findUnique({
    where: {
      id: input.riderId,
    },
    select: {
      walletBalance: true,
    },
  });

  if (!rider) {
    throw new NotFoundException(
      'تعذر قراءة رصيد محفظة الراكب بعد الخصم.',
    );
  }

  const walletTransaction =
    await tx.riderWalletTransaction.create({
      data: {
        riderId: input.riderId,
        type: RiderWalletTxType.RIDE_PAYMENT,
        amount: input.amount,
        balanceAfter: rider.walletBalance,
        rideId: input.rideId,
        note: `دفع أجرة الرحلة ${input.rideId}`,
        reference: input.rideId,
        idempotencyKey: `ride-payment:${input.rideId}`,
      },
      select: {
        id: true,
      },
    });

  const auditMeta: Prisma.InputJsonObject = {
    riderId: input.riderId,
    rideId: input.rideId,
    driverUserId: input.driverUserId,
    amount: input.amount.toString(),
    balanceAfter: rider.walletBalance.toString(),
    paymentMethod: 'WALLET',
    occurredAt: input.occurredAt.toISOString(),
  };

  await tx.auditLog.create({
    data: {
      actorId: input.driverUserId,
      action: 'RIDER_WALLET_RIDE_PAYMENT_DEBITED',
      entityType: 'RiderWalletTransaction',
      entityId: walletTransaction.id,
      meta: auditMeta,
    },
  });

  return {
    transactionId: walletTransaction.id,
    balanceAfter: rider.walletBalance,
  };
}
