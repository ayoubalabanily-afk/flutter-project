import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';

import { AdminOperationsController } from './admin-operations.controller';
import { RiderPromotionAdminController } from './rider-promotion-admin.controller';
import { DriverIncentiveAdminController } from './driver-incentive-admin.controller';
import { NotificationAdminController } from './notification-admin.controller';

import { AdminOperationsService } from './admin-operations.service';
import { CompanyAccountService } from './company-account.service';
import { RiderWalletAdminService } from './rider-wallet-admin.service';
import { RiderWalletStatementService } from './rider-wallet-statement.service';
import { RiderPromotionAdminService } from './rider-promotion-admin.service';
import { DriverIncentiveAdminService } from './driver-incentive-admin.service';
import { NotificationAdminService } from './notification-admin.service';
import { NotificationCampaignProcessorService } from './notification-campaign-processor.service';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
  ],
  controllers: [
    AdminOperationsController,
    RiderPromotionAdminController,
    DriverIncentiveAdminController,
    NotificationAdminController,
  ],
  providers: [
    AdminOperationsService,
    CompanyAccountService,
    RiderWalletAdminService,
    RiderWalletStatementService,
    RiderPromotionAdminService,
    DriverIncentiveAdminService,
    NotificationAdminService,
    NotificationCampaignProcessorService,
  ],
  exports: [
    AdminOperationsService,
    CompanyAccountService,
    RiderWalletAdminService,
    RiderWalletStatementService,
    RiderPromotionAdminService,
    DriverIncentiveAdminService,
    NotificationAdminService,
  ],
})
export class AdminOperationsModule {}
