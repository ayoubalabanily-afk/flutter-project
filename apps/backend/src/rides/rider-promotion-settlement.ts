import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
  RiderPromotionRewardStatus,
  RiderPromotionWalletTxType,
  WalletTxType,
} from '@prisma/client';

export interface RiderPromotionRideSettlementInput {
  riderId: string;
  driverId: string;
  rideId: string;
  finalFare: Prisma.Decimal;
  occurredAt: Date;
}

export interface RiderPromotionRideSettlementResult {
  promotionalAmount: Prisma.Decimal;
  riderPayableAmount: Prisma.Decimal;
  driverWalletBalanceAfter: Prisma.Decimal;
}

const ZERO = new Prisma.Decimal(0);

function decimal(value: Prisma.Decimal | string | number): Prisma.Decimal {
  return new Prisma.Decimal(value);
}

/**
 * تسوية الرصيد الترويجي للراكب عند إكمال الرحلة.
 *
 * - لا يغيّر السعر الأصلي المحفوظ للرحلة.
 * - لا يغيّر أساس احتساب العمولة.
 * - يخصم الرصيد الترويجي من محفظة الراكب الترويجية فقط.
 * - يضيف قيمة الدعم إلى محفظة السائق بقيد مستقل.
 * - يسجل استهلاك كل مكافأة على حدة.
 * - جميع العمليات تتم داخل معاملة إكمال الرحلة نفسها.
 */
