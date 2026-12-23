import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomInt } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from './sms/sms.service';

const MAX_VERIFY_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60_000;
const HOUR_MS = 3_600_000;

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly sms: SmsService,
  ) {}

  private getOtpConfig(): {
    ttl: number;
    maxPerHour: number;
  } {
    const ttl = Number(
      this.config.get<string>('OTP_TTL_SECONDS', '300'),
    );

    const maxPerHour = Number(
      this.config.get<string>('OTP_MAX_PER_HOUR', '5'),
    );

    if (
      !Number.isSafeInteger(ttl) ||
      ttl < 60 ||
      ttl > 900 ||
      !Number.isSafeInteger(maxPerHour) ||
      maxPerHour < 1 ||
      maxPerHour > 20
    ) {
      throw new InternalServerErrorException(
        'إعدادات OTP غير صالحة',
      );
    }

    return { ttl, maxPerHour };
  }

  private async lockPhone(
    tx: Prisma.TransactionClient,
    phone: string,
  ): Promise<void> {
    await tx.$queryRaw<{ locked: number }[]>`
      WITH lock_result AS MATERIALIZED (
        SELECT pg_advisory_xact_lock(
          hashtextextended(${phone}, 0)
        )
      )
      SELECT 1::int AS locked
      FROM lock_result
    `;
  }

  async request(
    phone: string,
  ): Promise<{ expiresInSeconds: number }> {
    const { ttl, maxPerHour } = this.getOtpConfig();

    // حجز طلب OTP وإبطال الرموز السابقة تحت قفل الهاتف.
    // نضع قيمة مؤقتة مشفرة إلى حين استلام رمز Resala.
    const reservation = await this.prisma.$transaction(
      async (tx) => {
        await this.lockPhone(tx, phone);

        const now = new Date();

        const lastHour = await tx.otpCode.count({
          where: {
            phone,
            createdAt: {
              gte: new Date(now.getTime() - HOUR_MS),
            },
          },
        });

        if (lastHour >= maxPerHour) {
          throw new HttpException(
            'تجاوزت الحد المسموح من الطلبات، حاول لاحقاً',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        const last = await tx.otpCode.findFirst({
          where: { phone },
          orderBy: { createdAt: 'desc' },
        });

        if (
          last &&
          now.getTime() - last.createdAt.getTime() <
            RESEND_COOLDOWN_MS
        ) {
          throw new HttpException(
            'انتظر دقيقة قبل طلب رمز جديد',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        const placeholder = String(
          randomInt(0, 1_000_000),
        ).padStart(6, '0');

        const placeholderHash = await bcrypt.hash(
          placeholder,
          10,
        );

        await tx.otpCode.updateMany({
          where: {
            phone,
            usedAt: null,
          },
          data: {
            usedAt: now,
          },
        });

        const record = await tx.otpCode.create({
          data: {
            phone,
            codeHash: placeholderHash,
            expiresAt: new Date(
              now.getTime() + ttl * 1000,
            ),
          },
        });

        return { record, expiresAt: record.expiresAt };
      },
    );

    // طلب الرمز من Resala خارج معاملة قاعدة البيانات.
    try {
      const providerCode = await this.sms.sendOtp(phone);

      const providerCodeHash = await bcrypt.hash(
        providerCode,
        10,
      );

      // لا نعتمد الرمز إلا إذا كان السجل ما زال صالحاً وغير مستهلك.
      const updated = await this.prisma.otpCode.updateMany({
        where: {
          id: reservation.record.id,
          phone,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: {
          codeHash: providerCodeHash,
        },
      });

      if (updated.count !== 1) {
        throw new Error('OTP reservation is no longer valid');
      }
    } catch {
      // إبطال الرمز المحجوز إذا فشل الإرسال أو الحفظ.
      await this.prisma.otpCode.updateMany({
        where: {
          id: reservation.record.id,
          usedAt: null,
        },
        data: {
          usedAt: new Date(),
        },
      });

      throw new InternalServerErrorException(
        'تعذر إرسال رمز التحقق، حاول لاحقاً',
      );
    }

    return { expiresInSeconds: ttl };
  }

  async verify(
    phone: string,
    code: string,
  ): Promise<void> {
    if (!/^\d{6}$/.test(code)) {
      throw new BadRequestException(
        'الرمز يجب أن يتكون من 6 أرقام',
      );
    }

    const result = await this.prisma.$transaction(
      async (tx) => {
        await this.lockPhone(tx, phone);

        const now = new Date();

        const record = await tx.otpCode.findFirst({
          where: {
            phone,
            usedAt: null,
            expiresAt: { gt: now },
          },
          orderBy: { createdAt: 'desc' },
        });

        if (!record) {
          return {
            success: false as const,
            reason: 'invalid' as const,
          };
        }

        if (record.attempts >= MAX_VERIFY_ATTEMPTS) {
          return {
            success: false as const,
            reason: 'attempts' as const,
          };
        }

        const isCorrect = await bcrypt.compare(
          code,
          record.codeHash,
        );

        if (!isCorrect) {
          await tx.otpCode.update({
            where: { id: record.id },
            data: {
              attempts: { increment: 1 },
            },
          });

          return {
            success: false as const,
            reason: 'wrong' as const,
          };
        }

        const consumed = await tx.otpCode.updateMany({
          where: {
            id: record.id,
            usedAt: null,
            expiresAt: { gt: new Date() },
            attempts: { lt: MAX_VERIFY_ATTEMPTS },
          },
          data: {
            usedAt: new Date(),
          },
        });

        if (consumed.count !== 1) {
          return {
            success: false as const,
            reason: 'invalid' as const,
          };
        }

        return { success: true as const };
      },
    );

    if (result.success) {
      return;
    }

    if (result.reason === 'attempts') {
      throw new BadRequestException(
        'تجاوزت عدد المحاولات، اطلب رمزاً جديداً',
      );
    }

    if (result.reason === 'wrong') {
      throw new BadRequestException(
        'الرمز غير صحيح',
      );
    }

    throw new BadRequestException(
      'الرمز غير صالح أو منتهي',
    );
  }
}
