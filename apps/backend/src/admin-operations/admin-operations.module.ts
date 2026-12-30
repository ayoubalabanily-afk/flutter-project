import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

import { AdminOperationsController } from './admin-operations.controller';
import { RiderPromotionAdminController } from './rider-promotion-admin.controller';

import { AdminOperationsService } from './admin-operations.service';
import { CompanyAccountService } from './company-account.service';
import { RiderWalletAdminService } from './rider-wallet-admin.service';
import { RiderWalletStatementService } from './rider-wallet-statement.service';
import { RiderPromotionAdminService } from './rider-promotion-admin.service';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
  ],
  controllers: [
    AdminOperationsController,
    RiderPromotionAdminController,
  ],
  providers: [
    AdminOperationsService,
    CompanyAccountService,
    RiderWalletAdminService,
    RiderWalletStatementService,
    RiderPromotionAdminService,
  ],
  exports: [
    AdminOperationsService,
    CompanyAccountService,
    RiderWalletAdminService,
    RiderWalletStatementService,
    RiderPromotionAdminService,
  ],
})
export class AdminOperationsModule {}
