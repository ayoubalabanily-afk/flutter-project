
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma, VehicleType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const PRICING_CITY = 'طرابلس';

@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  async calculateFare(
    vehicleType: VehicleType,
    distanceKm: number,
  ) {
    if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
      throw new BadRequestException('مسافة الرحلة غير صالحة');
    }

    const pricingRule = await this.prisma.pricingRule.findUnique({
      where: {
        city_vehicleType: {
          city: PRICING_CITY,
          vehicleType,
        },
      },
    });

    if (!pricingRule || !pricingRule.isActive) {
      throw new NotFoundException(
        'لا توجد قاعدة تسعير نشطة لهذه الخدمة في طرابلس',
      );
    }

    const distance = new Prisma.Decimal(distanceKm);

    const distanceFare = distance
      .mul(pricingRule.perKm)
      .toDecimalPlaces(2);

    const estimatedFare = distanceFare.greaterThan(
      pricingRule.minimumFare,
    )
      ? distanceFare
      : pricingRule.minimumFare;

    return {
      city: PRICING_CITY,
      vehicleType,
      distanceKm: distance,
      perKm: pricingRule.perKm,
      minimumFare: pricingRule.minimumFare,
      estimatedFare,
      commissionPercent: pricingRule.commissionPercent,
      pricingRuleId: pricingRule.id,
    };
  }
}
