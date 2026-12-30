import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

import { AdminReportsController } from './admin-reports.controller';
import { AdminReportsService } from './admin-reports.service';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
  ],
  controllers: [
    AdminReportsController,
  ],
  providers: [
    AdminReportsService,
  ],
  exports: [
    AdminReportsService,
  ],
})
export class AdminReportsModule {}
