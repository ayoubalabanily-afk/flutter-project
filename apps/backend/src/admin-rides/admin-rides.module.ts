import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AdminRidesController } from './admin-rides.controller';
import { AdminRidesService } from './admin-rides.service';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [AdminRidesController],
  providers: [AdminRidesService],
  exports: [AdminRidesService],
})
export class AdminRidesModule {}
