import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

import { AdminDashboardController } from './admin-dashboard.controller';
import { AdminDashboardService } from './admin-dashboard.service';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
  ],
  controllers: [
    AdminDashboardController,
  ],
  providers: [
    AdminDashboardService,
  ],
  exports: [
    AdminDashboardService,
  ],
})
export class AdminDashboardModule {}
