import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AppwriteStorageService } from './appwrite-storage.service';
import { DriverApplicationsController } from './driver-applications.controller';
import { DriverApplicationsService } from './driver-applications.service';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [DriverApplicationsController],
  providers: [
    DriverApplicationsService,
    AppwriteStorageService,
  ],
})
export class DriverApplicationsModule {}
