import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole, UserStatus } from '@prisma/client';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../auth/sms/sms.service';
import { TokensService } from '../auth/tokens.service';

jest.setTimeout(30000);

function assertSafeTestDatabase(): void {
  const databaseUrl = process.env.DATABASE_URL;
  const testDatabaseUrl = process.env.MISHWAR_TEST_DATABASE_URL;

  if (!databaseUrl || !testDatabaseUrl) {
    throw new Error(
      'SECURITY: DATABASE_URL and MISHWAR_TEST_DATABASE_URL are required.',
    );
  }

  if (databaseUrl !== testDatabaseUrl) {
    throw new Error(
      'SECURITY: DATABASE_URL must exactly match MISHWAR_TEST_DATABASE_URL.',
    );
  }

  if (process.env.MISHWAR_ALLOW_DESTRUCTIVE_TESTS !== 'true') {
    throw new Error(
      'SECURITY: Destructive tests are not enabled.',
    );
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(testDatabaseUrl);
  } catch {
    throw new Error('SECURITY: Invalid test database URL.');
  }

  const databaseName = decodeURIComponent(
    parsedUrl.pathname.replace(/^\/+/, ''),
  );

  if (
    !['postgresql:', 'postgres:'].includes(parsedUrl.protocol) ||
    databaseName !== 'mishwar_test' ||
    !new Set([
      'localhost',
      '127.0.0.1',
      '::1',
      '[::1]',
      'postgres',
    ]).has(parsedUrl.hostname)
  ) {
    throw new Error(
      'SECURITY: Tests may only use the isolated local mishwar_test database.',
    );
  }
}

assertSafeTestDatabase();

