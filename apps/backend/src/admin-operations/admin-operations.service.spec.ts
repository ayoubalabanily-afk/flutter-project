import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
import {
  RiderWalletAdminService,
  RiderWalletAdminOperation,
} from './rider-wallet-admin.service';

describe('RiderWalletAdminService', () => {
  let service: RiderWalletAdminService;
  let prisma: any;
  let tx: any;

  const adminId = 'admin-1';
  const riderId = 'rider-1';
  const createdAt = new Date('2026-12-27T10:00:00.000Z');

  const decimal = (value: number | string) =>
    new Prisma.Decimal(value);

  const activeAdmin = {
    id: adminId,
    role: UserRole.ADMIN,
    status: UserStatus.ACTIVE,
  };

  const input = {
    amount: '25.50',
    note: 'عملية مالية إدارية',
    reference: 'REF-001',
    idempotencyKey: 'request-key-001',
  };

  const transactionRecord = {
    id: 'wallet-tx-1',
    createdAt,
  };

  const response = {
    success: true,
    riderId,
    transactionId: 'wallet-tx-1',
    operation: 'TOP_UP',
    amount: '25.5',
    balanceBefore: '100',
    balanceAfter: '125.5',
    createdAt: createdAt.toISOString(),
  };

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn()
        .mockResolvedValueOnce([{ id: adminId }])
        .mockResolvedValueOnce([
          {
            id: riderId,
            walletBalance: decimal(100),
          },
        ]),

      user: {
        findUnique: jest.fn().mockResolvedValue(activeAdmin),
        update: jest.fn().mockResolvedValue({ id: riderId }),
      },

      idempotencyRecord: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'idem-1' }),
      },

      riderWalletTransaction: {
        create: jest.fn().mockResolvedValue(transactionRecord),
      },

      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };

    prisma = {
      $transaction: jest.fn(
        async (callback: (transaction: any) => Promise<unknown>) =>
          callback(tx),
      ),
    };

    service = new RiderWalletAdminService(
      prisma as unknown as PrismaService,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('successful operations', () => {
    it('tops up the rider wallet and records the operation', async () => {
      const result = await service.executeOperation(
        adminId,
        riderId,
        'TOP_UP',
        input,
      );

      expect(result).toEqual(response);

      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: riderId },
        data: {
          walletBalance: decimal('125.50'),
        },
      });

      expect(tx.riderWalletTransaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          riderId,
          type: RiderWalletTxType.TOP_UP,
          amount: decimal('25.50'),
          balanceAfter: decimal('125.50'),
          note: input.note,
          reference: input.reference,
          createdBy: adminId,
          idempotencyKey: expect.any(String),
        }),
      });

      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actorId: adminId,
          action: 'RIDER_WALLET_TOP_UP',
          entityType: 'User',
          entityId: riderId,
        }),
      });

      expect(tx.idempotencyRecord.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: adminId,
          scope: 'ADMIN_RIDER_WALLET_TOP_UP',
          idempotencyKey: input.idempotencyKey,
          requestHash: expect.any(String),
          responseStatus: 201,
        }),
      });
    });

    it.each([
      [
        'ADJUSTMENT_CREDIT',
        RiderWalletTxType.ADJUSTMENT_CREDIT,
        'RIDER_WALLET_ADJUSTMENT_CREDIT',
        '125.5',
      ],
      [
        'REFUND',
        RiderWalletTxType.REFUND,
        'RIDER_WALLET_REFUND',
        '125.5',
      ],
    ] as const)(
      'executes %s as a credit operation',
      async (operation, type, auditAction, expectedBalance) => {
        const result = await service.executeOperation(
          adminId,
          riderId,
          operation,
          input,
        );

        expect(result.balanceAfter).toBe(expectedBalance);

        expect(tx.riderWalletTransaction.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            type,
            balanceAfter: decimal(expectedBalance),
          }),
        });

        expect(tx.auditLog.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            action: auditAction,
          }),
        });
      },
    );

    it('executes ADJUSTMENT_DEBIT without allowing a negative balance', async () => {
      const result = await service.executeOperation(
        adminId,
        riderId,
        'ADJUSTMENT_DEBIT',
        input,
      );

      expect(result.balanceBefore).toBe('100');
      expect(result.balanceAfter).toBe('74.5');

      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: riderId },
        data: {
          walletBalance: decimal('74.50'),
        },
      });

      expect(tx.riderWalletTransaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: RiderWalletTxType.ADJUSTMENT_DEBIT,
          amount: decimal('25.50'),
          balanceAfter: decimal('74.50'),
        }),
      });

      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'RIDER_WALLET_ADJUSTMENT_DEBIT',
        }),
      });
    });

    it('stores the original idempotency key separately from the wallet transaction key', async () => {
      await service.executeOperation(
        adminId,
        riderId,
        'TOP_UP',
        input,
      );

      const walletData =
        tx.riderWalletTransaction.create.mock.calls[0][0].data;

      const idempotencyData =
        tx.idempotencyRecord.create.mock.calls[0][0].data;

      const expectedWalletKey = createHash('sha256')
        .update(
          JSON.stringify({
            adminId,
            scope: 'ADMIN_RIDER_WALLET_TOP_UP',
            idempotencyKey: input.idempotencyKey,
          }),
        )
        .digest('hex');

      expect(walletData.idempotencyKey).toBe(expectedWalletKey);
      expect(walletData.idempotencyKey).not.toBe(input.idempotencyKey);
      expect(idempotencyData.idempotencyKey).toBe(input.idempotencyKey);
    });

    it('locks the admin and rider records inside the transaction', async () => {
      await service.executeOperation(
        adminId,
        riderId,
        'TOP_UP',
        input,
      );

      expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
      expect(tx.user.findUnique).toHaveBeenCalledWith({
        where: { id: adminId },
        select: {
          id: true,
          role: true,
          status: true,
        },
      });
    });
  });

  describe('authorization', () => {
    it('rejects when the admin record does not exist', async () => {
      tx.$queryRaw.mockReset().mockResolvedValueOnce([]);

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          input,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    });

    it('rejects a user who is not an admin', async () => {
      tx.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role: UserRole.USER,
      });

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          input,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(tx.user.update).not.toHaveBeenCalled();
    });

    it('rejects a suspended admin', async () => {
      tx.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        status: UserStatus.SUSPENDED,
      });

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          input,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    });
  });

  describe('validation', () => {
    it.each([
      ['zero amount', '0'],
      ['negative amount', '-10'],
      ['invalid amount', 'abc'],
      ['too many decimal places', '10.999'],
      ['amount above limit', '1000000.01'],
      ['empty amount', ''],
    ])('rejects %s', async (_description, amount) => {
      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          {
            ...input,
            amount,
          },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects a note shorter than three characters', async () => {
      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          {
            ...input,
            note: 'ab',
          },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an empty idempotency key', async () => {
      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          {
            ...input,
            idempotencyKey: '',
          },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an invalid admin identifier', async () => {
      await expect(
        service.executeOperation(
          ' ',
          riderId,
          'TOP_UP',
          input,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an invalid rider identifier', async () => {
      await expect(
        service.executeOperation(
          adminId,
          ' ',
          'TOP_UP',
          input,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('rider wallet balance', () => {
    it('rejects an operation when the rider does not exist', async () => {
      tx.$queryRaw
        .mockReset()
        .mockResolvedValueOnce([{ id: adminId }])
        .mockResolvedValueOnce([]);

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          input,
        ),
      ).rejects.toThrow(NotFoundException);

      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    });

    it('rejects a debit that exceeds the available balance', async () => {
      tx.$queryRaw
        .mockReset()
        .mockResolvedValueOnce([{ id: adminId }])
        .mockResolvedValueOnce([
          {
            id: riderId,
            walletBalance: decimal(10),
          },
        ]);

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'ADJUSTMENT_DEBIT',
          input,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    });

    it('allows a debit equal to the complete available balance', async () => {
      tx.$queryRaw
        .mockReset()
        .mockResolvedValueOnce([{ id: adminId }])
        .mockResolvedValueOnce([
          {
            id: riderId,
            walletBalance: decimal('25.50'),
          },
        ]);

      const result = await service.executeOperation(
        adminId,
        riderId,
        'ADJUSTMENT_DEBIT',
        input,
      );

      expect(result.balanceAfter).toBe('0');

      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: riderId },
        data: {
          walletBalance: decimal('0'),
        },
      });
    });
  });

  describe('idempotency', () => {
    it('returns the saved response without repeating the operation', async () => {
      tx.idempotencyRecord.findUnique.mockResolvedValue({
        requestHash: createHash('sha256')
          .update(
            JSON.stringify({
              riderId,
              operation: 'TOP_UP',
              amount: '25.50',
              note: input.note,
              reference: input.reference,
            }),
          )
          .digest('hex'),
        responseBody: response,
      });

      const result = await service.executeOperation(
        adminId,
        riderId,
        'TOP_UP',
        input,
      );

      expect(result).toEqual(response);

      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
      expect(tx.auditLog.create).not.toHaveBeenCalled();
      expect(tx.idempotencyRecord.create).not.toHaveBeenCalled();
    });

    it('rejects reuse of an idempotency key for a different request', async () => {
      tx.idempotencyRecord.findUnique.mockResolvedValue({
        requestHash: 'different-request-hash',
        responseBody: response,
      });

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          input,
        ),
      ).rejects.toThrow(ConflictException);

      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    });

    it('rejects an existing idempotency record without a saved response', async () => {
      tx.idempotencyRecord.findUnique.mockResolvedValue({
        requestHash: createHash('sha256')
          .update(
            JSON.stringify({
              riderId,
              operation: 'TOP_UP',
              amount: '25.50',
              note: input.note,
              reference: input.reference,
            }),
          )
          .digest('hex'),
        responseBody: null,
      });

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          input,
        ),
      ).rejects.toThrow(ConflictException);

      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.riderWalletTransaction.create).not.toHaveBeenCalled();
    });
  });

  describe('transaction failures', () => {
    it('propagates an audit log failure so the database transaction can roll back', async () => {
      tx.auditLog.create.mockRejectedValue(
        new Error('Audit log write failed'),
      );

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          input,
        ),
      ).rejects.toThrow('Audit log write failed');

      expect(tx.user.update).toHaveBeenCalled();
      expect(tx.riderWalletTransaction.create).toHaveBeenCalled();
      expect(tx.idempotencyRecord.create).not.toHaveBeenCalled();
    });

    it('propagates an idempotency record failure', async () => {
      tx.idempotencyRecord.create.mockRejectedValue(
        new Error('Idempotency record write failed'),
      );

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          input,
        ),
      ).rejects.toThrow('Idempotency record write failed');

      expect(tx.user.update).toHaveBeenCalled();
      expect(tx.riderWalletTransaction.create).toHaveBeenCalled();
      expect(tx.auditLog.create).toHaveBeenCalled();
    });
  });
});
