import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import {
  ThrottlerGuard,
  ThrottlerModule,
} from '@nestjs/throttler';

import { PrismaModule } from './prisma/prisma.module';
import { HealthController } from './health.controller';
import { AuthModule } from './auth/auth.module';
import { DriverApplicationsModule } from './driver-applications/driver-applications.module';
import { DriverPresenceModule } from './driver-presence/driver-presence.module';
import { RidesModule } from './rides/rides.module';
import { OutboxModule } from './outbox/outbox.module';
import { UsersModule } from './users/users.module';
import { AdminRidesModule } from './admin-rides/admin-rides.module';
import { AdminDashboardModule } from './admin-dashboard/admin-dashboard.module';
import { SupportModule } from './support/support.module';
import { AdminOperationsModule } from './admin-operations/admin-operations.module';
import { AdminVehiclesModule } from './admin-vehicles/admin-vehicles.module';
import { AdminRatingsModule } from './admin-ratings/admin-ratings.module';
import { AdminReportsModule } from './admin-reports/admin-reports.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 60,
      },
    ]),
    PrismaModule,
    AuthModule,
    DriverApplicationsModule,
    DriverPresenceModule,
    RidesModule,
    OutboxModule,
    UsersModule,
    AdminRidesModule,
    AdminDashboardModule,
    SupportModule,
    AdminOperationsModule,
    AdminVehiclesModule,
    AdminRatingsModule,
    AdminReportsModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
