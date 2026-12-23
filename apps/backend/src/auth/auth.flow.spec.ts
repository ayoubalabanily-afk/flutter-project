import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from './sms/sms.service';

jest.setTimeout(30000);

// لا تسمح بتشغيل اختبارات الحذف إلا على قاعدة اختبار معزولة.
function assertSafeTestDatabase(): void {
  const databaseUrl = process.env.DATABASE_URL;
  const testDatabaseUrl = process.env.MISHWAR_TEST_DATABASE_URL;
  const destructiveTestsAllowed =
    process.env.MISHWAR_ALLOW_DESTRUCTIVE_TESTS;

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

  if (destructiveTestsAllowed !== 'true') {
    throw new Error(
      'SECURITY: Set MISHWAR_ALLOW_DESTRUCTIVE_TESTS=true to run database cleanup tests.',
    );
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(testDatabaseUrl);
  } catch {
    throw new Error(
      'SECURITY: MISHWAR_TEST_DATABASE_URL is not a valid URL.',
    );
  }

  if (
    parsedUrl.protocol !== 'postgresql:' &&
    parsedUrl.protocol !== 'postgres:'
  ) {
    throw new Error(
      'SECURITY: Test database must use PostgreSQL.',
    );
  }

  const databaseName = decodeURIComponent(
    parsedUrl.pathname.replace(/^\/+/, ''),
  );

  if (databaseName !== 'mishwar_test') {
    throw new Error(
      'SECURITY: Database name must be exactly mishwar_test.',
    );
  }

  const allowedHosts = new Set([
    'localhost',
    '127.0.0.1',
    '::1',
    '[::1]',
    'postgres',
  ]);

  if (!allowedHosts.has(parsedUrl.hostname)) {
    throw new Error(
      'SECURITY: Test database host must be local or the Docker postgres service.',
    );
  }
}

// ينفذ هذا الفحص قبل إنشاء التطبيق أو تشغيل أي اختبار.
assertSafeTestDatabase();

const run = describe;

