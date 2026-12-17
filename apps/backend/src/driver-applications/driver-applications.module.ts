
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { DriverApplicationsController } from './driver-applications.controller';
import { DriverApplicationsService } from './driver-applications.service';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [DriverApplicationsController],
  providers: [DriverApplicationsService],
})
export class DriverApplicationsModule {}
