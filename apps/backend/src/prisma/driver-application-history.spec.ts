
import { randomUUID } from 'crypto';
import { PrismaService } from './prisma.service';

const ROLLBACK_MARKER = 'MISHWAR_TEST_TRANSACTION_ROLLBACK';

let prisma: PrismaService;

function assertSafeTestDatabase(): void {
  const databaseUrl = process.env.DATABASE_URL;
  const testDatabaseUrl = process.env.MISHWAR_TEST_DATABASE_URL;
  const allowDestructiveTests =
    process.env.MISHWAR_ALLOW_DESTRUCTIVE_TESTS;

  if (
    !databaseUrl ||
    !testDatabaseUrl ||
    databaseUrl !== testDatabaseUrl ||
    allowDestructiveTests !== 'true'
  ) {
    throw new Error(
      'Unsafe test database configuration. Tests require matching DATABASE_URL and MISHWAR_TEST_DATABASE_URL, plus MISHWAR_ALLOW_DESTRUCTIVE_TESTS=true.',
    );
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL.');
  }

  const databaseName = decodeURIComponent(
    parsedUrl.pathname.replace(/^\/+/, ''),
  );

  const allowedHosts = [
    'localhost',
    '127.0.0.1',
    '::1',
    '[::1]',
    'postgres',
  ];

  if (
    !['postgres:', 'postgresql:'].includes(parsedUrl.protocol) ||
    databaseName !== 'mishwar_test' ||
    !allowedHosts.includes(parsedUrl.hostname)
  ) {
    throw new Error(
      'Unsafe database target. Only the local mishwar_test database is allowed.',
    );
  }
}

async function runIsolatedTransaction(
  callback: (tx: PrismaService) => Promise<void>,
): Promise<void> {
  try {
    await prisma.$transaction(
      async (tx) => {
        await callback(tx as PrismaService);

        // Roll back all test records, including immutable history.
        throw new Error(ROLLBACK_MARKER);
      },
      { timeout: 30000 },
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === ROLLBACK_MARKER
    ) {
      return;
    }

    throw error;
  }
}

async function expectDatabaseRejection(
  tx: PrismaService,
  savepoint: string,
  operation: () => Promise<unknown>,
): Promise<void> {
  await tx.$executeRawUnsafe(`SAVEPOINT "${savepoint}"`);

  let rejected = false;

  try {
    await operation();
  } catch {
    rejected = true;
  }

  await tx.$executeRawUnsafe(
    `ROLLBACK TO SAVEPOINT "${savepoint}"`,
  );

  await tx.$executeRawUnsafe(
    `RELEASE SAVEPOINT "${savepoint}"`,
  );

  expect(rejected).toBe(true);
}

async function createDriverFixture(tx: PrismaService) {
  const suffix = randomUUID().replace(/-/g, '');

  const user = await tx.user.create({
    data: {
      phone: `+218${suffix.slice(0, 10)}`,
      fullName: `Mishwar Test ${suffix.slice(0, 8)}`,
    },
  });

  const driver = await tx.driverProfile.create({
    data: {
      userId: user.id,
    },
  });

  const application = await tx.driverApplicationHistory.create({
    data: {
      driverId: driver.id,
    },
  });

  return {
    user,
    driver,
    application,
  };
}

async function createReviewerFixture(tx: PrismaService) {
  const suffix = randomUUID().replace(/-/g, '');

  return tx.user.create({
    data: {
      phone: `+218${suffix.slice(0, 10)}`,
      fullName: 'Mishwar Test Reviewer',
    },
  });
}

beforeAll(async () => {
  assertSafeTestDatabase();

  prisma = new PrismaService();
  await prisma.$connect();
});

afterAll(async () => {
  if (prisma) {
    await prisma.$disconnect();
  }
});

