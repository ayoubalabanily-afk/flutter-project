import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

import { AdminVehiclesController } from './admin-vehicles.controller';
import { AdminVehiclesService } from './admin-vehicles.service';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
  ],
  controllers: [
    AdminVehiclesController,
  ],
  providers: [
    AdminVehiclesService,
  ],
  exports: [
    AdminVehiclesService,
  ],
})
export class AdminVehiclesModule {}
