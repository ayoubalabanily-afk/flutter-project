
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';

export interface AccessTokenPayload {
  sub: string;
  role: string;
  tokenType: 'access';
  iat?: number;
  exp?: number;
}

export interface AuthenticatedRequest {
  headers: {
    authorization?: string;
  };
  user?: {
    id: string;
    role: string;
  };
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly jwtSecret: string;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const secret = this.config.get<string>('JWT_ACCESS_SECRET');

    if (!secret || secret.trim().length === 0) {
      throw new Error('JWT_ACCESS_SECRET is not set');
    }

    this.jwtSecret = secret;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request =
      context.switchToHttp().getRequest<AuthenticatedRequest>();

    const authHeader = request.headers?.authorization;

    // 1. التحقق من ترويسة المصادقة.
    if (
      typeof authHeader !== 'string' ||
      !authHeader.startsWith('Bearer ') ||
      authHeader.length <= 7
    ) {
      throw new UnauthorizedException('مطلوب تسجيل الدخول');
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      throw new UnauthorizedException('رمز الدخول غير موجود');
    }

    // 2. التحقق من توقيع الرمز والخوارزمية.
    let payload: AccessTokenPayload;

    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(
        token,
        {
          secret: this.jwtSecret,
          algorithms: ['HS256'],
        },
      );
    } catch {
      throw new UnauthorizedException(
        'رمز الدخول غير صالح أو منتهي الصلاحية',
      );
    }

    // 3. التحقق من بنية الرمز ونوعه وتاريخ انتهائه.
    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      typeof payload.role !== 'string' ||
      payload.role.length === 0 ||
      payload.tokenType !== 'access' ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp)
    ) {
      throw new UnauthorizedException(
        'بنية رمز الدخول غير صالحة',
      );
    }

    // 4. التحقق من حالة المستخدم وصلاحياته الحالية.
    const user = await this.prisma.user.findUnique({
      where: {
        id: payload.sub,
      },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('المستخدم غير موجود');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('الحساب غير نشط');
    }

    if (user.role !== payload.role) {
      throw new UnauthorizedException(
        'تم تغيير صلاحيات الحساب، يرجى تسجيل الدخول مجدداً',
      );
    }

    // 5. إرفاق هوية المستخدم الموثوقة بالطلب.
    request.user = {
      id: user.id,
      role: user.role,
    };

    return true;
  }
}
