import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import {
  Prisma,
  RiderWalletTxType,
  UserRole,
  UserStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { RiderWalletAdminService } from './rider-wallet-admin.service';

describe('RiderWalletAdminService', () => {
  let service: RiderWalletAdminService;
  let prisma: any;
  let tx: any;

  const adminId = 'admin-1';
  const riderId = 'rider-1';

  const decimal = (value: number) =>
    new Prisma.Decimal(value);

  const activeAdmin = {
    id: adminId,
    role: UserRole.ADMIN,
    status: UserStatus.ACTIVE,
  };

  const validInput = {
    amount: '10.00',
    note: 'Administrative wallet operation',
    reference: 'REF-001',
    idempotencyKey: 'rider-wallet-key-001',
  };

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn()
        .mockResolvedValueOnce([
          { id: adminId },
        ])
        .mockResolvedValueOnce([
          {
            id: riderId,
            walletBalance: decimal(20),
          },
        ]),

      user: {
        findUnique: jest.fn()
          .mockResolvedValue(activeAdmin),
        update: jest.fn()
          .mockResolvedValue({}),
      },

      idempotencyRecord: {
        findUnique: jest.fn()
          .mockResolvedValue(null),
        create: jest.fn()
          .mockResolvedValue({}),
      },

      riderWalletTransaction: {
        create: jest.fn()
          .mockResolvedValue({
            id: 'rider-wallet-tx-1',
            createdAt: new Date(
              '2026-12-27T10:00:00.000Z',
            ),
          }),
      },

      auditLog: {
        create: jest.fn()
          .mockResolvedValue({}),
      },
    };

    prisma = {
      $transaction: jest.fn(
        async (callback: (transaction: any) => unknown) =>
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

  describe('validation', () => {
    it('rejects an invalid amount before starting a transaction', async () => {
      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          {
            ...validInput,
            amount: '-10',
          },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an empty operation note', async () => {
      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          {
            ...validInput,
            note: ' ',
          },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an invalid idempotency key', async () => {
      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          {
            ...validInput,
            idempotencyKey: '',
          },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('authorization', () => {
    it('rejects a user who is not an active admin', async () => {
      tx.user.findUnique.mockResolvedValue({
        id: adminId,
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      });

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          validInput,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(
        tx.idempotencyRecord.findUnique,
      ).not.toHaveBeenCalled();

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
          validInput,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(tx.user.update).not.toHaveBeenCalled();
    });
  });

  describe('wallet operations', () => {
    it('credits the rider wallet for a top up', async () => {
      const result = await service.executeOperation(
        adminId,
        riderId,
        'TOP_UP',
        validInput,
      );

      expect(result).toMatchObject({
        success: true,
        riderId,
        transactionId: 'rider-wallet-tx-1',
        operation: 'TOP_UP',
        amount: '10',
        balanceBefore: '20',
        balanceAfter: '30',
      });

      expect(tx.user.update).toHaveBeenCalledWith({
        where: {
          id: riderId,
        },
        data: {
          walletBalance: decimal(30),
        },
      });

      expect(
        tx.riderWalletTransaction.create,
      ).toHaveBeenCalledWith({
        data: expect.objectContaining({
          riderId,
          type: RiderWalletTxType.TOP_UP,
          amount: decimal(10),
          balanceAfter: decimal(30),
          note: validInput.note,
          reference: validInput.reference,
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

      expect(
        tx.idempotencyRecord.create,
      ).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: adminId,
          scope: 'ADMIN_RIDER_WALLET_TOP_UP',
          idempotencyKey: validInput.idempotencyKey,
          requestHash: expect.any(String),
          responseStatus: 201,
        }),
      });
    });

    it('records an adjustment credit with the correct transaction type', async () => {
      await service.executeOperation(
        adminId,
        riderId,
        'ADJUSTMENT_CREDIT',
        validInput,
      );

      expect(
        tx.riderWalletTransaction.create,
      ).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: RiderWalletTxType.ADJUSTMENT_CREDIT,
          balanceAfter: decimal(30),
        }),
      });

      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'RIDER_WALLET_ADJUSTMENT_CREDIT',
        }),
      });

      expect(
        tx.idempotencyRecord.create,
      ).toHaveBeenCalledWith({
        data: expect.objectContaining({
          scope: 'ADMIN_RIDER_WALLET_ADJUSTMENT_CREDIT',
        }),
      });
    });

    it('debits the rider wallet for an adjustment debit', async () => {
      await service.executeOperation(
        adminId,
        riderId,
        'ADJUSTMENT_DEBIT',
        {
          ...validInput,
          amount: '5.00',
        },
      );

      expect(tx.user.update).toHaveBeenCalledWith({
        where: {
          id: riderId,
        },
        data: {
          walletBalance: decimal(15),
        },
      });

      expect(
        tx.riderWalletTransaction.create,
      ).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: RiderWalletTxType.ADJUSTMENT_DEBIT,
          amount: decimal(5),
          balanceAfter: decimal(15),
        }),
      });

      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'RIDER_WALLET_ADJUSTMENT_DEBIT',
        }),
      });
    });

    it('credits the rider wallet for a refund', async () => {
      await service.executeOperation(
        adminId,
        riderId,
        'REFUND',
        validInput,
      );

      expect(
        tx.riderWalletTransaction.create,
      ).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: RiderWalletTxType.REFUND,
          amount: decimal(10),
          balanceAfter: decimal(30),
        }),
      });

      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'RIDER_WALLET_REFUND',
        }),
      });
    });

    it('rejects a debit that would make the wallet balance negative', async () => {
      tx.$queryRaw.mockReset();

      tx.$queryRaw
        .mockResolvedValueOnce([
          { id: adminId },
        ])
        .mockResolvedValueOnce([
          {
            id: riderId,
            walletBalance: decimal(5),
          },
        ]);

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'ADJUSTMENT_DEBIT',
          {
            ...validInput,
            amount: '10.00',
          },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(tx.user.update).not.toHaveBeenCalled();

      expect(
        tx.riderWalletTransaction.create,
      ).not.toHaveBeenCalled();

      expect(tx.auditLog.create).not.toHaveBeenCalled();

      expect(
        tx.idempotencyRecord.create,
      ).not.toHaveBeenCalled();
    });

    it('rejects an operation when the rider does not exist', async () => {
      tx.$queryRaw.mockReset();

      tx.$queryRaw
        .mockResolvedValueOnce([
          { id: adminId },
        ])
        .mockResolvedValueOnce([]);

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          validInput,
        ),
      ).rejects.toThrow();

      expect(tx.user.update).not.toHaveBeenCalled();

      expect(
        tx.riderWalletTransaction.create,
      ).not.toHaveBeenCalled();
    });
  });

  describe('idempotency', () => {
    it('returns the saved result without executing the operation again', async () => {
      const savedResponse = {
        success: true,
        riderId,
        transactionId: 'rider-wallet-tx-existing',
        operation: 'TOP_UP',
        amount: '10',
        balanceBefore: '20',
        balanceAfter: '30',
        createdAt: '2026-12-27T10:00:00.000Z',
      };

      const crypto = require('crypto');

      const requestHash = crypto
        .createHash('sha256')
        .update(
          JSON.stringify({
            riderId,
            operation: 'TOP_UP',
            amount: '10.00',
            note: validInput.note,
            reference: validInput.reference,
          }),
        )
        .digest('hex');

      tx.idempotencyRecord.findUnique
        .mockResolvedValue({
          requestHash,
          responseBody: savedResponse,
        });

      const result = await service.executeOperation(
        adminId,
        riderId,
        'TOP_UP',
        validInput,
      );

      expect(result).toEqual(savedResponse);

      expect(tx.user.update).not.toHaveBeenCalled();

      expect(
        tx.riderWalletTransaction.create,
      ).not.toHaveBeenCalled();

      expect(tx.auditLog.create).not.toHaveBeenCalled();

      expect(
        tx.idempotencyRecord.create,
      ).not.toHaveBeenCalled();
    });

    it('rejects reuse of an idempotency key for a different request', async () => {
      tx.idempotencyRecord.findUnique
        .mockResolvedValue({
          requestHash: 'different-request-hash',
          responseBody: {
            success: true,
          },
        });

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          validInput,
        ),
      ).rejects.toThrow(ConflictException);

      expect(tx.user.update).not.toHaveBeenCalled();

      expect(
        tx.riderWalletTransaction.create,
      ).not.toHaveBeenCalled();

      expect(tx.auditLog.create).not.toHaveBeenCalled();
    });

    it('rejects an existing idempotency record without a saved response', async () => {
      tx.idempotencyRecord.findUnique
        .mockResolvedValue({
          requestHash: 'matching-request-hash',
          responseBody: null,
        });

      const crypto = require('crypto');

      const requestHash = crypto
        .createHash('sha256')
        .update(
          JSON.stringify({
            riderId,
            operation: 'TOP_UP',
            amount: '10.00',
            note: validInput.note,
            reference: validInput.reference,
          }),
        )
        .digest('hex');

      tx.idempotencyRecord.findUnique
        .mockResolvedValue({
          requestHash,
          responseBody: null,
        });

      await expect(
        service.executeOperation(
          adminId,
          riderId,
          'TOP_UP',
          validInput,
        ),
      ).rejects.toThrow(ConflictException);

      expect(tx.user.update).not.toHaveBeenCalled();

      expect(
        tx.riderWalletTransaction.create,
      ).not.toHaveBeenCalled();
    });
  });
});