export async function settleRiderPromotionRidePayment(
  tx: Prisma.TransactionClient,
  input: RiderPromotionRideSettlementInput,
): Promise<RiderPromotionRideSettlementResult> {
  if (!input.finalFare.greaterThan(ZERO)) {
    throw new BadRequestException(
      'قيمة الرحلة غير صالحة لتسوية الرصيد الترويجي.',
    );
  }

  // قفل حساب الراكب لمنع تزامن استهلاك الرصيد الترويجي.
  const lockedRider = await tx.$queryRaw<
    Array<{
      id: string;
      promotionalWalletBalance: Prisma.Decimal;
    }>
  >(
    Prisma.sql`
      SELECT
        "id",
        "promotionalWalletBalance"
      FROM "User"
      WHERE "id" = ${input.riderId}
      FOR UPDATE
    `,
  );

  if (lockedRider.length !== 1) {
    throw new NotFoundException(
      'حساب الراكب غير موجود لتسوية الرصيد الترويجي.',
    );
  }

  const promotionalBalance = decimal(
    lockedRider[0].promotionalWalletBalance,
  );

  if (promotionalBalance.lessThan(ZERO)) {
    throw new ConflictException(
      'رصيد الراكب الترويجي غير صالح.',
    );
  }

  const promotionalAmount = Prisma.Decimal.min(
    promotionalBalance,
    input.finalFare,
  );

  const riderPayableAmount = input.finalFare.sub(
    promotionalAmount,
  );

  // لا يوجد رصيد ترويجي للاستخدام.
  if (!promotionalAmount.greaterThan(ZERO)) {
    const driver = await tx.driverProfile.findUnique({
      where: {
        id: input.driverId,
      },
      select: {
        walletBalance: true,
      },
    });

    if (!driver) {
      throw new NotFoundException(
        'ملف السائق غير موجود.',
      );
    }

    return {
      promotionalAmount: ZERO,
      riderPayableAmount,
      driverWalletBalanceAfter: driver.walletBalance,
    };
  }

  // قراءة المكافآت الفعالة حسب الأقدمية لاستهلاكها بالترتيب.
  const rewards = await tx.riderPromotionReward.findMany({
    where: {
      riderId: input.riderId,
      status: RiderPromotionRewardStatus.ACTIVE,
      remainingAmount: {
        gt: ZERO,
      },
      OR: [
        {
          expiresAt: null,
        },
        {
          expiresAt: {
            gt: input.occurredAt,
          },
        },
      ],
    },
    orderBy: [
      {
        createdAt: 'asc',
      },
      {
        id: 'asc',
      },
    ],
    select: {
      id: true,
      campaignId: true,
      remainingAmount: true,
    },
  });

  const availableRewardBalance = rewards.reduce(
    (total, reward) =>
      total.add(decimal(reward.remainingAmount)),
    ZERO,
  );

  // لا نسمح بخصم رصيد إجمالي لا يقابله رصيد مكافآت مسجل.
  if (availableRewardBalance.lessThan(promotionalAmount)) {
    throw new ConflictException(
      'رصيد المحفظة الترويجية لا يتطابق مع أرصدة المكافآت المسجلة. أوقفت التسوية لحماية الأرصدة.',
    );
  }

  let remainingToUse = promotionalAmount;
  let aggregateBalanceAfter = promotionalBalance;

  const allocations: Array<{
    rewardId: string;
    campaignId: string;
    amount: Prisma.Decimal;
    remainingAmount: Prisma.Decimal;
    balanceAfter: Prisma.Decimal;
  }> = [];

  for (const reward of rewards) {
    if (!remainingToUse.greaterThan(ZERO)) {
      break;
    }

    const rewardBalance = decimal(reward.remainingAmount);

    const allocation = Prisma.Decimal.min(
      rewardBalance,
      remainingToUse,
    );

    if (!allocation.greaterThan(ZERO)) {
      continue;
    }

    const remainingRewardBalance = rewardBalance.sub(
      allocation,
    );

    aggregateBalanceAfter = aggregateBalanceAfter.sub(
      allocation,
    );

    allocations.push({
      rewardId: reward.id,
      campaignId: reward.campaignId,
      amount: allocation,
      remainingAmount: remainingRewardBalance,
      balanceAfter: aggregateBalanceAfter,
    });

    remainingToUse = remainingToUse.sub(allocation);
  }

  if (remainingToUse.greaterThan(ZERO)) {
    throw new ConflictException(
      'تعذر توزيع الرصيد الترويجي على المكافآت المسجلة.',
    );
  }

  // خصم إجمالي الرصيد الترويجي من حساب الراكب بصورة ذرية.
  const riderDebit = await tx.user.updateMany({
    where: {
      id: input.riderId,
      promotionalWalletBalance: {
        gte: promotionalAmount,
      },
    },
    data: {
      promotionalWalletBalance: {
        decrement: promotionalAmount,
      },
    },
  });

  if (riderDebit.count !== 1) {
    throw new ConflictException(
      'تغير رصيد الراكب الترويجي أثناء التسوية. حاول تحديث بيانات الرحلة.',
    );
  }

  // تحديث المكافآت وتسجيل حركة مستقلة لكل مكافأة مستخدمة.
  for (const allocation of allocations) {
    const rewardUpdate =
      await tx.riderPromotionReward.updateMany({
        where: {
          id: allocation.rewardId,
          riderId: input.riderId,
          status: RiderPromotionRewardStatus.ACTIVE,
          remainingAmount: {
            gte: allocation.amount,
          },
        },
        data: {
          remainingAmount: allocation.remainingAmount,
          status: allocation.remainingAmount.equals(ZERO)
            ? RiderPromotionRewardStatus.EXHAUSTED
            : RiderPromotionRewardStatus.ACTIVE,
        },
      });

    if (rewardUpdate.count !== 1) {
      throw new ConflictException(
        'تغير رصيد إحدى المكافآت أثناء التسوية.',
      );
    }

    await tx.riderPromotionWalletTransaction.create({
      data: {
        riderId: input.riderId,
        type: RiderPromotionWalletTxType.RIDE_DEBIT,
        amount: allocation.amount,
        balanceAfter: allocation.balanceAfter,
        rideId: input.rideId,
        campaignId: allocation.campaignId,
        rewardId: allocation.rewardId,
        idempotencyKey:
          `ride-promo-debit:${input.rideId}:${allocation.rewardId}`,
        note: `استخدام رصيد ترويجي للرحلة ${input.rideId}`,
        createdAt: input.occurredAt,
      },
    });

    // دفتر مستقل لتكلفة دعم الشركة.
    await tx.riderPromotionCost.create({
      data: {
        campaignId: allocation.campaignId,
        rewardId: allocation.rewardId,
        riderId: input.riderId,
        driverId: input.driverId,
        rideId: input.rideId,
        amount: allocation.amount,
        idempotencyKey:
          `ride-promo-cost:${input.rideId}:${allocation.rewardId}`,
        createdAt: input.occurredAt,
      },
    });
  }

  // إضافة دعم الشركة إلى محفظة السائق.
  // لا يتم تغيير سياسة الرصيد السالب أو حد الائتمان.
  const driverUpdate = await tx.driverProfile.update({
    where: {
      id: input.driverId,
    },
    data: {
      walletBalance: {
        increment: promotionalAmount,
      },
    },
    select: {
      walletBalance: true,
    },
  });

  // حركة مستقلة عن العمولة وعن حساب إدارة مشوار.
  const supportTransaction =
    await tx.walletTransaction.create({
      data: {
        driverId: input.driverId,
        type: WalletTxType.PROMOTIONAL_SUPPORT,
        amount: promotionalAmount,
        balanceAfter: driverUpdate.walletBalance,
        rideId: input.rideId,
        note: `دعم رصيد ترويجي للرحلة ${input.rideId}`,
        createdAt: input.occurredAt,
      },
      select: {
        id: true,
      },
    });

  // ربط تكلفة كل مكافأة بحركة دعم السائق نفسها.
  for (const allocation of allocations) {
    await tx.riderPromotionCost.update({
      where: {
        idempotencyKey:
          `ride-promo-cost:${input.rideId}:${allocation.rewardId}`,
      },
      data: {
        supportWalletTransactionId: supportTransaction.id,
      },
    });
  }

  const auditMeta: Prisma.InputJsonObject = {
    riderId: input.riderId,
    driverId: input.driverId,
    rideId: input.rideId,
    finalFare: input.finalFare.toString(),
    promotionalAmount: promotionalAmount.toString(),
    riderPayableAmount: riderPayableAmount.toString(),
    driverWalletBalanceAfter:
      driverUpdate.walletBalance.toString(),
    rewardCount: allocations.length,
    occurredAt: input.occurredAt.toISOString(),
  };

  await tx.auditLog.create({
    data: {
      action: 'RIDER_PROMOTIONAL_BALANCE_SETTLED',
      entityType: 'RiderPromotionCost',
      entityId: input.rideId,
      meta: auditMeta,
      createdAt: input.occurredAt,
    },
  });

  return {
    promotionalAmount,
    riderPayableAmount,
    driverWalletBalanceAfter: driverUpdate.walletBalance,
  };
}
