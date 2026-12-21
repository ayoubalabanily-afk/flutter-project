import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OtpService } from './otp.service';
import { TokensService } from './tokens.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly tokens: TokensService,
  ) {}

  requestOtp(phone: string) {
    return this.otp.request(phone);
  }

  async requestAdminOtp(phone: string) {
    const user = await this.prisma.user.findUnique({
      where: { phone },
      select: {
        role: true,
        status: true,
      },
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

    return this.otp.request(phone);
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

  async verifyAdminOtp(
    phone: string,
    code: string,
    deviceInfo?: string,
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

    await this.otp.verify(phone, code);

    const tokens = await this.tokens.issue(
      user,
      deviceInfo ?? 'MISHWAR Admin Web',
    );

    return {
      ...tokens,
      user: {
        id: user.id,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }

  refresh(refreshToken: string) {
    return this.tokens.refresh(refreshToken);
  }

  async logout(refreshToken: string) {
    await this.tokens.revoke(refreshToken);

    return { success: true };
  }
}
