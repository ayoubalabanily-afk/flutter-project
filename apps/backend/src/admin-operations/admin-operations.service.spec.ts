
import {
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import {
  CommissionLedgerType,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  RideStatus,
  UserRole,
  UserStatus,
  WalletTxType,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { AdminOperationsService } from './admin-operations.service';

describe('AdminOperationsService', () => {
  let service: AdminOperationsService;
  let prisma: any;

  const adminId = 'admin-1';
  const driverId = 'driver-1';

  const decimal = (value: number) =>
    new Prisma.Decimal(value);

  const activeAdmin = {
    id: adminId,
    role: UserRole.ADMIN,
    status: UserStatus.ACTIVE,
  };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(activeAdmin),
        findMany: jest.fn().mockResolvedValue([]),
      },

      platformFinancialSettings: {
        findUnique: jest.fn(),
      },

      payment: {
        aggregate: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },

      driverProfile: {
        aggregate: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },

      commissionLedger: {
        aggregate: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },

      walletTransaction: {
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
      },

      auditLog: {
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
      },

      ride: {
        findMany: jest.fn(),
        count: jest.fn(),
      },

      $transaction: jest.fn(),
    };

    service = new AdminOperationsService(
      prisma as unknown as PrismaService,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('admin authorization', () => {
    it('rejects a user who is not an active admin', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: adminId,
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      });

      await expect(
        service.getOverview(adminId),
      ).rejects.toThrow(ForbiddenException);

      expect(
        prisma.platformFinancialSettings.findUnique,
      ).not.toHaveBeenCalled();
    });

    it('rejects a suspended admin', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        status: UserStatus.SUSPENDED,
      });

      await expect(
        service.getOverview(adminId),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getOverview', () => {
    it('counts only paid cash payments for completed rides', async () => {
      prisma.platformFinancialSettings.findUnique.mockResolvedValue({
        driverCreditLimit: decimal(-30),
      });

      prisma.payment.aggregate
        .mockResolvedValueOnce({
          _count: { _all: 8 },
          _sum: { amount: decimal(240) },
        })
        .mockResolvedValueOnce({
          _count: { _all: 6 },
          _sum: { amount: decimal(180) },
        });

      prisma.payment.count
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(1);

      prisma.driverProfile.aggregate.mockResolvedValue({
        _sum: {
          walletBalance: decimal(-45),
        },
      });

      prisma.commissionLedger.aggregate.mockResolvedValue({
        _sum: {
          amount: decimal(35),
        },
      });

      prisma.driverProfile.count
        .mockResolvedValueOnce(12)
        .mockResolvedValueOnce(3);

      prisma.walletTransaction.findMany.mockResolvedValue([]);

      const result = await service.getOverview(adminId);

      expect(result.cashPayments).toEqual({
        paidCount: 8,
        paidAmount: '240',
        pendingCount: 2,
        failedCount: 1,
        completedCount: 6,
        completedAmount: '180',
      });

      expect(result.drivers).toEqual({
        total: 12,
        belowCreditLimit: 3,
        creditLimit: '-30',
      });

      expect(result.finance).toEqual({
        totalWalletBalance: '-45',
        totalChargedCommissions: '35',
      });

      expect(prisma.payment.aggregate).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: {
            method: PaymentMethod.CASH,
            status: PaymentStatus.PAID,
            ride: {
              status: RideStatus.COMPLETED,
            },
          },
        }),
      );
    });

    it('uses zero values when financial settings or totals are missing', async () => {
      prisma.platformFinancialSettings.findUnique.mockResolvedValue(null);

      prisma.payment.aggregate.mockResolvedValue({
        _count: { _all: 0 },
        _sum: { amount: null },
      });

      prisma.payment.count.mockResolvedValue(0);

      prisma.driverProfile.aggregate.mockResolvedValue({
        _sum: { walletBalance: null },
      });

      prisma.commissionLedger.aggregate.mockResolvedValue({
        _sum: { amount: null },
      });

      prisma.driverProfile.count.mockResolvedValue(0);
      prisma.walletTransaction.findMany.mockResolvedValue([]);

      const result = await service.getOverview(adminId);

      expect(result.cashPayments.paidAmount).toBe('0');
      expect(result.cashPayments.completedAmount).toBe('0');
      expect(result.drivers.creditLimit).toBe('0');
      expect(result.drivers.belowCreditLimit).toBe(0);
      expect(result.finance.totalWalletBalance).toBe('0');
      expect(result.finance.totalChargedCommissions).toBe('0');

      expect(prisma.driverProfile.count).toHaveBeenCalledTimes(1);
    });
  });

  describe('listWalletTransactions', () => {
    it('applies search to transaction, ride, note, driver name and phone', async () => {
      const createdAt = new Date('2026-12-26T10:00:00.000Z');

      prisma.walletTransaction.findMany.mockResolvedValue([
        {
          id: 'wallet-tx-1',
          type: WalletTxType.TOP_UP,
          amount: decimal(20),
          balanceAfter: decimal(5),
          rideId: null,
          note: 'manual top up',
          createdBy: adminId,
          createdAt,
          driver: {
            id: driverId,
            user: {
              id: 'driver-user-1',
              fullName: 'Test Driver',
              phone: '+218900000000',
            },
          },
        },
      ]);

      prisma.walletTransaction.count.mockResolvedValue(1);

      prisma.$transaction.mockImplementation(
        async (operations: Promise<unknown>[]) =>
          Promise.all(operations),
      );

      const result = await service.listWalletTransactions(
        adminId,
        {
          search: 'Test Driver',
          page: 1,
          limit: 20,
        },
      );

      const query = prisma.walletTransaction.findMany.mock.calls[0][0];

      expect(query.where.OR).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(Object),
          }),
          expect.objectContaining({
            rideId: expect.any(Object),
          }),
          expect.objectContaining({
            note: expect.any(Object),
          }),
          expect.objectContaining({
            driver: expect.any(Object),
          }),
        ]),
      );

      expect(
        query.where.OR.some(
          (item: any) =>
            item.driver?.is?.user?.is?.fullName,
        ),
      ).toBe(true);

      expect(
        query.where.OR.some(
          (item: any) =>
            item.driver?.is?.user?.is?.phone,
        ),
      ).toBe(true);

      expect(
        prisma.walletTransaction.count,
      ).toHaveBeenCalledWith({
        where: query.where,
      });

      expect(result.pagination.total).toBe(1);
      expect(result.items[0].driver.fullName).toBe('Test Driver');
      expect(result.items[0].amount).toBe('20');
    });
  });

  describe('listAuditLogs', () => {
    it('returns the actor details for each audit log', async () => {
      const createdAt = new Date('2026-12-26T11:00:00.000Z');

      prisma.auditLog.findMany.mockResolvedValue([
        {
          id: 'audit-1',
          actorId: adminId,
          action: 'DRIVER_WALLET_TOP_UP',
          entityType: 'DriverProfile',
          entityId: driverId,
          meta: {},
          createdAt,
        },
      ]);

      prisma.auditLog.count.mockResolvedValue(1);

      prisma.user.findMany.mockResolvedValue([
        {
          id: adminId,
          fullName: 'Platform Admin',
          phone: '+218911111111',
          role: UserRole.ADMIN,
        },
      ]);

      prisma.$transaction.mockImplementation(
        async (operations: Promise<unknown>[]) =>
          Promise.all(operations),
      );

      const result = await service.listAuditLogs(adminId);

      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: {
          id: {
            in: [adminId],
          },
        },
        select: {
          id: true,
          fullName: true,
          phone: true,
          role: true,
        },
      });

      expect(result.items[0].actor).toEqual({
        id: adminId,
        fullName: 'Platform Admin',
        phone: '+218911111111',
        role: UserRole.ADMIN,
      });

      expect(result.pagination.total).toBe(1);
    });

    it('does not query users when audit logs have no actor IDs', async () => {
      prisma.auditLog.findMany.mockResolvedValue([
        {
          id: 'audit-system',
          actorId: null,
          action: 'SYSTEM_EVENT',
          entityType: 'System',
          entityId: 'system-1',
          meta: {},
          createdAt: new Date(),
        },
      ]);

      prisma.auditLog.count.mockResolvedValue(1);

      prisma.$transaction.mockImplementation(
        async (operations: Promise<unknown>[]) =>
          Promise.all(operations),
      );

      const result = await service.listAuditLogs(adminId);

      expect(prisma.user.findMany).not.toHaveBeenCalled();
      expect(result.items[0].actor).toBeNull();
    });
  });

  describe('topUpDriverWallet', () => {
    const validInput = {
      amount: '10.00',
      note: 'Wallet top up',
      reference: 'REF-001',
      idempotencyKey: 'top-up-key-001',
    };

    it('rejects invalid amounts before starting a transaction', async () => {
      await expect(
        service.topUpDriverWallet(
          adminId,
          driverId,
          {
            ...validInput,
            amount: '-10',
          },
        ),
      ).rejects.toThrow();

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects reuse of an idempotency key for a different request', async () => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([]),

        user: {
          findUnique: jest.fn().mockResolvedValue(activeAdmin),
        },

        idempotencyRecord: {
          findUnique: jest.fn().mockResolvedValue({
            requestHash: 'different-request-hash',
            responseBody: {
              success: true,
            },
          }),
        },

        driverProfile: {
          update: jest.fn(),
        },

        walletTransaction: {
          create: jest.fn(),
        },

        auditLog: {
          create: jest.fn(),
        },

        idempotencyRecordCreate: jest.fn(),
      };

      prisma.$transaction.mockImplementation(
        async (callback: (transaction: any) => unknown) =>
          callback(tx),
      );

      await expect(
        service.topUpDriverWallet(
          adminId,
          driverId,
          validInput,
        ),
      ).rejects.toThrow(ConflictException);

      expect(tx.driverProfile.update).not.toHaveBeenCalled();
      expect(tx.walletTransaction.create).not.toHaveBeenCalled();
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    });

    it('updates the wallet and records the transaction, audit log and idempotency key', async () => {
      const createdAt = new Date('2026-12-26T12:00:00.000Z');

      const tx = {
        $queryRaw: jest.fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([
            {
              id: driverId,
              walletBalance: decimal(-35),
            },
          ]),

        user: {
          findUnique: jest.fn().mockResolvedValue(activeAdmin),
        },

        idempotencyRecord: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({}),
        },

        driverProfile: {
          update: jest.fn().mockResolvedValue({}),
        },

        walletTransaction: {
          create: jest.fn().mockResolvedValue({
            id: 'wallet-tx-new',
            createdAt,
          }),
        },

        auditLog: {
          create: jest.fn().mockResolvedValue({}),
        },
      };

      prisma.$transaction.mockImplementation(
        async (callback: (transaction: any) => unknown) =>
          callback(tx),
      );

      const result = await service.topUpDriverWallet(
        adminId,
        driverId,
        validInput,
      );

      expect(result).toEqual({
        success: true,
        driverId,
        walletTransactionId: 'wallet-tx-new',
        amount: '10',
        balanceBefore: '-35',
        balanceAfter: '-25',
        createdAt: createdAt.toISOString(),
      });

      expect(tx.driverProfile.update).toHaveBeenCalledWith({
        where: {
          id: driverId,
        },
        data: {
          walletBalance: decimal(-25),
        },
      });

      expect(tx.walletTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            driverId,
            type: WalletTxType.TOP_UP,
            amount: decimal(10),
            balanceAfter: decimal(-25),
            createdBy: adminId,
          }),
        }),
      );

      expect(tx.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorId: adminId,
            action: 'DRIVER_WALLET_TOP_UP',
            entityType: 'DriverProfile',
            entityId: driverId,
          }),
        }),
      );

      expect(tx.idempotencyRecord.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: adminId,
            scope: 'ADMIN_DRIVER_WALLET_TOP_UP',
            idempotencyKey: validInput.idempotencyKey,
            expiresAt: new Date('9999-12-31T23:59:59.999Z'),
          }),
        }),
      );
    });
  });
});