run('Auth flow (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let base = '';
  let lastCode = '';
  let smsShouldFail = false;
  let testIpCounter = 1;

  const phone = '+218912345678';
  const adminPhone = '+218910000001';

  const expiryPhone = '+218912345679';
  const attemptsPhone = '+218912345680';
  const cooldownPhone = '+218912345681';
  const hourlyPhone = '+218912345682';
  const concurrentRequestPhone = '+218912345683';
  const concurrentVerifyPhone = '+218912345684';
  const smsFailurePhone = '+218912345685';

  const testPhones = [
    phone,
    adminPhone,
    expiryPhone,
    attemptsPhone,
    cooldownPhone,
    hourlyPhone,
    concurrentRequestPhone,
    concurrentVerifyPhone,
    smsFailurePhone,
  ];

  // عنوان IP مستقل لكل طلب لتجنب تداخل حدود Throttler
  // بين الاختبارات المختلفة.
  const nextTestIp = () => {
    const value = testIpCounter++;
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
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  beforeAll(async () => {
    // إعادة التحقق قبل أي اتصال أو حذف.
    assertSafeTestDatabase();

    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET || 'test-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SmsService)
      .useValue({
        sendOtp: async (_phone: string): Promise<string> => {
          const code = '123456';
          lastCode = code;

          if (smsShouldFail) {
            throw new Error('Simulated SMS failure');
          }

          return code;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();

    // إعداد Express لقبول عنوان IP الاختباري.
    // هذا الإعداد خاص ببيئة الاختبار فقط.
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

    await prisma.otpCode.deleteMany({
      where: { phone: { in: testPhones } },
    });

    await prisma.user.deleteMany({
      where: { phone: { in: testPhones } },
    });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.otpCode.deleteMany({
        where: { phone: { in: testPhones } },
      });

      await prisma.user.deleteMany({
        where: { phone: { in: testPhones } },
      });
    }

    if (app) {
      await app.close();
    }
  });

  let accessToken = '';
  let refreshToken = '';
  let oldRefreshToken = '';

  it('الخادم وقاعدة البيانات شغالين', async () => {
    const res = await call('/health');
    const json: any = await res.json();

    expect(res.status).toBe(200);
    expect(json.db).toBe('up');
  });

  it('يرفض رقم هاتف بصيغة غلط', async () => {
    const res = await call(
      '/auth/otp/request',
      'POST',
      { phone: '0912345678' },
    );

    expect(res.status).toBe(400);
  });

  it('يرسل رمز تحقق', async () => {
    const res = await call('/auth/otp/request', 'POST', {
      phone,
    });

    const json: any = await res.json();

    expect(res.status).toBe(200);
    expect(json.expiresInSeconds).toBeGreaterThan(0);
    expect(lastCode).toMatch(/^\d{6}$/);
  });

  it('يرفض رمزاً غلط', async () => {
    const wrong = lastCode === '000000' ? '111111' : '000000';

    const res = await call('/auth/otp/verify', 'POST', {
      phone,
      code: wrong,
    });

    expect(res.status).toBe(400);
  });

  it('يسمح بالدخول بالرمز الصحيح وينشئ حساب راكب', async () => {
    const res = await call('/auth/otp/verify', 'POST', {
      phone,
      code: lastCode,
    });

    const json: any = await res.json();

    expect(res.status).toBe(200);
    expect(json.accessToken).toBeTruthy();
    expect(json.refreshToken).toBeTruthy();
    expect(json.user.phone).toBe(phone);
    expect(json.user.isNewUser).toBe(true);

    accessToken = json.accessToken;
    refreshToken = json.refreshToken;
  });

  it('لا يقبل نفس الرمز مرتين', async () => {
    const res = await call('/auth/otp/verify', 'POST', {
      phone,
      code: lastCode,
    });

    expect(res.status).toBe(400);
  });

  it('/auth/me بدون تذكرة مرفوض', async () => {
    const res = await call('/auth/me');

    expect(res.status).toBe(401);
  });

  it('/auth/me بتذكرة صحيحة يرجع بيانات المستخدم', async () => {
    const res = await call(
      '/auth/me',
      'GET',
      undefined,
      accessToken,
    );

    const json: any = await res.json();

    expect(res.status).toBe(200);
    expect(json.phone).toBe(phone);
  });

  it('تجديد الجلسة يعطي تذاكر جديدة', async () => {
    oldRefreshToken = refreshToken;

    const res = await call('/auth/refresh', 'POST', {
      refreshToken,
    });

    const json: any = await res.json();

    expect(res.status).toBe(200);
    expect(json.refreshToken).toBeTruthy();
    expect(json.refreshToken).not.toBe(refreshToken);

    refreshToken = json.refreshToken;
  });

  it('إعادة استخدام تذكرة قديمة مرفوضة', async () => {
    expect(oldRefreshToken).toBeTruthy();

    const res = await call('/auth/refresh', 'POST', {
      refreshToken: oldRefreshToken,
    });

    expect(res.status).toBe(401);
  });

  it('حساب الإدارة ممنوع من الدخول عبر التطبيق', async () => {
    await prisma.user.create({
      data: {
        phone: adminPhone,
        role: 'ADMIN',
      },
    });

    await call('/auth/otp/request', 'POST', {
      phone: adminPhone,
    });

    const res = await call('/auth/otp/verify', 'POST', {
      phone: adminPhone,
      code: lastCode,
    });

    expect(res.status).toBe(403);
  });

  it('يرفض رمز OTP منتهي الصلاحية', async () => {
    await call('/auth/otp/request', 'POST', {
      phone: expiryPhone,
    });

    const record = await prisma.otpCode.findFirst({
      where: { phone: expiryPhone },
      orderBy: { createdAt: 'desc' },
    });

    expect(record).toBeTruthy();

    await prisma.otpCode.update({
      where: { id: record!.id },
      data: {
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    const res = await call('/auth/otp/verify', 'POST', {
      phone: expiryPhone,
      code: lastCode,
    });

    expect(res.status).toBe(400);

    const user = await prisma.user.findUnique({
      where: { phone: expiryPhone },
    });

    expect(user).toBeNull();
  });

  it('يرفض الرمز الصحيح بعد خمس محاولات خاطئة', async () => {
    await call('/auth/otp/request', 'POST', {
      phone: attemptsPhone,
    });

    const correctCode = lastCode;

    const wrongCode =
      correctCode === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i++) {
      const res = await call('/auth/otp/verify', 'POST', {
        phone: attemptsPhone,
        code: wrongCode,
      });

      expect(res.status).toBe(400);
    }

    const res = await call('/auth/otp/verify', 'POST', {
      phone: attemptsPhone,
      code: correctCode,
    });

    expect(res.status).toBe(400);

    const record = await prisma.otpCode.findFirst({
      where: { phone: attemptsPhone },
      orderBy: { createdAt: 'desc' },
    });

    expect(record?.attempts).toBe(5);
  });

  it('يمنع إعادة طلب الرمز قبل مرور 60 ثانية', async () => {
    const first = await call('/auth/otp/request', 'POST', {
      phone: cooldownPhone,
    });

    expect(first.status).toBe(200);

    const second = await call('/auth/otp/request', 'POST', {
      phone: cooldownPhone,
    });

    expect(second.status).toBe(429);

    const records = await prisma.otpCode.count({
      where: { phone: cooldownPhone },
    });

    expect(records).toBe(1);
  });

  it('يمنع تجاوز الحد الأقصى لطلبات OTP خلال الساعة', async () => {
    const maxPerHour = Number(
      process.env.OTP_MAX_PER_HOUR || 5,
    );

    const now = Date.now();

    await prisma.otpCode.createMany({
      data: Array.from({ length: maxPerHour }, (_, index) => ({
        phone: hourlyPhone,
        codeHash: 'test-hash',
        attempts: 0,
        expiresAt: new Date(now + 300_000),
        createdAt: new Date(
          now - 120_000 + index * 1000,
        ),
      })),
    });

    const res = await call('/auth/otp/request', 'POST', {
      phone: hourlyPhone,
    });

    expect(res.status).toBe(429);

    const records = await prisma.otpCode.count({
      where: { phone: hourlyPhone },
    });

    expect(records).toBe(maxPerHour);
  });

  it('يمنع إصدار رمزين متزامنين للهاتف نفسه', async () => {
    const results = await Promise.all([
      call('/auth/otp/request', 'POST', {
        phone: concurrentRequestPhone,
      }),
      call('/auth/otp/request', 'POST', {
        phone: concurrentRequestPhone,
      }),
    ]);

    const statuses = results
      .map((res) => res.status)
      .sort((a, b) => a - b);

    expect(statuses).toEqual([200, 429]);

    const records = await prisma.otpCode.count({
      where: { phone: concurrentRequestPhone },
    });

    expect(records).toBe(1);
  });

  it('يسمح بتحقق متزامن ناجح واحد فقط للرمز نفسه', async () => {
    await call('/auth/otp/request', 'POST', {
      phone: concurrentVerifyPhone,
    });

    const correctCode = lastCode;

    const results = await Promise.all([
      call('/auth/otp/verify', 'POST', {
        phone: concurrentVerifyPhone,
        code: correctCode,
      }),
      call('/auth/otp/verify', 'POST', {
        phone: concurrentVerifyPhone,
        code: correctCode,
      }),
    ]);

    const statuses = results
      .map((res) => res.status)
      .sort((a, b) => a - b);

    expect(statuses).toEqual([200, 400]);

    const users = await prisma.user.count({
      where: { phone: concurrentVerifyPhone },
    });

    expect(users).toBe(1);
  });

  it('يبطل الرمز إذا فشل إرسال SMS', async () => {
    smsShouldFail = true;

    let failedCode = '';

    try {
      const res = await call('/auth/otp/request', 'POST', {
        phone: smsFailurePhone,
      });

      expect(res.status).toBe(500);
      failedCode = lastCode;
    } finally {
      smsShouldFail = false;
    }

    expect(failedCode).toMatch(/^\d{6}$/);

    const record = await prisma.otpCode.findFirst({
      where: { phone: smsFailurePhone },
      orderBy: { createdAt: 'desc' },
    });

    expect(record).toBeTruthy();
    expect(record?.usedAt).not.toBeNull();

    const verify = await call('/auth/otp/verify', 'POST', {
      phone: smsFailurePhone,
      code: failedCode,
    });

    expect(verify.status).toBe(400);
  });
});
