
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

    const result = await this.prisma.$transaction(
      async (tx) => {
        await this.lockPhone(tx, phone);

        const now = new Date();

        // حد الطلبات خلال الساعة الأخيرة.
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

        // مهلة إعادة الإرسال.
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

        // إنشاء رمز آمن من 6 أرقام.
        const code = String(
          randomInt(0, 1_000_000),
        ).padStart(6, '0');

        const codeHash = await bcrypt.hash(code, 10);

        // إبطال الرموز السابقة غير المستخدمة.
        await tx.otpCode.updateMany({
          where: {
            phone,
            usedAt: null,
          },
          data: {
            usedAt: now,
          },
        });

        // إنشاء الرمز الجديد.
        const record = await tx.otpCode.create({
          data: {
            phone,
            codeHash,
            expiresAt: new Date(
              now.getTime() + ttl * 1000,
            ),
          },
        });

        return { record, code };
      },
    );

    // إرسال SMS خارج معاملة قاعدة البيانات.
    try {
      await this.sms.sendOtp(phone, result.code);
    } catch {
      // إبطال الرمز إذا فشل الإرسال.
      await this.prisma.otpCode.updateMany({
        where: {
          id: result.record.id,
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
        // منع تنفيذ عمليات التحقق المتزامنة للهاتف نفسه.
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
          // تُحفظ الزيادة لأننا نعيد النتيجة
          // بدلاً من رمي الخطأ داخل المعاملة.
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

        // استهلاك الرمز مرة واحدة فقط.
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

    // معالجة الأخطاء بعد انتهاء المعاملة.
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
