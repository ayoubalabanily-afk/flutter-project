import {
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface ResalaPinResponse {
  pin?: string | number;
}

@Injectable()
export class SmsService {
  constructor(private readonly config: ConfigService) {}

  async sendOtp(phone: string): Promise<string> {
    const apiKey = this.config.get<string>('RESALA_API_KEY');

    if (!apiKey) {
      throw new InternalServerErrorException(
        'SMS provider is not configured',
      );
    }

    if (!/^\+2189\d{8}$/.test(phone)) {
      throw new InternalServerErrorException(
        'Invalid phone number format',
      );
    }

    const serviceName = this.config.get<string>(
      'RESALA_SERVICE_NAME',
      'MISHWAR',
    );

    const testMode =
      this.config.get<string>('RESALA_TEST_MODE', 'true') ===
      'true';

    const query = new URLSearchParams({
      service_name: serviceName,
      len: '6',
    });

    if (testMode) {
      query.set('test', '');
    }

    const url =
      `https://dev.resala.ly/api/v1/pins?${query.toString()}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          phone: phone.replace(/^\+/, ''),
        }),
        signal: controller.signal,
      });

      if (response.status !== 201) {
        throw new Error('Resala request failed');
      }

      const data =
        (await response.json()) as ResalaPinResponse;

      const pin = String(data.pin ?? '');

      if (!/^\d{6}$/.test(pin)) {
        throw new Error('Invalid Resala OTP response');
      }

      return pin;
    } catch {
      throw new InternalServerErrorException(
        'تعذر إرسال رمز التحقق، حاول لاحقاً',
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
