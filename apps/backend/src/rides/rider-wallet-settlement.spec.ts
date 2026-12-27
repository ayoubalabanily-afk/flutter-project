
import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
  RiderWalletTxType,
} from '@prisma/client';

import {
  settleRiderWalletRidePayment,
} from './rider-wallet-settlement';

describe('settleRiderWalletRidePayment', () => {
  const riderId = 'rider-1';
  const rideId = 'ride-1';
  const driverUserId = 'driver-user-1';

  const amount = new Prisma.Decimal(25);
  const balanceAfter = new Prisma.Decimal(75);
  const occurredAt = new Date('2026-12-27T00:00:00.000Z');

  let tx: any;

  const input = {
    riderId,
    rideId,
    driverUserId,
    amount,
    occurredAt,
  };

  beforeEach(() => {
    tx = {
      user: {
        updateMany: jest.fn().mockResolvedValue({
          count: 1,
        }),
        findUnique: jest.fn().mockResolvedValue({
          walletBalance: balanceAfter,
        }),
      },
      riderWalletTransaction: {
        create: jest.fn().mockResolvedValue({
          id: 'rider-wallet-tx-1',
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

  it('deducts the ride fare and records the wallet transaction and audit log', async () => {
    const result = await settleRiderWalletRidePayment(
      tx as unknown as Prisma.TransactionClient,
      input,
    );

    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: riderId,
        walletBalance: {
          gte: amount,
        },
      },
      data: {
        walletBalance: {
          decrement: amount,
        },
      },
    });

    expect(tx.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: riderId,
      },
      select: {
        walletBalance: true,
      },
    });

    expect(tx.riderWalletTransaction.create).toHaveBeenCalledWith({
      data: {
        riderId,
        type: RiderWalletTxType.RIDE_PAYMENT,
        amount,
        balanceAfter,
        rideId,
        note: `دفع أجرة الرحلة ${rideId}`,
        reference: rideId,
        idempotencyKey: `ride-payment:${rideId}`,
      },
      select: {
        id: true,
      },
    });

    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: {
        actorId: driverUserId,
        action: 'RIDER_WALLET_RIDE_PAYMENT_DEBITED',
        entityType: 'RiderWalletTransaction',
        entityId: 'rider-wallet-tx-1',
        meta: {
          riderId,
          rideId,
          driverUserId,
          amount: '25',
          balanceAfter: '75',
          paymentMethod: 'WALLET',
          occurredAt: occurredAt.toISOString(),
        },
      },
    });

    expect(result).toEqual({
      transactionId: 'rider-wallet-tx-1',
      balanceAfter,
    });
  });

  it('rejects a zero payment amount without changing the wallet', async () => {
    await expect(
      settleRiderWalletRidePayment(
        tx as unknown as Prisma.TransactionClient,
        {
          ...input,
          amount: new Prisma.Decimal(0),
        },
      ),
    ).rejects.toThrow(BadRequestException);

    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects a negative payment amount without changing the wallet', async () => {
    await expect(
      settleRiderWalletRidePayment(
        tx as unknown as Prisma.TransactionClient,
        {
          ...input,
          amount: new Prisma.Decimal(-5),
        },
      ),
    ).rejects.toThrow(BadRequestException);

    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects payment when the rider does not exist', async () => {
    tx.user.updateMany.mockResolvedValue({
      count: 0,
    });

    tx.user.findUnique.mockResolvedValue(null);

    await expect(
      settleRiderWalletRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(NotFoundException);

    expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects payment when the rider wallet balance is insufficient', async () => {
    tx.user.updateMany.mockResolvedValue({
      count: 0,
    });

    tx.user.findUnique.mockResolvedValue({
      id: riderId,
    });

    await expect(
      settleRiderWalletRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(tx.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: riderId,
          walletBalance: {
            gte: amount,
          },
        }),
      }),
    );

    expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects when the wallet balance cannot be read after deduction', async () => {
    tx.user.findUnique.mockResolvedValue(null);

    await expect(
      settleRiderWalletRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(NotFoundException);

    expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('propagates wallet transaction creation failures without writing an audit log', async () => {
    const databaseError = new Error(
      'Unique constraint violation',
    );

    tx.riderWalletTransaction.create.mockRejectedValue(
      databaseError,
    );

    await expect(
      settleRiderWalletRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(databaseError);

    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('does not write an audit log if the wallet deduction fails', async () => {
    const databaseError = new Error(
      'Database update failed',
    );

    tx.user.updateMany.mockRejectedValue(databaseError);

    await expect(
      settleRiderWalletRidePayment(
        tx as unknown as Prisma.TransactionClient,
        input,
      ),
    ).rejects.toThrow(databaseError);

    expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
});
