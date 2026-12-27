import {
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';

// رقم ليبي بصيغة دولية: +2189XXXXXXXX
const LIBYA_PHONE = /^\+2189\d{8}$/;

export class RequestOtpDto {
  @Matches(LIBYA_PHONE, {
    message: 'رقم الهاتف يجب أن يكون بصيغة +2189XXXXXXXX',
  })
  phone!: string;
}

export class VerifyOtpDto {
  @Matches(LIBYA_PHONE, {
    message: 'رقم الهاتف يجب أن يكون بصيغة +2189XXXXXXXX',
  })
  phone!: string;

  @IsString()
  @Length(6, 6, {
    message: 'الرمز مكون من 6 أرقام',
  })
  code!: string;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  deviceInfo?: string;
}

/**
 * تسجيل دخول المدير بكلمة المرور.
 * التحقق من الجهاز الموثوق يتم عبر Cookie في طبقة الخادم.
 */
export class AdminPasswordLoginDto {
  @Matches(LIBYA_PHONE, {
    message: 'رقم الهاتف يجب أن يكون بصيغة +2189XXXXXXXX',
  })
  phone!: string;

  @IsString()
  @Length(12, 128, {
    message: 'كلمة المرور يجب أن تكون بين 12 و128 حرفاً',
  })
  password!: string;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  deviceInfo?: string;
}

/**
 * إنشاء كلمة مرور المدير بعد التحقق الأولي عبر OTP.
 */
export class SetAdminPasswordDto {
  @IsString()
  @Length(12, 128, {
    message: 'كلمة المرور يجب أن تكون بين 12 و128 حرفاً',
  })
  password!: string;
}

export class RefreshTokenDto {
  @IsString()
  @Length(1, 4096)
  refreshToken!: string;
}
