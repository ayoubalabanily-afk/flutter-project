import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

import { AdminOperationsController } from './admin-operations.controller';
import { AdminOperationsService } from './admin-operations.service';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
  ],
  controllers: [
    AdminOperationsController,
  ],
  providers: [
    AdminOperationsService,
  ],
  exports: [
    AdminOperationsService,
  ],
})
export class AdminOperationsModule {}
