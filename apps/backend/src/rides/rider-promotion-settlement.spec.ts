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

import {
  settleRiderPromotionRidePayment,
} from './rider-promotion-settlement';

describe('settleRiderPromotionRidePayment', () => {
  const riderId = 'rider-1';
  const driverId = 'driver-profile-1';
  const rideId = 'ride-1';

  const occurredAt = new Date(
    '2026-12-30T12:00:00.000Z',
  );

  const decimal = (value: number) =>
    new Prisma.Decimal(value);

  const input = {
    riderId,
    driverId,
    rideId,
    finalFare: decimal(50),
    occurredAt,
  };

  let tx: any;

  const createReward = (
    overrides: Record<string, any> = {},
  ) => ({
    id: 'reward-1',
    campaignId: 'campaign-1',
    remainingAmount: decimal(20),
    campaign: {
      budgetAmount: decimal(500),
    },
    ...overrides,
  });

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: riderId,
          promotionalWalletBalance: decimal(30),
        },
      ]),

      user: {
        updateMany: jest.fn().mockResolvedValue({
          count: 1,
        }),
      },

      driverProfile: {
        findUnique: jest.fn().mockResolvedValue({
          walletBalance: decimal(100),
        }),

        update: jest.fn().mockResolvedValue({
          walletBalance: decimal(130),
        }),
      },

      riderPromotionReward: {
        findMany: jest.fn().mockResolvedValue([
          createReward(),
          createReward({
            id: 'reward-2',
            campaignId: 'campaign-2',
            remainingAmount: decimal(10),
            campaign: {
              budgetAmount: decimal(300),
            },
          }),
        ]),

        updateMany: jest.fn().mockResolvedValue({
          count: 1,
        }),
      },

      riderPromotionCampaign: {
        updateMany: jest.fn().mockResolvedValue({
          count: 1,
        }),
      },

      riderPromotionWalletTransaction: {
        create: jest.fn().mockResolvedValue({
          id: 'promotion-wallet-tx-1',
        }),
      },

      riderPromotionCost: {
        create: jest.fn().mockResolvedValue({
          id: 'promotion-cost-1',
        }),

        update: jest.fn().mockResolvedValue({
          id: 'promotion-cost-1',
        }),
      },

      walletTransaction: {
        create: jest.fn().mockResolvedValue({
          id: 'support-wallet-tx-1',
        }),
      },

      auditLog: {
        create: jest.fn().mockResolvedValue({
          id: 'audit-1',
        }),
      },
    };
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('uses promotional balance and returns the remaining rider payment', async () => {
    const result = await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(result.promotionalAmount).toEqual(
      decimal(30),
    );

    expect(result.riderPayableAmount).toEqual(
      decimal(20),
    );

    expect(result.driverWalletBalanceAfter).toEqual(
      decimal(130),
    );

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('locks the rider account before reading promotional rewards', async () => {
    await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);

    expect(
      tx.$queryRaw.mock.invocationCallOrder[0],
    ).toBeLessThan(
      tx.riderPromotionReward.findMany.mock
        .invocationCallOrder[0],
    );
  });

  it('rejects a zero fare', async () => {
    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        {
          ...input,
          finalFare: decimal(0),
        },
      ),
    ).rejects.toThrow(BadRequestException);

    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(
      tx.riderPromotionReward.findMany,
    ).not.toHaveBeenCalled();

    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.driverProfile.update).not.toHaveBeenCalled();
  });

  it('rejects a negative fare', async () => {
    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        {
          ...input,
          finalFare: decimal(-10),
        },
      ),
    ).rejects.toThrow(BadRequestException);

    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it('rejects when the rider account does not exist', async () => {
    tx.$queryRaw.mockResolvedValue([]);

    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(NotFoundException);

    expect(
      tx.riderPromotionReward.findMany,
    ).not.toHaveBeenCalled();

    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.driverProfile.update).not.toHaveBeenCalled();
  });

  it('rejects a negative promotional wallet balance', async () => {
    tx.$queryRaw.mockResolvedValue([
      {
        id: riderId,
        promotionalWalletBalance: decimal(-5),
      },
    ]);

    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(ConflictException);

    expect(
      tx.riderPromotionReward.findMany,
    ).not.toHaveBeenCalled();

    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it('does not change wallets when the promotional balance is zero', async () => {
    tx.$queryRaw.mockResolvedValue([
      {
        id: riderId,
        promotionalWalletBalance: decimal(0),
      },
    ]);

    tx.driverProfile.findUnique.mockResolvedValue({
      walletBalance: decimal(100),
    });

    const result = await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(result.promotionalAmount).toEqual(
      decimal(0),
    );

    expect(result.riderPayableAmount).toEqual(
      decimal(50),
    );

    expect(result.driverWalletBalanceAfter).toEqual(
      decimal(100),
    );

    expect(
      tx.riderPromotionReward.findMany,
    ).not.toHaveBeenCalled();

    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.driverProfile.update).not.toHaveBeenCalled();
    expect(tx.walletTransaction.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects when the driver profile does not exist and there is no promotional balance', async () => {
    tx.$queryRaw.mockResolvedValue([
      {
        id: riderId,
        promotionalWalletBalance: decimal(0),
      },
    ]);

    tx.driverProfile.findUnique.mockResolvedValue(null);

    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(NotFoundException);

    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.walletTransaction.create).not.toHaveBeenCalled();
  });

  it('rejects when registered rewards do not cover the promotional wallet balance', async () => {
    tx.riderPromotionReward.findMany.mockResolvedValue([
      createReward({
        remainingAmount: decimal(10),
      }),
    ]);

    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(ConflictException);

    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.driverProfile.update).not.toHaveBeenCalled();
    expect(tx.walletTransaction.create).not.toHaveBeenCalled();
  });

  it('reads active rewards in FIFO order', async () => {
    await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(
      tx.riderPromotionReward.findMany,
    ).toHaveBeenCalledWith({
      where: {
        riderId,
        status: RiderPromotionRewardStatus.ACTIVE,
        remainingAmount: {
          gt: decimal(0),
        },
        OR: [
          {
            expiresAt: null,
          },
          {
            expiresAt: {
              gt: occurredAt,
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
        campaign: {
          select: {
            budgetAmount: true,
          },
        },
      },
    });
  });

  it('deducts the promotional balance atomically', async () => {
    await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: riderId,
        promotionalWalletBalance: {
          gte: decimal(30),
        },
      },
      data: {
        promotionalWalletBalance: {
          decrement: decimal(30),
        },
      },
    });
  });

  it('rejects when the promotional wallet balance changes during settlement', async () => {
    tx.user.updateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(ConflictException);

    expect(
      tx.riderPromotionReward.updateMany,
    ).not.toHaveBeenCalled();

    expect(tx.driverProfile.update).not.toHaveBeenCalled();
    expect(tx.walletTransaction.create).not.toHaveBeenCalled();
  });

  it('allocates the deduction across rewards in FIFO order', async () => {
    await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(
      tx.riderPromotionReward.updateMany,
    ).toHaveBeenCalledTimes(2);

    expect(
      tx.riderPromotionReward.updateMany,
    ).toHaveBeenNthCalledWith(
      1,
      {
        where: {
          id: 'reward-1',
          riderId,
          status: RiderPromotionRewardStatus.ACTIVE,
          remainingAmount: {
            gte: decimal(20),
          },
        },
        data: {
          remainingAmount: decimal(0),
          status: RiderPromotionRewardStatus.EXHAUSTED,
        },
      },
    );

    expect(
      tx.riderPromotionReward.updateMany,
    ).toHaveBeenNthCalledWith(
      2,
      {
        where: {
          id: 'reward-2',
          riderId,
          status: RiderPromotionRewardStatus.ACTIVE,
          remainingAmount: {
            gte: decimal(10),
          },
        },
        data: {
          remainingAmount: decimal(0),
          status: RiderPromotionRewardStatus.EXHAUSTED,
        },
      },
    );
  });

  it('rejects when a reward changes during allocation', async () => {
    tx.riderPromotionReward.updateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(ConflictException);

    expect(tx.driverProfile.update).not.toHaveBeenCalled();
    expect(tx.walletTransaction.create).not.toHaveBeenCalled();
  });

  it('updates campaign spending without exceeding its budget', async () => {
    await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(
      tx.riderPromotionCampaign.updateMany,
    ).toHaveBeenNthCalledWith(
      1,
      {
        where: {
          id: 'campaign-1',
          spentAmount: {
            lte: decimal(480),
          },
        },
        data: {
          spentAmount: {
            increment: decimal(20),
          },
        },
      },
    );

    expect(
      tx.riderPromotionCampaign.updateMany,
    ).toHaveBeenNthCalledWith(
      2,
      {
        where: {
          id: 'campaign-2',
          spentAmount: {
            lte: decimal(290),
          },
        },
        data: {
          spentAmount: {
            increment: decimal(10),
          },
        },
      },
    );
  });

  it('rejects when a campaign budget cannot cover the reward', async () => {
    tx.riderPromotionCampaign.updateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(ConflictException);

    expect(tx.driverProfile.update).not.toHaveBeenCalled();
    expect(tx.walletTransaction.create).not.toHaveBeenCalled();
  });

  it('records one promotional wallet transaction for each used reward', async () => {
    await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(
      tx.riderPromotionWalletTransaction.create,
    ).toHaveBeenCalledTimes(2);

    expect(
      tx.riderPromotionWalletTransaction.create,
    ).toHaveBeenNthCalledWith(
      1,
      {
        data: {
          riderId,
          type: RiderPromotionWalletTxType.RIDE_DEBIT,
          amount: decimal(20),
          balanceAfter: decimal(10),
          rideId,
          campaignId: 'campaign-1',
          rewardId: 'reward-1',
          idempotencyKey:
            `ride-promo-debit:${rideId}:reward-1`,
          note: `استخدام رصيد ترويجي للرحلة ${rideId}`,
          createdAt: occurredAt,
        },
      },
    );

    expect(
      tx.riderPromotionWalletTransaction.create,
    ).toHaveBeenNthCalledWith(
      2,
      {
        data: {
          riderId,
          type: RiderPromotionWalletTxType.RIDE_DEBIT,
          amount: decimal(10),
          balanceAfter: decimal(0),
          rideId,
          campaignId: 'campaign-2',
          rewardId: 'reward-2',
          idempotencyKey:
            `ride-promo-debit:${rideId}:reward-2`,
          note: `استخدام رصيد ترويجي للرحلة ${rideId}`,
          createdAt: occurredAt,
        },
      },
    );
  });

  it('records an independent promotion cost for each reward', async () => {
    await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(tx.riderPromotionCost.create).toHaveBeenCalledTimes(2);

    expect(tx.riderPromotionCost.create).toHaveBeenNthCalledWith(
      1,
      {
        data: {
          campaignId: 'campaign-1',
          rewardId: 'reward-1',
          riderId,
          driverId,
          rideId,
          amount: decimal(20),
          idempotencyKey:
            `ride-promo-cost:${rideId}:reward-1`,
          createdAt: occurredAt,
        },
      },
    );

    expect(tx.riderPromotionCost.create).toHaveBeenNthCalledWith(
      2,
      {
        data: {
          campaignId: 'campaign-2',
          rewardId: 'reward-2',
          riderId,
          driverId,
          rideId,
          amount: decimal(10),
          idempotencyKey:
            `ride-promo-cost:${rideId}:reward-2`,
          createdAt: occurredAt,
        },
      },
    );
  });

  it('adds promotional support to the driver wallet independently', async () => {
    await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(tx.driverProfile.update).toHaveBeenCalledWith({
      where: {
        id: driverId,
      },
      data: {
        walletBalance: {
          increment: decimal(30),
        },
      },
      select: {
        walletBalance: true,
      },
    });

    expect(tx.walletTransaction.create).toHaveBeenCalledWith({
      data: {
        driverId,
        type: WalletTxType.PROMOTIONAL_SUPPORT,
        amount: decimal(30),
        balanceAfter: decimal(130),
        rideId,
        note: `دعم رصيد ترويجي للرحلة ${rideId}`,
        createdAt: occurredAt,
      },
      select: {
        id: true,
      },
    });
  });

  it('links promotion costs to the driver support transaction', async () => {
    await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(tx.riderPromotionCost.update).toHaveBeenCalledTimes(2);

    expect(tx.riderPromotionCost.update).toHaveBeenNthCalledWith(
      1,
      {
        where: {
          idempotencyKey:
            `ride-promo-cost:${rideId}:reward-1`,
        },
        data: {
          supportWalletTransactionId: 'support-wallet-tx-1',
        },
      },
    );

    expect(tx.riderPromotionCost.update).toHaveBeenNthCalledWith(
      2,
      {
        where: {
          idempotencyKey:
            `ride-promo-cost:${rideId}:reward-2`,
        },
        data: {
          supportWalletTransactionId: 'support-wallet-tx-1',
        },
      },
    );
  });

  it('writes an audit log containing the settlement details', async () => {
    await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: {
        action: 'RIDER_PROMOTIONAL_BALANCE_SETTLED',
        entityType: 'RiderPromotionCost',
        entityId: rideId,
        meta: {
          riderId,
          driverId,
          rideId,
          finalFare: '50',
          promotionalAmount: '30',
          riderPayableAmount: '20',
          driverWalletBalanceAfter: '130',
          rewardCount: 2,
          occurredAt: occurredAt.toISOString(),
        },
        createdAt: occurredAt,
      },
    });
  });

  it('uses promotional balance only up to the final fare', async () => {
    tx.$queryRaw.mockResolvedValue([
      {
        id: riderId,
        promotionalWalletBalance: decimal(30),
      },
    ]);

    const result = await settleRiderPromotionRidePayment(
      tx as unknown as Prisma.TransactionClient,
      {
        ...input,
        finalFare: decimal(15),
      },
    );

    expect(result.promotionalAmount).toEqual(
      decimal(15),
    );

    expect(result.riderPayableAmount).toEqual(
      decimal(0),
    );

    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: riderId,
        promotionalWalletBalance: {
          gte: decimal(15),
        },
      },
      data: {
        promotionalWalletBalance: {
          decrement: decimal(15),
        },
      },
    });
  });

  it('propagates database errors without writing later transactions', async () => {
    const databaseError = new Error(
      'Database update failed',
    );

    tx.user.updateMany.mockRejectedValue(databaseError);

    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(databaseError);

    expect(
      tx.riderPromotionReward.updateMany,
    ).not.toHaveBeenCalled();

    expect(tx.driverProfile.update).not.toHaveBeenCalled();
    expect(tx.walletTransaction.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('does not write an audit log when support wallet creation fails', async () => {
    const databaseError = new Error(
      'Support wallet transaction failed',
    );

    tx.walletTransaction.create.mockRejectedValue(
      databaseError,
    );

    await expect(
      settleRiderPromotionRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(databaseError);

    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
});
