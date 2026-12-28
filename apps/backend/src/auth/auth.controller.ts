
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt.guard';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdminPasswordLoginDto,
  RefreshTokenDto,
  RequestOtpDto,
  SetAdminPasswordDto,
  VerifyOtpDto,
} from './dto/auth.dto';

const TRUSTED_DEVICE_COOKIE = 'mishwar_admin_device';

function readCookie(
  cookieHeader: string | undefined,
  cookieName: string,
): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }

  const cookie = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));

  if (!cookie) {
    return undefined;
  }

  const value = cookie.slice(cookieName.length + 1);

  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('otp/request')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.auth.requestOtp(dto.phone);
  }

  @Post('otp/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyOtp(
      dto.phone,
      dto.code,
      dto.deviceInfo,
    );
  }

  @Post('admin/otp/request')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  requestAdminOtp(@Body() dto: RequestOtpDto) {
    return this.auth.requestAdminOtp(dto.phone);
  }

  @Post('admin/otp/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  verifyAdminOtp(
    @Body() dto: VerifyOtpDto,
    @Headers('x-admin-challenge')
    challengeToken?: string,
    @Headers('user-agent')
    userAgent?: string,
  ) {
    return this.auth.verifyAdminOtp(
      dto.phone,
      dto.code,
      dto.deviceInfo,
      challengeToken,
      userAgent,
    );
  }

  @Post('admin/password/login')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  adminPasswordLogin(
    @Body() dto: AdminPasswordLoginDto,
    @Headers('cookie')
    cookieHeader?: string,
    @Headers('user-agent')
    userAgent?: string,
  ) {
    const trustedDeviceCredential = readCookie(
      cookieHeader,
      TRUSTED_DEVICE_COOKIE,
    );

    return this.auth.adminPasswordLogin(
      dto.phone,
      dto.password,
      trustedDeviceCredential,
      dto.deviceInfo,
      userAgent,
    );
  }

  @Post('admin/password/setup')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  setAdminPassword(
    @Body() dto: SetAdminPasswordDto,
    @Headers('x-admin-challenge')
    challengeToken?: string,
    @Headers('user-agent')
    userAgent?: string,
  ) {
    return this.auth.setAdminPassword(
      challengeToken ?? '',
      dto.password,
      'MISHWAR Admin Web',
      userAgent,
    );
  }

  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  refresh(@Body() dto: RefreshTokenDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(200)
  logout(
    @Body() dto: RefreshTokenDto,
    @Headers('cookie')
    cookieHeader?: string,
  ) {
    const trustedDeviceCredential = readCookie(
      cookieHeader,
      TRUSTED_DEVICE_COOKIE,
    );

    return this.auth.logout(
      dto.refreshToken,
      trustedDeviceCredential,
    );
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@Req() req: { user: { id: string } }) {
    const user = await this.prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        phone: true,
        fullName: true,
        role: true,
        avatarUrl: true,
        language: true,
        driverProfile: {
          select: {
            status: true,
            isOnline: true,
            ratingAvg: true,
          },
        },
      },
    });

    return user;
  }
}
