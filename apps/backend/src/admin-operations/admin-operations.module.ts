import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

import { AdminOperationsController } from './admin-operations.controller';
import { AdminOperationsService } from './admin-operations.service';
import { RiderWalletAdminService } from './rider-wallet-admin.service';
import { RiderWalletStatementService } from './rider-wallet-statement.service';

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
    RiderWalletAdminService,
    RiderWalletStatementService,
  ],
  exports: [
    AdminOperationsService,
    RiderWalletAdminService,
    RiderWalletStatementService,
  ],
})
export class AdminOperationsModule {}
