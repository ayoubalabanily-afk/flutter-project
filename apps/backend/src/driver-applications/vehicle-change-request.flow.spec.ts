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
    throw new Error('SECURITY: Destructive tests are not enabled.');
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

describe('Vehicle change request flow (real database)', () => {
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

  let driverToken = '';
  let adminToken = '';
  let driverProfileId = '';
  let firstChangeRequestId = '';
  let secondChangeRequestId = '';
  let thirdChangeRequestId = '';
  let adminUserId = '';

  let ipCounter = 1;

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

  async function createAuthenticatedUser(
    phone: string,
  ): Promise<string> {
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

  async function issueTokenForUser(
    userId: string,
  ): Promise<string> {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });

    const tokens = await tokensService.issue(user);

    return tokens.accessToken;
  }

  const initialApplicationPayload = {
    vehicle: {
      make: 'Toyota',
      model: 'Corolla',
      year: 2022,
      color: 'White',
      plateNumber: `VC-${runSuffix}`,
      vehicleType: 'ECONOMY',
    },
    documents: [
      {
        type: 'PROFILE_PHOTO',
        fileKey: `vehicle-change-test/${runSuffix}/profile-photo.jpg`,
      },
      {
        type: 'DRIVER_LICENSE',
        fileKey: `vehicle-change-test/${runSuffix}/license.jpg`,
      },
      {
        type: 'VEHICLE_INSURANCE',
        fileKey: `vehicle-change-test/${runSuffix}/insurance.jpg`,
      },
      {
        type: 'VEHICLE_REGISTRATION',
        fileKey: `vehicle-change-test/${runSuffix}/registration.jpg`,
      },
      ...Array.from({ length: 4 }, (_, index) => ({
        type: 'VEHICLE_PHOTO_EXTERIOR',
        fileKey: `vehicle-change-test/${runSuffix}/exterior-${index + 1}.jpg`,
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        type: 'VEHICLE_PHOTO_INTERIOR',
        fileKey: `vehicle-change-test/${runSuffix}/interior-${index + 1}.jpg`,
      })),
    ],
  };

  function createVehicleChangePayload(
    plateNumber: string,
    folder: string,
  ) {
    return {
      vehicle: {
        make: 'Hyundai',
        model: 'Elantra',
        year: 2023,
        color: 'Black',
        plateNumber,
        vehicleType: 'COMFORT',
      },
      documents: [
        {
          type: 'DRIVER_LICENSE',
          fileKey: `${folder}/license.jpg`,
        },
        {
          type: 'NATIONAL_ID',
          fileKey: `${folder}/national-id.jpg`,
        },
        {
          type: 'VEHICLE_REGISTRATION',
          fileKey: `${folder}/registration.jpg`,
        },
        {
          type: 'VEHICLE_INSURANCE',
          fileKey: `${folder}/insurance.jpg`,
        },
        {
          type: 'VEHICLE_PHOTO_EXTERIOR',
          fileKey: `${folder}/exterior.jpg`,
        },
        {
          type: 'VEHICLE_PHOTO_INTERIOR',
          fileKey: `${folder}/interior.jpg`,
        },
      ],
    };
  }

  async function approveAllDocuments(
    documents: Array<{ id: string }>,
  ) {
    for (const document of documents) {
      const response = await call(
        `/drivers/applications/${document.id}/review`,
        'PATCH',
        { status: 'APPROVED' },
        adminToken,
      );

      expect(response.status).toBe(200);
    }
  }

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

    driverToken = await createAuthenticatedUser(phoneOne);
    adminToken = await createAuthenticatedUser(phoneTwo);

    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneTwo },
      select: { id: true },
    });

    adminUserId = adminUser.id;

    await prisma.user.update({
      where: { id: adminUserId },
      data: {
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      },
    });

    adminToken = await issueTokenForUser(adminUserId);
  });

  afterAll(async () => {
    try {
      if (prisma) {
        const testUsers = await prisma.user.findMany({
          where: {
            phone: { in: testPhones },
          },
          select: { id: true },
        });

        const testUserIds = testUsers.map((user) => user.id);

        if (testUserIds.length > 0) {
          await prisma.refreshToken.deleteMany({
            where: {
              userId: { in: testUserIds },
            },
          });
        }

        await prisma.otpCode.deleteMany({
          where: { phone: { in: testPhones } },
        });

        if (adminUserId) {
          await prisma.user.updateMany({
            where: { id: adminUserId },
            data: {
              role: UserRole.USER,
              status: UserStatus.ACTIVE,
            },
          });
        }
      }
    } finally {
      if (app) {
        await app.close();
      }
    }
  });

  it('يجهز سائقاً معتمداً ومركبة فعالة قبل اختبار تغيير المركبة', async () => {
    const applicationResponse = await call(
      '/drivers/applications',
      'POST',
      initialApplicationPayload,
      driverToken,
    );

    const application: any = await applicationResponse.json();

    expect(applicationResponse.status).toBe(201);
    expect(application.id).toBeTruthy();
    expect(application.status).toBe('PENDING');
    expect(application.documents).toHaveLength(12);

    await approveAllDocuments(application.documents);

    const decisionResponse = await call(
      `/drivers/applications/${application.id}/decision`,
      'PATCH',
      { status: 'APPROVED' },
      adminToken,
    );

    expect(decisionResponse.status).toBe(200);

    const user = await prisma.user.findUniqueOrThrow({
      where: { phone: phoneOne },
      select: { id: true },
    });

    const driverProfile = await prisma.driverProfile.findUniqueOrThrow({
      where: { userId: user.id },
      select: { id: true, status: true },
    });

    driverProfileId = driverProfile.id;

    expect(driverProfile.status).toBe('APPROVED');

    const activeVehicles = await prisma.vehicle.findMany({
      where: {
        driverId: driverProfileId,
        isActive: true,
      },
    });

    expect(activeVehicles).toHaveLength(1);
    expect(activeVehicles[0].plateNumber).toBe(
      initialApplicationPayload.vehicle.plateNumber,
    );
  });

  it('يسمح للسائق المعتمد بتقديم طلب تغيير مركبة مع مستنداته', async () => {
    const payload = createVehicleChangePayload(
      `VC-A-${runSuffix}`,
      `vehicle-change-test/${runSuffix}/first`,
    );

    const response = await call(
      '/drivers/applications/vehicle-change-requests',
      'POST',
      payload,
      driverToken,
    );

    const result: any = await response.json();

    expect(response.status).toBe(201);
    expect(result.id).toBeTruthy();
    expect(result.status).toBe('PENDING');

    firstChangeRequestId = result.id;

    const request = await prisma.vehicleChangeRequest.findUniqueOrThrow({
      where: { id: firstChangeRequestId },
      include: {
        documents: true,
      },
    });

    expect(request.make).toBe('Hyundai');
    expect(request.model).toBe('Elantra');
    expect(request.plateNumber).toBe(`VC-A-${runSuffix}`);
    expect(request.documents).toHaveLength(6);

    for (const document of request.documents) {
      expect(document.status).toBe('PENDING');
    }
  });

  it('يبقي المركبة القديمة فعالة ولا يسمح بإنشاء طلب تغيير ثانٍ أثناء وجود طلب معلق', async () => {
    const activeVehicles = await prisma.vehicle.findMany({
      where: {
        driverId: driverProfileId,
        isActive: true,
      },
    });

    expect(activeVehicles).toHaveLength(1);
    expect(activeVehicles[0].plateNumber).toBe(
      initialApplicationPayload.vehicle.plateNumber,
    );

    const secondRequestResponse = await call(
      '/drivers/applications/vehicle-change-requests',
      'POST',
      createVehicleChangePayload(
        `VC-B-${runSuffix}`,
        `vehicle-change-test/${runSuffix}/duplicate`,
      ),
      driverToken,
    );

    expect(secondRequestResponse.status).toBe(409);

    const request = await prisma.vehicleChangeRequest.findUniqueOrThrow({
      where: { id: firstChangeRequestId },
      select: {
        status: true,
        plateNumber: true,
      },
    });

    expect(request.status).toBe('PENDING');
    expect(request.plateNumber).toBe(`VC-A-${runSuffix}`);
  });

  it('يعرض طلب تغيير المركبة للسائق وللإدارة', async () => {
    const driverResponse = await call(
      '/drivers/applications/vehicle-change-requests/me',
      'GET',
      undefined,
      driverToken,
    );

    const driverResult: any = await driverResponse.json();

    expect(driverResponse.status).toBe(200);
    expect(Array.isArray(driverResult)).toBe(true);
    expect(
      driverResult.some(
        (request: any) => request.id === firstChangeRequestId,
      ),
    ).toBe(true);

    const adminResponse = await call(
      '/drivers/applications/vehicle-change-requests/admin',
      'GET',
      undefined,
      adminToken,
    );

    const adminResult: any = await adminResponse.json();

    expect(adminResponse.status).toBe(200);
    expect(Array.isArray(adminResult)).toBe(true);
    expect(
      adminResult.some(
        (request: any) => request.id === firstChangeRequestId,
      ),
    ).toBe(true);

    const unauthorizedResponse = await call(
      '/drivers/applications/vehicle-change-requests/admin',
      'GET',
      undefined,
      driverToken,
    );

    expect(unauthorizedResponse.status).toBe(403);
  });

  it('يسمح للإدارة بمراجعة مستندات تغيير المركبة واعتماد التغيير مع الاحتفاظ بسجل المركبة السابقة', async () => {
    const request = await prisma.vehicleChangeRequest.findUniqueOrThrow({
      where: { id: firstChangeRequestId },
      include: {
        documents: true,
      },
    });

    await approveAllDocuments(request.documents);

    const decisionResponse = await call(
      `/drivers/applications/vehicle-change-requests/${firstChangeRequestId}/decision`,
      'PATCH',
      { status: 'APPROVED' },
      adminToken,
    );

    const decisionResult: any = await decisionResponse.json();

    expect(decisionResponse.status).toBe(200);
    expect(decisionResult.status).toBe('APPROVED');

    const updatedRequest =
      await prisma.vehicleChangeRequest.findUniqueOrThrow({
        where: { id: firstChangeRequestId },
        include: {
          documents: true,
          approvedVehicle: true,
        },
      });

    expect(updatedRequest.status).toBe('APPROVED');
    expect(updatedRequest.reviewedBy).toBe(adminUserId);
    expect(updatedRequest.reviewedAt).toBeTruthy();
    expect(updatedRequest.rejectionReason).toBeNull();
    expect(updatedRequest.approvedVehicleId).toBeTruthy();
    expect(updatedRequest.approvedVehicle).toBeTruthy();
    expect(updatedRequest.approvedVehicle?.isActive).toBe(true);
    expect(updatedRequest.approvedVehicle?.plateNumber).toBe(
      `VC-A-${runSuffix}`,
    );

    const allVehicles = await prisma.vehicle.findMany({
      where: { driverId: driverProfileId },
      orderBy: { createdAt: 'asc' },
    });

    expect(allVehicles).toHaveLength(2);

    const oldVehicle = allVehicles.find(
      (vehicle) =>
        vehicle.plateNumber ===
        initialApplicationPayload.vehicle.plateNumber,
    );

    const newVehicle = allVehicles.find(
      (vehicle) => vehicle.plateNumber === `VC-A-${runSuffix}`,
    );

    expect(oldVehicle).toBeTruthy();
    expect(oldVehicle?.isActive).toBe(false);

    expect(newVehicle).toBeTruthy();
    expect(newVehicle?.isActive).toBe(true);

    const activeVehicles = allVehicles.filter(
      (vehicle) => vehicle.isActive,
    );

    expect(activeVehicles).toHaveLength(1);
    expect(activeVehicles[0].plateNumber).toBe(
      `VC-A-${runSuffix}`,
    );

    const driverProfile = await prisma.driverProfile.findUniqueOrThrow({
      where: { id: driverProfileId },
      select: { status: true },
    });

    expect(driverProfile.status).toBe('APPROVED');
  });

  it('يرفض تغيير قرار طلب تغيير المركبة بعد صدور القرار النهائي', async () => {
    const response = await call(
      `/drivers/applications/vehicle-change-requests/${firstChangeRequestId}/decision`,
      'PATCH',
      {
        status: 'REJECTED',
        rejectionReason: 'محاولة تغيير القرار النهائي',
      },
      adminToken,
    );

    expect(response.status).toBe(409);

    const request = await prisma.vehicleChangeRequest.findUniqueOrThrow({
      where: { id: firstChangeRequestId },
      select: {
        status: true,
        rejectionReason: true,
        approvedVehicleId: true,
      },
    });

    expect(request.status).toBe('APPROVED');
    expect(request.rejectionReason).toBeNull();
    expect(request.approvedVehicleId).toBeTruthy();
  });

  it('يسمح بتقديم طلب تغيير جديد بعد اكتمال الطلب السابق', async () => {
    const response = await call(
      '/drivers/applications/vehicle-change-requests',
      'POST',
      createVehicleChangePayload(
        `VC-C-${runSuffix}`,
        `vehicle-change-test/${runSuffix}/second`,
      ),
      driverToken,
    );

    const result: any = await response.json();

    expect(response.status).toBe(201);
    expect(result.id).toBeTruthy();
    expect(result.id).not.toBe(firstChangeRequestId);
    expect(result.status).toBe('PENDING');

    secondChangeRequestId = result.id;

    const activeVehicles = await prisma.vehicle.findMany({
      where: {
        driverId: driverProfileId,
        isActive: true,
      },
    });

    expect(activeVehicles).toHaveLength(1);
    expect(activeVehicles[0].plateNumber).toBe(
      `VC-A-${runSuffix}`,
    );
  });

  it('يسمح للإدارة برفض طلب تغيير المركبة مع حفظ السبب والإبقاء على المركبة الحالية', async () => {
    const request = await prisma.vehicleChangeRequest.findUniqueOrThrow({
      where: { id: secondChangeRequestId },
      include: {
        documents: true,
      },
    });

    await approveAllDocuments(request.documents);

    const rejectionReason = 'بيانات المركبة الجديدة غير مطابقة';

    const response = await call(
      `/drivers/applications/vehicle-change-requests/${secondChangeRequestId}/decision`,
      'PATCH',
      {
        status: 'REJECTED',
        rejectionReason,
      },
      adminToken,
    );

    const result: any = await response.json();

    expect(response.status).toBe(200);
    expect(result.status).toBe('REJECTED');

    const rejectedRequest =
      await prisma.vehicleChangeRequest.findUniqueOrThrow({
        where: { id: secondChangeRequestId },
        select: {
          status: true,
          rejectionReason: true,
          reviewedBy: true,
          reviewedAt: true,
          approvedVehicleId: true,
        },
      });

    expect(rejectedRequest.status).toBe('REJECTED');
    expect(rejectedRequest.rejectionReason).toBe(rejectionReason);
    expect(rejectedRequest.reviewedBy).toBe(adminUserId);
    expect(rejectedRequest.reviewedAt).toBeTruthy();
    expect(rejectedRequest.approvedVehicleId).toBeNull();

    const activeVehicles = await prisma.vehicle.findMany({
      where: {
        driverId: driverProfileId,
        isActive: true,
      },
    });

    expect(activeVehicles).toHaveLength(1);
    expect(activeVehicles[0].plateNumber).toBe(
      `VC-A-${runSuffix}`,
    );

    const driverProfile = await prisma.driverProfile.findUniqueOrThrow({
      where: { id: driverProfileId },
      select: { status: true },
    });

    expect(driverProfile.status).toBe('APPROVED');
  });

  it('يسمح بإعادة تقديم طلب تغيير المركبة بعد رفض الطلب السابق', async () => {
    const rejectedRequestBeforeResubmission =
      await prisma.vehicleChangeRequest.findUniqueOrThrow({
        where: { id: secondChangeRequestId },
        select: {
          id: true,
          status: true,
          rejectionReason: true,
          reviewedBy: true,
          reviewedAt: true,
        },
      });

    expect(rejectedRequestBeforeResubmission.status).toBe('REJECTED');
    expect(rejectedRequestBeforeResubmission.rejectionReason).toBe(
      'بيانات المركبة الجديدة غير مطابقة',
    );
    expect(rejectedRequestBeforeResubmission.reviewedBy).toBe(
      adminUserId,
    );
    expect(rejectedRequestBeforeResubmission.reviewedAt).toBeTruthy();

    const response = await call(
      '/drivers/applications/vehicle-change-requests',
      'POST',
      createVehicleChangePayload(
        `VC-D-${runSuffix}`,
        `vehicle-change-test/${runSuffix}/third`,
      ),
      driverToken,
    );

    const result: any = await response.json();

    expect(response.status).toBe(201);
    expect(result.id).toBeTruthy();
    expect(result.id).not.toBe(firstChangeRequestId);
    expect(result.id).not.toBe(secondChangeRequestId);
    expect(result.status).toBe('PENDING');

    thirdChangeRequestId = result.id;

    const newRequest =
      await prisma.vehicleChangeRequest.findUniqueOrThrow({
        where: { id: thirdChangeRequestId },
        include: {
          documents: true,
        },
      });

    expect(newRequest.status).toBe('PENDING');
    expect(newRequest.plateNumber).toBe(`VC-D-${runSuffix}`);
    expect(newRequest.documents).toHaveLength(6);

    for (const document of newRequest.documents) {
      expect(document.status).toBe('PENDING');
    }

    const rejectedRequestAfterResubmission =
      await prisma.vehicleChangeRequest.findUniqueOrThrow({
        where: { id: secondChangeRequestId },
        select: {
          status: true,
          rejectionReason: true,
          reviewedBy: true,
          reviewedAt: true,
        },
      });

    expect(rejectedRequestAfterResubmission.status).toBe('REJECTED');
    expect(rejectedRequestAfterResubmission.rejectionReason).toBe(
      'بيانات المركبة الجديدة غير مطابقة',
    );
    expect(rejectedRequestAfterResubmission.reviewedBy).toBe(
      adminUserId,
    );
    expect(rejectedRequestAfterResubmission.reviewedAt).toBeTruthy();

    const activeVehicles = await prisma.vehicle.findMany({
      where: {
        driverId: driverProfileId,
        isActive: true,
      },
    });

    expect(activeVehicles).toHaveLength(1);
    expect(activeVehicles[0].plateNumber).toBe(
      `VC-A-${runSuffix}`,
    );
  });

  it('يعتمد طلب إعادة التقديم ويحافظ على سجل الطلب المرفوض والمركبات السابقة', async () => {
    const request = await prisma.vehicleChangeRequest.findUniqueOrThrow({
      where: { id: thirdChangeRequestId },
      include: {
        documents: true,
      },
    });

    await approveAllDocuments(request.documents);

    const decisionResponse = await call(
      `/drivers/applications/vehicle-change-requests/${thirdChangeRequestId}/decision`,
      'PATCH',
      { status: 'APPROVED' },
      adminToken,
    );

    const decisionResult: any = await decisionResponse.json();

    expect(decisionResponse.status).toBe(200);
    expect(decisionResult.status).toBe('APPROVED');

    const approvedRequest =
      await prisma.vehicleChangeRequest.findUniqueOrThrow({
        where: { id: thirdChangeRequestId },
        include: {
          documents: true,
          approvedVehicle: true,
        },
      });

    expect(approvedRequest.status).toBe('APPROVED');
    expect(approvedRequest.reviewedBy).toBe(adminUserId);
    expect(approvedRequest.reviewedAt).toBeTruthy();
    expect(approvedRequest.rejectionReason).toBeNull();
    expect(approvedRequest.approvedVehicleId).toBeTruthy();
    expect(approvedRequest.approvedVehicle?.isActive).toBe(true);
    expect(approvedRequest.approvedVehicle?.plateNumber).toBe(
      `VC-D-${runSuffix}`,
    );

    const allVehicles = await prisma.vehicle.findMany({
      where: { driverId: driverProfileId },
      orderBy: { createdAt: 'asc' },
    });

    expect(allVehicles).toHaveLength(3);

    const activeVehicles = allVehicles.filter(
      (vehicle) => vehicle.isActive,
    );

    expect(activeVehicles).toHaveLength(1);
    expect(activeVehicles[0].plateNumber).toBe(
      `VC-D-${runSuffix}`,
    );

    const firstVehicle = allVehicles.find(
      (vehicle) =>
        vehicle.plateNumber ===
        initialApplicationPayload.vehicle.plateNumber,
    );

    const secondVehicle = allVehicles.find(
      (vehicle) => vehicle.plateNumber === `VC-A-${runSuffix}`,
    );

    const thirdVehicle = allVehicles.find(
      (vehicle) => vehicle.plateNumber === `VC-D-${runSuffix}`,
    );

    expect(firstVehicle).toBeTruthy();
    expect(firstVehicle?.isActive).toBe(false);

    expect(secondVehicle).toBeTruthy();
    expect(secondVehicle?.isActive).toBe(false);

    expect(thirdVehicle).toBeTruthy();
    expect(thirdVehicle?.isActive).toBe(true);

    const rejectedRequest =
      await prisma.vehicleChangeRequest.findUniqueOrThrow({
        where: { id: secondChangeRequestId },
        select: {
          status: true,
          rejectionReason: true,
          reviewedBy: true,
          reviewedAt: true,
          approvedVehicleId: true,
        },
      });

    expect(rejectedRequest.status).toBe('REJECTED');
    expect(rejectedRequest.rejectionReason).toBe(
      'بيانات المركبة الجديدة غير مطابقة',
    );
    expect(rejectedRequest.reviewedBy).toBe(adminUserId);
    expect(rejectedRequest.reviewedAt).toBeTruthy();
    expect(rejectedRequest.approvedVehicleId).toBeNull();

    const driverProfile = await prisma.driverProfile.findUniqueOrThrow({
      where: { id: driverProfileId },
      select: { status: true },
    });

    expect(driverProfile.status).toBe('APPROVED');
  });

  it('يرفض تغيير قرار طلب إعادة التقديم بعد اعتماده', async () => {
    const response = await call(
      `/drivers/applications/vehicle-change-requests/${thirdChangeRequestId}/decision`,
      'PATCH',
      {
        status: 'REJECTED',
        rejectionReason: 'محاولة تغيير القرار النهائي',
      },
      adminToken,
    );

    expect(response.status).toBe(409);

    const request = await prisma.vehicleChangeRequest.findUniqueOrThrow({
      where: { id: thirdChangeRequestId },
      select: {
        status: true,
        rejectionReason: true,
        approvedVehicleId: true,
      },
    });

    expect(request.status).toBe('APPROVED');
    expect(request.rejectionReason).toBeNull();
    expect(request.approvedVehicleId).toBeTruthy();
  });

  it('يحتفظ بسجل جميع طلبات تغيير المركبة وقراراتها السابقة', async () => {
    const history = await prisma.vehicleChangeRequest.findMany({
      where: { driverId: driverProfileId },
      orderBy: { submittedAt: 'asc' },
    });

    expect(history).toHaveLength(3);

    expect(history[0].id).toBe(firstChangeRequestId);
    expect(history[0].status).toBe('APPROVED');

    expect(history[1].id).toBe(secondChangeRequestId);
    expect(history[1].status).toBe('REJECTED');
    expect(history[1].rejectionReason).toBe(
      'بيانات المركبة الجديدة غير مطابقة',
    );

    expect(history[2].id).toBe(thirdChangeRequestId);
    expect(history[2].status).toBe('APPROVED');
    expect(history[2].rejectionReason).toBeNull();
  });
});
