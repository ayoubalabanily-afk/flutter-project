
import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  JwtService,
  JwtSignOptions,
} from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { User } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

const UNITS: Record<string, number> = {
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

function ttlToMs(ttl: string, configName: string): number {
  const match = /^([1-9]\d*)([smhd])$/.exec(ttl);

  if (!match) {
    throw new Error(
      `${configName} must be a positive duration such as 15m, 1h or 30d`,
    );
  }

  const value = Number(match[1]);
  const unit = UNITS[match[2]];
  const result = value * unit;

  if (!Number.isSafeInteger(result) || result <= 0) {
    throw new Error(`${configName} contains an invalid duration`);
  }

  return result;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

@Injectable()
export class TokensService {
  private readonly accessTokenSecret: string;
  private readonly accessTokenTtl: string;
  private readonly accessTokenTtlMs: number;
  private readonly refreshTokenTtlMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {
    const accessSecret = this.config.get<string>(
      'JWT_ACCESS_SECRET',
    );

    if (!accessSecret || accessSecret.trim().length === 0) {
      throw new Error('JWT_ACCESS_SECRET is not set');
    }

    this.accessTokenSecret = accessSecret;

    this.accessTokenTtl = this.config.get<string>(
      'JWT_ACCESS_TTL',
      '15m',
    );

    const refreshTokenTtl = this.config.get<string>(
      'JWT_REFRESH_TTL',
      '30d',
    );

    this.accessTokenTtlMs = ttlToMs(
      this.accessTokenTtl,
      'JWT_ACCESS_TTL',
    );

    this.refreshTokenTtlMs = ttlToMs(
      refreshTokenTtl,
      'JWT_REFRESH_TTL',
    );
  }

  /**
   * إصدار Access Token و Refresh Token جديدين.
   * يتم تخزين بصمة Refresh Token فقط.
   */
  async issue(
    user: User,
    deviceInfo?: string | null,
  ): Promise<TokenPair> {
    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('الحساب غير نشط');
    }

    const accessToken = this.createAccessToken(user);
    const refreshToken = randomBytes(48).toString('hex');

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(refreshToken),
        deviceInfo: deviceInfo ?? undefined,
        expiresAt: new Date(
          Date.now() + this.refreshTokenTtlMs,
        ),
      },
    });

    return {
      accessToken,
      refreshToken,
    };
  }

  /**
   * إنشاء Access Token مخصص للوصول إلى واجهات API.
   */
  private createAccessToken(user: User): string {
    const payload = {
      sub: user.id,
      role: user.role,
      tokenType: 'access',
    };

    const options: JwtSignOptions = {
      secret: this.accessTokenSecret,
      expiresIn:
        this.accessTokenTtl as JwtSignOptions['expiresIn'],
    };

    return this.jwt.sign(payload, options);
  }

  /**
   * تجديد الجلسة مع تدوير Refresh Token بصورة ذرية.
   */
  async refresh(refreshToken: string): Promise<TokenPair> {
    if (
      typeof refreshToken !== 'string' ||
      refreshToken.length === 0
    ) {
      throw new UnauthorizedException('جلسة غير صالحة');
    }

    const tokenHash = sha256(refreshToken);
    const now = new Date();

    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record) {
      throw new UnauthorizedException('جلسة غير صالحة');
    }

    if (record.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('الحساب غير نشط');
    }

    if (record.expiresAt <= now) {
      throw new UnauthorizedException(
        'انتهت الجلسة، سجّل الدخول من جديد',
      );
    }

    // إعادة استخدام رمز سبق إلغاؤه.
    // نلغي الجلسات النشطة للمستخدم احترازياً.
    if (record.revokedAt) {
      await this.revokeAll(record.userId);

      throw new UnauthorizedException(
        'تم اكتشاف إعادة استخدام جلسة ملغاة، يرجى تسجيل الدخول مجدداً',
      );
    }

    const accessToken = this.createAccessToken(record.user);
    const newRefreshToken = randomBytes(48).toString('hex');
    const newRefreshTokenHash = sha256(newRefreshToken);

    const newExpiresAt = new Date(
      now.getTime() + this.refreshTokenTtlMs,
    );

    try {
      await this.prisma.$transaction(
        async (tx) => {
          // Compare-and-set:
          // لا ينجح تدوير الرمز إلا إذا كان لا يزال نشطاً.
          const rotation = await tx.refreshToken.updateMany({
            where: {
              id: record.id,
              revokedAt: null,
              expiresAt: { gt: now },
            },
            data: {
              revokedAt: now,
            },
          });

          if (rotation.count !== 1) {
            throw new UnauthorizedException(
              'تم استخدام الجلسة أو تجديدها مسبقاً',
            );
          }

          // إصدار الرمز الجديد داخل المعاملة نفسها.
          await tx.refreshToken.create({
            data: {
              userId: record.userId,
              tokenHash: newRefreshTokenHash,
              deviceInfo: record.deviceInfo ?? undefined,
              expiresAt: newExpiresAt,
            },
          });
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,
        },
      );
    } catch (error) {
      if (
        error instanceof UnauthorizedException
      ) {
        throw error;
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new UnauthorizedException(
          'تعذر تجديد الجلسة بسبب طلب متزامن، حاول مرة أخرى',
        );
      }

      throw error;
    }

    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  /**
   * تسجيل الخروج من جهاز واحد.
   */
  async revoke(refreshToken: string): Promise<void> {
    if (
      typeof refreshToken !== 'string' ||
      refreshToken.length === 0
    ) {
      return;
    }

    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash: sha256(refreshToken),
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  /**
   * تسجيل الخروج من جميع الأجهزة.
   */
  async revokeAll(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }
}
