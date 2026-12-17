import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly config: ConfigService) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    const provider = this.config.get<string>('SMS_PROVIDER', 'console');

    if (provider === 'console') {
      // للتطوير فقط: يطبع الرمز في السجل بدل إرساله
      this.logger.warn(`[DEV] OTP for ${phone}: ${code}`);
      return;
    }

    // لاحقاً: ربط مزود حقيقي (Twilio أو مزود محلي يدعم +218)
    throw new Error(`SMS provider "${provider}" is not implemented yet`);
  }
}
