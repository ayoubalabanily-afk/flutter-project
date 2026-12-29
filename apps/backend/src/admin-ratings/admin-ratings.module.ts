import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

import { AdminRatingsController } from './admin-ratings.controller';
import { AdminRatingsService } from './admin-ratings.service';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
  ],
  controllers: [
    AdminRatingsController,
  ],
  providers: [
    AdminRatingsService,
  ],
  exports: [
    AdminRatingsService,
  ],
})
export class AdminRatingsModule {}
