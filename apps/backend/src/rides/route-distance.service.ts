
import {
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface MapboxRoute {
  distance?: number;
}

interface MapboxDirectionsResponse {
  code?: string;
  routes?: MapboxRoute[];
}

const MAPBOX_DIRECTIONS_BASE_URL =
  'https://api.mapbox.com/directions/v5/mapbox/driving';

const REQUEST_TIMEOUT_MS = 8000;

@Injectable()
export class RouteDistanceService {
  constructor(
    private readonly configService: ConfigService,
  ) {}

  async calculateRouteDistanceKm(
    pickupLat: number,
    pickupLng: number,
    dropoffLat: number,
    dropoffLng: number,
  ): Promise<number> {
    this.validateCoordinates(
      pickupLat,
      pickupLng,
      dropoffLat,
      dropoffLng,
    );

    const accessToken =
      this.configService.get<string>('MAPBOX_ACCESS_TOKEN')?.trim();

    if (!accessToken) {
      throw new ServiceUnavailableException(
        'خدمة حساب مسافة الطريق غير مهيأة حالياً.',
      );
    }

    const coordinates = [
      `${pickupLng},${pickupLat}`,
      `${dropoffLng},${dropoffLat}`,
    ].join(';');

    const url = new URL(
      `${MAPBOX_DIRECTIONS_BASE_URL}/${coordinates}`,
    );

    url.searchParams.set('alternatives', 'false');
    url.searchParams.set('overview', 'false');
    url.searchParams.set('steps', 'false');
    url.searchParams.set('access_token', accessToken);

    const controller = new AbortController();

    const timeout = setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT_MS,
    );

    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new ServiceUnavailableException(
          'تعذر الحصول على مسار الطريق من خدمة الخرائط.',
        );
      }

      const result =
        (await response.json()) as MapboxDirectionsResponse;

      if (
        result.code !== 'Ok' ||
        !Array.isArray(result.routes) ||
        result.routes.length === 0
      ) {
        throw new ServiceUnavailableException(
          'لم يتم العثور على مسار صالح بين موقعي الانطلاق والوصول.',
        );
      }

      const distanceMeters = result.routes[0]?.distance;

      if (
        typeof distanceMeters !== 'number' ||
        !Number.isFinite(distanceMeters) ||
        distanceMeters <= 0
      ) {
        throw new ServiceUnavailableException(
          'أعادت خدمة الخرائط مسافة غير صالحة.',
        );
      }

      const distanceKm = distanceMeters / 1000;

      if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
        throw new ServiceUnavailableException(
          'تعذر تحديد مسافة الطريق بصورة صحيحة.',
        );
      }

      return distanceKm;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }

      throw new ServiceUnavailableException(
        'تعذر الاتصال بخدمة حساب مسافة الطريق. حاول مجدداً.',
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private validateCoordinates(
    pickupLat: number,
    pickupLng: number,
    dropoffLat: number,
    dropoffLng: number,
  ): void {
    const validLatitude = (value: number) =>
      Number.isFinite(value) && value >= -90 && value <= 90;

    const validLongitude = (value: number) =>
      Number.isFinite(value) && value >= -180 && value <= 180;

    if (
      !validLatitude(pickupLat) ||
      !validLongitude(pickupLng) ||
      !validLatitude(dropoffLat) ||
      !validLongitude(dropoffLng)
    ) {
      throw new ServiceUnavailableException(
        'إحداثيات مواقع الرحلة غير صالحة لحساب مسافة الطريق.',
      );
    }
  }
}
