import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

import { DriverPresenceController } from './driver-presence.controller';
import { DriverPresenceService } from './driver-presence.service';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
  ],
  controllers: [
    DriverPresenceController,
  ],
  providers: [
    DriverPresenceService,
  ],
  exports: [
    DriverPresenceService,
  ],
})
export class DriverPresenceModule {}
