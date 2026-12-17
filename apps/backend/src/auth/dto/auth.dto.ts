import { IsOptional, IsString, Length, Matches } from 'class-validator';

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
  @Length(6, 6, { message: 'الرمز مكون من 6 أرقام' })
  code!: string;

  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class RefreshTokenDto {
  @IsString()
  refreshToken!: string;
}
