import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RidesController } from './rides.controller';
import { PricingService } from './pricing.service';
import { RouteDistanceService } from './route-distance.service';
import { RidesService } from './rides.service';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [RidesController],
  providers: [
    PricingService,
    RouteDistanceService,
    RidesService,
  ],
  exports: [PricingService, RidesService],
})
export class RidesModule {}
