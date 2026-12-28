
import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { User } from '@prisma/client';
import {
  createHash,
  randomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual,
} from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { OtpService } from './otp.service';
import { TokensService } from './tokens.service';

function deriveScrypt(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: {
    N: number;
    r: number;
    p: number;
    maxmem: number;
  },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(
      password,
      salt,
      keyLength,
      options,
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

const ADMIN_CHALLENGE_TTL = '5m';
const TRUSTED_DEVICE_TTL_DAYS = 30;
const SCRYPT_KEY_LENGTH = 64;

type AdminChallengePurpose =
  | 'admin_login'
  | 'admin_password_setup';

interface AdminChallengePayload {
  sub: string;
  phone: string;
  purpose: AdminChallengePurpose;
  tokenType: 'admin_challenge';
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly tokens: TokensService,
    private readonly jwt: JwtService,
  ) {}

  private sha256(value: string): string {
    return createHash('sha256')
      .update(value)
      .digest('hex');
  }

  private async hashPassword(
    password: string,
  ): Promise<string> {
    const salt = randomBytes(16);

    const derivedKey = await deriveScrypt(
      password,
      salt,
      SCRYPT_KEY_LENGTH,
      {
        N: 16384,
        r: 8,
        p: 1,
        maxmem: 64 * 1024 * 1024,
      },
    );

    return [
      'scrypt',
      salt.toString('base64url'),
      derivedKey.toString('base64url'),
    ].join('$');
  }

  private async verifyPassword(
    password: string,
    storedHash: string,
  ): Promise<boolean> {
    try {
      const parts = storedHash.split('$');

      if (
        parts.length !== 3 ||
        parts[0] !== 'scrypt'
      ) {
        return false;
      }

      const salt = Buffer.from(
        parts[1],
        'base64url',
      );

      const expectedHash = Buffer.from(
        parts[2],
        'base64url',
      );

      if (
        salt.length !== 16 ||
        expectedHash.length !== SCRYPT_KEY_LENGTH
      ) {
        return false;
      }

      const actualHash = await deriveScrypt(
        password,
        salt,
        SCRYPT_KEY_LENGTH,
        {
          N: 16384,
          r: 8,
          p: 1,
          maxmem: 64 * 1024 * 1024,
        },
      );

      return timingSafeEqual(
        actualHash,
        expectedHash,
      );
    } catch {
      return false;
    }
  }

  private async createAdminChallenge(
    user: User,
    purpose: AdminChallengePurpose,
  ): Promise<string> {
    const payload: AdminChallengePayload = {
      sub: user.id,
      phone: user.phone,
      purpose,
      tokenType: 'admin_challenge',
    };

    const options: JwtSignOptions = {
      expiresIn: ADMIN_CHALLENGE_TTL,
      algorithm: 'HS256',
    };

    return this.jwt.signAsync(payload, options);
  }

  private async verifyAdminChallenge(
    challengeToken: string,
    user: User,
    purpose: AdminChallengePurpose,
  ): Promise<void> {
    if (
      typeof challengeToken !== 'string' ||
      challengeToken.length === 0
    ) {
      throw new UnauthorizedException(
        'يلزم إكمال خطوة التحقق من الدخول',
      );
    }

    try {
      const payload =
        await this.jwt.verifyAsync<AdminChallengePayload>(
          challengeToken,
          {
            algorithms: ['HS256'],
          },
        );

      if (
        payload.tokenType !== 'admin_challenge' ||
        payload.purpose !== purpose ||
        payload.sub !== user.id ||
        payload.phone !== user.phone
      ) {
        throw new UnauthorizedException(
          'رمز التحقق غير صالح',
        );
      }
    } catch {
      throw new UnauthorizedException(
        'انتهت صلاحية التحقق أو أن الرمز غير صالح',
      );
    }
  }

  private async createTrustedDevice(
    userId: string,
    deviceInfo?: string,
    userAgent?: string,
  ): Promise<string> {
    const credential = randomBytes(32).toString(
      'base64url',
    );

    const tokenHash = this.sha256(credential);

    const expiresAt = new Date(
      Date.now() +
        TRUSTED_DEVICE_TTL_DAYS *
          24 *
          60 *
          60 *
          1000,
    );

    await this.prisma.adminTrustedDevice.create({
      data: {
        userId,
        tokenHash,
        deviceName: deviceInfo?.slice(0, 200),
        userAgent: userAgent?.slice(0, 500),
        expiresAt,
      },
    });

    return credential;
  }

  private async issueAdminSession(
    user: User,
    deviceInfo?: string,
    userAgent?: string,
  ) {
    const tokens = await this.tokens.issue(
      user,
      deviceInfo ?? 'MISHWAR Admin Web',
    );

    const trustedDeviceCredential =
      await this.createTrustedDevice(
        user.id,
        deviceInfo,
        userAgent,
      );

    return {
      ...tokens,
      trustedDeviceCredential,
      user: {
        id: user.id,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }

  requestOtp(phone: string) {
    return this.otp.request(phone);
  }

  /**
   * يسمح بطلب OTP للإعداد الأول فقط.
   * بعد إنشاء كلمة المرور يجب استخدام مسار تسجيل الدخول الجديد.
   */
  async requestAdminOtp(phone: string) {
    const user = await this.prisma.user.findUnique({
      where: { phone },
    });

    if (
      !user ||
      user.role !== 'ADMIN' ||
      user.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'الحساب غير مخول للدخول إلى لوحة الإدارة',
      );
    }

    if (user.passwordHash) {
      throw new ForbiddenException(
        'استخدم تسجيل الدخول بكلمة المرور',
      );
    }

    return this.otp.request(phone);
  }

  /**
   * تسجيل دخول المدير بكلمة المرور.
   *
   * الجهاز الموثوق يحصل على جلسة مباشرة.
   * الجهاز غير الموثوق يحتاج إلى OTP إضافي.
   */
  async adminPasswordLogin(
    phone: string,
    password: string,
    trustedDeviceCredential?: string,
    deviceInfo?: string,
    userAgent?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { phone },
    });

    if (
      !user ||
      user.role !== 'ADMIN' ||
      user.status !== 'ACTIVE' ||
      !user.passwordHash
    ) {
      throw new UnauthorizedException(
        'بيانات الدخول غير صحيحة',
      );
    }

    const passwordValid =
      await this.verifyPassword(
        password,
        user.passwordHash,
      );

    if (!passwordValid) {
      throw new UnauthorizedException(
        'بيانات الدخول غير صحيحة',
      );
    }

    if (
      typeof trustedDeviceCredential === 'string' &&
      trustedDeviceCredential.length >= 32 &&
      trustedDeviceCredential.length <= 256
    ) {
      const tokenHash = this.sha256(
        trustedDeviceCredential,
      );

      const trustedDevice =
        await this.prisma.adminTrustedDevice.findFirst({
          where: {
            userId: user.id,
            tokenHash,
            revokedAt: null,
            expiresAt: {
              gt: new Date(),
            },
          },
        });

      if (trustedDevice) {
        await this.prisma.adminTrustedDevice.update({
          where: {
            id: trustedDevice.id,
          },
          data: {
            lastUsedAt: new Date(),
          },
        });

        const tokens = await this.tokens.issue(
          user,
          deviceInfo ?? 'MISHWAR Admin Web',
        );

        return {
          ...tokens,
          trustedDevice: true,
          user: {
            id: user.id,
            phone: user.phone,
            fullName: user.fullName,
            role: user.role,
          },
        };
      }
    }

    const challengeToken =
      await this.createAdminChallenge(
        user,
        'admin_login',
      );

    await this.otp.request(phone);

    return {
      requiresOtp: true,
      challengeToken,
      expiresInSeconds: 300,
    };
  }

  async verifyOtp(
    phone: string,
    code: string,
    deviceInfo?: string,
  ) {
    await this.otp.verify(phone, code);

    const user = await this.prisma.user.upsert({
      where: { phone },
      update: {},
      create: { phone },
    });

    if (user.role === 'ADMIN') {
      throw new ForbiddenException(
        'هذا الحساب غير مسموح له بالدخول من التطبيق',
      );
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'الحساب موقوف أو محذوف',
      );
    }

    const tokens = await this.tokens.issue(
      user,
      deviceInfo,
    );

    return {
      ...tokens,
      user: {
        id: user.id,
        phone: user.phone,
        fullName: user.fullName,
        isNewUser: !user.fullName,
      },
    };
  }

  /**
   * التحقق من OTP الخاص بالمدير.
   *
   * إذا لم تُنشأ كلمة مرور بعد:
   * يعيد رمزاً مؤقتاً لإعداد كلمة المرور ولا يصدر جلسة.
   *
   * إذا كانت كلمة المرور موجودة:
   * يشترط challenge صادر من تسجيل الدخول بكلمة المرور.
   */
  async verifyAdminOtp(
    phone: string,
    code: string,
    deviceInfo?: string,
    challengeToken?: string,
    userAgent?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { phone },
    });

    if (
      !user ||
      user.role !== 'ADMIN' ||
      user.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'الحساب غير مخول للدخول إلى لوحة الإدارة',
      );
    }

    if (user.passwordHash) {
      await this.verifyAdminChallenge(
        challengeToken ?? '',
        user,
        'admin_login',
      );
    }

    await this.otp.verify(phone, code);

    if (!user.passwordHash) {
      const setupChallenge =
        await this.createAdminChallenge(
          user,
          'admin_password_setup',
        );

      return {
        setupRequired: true,
        challengeToken: setupChallenge,
        expiresInSeconds: 300,
      };
    }

    return this.issueAdminSession(
      user,
      deviceInfo ?? 'MISHWAR Admin Web',
      userAgent,
    );
  }

  /**
   * إعداد كلمة مرور المدير بعد نجاح OTP الأولي.
   */
  async setAdminPassword(
    challengeToken: string,
    password: string,
    deviceInfo?: string,
    userAgent?: string,
  ) {
    if (
      typeof password !== 'string' ||
      password.length < 12 ||
      password.length > 128
    ) {
      throw new ForbiddenException(
        'كلمة المرور يجب أن تكون بين 12 و128 حرفاً',
      );
    }

    if (
      typeof challengeToken !== 'string' ||
      challengeToken.length === 0
    ) {
      throw new UnauthorizedException(
        'يلزم إكمال التحقق الأولي',
      );
    }

    let payload: AdminChallengePayload;

    try {
      payload =
        await this.jwt.verifyAsync<AdminChallengePayload>(
          challengeToken,
          {
            algorithms: ['HS256'],
          },
        );
    } catch {
      throw new UnauthorizedException(
        'انتهت صلاحية رمز إعداد كلمة المرور',
      );
    }

    if (
      payload.tokenType !== 'admin_challenge' ||
      payload.purpose !== 'admin_password_setup' ||
      !payload.sub ||
      !payload.phone
    ) {
      throw new UnauthorizedException(
        'رمز إعداد كلمة المرور غير صالح',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: {
        id: payload.sub,
      },
    });

    if (
      !user ||
      user.phone !== payload.phone ||
      user.role !== 'ADMIN' ||
      user.status !== 'ACTIVE'
    ) {
      throw new UnauthorizedException(
        'الحساب غير صالح لإعداد كلمة المرور',
      );
    }

    if (user.passwordHash) {
      throw new ForbiddenException(
        'تم إعداد كلمة المرور لهذا الحساب مسبقاً',
      );
    }

    const passwordHash =
      await this.hashPassword(password);

    const updateResult =
      await this.prisma.user.updateMany({
        where: {
          id: user.id,
          role: 'ADMIN',
          status: 'ACTIVE',
          passwordHash: null,
        },
        data: {
          passwordHash,
        },
      });

    if (updateResult.count !== 1) {
      throw new ForbiddenException(
        'تعذر إعداد كلمة المرور، أعد تسجيل الدخول',
      );
    }

    const updatedUser =
      await this.prisma.user.findUnique({
        where: {
          id: user.id,
        },
      });

    if (!updatedUser) {
      throw new UnauthorizedException(
        'تعذر إكمال إعداد الحساب',
      );
    }

    return this.issueAdminSession(
      updatedUser,
      deviceInfo ?? 'MISHWAR Admin Web',
      userAgent,
    );
  }

  refresh(refreshToken: string) {
    return this.tokens.refresh(refreshToken);
  }

  /**
   * تسجيل الخروج وإلغاء اعتماد الجهاز الحالي.
   * لا يؤثر على الأجهزة الموثوقة الأخرى.
   */
  async logout(
    refreshToken: string,
    trustedDeviceCredential?: string,
  ) {
    await this.tokens.revoke(refreshToken);

    if (
      typeof trustedDeviceCredential === 'string' &&
      trustedDeviceCredential.length >= 32 &&
      trustedDeviceCredential.length <= 256
    ) {
      const tokenHash = this.sha256(
        trustedDeviceCredential,
      );

      await this.prisma.adminTrustedDevice.updateMany({
        where: {
          tokenHash,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    }

    return {
      success: true,
    };
  }
}