describe('Driver application history protection', () => {
  it('blocks deleting an application history record', async () => {
    await runIsolatedTransaction(async (tx) => {
      const fixture = await createDriverFixture(tx);

      await expectDatabaseRejection(
        tx,
        'history_delete',
        () =>
          tx.driverApplicationHistory.delete({
            where: { id: fixture.application.id },
          }),
      );
    });
  });

  it('allows PENDING to APPROVED only once', async () => {
    await runIsolatedTransaction(async (tx) => {
      const fixture = await createDriverFixture(tx);
      const reviewer = await createReviewerFixture(tx);

      await tx.driverApplicationHistory.update({
        where: { id: fixture.application.id },
        data: {
          status: 'APPROVED',
          reviewedAt: new Date(),
          reviewedBy: reviewer.id,
        },
      });

      const saved = await tx.driverApplicationHistory.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

      expect(saved.status).toBe('APPROVED');

      await expectDatabaseRejection(
        tx,
        'approved_update',
        () =>
          tx.driverApplicationHistory.update({
            where: { id: fixture.application.id },
            data: {
              rejectionReason: 'Attempted modification',
            },
          }),
      );
    });
  });

  it('allows PENDING to REJECTED only once', async () => {
    await runIsolatedTransaction(async (tx) => {
      const fixture = await createDriverFixture(tx);

      await tx.driverApplicationHistory.update({
        where: { id: fixture.application.id },
        data: {
          status: 'REJECTED',
          rejectionReason: 'Test rejection',
          reviewedAt: new Date(),
        },
      });

      const saved = await tx.driverApplicationHistory.findUniqueOrThrow({
        where: { id: fixture.application.id },
      });

      expect(saved.status).toBe('REJECTED');

      await expectDatabaseRejection(
        tx,
        'rejected_update',
        () =>
          tx.driverApplicationHistory.update({
            where: { id: fixture.application.id },
            data: {
              rejectionReason: 'Changed rejection reason',
            },
          }),
      );
    });
  });

  it('blocks modifying a pending record without a final decision', async () => {
    await runIsolatedTransaction(async (tx) => {
      const fixture = await createDriverFixture(tx);

      await expectDatabaseRejection(
        tx,
        'pending_update',
        () =>
          tx.driverApplicationHistory.update({
            where: { id: fixture.application.id },
            data: {
              rejectionReason: 'Not allowed while pending',
            },
          }),
      );
    });
  });

  it('blocks deleting a driver profile that has application history', async () => {
    await runIsolatedTransaction(async (tx) => {
      const fixture = await createDriverFixture(tx);

      await expectDatabaseRejection(
        tx,
        'driver_delete',
        () =>
          tx.driverProfile.delete({
            where: { id: fixture.driver.id },
          }),
      );
    });
  });

  it('blocks deleting a user whose driver profile has application history', async () => {
    await runIsolatedTransaction(async (tx) => {
      const fixture = await createDriverFixture(tx);

      await expectDatabaseRejection(
        tx,
        'owner_delete',
        () =>
          tx.user.delete({
            where: { id: fixture.user.id },
          }),
      );
    });
  });

  it('blocks deleting a document linked to an application', async () => {
    await runIsolatedTransaction(async (tx) => {
      const fixture = await createDriverFixture(tx);

      const document = await tx.driverDocument.create({
        data: {
          driverId: fixture.driver.id,
          applicationId: fixture.application.id,
          type: 'DRIVER_LICENSE',
          fileKey: `test/${randomUUID()}`,
        },
      });

      await expectDatabaseRejection(
        tx,
        'document_delete',
        () =>
          tx.driverDocument.delete({
            where: { id: document.id },
          }),
      );
    });
  });

  it('blocks detaching a document from its application', async () => {
    await runIsolatedTransaction(async (tx) => {
      const fixture = await createDriverFixture(tx);

      const document = await tx.driverDocument.create({
        data: {
          driverId: fixture.driver.id,
          applicationId: fixture.application.id,
          type: 'DRIVER_LICENSE',
          fileKey: `test/${randomUUID()}`,
        },
      });

      await expectDatabaseRejection(
        tx,
        'document_detach',
        () =>
          tx.driverDocument.update({
            where: { id: document.id },
            data: {
              applicationId: null,
            },
          }),
      );
    });
  });

  it('blocks reassigning a linked document to another application', async () => {
    await runIsolatedTransaction(async (tx) => {
      const first = await createDriverFixture(tx);
      const second = await createDriverFixture(tx);

      const document = await tx.driverDocument.create({
        data: {
          driverId: first.driver.id,
          applicationId: first.application.id,
          type: 'DRIVER_LICENSE',
          fileKey: `test/${randomUUID()}`,
        },
      });

      await expectDatabaseRejection(
        tx,
        'document_reassign',
        () =>
          tx.driverDocument.update({
            where: { id: document.id },
            data: {
              applicationId: second.application.id,
            },
          }),
      );
    });
  });

  it('allows updating review metadata of a linked document', async () => {
    await runIsolatedTransaction(async (tx) => {
      const fixture = await createDriverFixture(tx);

      const document = await tx.driverDocument.create({
        data: {
          driverId: fixture.driver.id,
          applicationId: fixture.application.id,
          type: 'DRIVER_LICENSE',
          fileKey: `test/${randomUUID()}`,
        },
      });

      const updated = await tx.driverDocument.update({
        where: { id: document.id },
        data: {
          status: 'APPROVED',
          note: 'Test review',
          reviewedAt: new Date(),
        },
      });

      expect(updated.status).toBe('APPROVED');
      expect(updated.applicationId).toBe(fixture.application.id);
      expect(updated.note).toBe('Test review');
    });
  });

  it('blocks deleting a reviewer referenced by finalized history', async () => {
    await runIsolatedTransaction(async (tx) => {
      const fixture = await createDriverFixture(tx);
      const reviewer = await createReviewerFixture(tx);

      await tx.driverApplicationHistory.update({
        where: { id: fixture.application.id },
        data: {
          status: 'APPROVED',
          reviewedAt: new Date(),
          reviewedBy: reviewer.id,
        },
      });

      await expectDatabaseRejection(
        tx,
        'reviewer_delete',
        () =>
          tx.user.delete({
            where: { id: reviewer.id },
          }),
      );
    });
  });
});