describe('Driver applications flow (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokensService: TokensService;
  let base = '';

  const runSuffix = String(Date.now())
    .slice(-8)
    .padStart(8, '0');

  const phoneOne = `+2189${runSuffix}`;
  const phoneTwo = `+2189${String(
    (Number(runSuffix) + 1) % 100000000,
  ).padStart(8, '0')}`;

  const testPhones = [phoneOne, phoneTwo];
  const codes = new Map<string, string>();

  let tokenOne = '';
  let tokenTwo = '';
  let ipCounter = 1;

  let applicationId = '';
  let approvedDocumentId = '';
  let rejectedDocumentId = '';

  const nextTestIp = () => {
    const value = ipCounter++;
    const thirdOctet = Math.floor(value / 250) % 250;
    const fourthOctet = (value % 250) + 1;

    return `203.0.${thirdOctet}.${fourthOctet}`;
  };

  const call = (
    path: string,
    method = 'GET',
    body?: unknown,
    token?: string,
  ) =>
    fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': nextTestIp(),
        ...(token
          ? { Authorization: `Bearer ${token}` }
          : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  async function createAuthenticatedUser(phone: string): Promise<string> {
    const otpRequest = await call('/auth/otp/request', 'POST', {
      phone,
    });

    expect(otpRequest.status).toBe(200);

    const code = codes.get(phone);

    expect(code).toMatch(/^\d{6}$/);

    const verify = await call('/auth/otp/verify', 'POST', {
      phone,
      code,
    });

    const result: any = await verify.json();

    expect(verify.status).toBe(200);
    expect(result.accessToken).toBeTruthy();

    return result.accessToken;
  }

  async function issueTokenForUser(userId: string): Promise<string> {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });

    const tokenPair = await tokensService.issue(user);

    return tokenPair.accessToken;
  }

  async function setAdminRoleAndIssueToken(
    userId: string,
  ): Promise<string> {
    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      },
    });

    const tokenPair = await tokensService.issue(user);

    return tokenPair.accessToken;
  }

  const applicationPayload = {
    vehicle: {
      make: 'Toyota',
      model: 'Corolla',
      year: 2022,
      color: 'White',
      plateNumber: 'TEST-1001',
      vehicleType: 'ECONOMY',
    },
    documents: [
      {
        type: 'PROFILE_PHOTO',
        fileKey: 'test/profile-photo.jpg',
      },
      {
        type: 'DRIVER_LICENSE',
        fileKey: 'test/license.jpg',
      },
      {
        type: 'VEHICLE_INSURANCE',
        fileKey: 'test/insurance.jpg',
      },
      {
        type: 'VEHICLE_REGISTRATION',
        fileKey: 'test/registration.jpg',
      },
      ...Array.from({ length: 4 }, (_, index) => ({
        type: 'VEHICLE_PHOTO_EXTERIOR',
        fileKey: `test/exterior-${index + 1}.jpg`,
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        type: 'VEHICLE_PHOTO_INTERIOR',
        fileKey: `test/interior-${index + 1}.jpg`,
      })),
    ],
  };

  beforeAll(async () => {
    assertSafeTestDatabase();

    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET || 'test-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SmsService)
      .useValue({
        sendOtp: async (phone: string): Promise<string> => {
          const code = '123456';
          codes.set(phone, code);
          return code;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();

    app.getHttpAdapter().getInstance().set('trust proxy', true);
    app.setGlobalPrefix('api/v1');

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.listen(0, '127.0.0.1');

    const port = (
      app.getHttpServer().address() as { port: number }
    ).port;

    base = `http://127.0.0.1:${port}/api/v1`;

    prisma = app.get(PrismaService);
    tokensService = app.get(TokensService);

    await prisma.otpCode.deleteMany({
      where: { phone: { in: testPhones } },
    });

    tokenOne = await createAuthenticatedUser(phoneOne);
    tokenTwo = await createAuthenticatedUser(phoneTwo);
  });

  afterAll(async () => {
    try {
      if (prisma) {
        const testUsers = await prisma.user.findMany({
          where: { phone: { in: testPhones } },
          select: { id: true },
        });

        if (testUsers.length > 0) {
          await prisma.refreshToken.deleteMany({
            where: {
              userId: {
                in: testUsers.map((user) => user.id),
              },
            },
          });
        }

        await prisma.otpCode.deleteMany({
          where: { phone: { in: testPhones } },
        });
      }
    } finally {
      if (app) {
        await app.close();
      }
    }
  });

  it('يرفض عرض الطلبات دون تسجيل الدخول', async () => {
    const response = await call('/drivers/applications/me');

    expect(response.status).toBe(401);
  });

  it('يعيد قائمة فارغة للمستخدم الذي لم يقدم طلب انضمام', async () => {
    const response = await call(
      '/drivers/applications/me',
      'GET',
      undefined,
      tokenOne,
    );

    const result: any = await response.json();

    expect(response.status).toBe(200);
    expect(result).toEqual([]);
  });

  it('يسمح للسائق بتقديم طلب انضمام صحيح', async () => {
    const response = await call(
      '/drivers/applications',
      'POST',
      applicationPayload,
      tokenOne,
    );

    const result: any = await response.json();

    expect(response.status).toBe(201);
    expect(result.id).toBeTruthy();
    expect(result.status).toBe('PENDING');
    expect(result.vehicleSnapshot.make).toBe('Toyota');
    expect(result.vehicleSnapshot.model).toBe('Corolla');
    expect(result.documents).toHaveLength(12);

    applicationId = result.id;

    const licenseDocument = result.documents.find(
      (document: any) => document.type === 'DRIVER_LICENSE',
    );

    const profilePhotoDocument = result.documents.find(
      (document: any) => document.type === 'PROFILE_PHOTO',
    );

    expect(licenseDocument).toBeTruthy();
    expect(profilePhotoDocument).toBeTruthy();

    approvedDocumentId = licenseDocument.id;
    rejectedDocumentId = profilePhotoDocument.id;
  });

  it('يعرض طلب السائق مع بيانات المركبة والمستندات', async () => {
    const response = await call(
      '/drivers/applications/me',
      'GET',
      undefined,
      tokenOne,
    );

    const result: any = await response.json();

    expect(response.status).toBe(200);
    expect(result).toHaveLength(1);
    expect(result[0].status).toBe('PENDING');
    expect(result[0].rejectionReason).toBeNull();

    expect(result[0].vehicleSnapshot).toMatchObject({
      make: 'Toyota',
      model: 'Corolla',
      year: 2022,
      color: 'White',
      plateNumber: 'TEST-1001',
      vehicleType: 'ECONOMY',
    });

    expect(result[0].documents).toHaveLength(12);

    for (const document of result[0].documents) {
      expect(document.id).toBeTruthy();
      expect(document.type).toBeTruthy();
      expect(document.status).toBe('PENDING');
    }
  });

  it('لا يسمح لمستخدم آخر برؤية طلبات السائق الأول', async () => {
    const response = await call(
      '/drivers/applications/me',
      'GET',
      undefined,
      tokenTwo,
    );

    const result: any = await response.json();

    expect(response.status).toBe(200);
    expect(result).toEqual([]);
  });

  it('يمنع تقديم طلب انضمام ثانٍ أثناء وجود طلب معلق', async () => {
    const response = await call(
      '/drivers/applications',
      'POST',
      {
        ...applicationPayload,
        vehicle: {
          ...applicationPayload.vehicle,
          plateNumber: 'TEST-2002',
        },
      },
      tokenOne,
    );

    expect(response.status).toBe(409);
  });

  it('يتحقق من صلاحيات الإدارة عند عرض طلبات انضمام السائقين', async () => {
    const adminUser = await prisma.user.findUnique({
      where: { phone: phoneTwo },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    expect(adminUser).toBeTruthy();

    if (!adminUser) {
      throw new Error('Test user was not found.');
    }

    let adminToken = '';

    try {
      adminToken = await setAdminRoleAndIssueToken(adminUser.id);
      tokenTwo = adminToken;

      const adminResponse = await call(
        '/drivers/applications/admin',
        'GET',
        undefined,
        adminToken,
      );

      const adminResult: any = await adminResponse.json();

      expect(adminResponse.status).toBe(200);
      expect(Array.isArray(adminResult)).toBe(true);
      expect(adminResult).toHaveLength(1);
      expect(adminResult[0].status).toBe('PENDING');

      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: UserRole.USER,
          status: UserStatus.ACTIVE,
        },
      });

      tokenTwo = await issueTokenForUser(adminUser.id);

      const userResponse = await call(
        '/drivers/applications/admin',
        'GET',
        undefined,
        tokenTwo,
      );

      expect(userResponse.status).toBe(403);

      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: UserRole.ADMIN,
          status: UserStatus.SUSPENDED,
        },
      });

      const suspendedResponse = await call(
        '/drivers/applications/admin',
        'GET',
        undefined,
        adminToken,
      );

      expect(suspendedResponse.status).toBe(401);
    } finally {
      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: adminUser.role,
          status: adminUser.status,
        },
      });

      tokenTwo = await issueTokenForUser(adminUser.id);
    }
  });

  it('يرفض مراجعة المستند من مستخدم عادي', async () => {
    const response = await call(
      `/drivers/applications/${approvedDocumentId}/review`,
      'PATCH',
      { status: 'APPROVED' },
      tokenTwo,
    );

    expect(response.status).toBe(403);
  });

  it('يرفض رفض المستند دون كتابة سبب', async () => {
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneTwo },
      select: { id: true, role: true, status: true },
    });

    try {
      tokenTwo = await setAdminRoleAndIssueToken(adminUser.id);

      const response = await call(
        `/drivers/applications/${rejectedDocumentId}/review`,
        'PATCH',
        { status: 'REJECTED' },
        tokenTwo,
      );

      expect(response.status).toBe(400);

      const document = await prisma.driverDocument.findUniqueOrThrow({
        where: { id: rejectedDocumentId },
        select: { status: true, note: true },
      });

      expect(document.status).toBe('PENDING');
      expect(document.note).toBeNull();
    } finally {
      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: adminUser.role,
          status: adminUser.status,
        },
      });
    }
  });

  it('يسمح للإدارة باعتماد مستند ويحفظ بيانات المراجعة', async () => {
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneTwo },
      select: { id: true, role: true, status: true },
    });

    try {
      tokenTwo = await setAdminRoleAndIssueToken(adminUser.id);

      const response = await call(
        `/drivers/applications/${approvedDocumentId}/review`,
        'PATCH',
        { status: 'APPROVED' },
        tokenTwo,
      );

      const result: any = await response.json();

      expect(response.status).toBe(200);
      expect(result.id).toBe(approvedDocumentId);
      expect(result.status).toBe('APPROVED');
      expect(result.reviewedBy).toBe(adminUser.id);
      expect(result.reviewedAt).toBeTruthy();
      expect(result.note).toBeNull();
    } finally {
      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: adminUser.role,
          status: adminUser.status,
        },
      });
    }
  });

  it('يسمح للإدارة برفض مستند مع حفظ سبب الرفض', async () => {
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneTwo },
      select: { id: true, role: true, status: true },
    });

    const rejectionReason = 'صورة المستند غير واضحة';

    try {
      tokenTwo = await setAdminRoleAndIssueToken(adminUser.id);

      const response = await call(
        `/drivers/applications/${rejectedDocumentId}/review`,
        'PATCH',
        {
          status: 'REJECTED',
          note: rejectionReason,
        },
        tokenTwo,
      );

      const result: any = await response.json();

      expect(response.status).toBe(200);
      expect(result.id).toBe(rejectedDocumentId);
      expect(result.status).toBe('REJECTED');
      expect(result.note).toBe(rejectionReason);
      expect(result.reviewedBy).toBe(adminUser.id);
      expect(result.reviewedAt).toBeTruthy();
    } finally {
      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: adminUser.role,
          status: adminUser.status,
        },
      });
    }
  });

  it('يمنع تغيير قرار مراجعة المستند بعد اعتماده', async () => {
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneTwo },
      select: { id: true, role: true, status: true },
    });

    try {
      tokenTwo = await setAdminRoleAndIssueToken(adminUser.id);

      const response = await call(
        `/drivers/applications/${approvedDocumentId}/review`,
        'PATCH',
        {
          status: 'REJECTED',
          note: 'محاولة تغيير القرار',
        },
        tokenTwo,
      );

      expect(response.status).toBe(409);

      const document = await prisma.driverDocument.findUniqueOrThrow({
        where: { id: approvedDocumentId },
        select: {
          status: true,
          note: true,
          reviewedBy: true,
        },
      });

      expect(document.status).toBe('APPROVED');
      expect(document.note).toBeNull();
      expect(document.reviewedBy).toBe(adminUser.id);
    } finally {
      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: adminUser.role,
          status: adminUser.status,
        },
      });
    }
  });

  it('يرفض مراجعة مستند غير موجود', async () => {
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneTwo },
      select: { id: true, role: true, status: true },
    });

    try {
      tokenTwo = await setAdminRoleAndIssueToken(adminUser.id);

      const response = await call(
        '/drivers/applications/non-existent-document-id/review',
        'PATCH',
        { status: 'APPROVED' },
        tokenTwo,
      );

      expect(response.status).toBe(404);
    } finally {
      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: adminUser.role,
          status: adminUser.status,
        },
      });
    }
  });

  it('يتحقق من المستندات قبل القرار النهائي ويحفظ قرار الرفض', async () => {
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneTwo },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    const rejectionReason = 'تعذر قبول الطلب بسبب رفض مستند الهوية';

    try {
      tokenTwo = await setAdminRoleAndIssueToken(adminUser.id);

      const pendingDocuments = await prisma.driverDocument.findMany({
        where: {
          applicationId,
          status: 'PENDING',
        },
        select: { id: true },
      });

      for (const document of pendingDocuments) {
        const reviewResponse = await call(
          `/drivers/applications/${document.id}/review`,
          'PATCH',
          { status: 'APPROVED' },
          tokenTwo,
        );

        expect(reviewResponse.status).toBe(200);
      }

      const approvalResponse = await call(
        `/drivers/applications/${applicationId}/decision`,
        'PATCH',
        { status: 'APPROVED' },
        tokenTwo,
      );

      expect(approvalResponse.status).toBe(409);

      const applicationBeforeRejection =
        await prisma.driverApplicationHistory.findUniqueOrThrow({
          where: { id: applicationId },
          select: { status: true },
        });

      expect(applicationBeforeRejection.status).toBe('PENDING');

      const rejectionResponse = await call(
        `/drivers/applications/${applicationId}/decision`,
        'PATCH',
        {
          status: 'REJECTED',
          rejectionReason,
        },
        tokenTwo,
      );

      const rejectionResult: any = await rejectionResponse.json();

      expect(rejectionResponse.status).toBe(200);
      expect(rejectionResult.status).toBe('REJECTED');

      const rejectedApplication =
        await prisma.driverApplicationHistory.findUniqueOrThrow({
          where: { id: applicationId },
          select: {
            status: true,
            rejectionReason: true,
            reviewedBy: true,
            reviewedAt: true,
          },
        });

      expect(rejectedApplication.status).toBe('REJECTED');
      expect(rejectedApplication.rejectionReason).toBe(
        rejectionReason,
      );
      expect(rejectedApplication.reviewedBy).toBe(adminUser.id);
      expect(rejectedApplication.reviewedAt).toBeTruthy();

      const user = await prisma.user.findUniqueOrThrow({
        where: { phone: phoneOne },
        select: { id: true },
      });

      const driverProfile = await prisma.driverProfile.findUniqueOrThrow({
        where: { userId: user.id },
        select: { id: true },
      });

      const activeVehicles = await prisma.vehicle.findMany({
        where: {
          driverId: driverProfile.id,
          isActive: true,
        },
      });

      expect(activeVehicles).toHaveLength(0);
    } finally {
      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: adminUser.role,
          status: adminUser.status,
        },
      });
    }
  });

  it('يمنع اتخاذ قرار نهائي ثانٍ على الطلب نفسه', async () => {
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneTwo },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    try {
      tokenTwo = await setAdminRoleAndIssueToken(adminUser.id);

      const response = await call(
        `/drivers/applications/${applicationId}/decision`,
        'PATCH',
        {
          status: 'APPROVED',
        },
        tokenTwo,
      );

      expect(response.status).toBe(409);

      const application =
        await prisma.driverApplicationHistory.findUniqueOrThrow({
          where: { id: applicationId },
          select: {
            status: true,
            rejectionReason: true,
          },
        });

      expect(application.status).toBe('REJECTED');
      expect(application.rejectionReason).toBe(
        'تعذر قبول الطلب بسبب رفض مستند الهوية',
      );
    } finally {
      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: adminUser.role,
          status: adminUser.status,
        },
      });
    }
  });

  it('يسمح للسائق بإعادة التقديم بعد الرفض مع الاحتفاظ بسجل الطلب السابق', async () => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneOne },
      select: { id: true },
    });

    const driverProfile = await prisma.driverProfile.findUniqueOrThrow({
      where: { userId: user.id },
      select: { id: true },
    });

    const previousApplication =
      await prisma.driverApplicationHistory.findUniqueOrThrow({
        where: { id: applicationId },
        select: {
          id: true,
          status: true,
          rejectionReason: true,
          reviewedBy: true,
          reviewedAt: true,
        },
      });

    expect(previousApplication.status).toBe('REJECTED');

    const response = await call(
      '/drivers/applications',
      'POST',
      {
        ...applicationPayload,
        vehicle: {
          ...applicationPayload.vehicle,
          plateNumber: 'TEST-1002',
        },
        documents: applicationPayload.documents.map((document) => ({
          ...document,
          fileKey: `resubmission/${document.fileKey}`,
        })),
      },
      tokenOne,
    );

    const result: any = await response.json();

    expect(response.status).toBe(201);
    expect(result.id).toBeTruthy();
    expect(result.id).not.toBe(applicationId);
    expect(result.status).toBe('PENDING');
    expect(result.vehicleSnapshot.plateNumber).toBe('TEST-1002');
    expect(result.documents).toHaveLength(12);

    for (const document of result.documents) {
      expect(document.status).toBe('PENDING');
    }

    const applicationHistory =
      await prisma.driverApplicationHistory.findMany({
        where: {
          driverId: driverProfile.id,
        },
        orderBy: {
          submittedAt: 'asc',
        },
        select: {
          id: true,
          status: true,
          rejectionReason: true,
          reviewedBy: true,
          reviewedAt: true,
        },
      });

    expect(applicationHistory).toHaveLength(2);

    const oldApplication = applicationHistory.find(
      (application) => application.id === applicationId,
    );

    const newApplication = applicationHistory.find(
      (application) => application.id === result.id,
    );

    expect(oldApplication).toBeTruthy();
    expect(oldApplication?.status).toBe('REJECTED');
    expect(oldApplication?.rejectionReason).toBe(
      previousApplication.rejectionReason,
    );
    expect(oldApplication?.reviewedBy).toBe(
      previousApplication.reviewedBy,
    );
    expect(oldApplication?.reviewedAt).toEqual(
      previousApplication.reviewedAt,
    );

    expect(newApplication).toBeTruthy();
    expect(newApplication?.status).toBe('PENDING');
    expect(newApplication?.rejectionReason).toBeNull();
    expect(newApplication?.reviewedBy).toBeNull();
    expect(newApplication?.reviewedAt).toBeNull();

    const myApplicationsResponse = await call(
      '/drivers/applications/me',
      'GET',
      undefined,
      tokenOne,
    );

    const myApplications: any =
      await myApplicationsResponse.json();

    expect(myApplicationsResponse.status).toBe(200);
    expect(myApplications).toHaveLength(2);
  });

  it('يسمح للإدارة بقبول طلب إعادة التقديم وتفعيل المركبة الجديدة مع الاحتفاظ بالتاريخ السابق', async () => {
    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneTwo },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    const user = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneOne },
      select: { id: true },
    });

    const driverProfile = await prisma.driverProfile.findUniqueOrThrow({
      where: { userId: user.id },
      select: { id: true },
    });

    const newApplication =
      await prisma.driverApplicationHistory.findFirstOrThrow({
        where: {
          driverId: driverProfile.id,
          status: 'PENDING',
        },
        orderBy: {
          submittedAt: 'desc',
        },
        include: {
          documents: true,
          vehicleSnapshot: true,
        },
      });

    if (!newApplication.vehicleSnapshot) {
      throw new Error(
        'Application vehicle snapshot was not found.',
      );
    }

    expect(newApplication.documents).toHaveLength(12);
    expect(newApplication.vehicleSnapshot.plateNumber).toBe('TEST-1002');

    try {
      tokenTwo = await setAdminRoleAndIssueToken(adminUser.id);

      for (const document of newApplication.documents) {
        const reviewResponse = await call(
          `/drivers/applications/${document.id}/review`,
          'PATCH',
          { status: 'APPROVED' },
          tokenTwo,
        );

        expect(reviewResponse.status).toBe(200);

        const reviewedDocument: any = await reviewResponse.json();

        expect(reviewedDocument.status).toBe('APPROVED');
      }

      const decisionResponse = await call(
        `/drivers/applications/${newApplication.id}/decision`,
        'PATCH',
        { status: 'APPROVED' },
        tokenTwo,
      );

      expect(decisionResponse.status).toBe(200);

      const decisionResult: any = await decisionResponse.json();

      expect(decisionResult.status).toBe('APPROVED');

      const updatedApplication =
        await prisma.driverApplicationHistory.findUniqueOrThrow({
          where: { id: newApplication.id },
          select: {
            status: true,
            rejectionReason: true,
            reviewedBy: true,
            reviewedAt: true,
          },
        });

      expect(updatedApplication.status).toBe('APPROVED');
      expect(updatedApplication.rejectionReason).toBeNull();
      expect(updatedApplication.reviewedBy).toBe(adminUser.id);
      expect(updatedApplication.reviewedAt).toBeTruthy();

      const updatedDriverProfile =
        await prisma.driverProfile.findUniqueOrThrow({
          where: { id: driverProfile.id },
          select: { status: true },
        });

      expect(updatedDriverProfile.status).toBe('APPROVED');

      const activeVehicles = await prisma.vehicle.findMany({
        where: {
          driverId: driverProfile.id,
          isActive: true,
        },
      });

      expect(activeVehicles).toHaveLength(1);
      expect(activeVehicles[0].plateNumber).toBe('TEST-1002');

      const applicationHistory =
        await prisma.driverApplicationHistory.findMany({
          where: {
            driverId: driverProfile.id,
          },
          orderBy: {
            submittedAt: 'asc',
          },
        });

      expect(applicationHistory).toHaveLength(2);
      expect(applicationHistory[0].status).toBe('REJECTED');
      expect(applicationHistory[1].status).toBe('APPROVED');
    } finally {
      await prisma.user.update({
        where: { id: adminUser.id },
        data: {
          role: adminUser.role,
          status: adminUser.status,
        },
      });
    }
  });
});
