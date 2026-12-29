import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

import { AdminOperationsController } from './admin-operations.controller';
import { AdminOperationsService } from './admin-operations.service';
import { CompanyAccountService } from './company-account.service';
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
    CompanyAccountService,
    RiderWalletAdminService,
    RiderWalletStatementService,
  ],
  exports: [
    AdminOperationsService,
    CompanyAccountService,
    RiderWalletAdminService,
    RiderWalletStatementService,
  ],
})
export class AdminOperationsModule {}
