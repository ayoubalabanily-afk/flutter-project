-- فصل عروض الركاب عن حوافز السائقين.
-- الرصيد الترويجي للراكب مستقل عن رصيده النقدي.
-- تكاليف دعم الركاب لا تؤثر على رصيد حساب إدارة مشوار.

ALTER TYPE "WalletTxType" ADD VALUE 'PROMOTIONAL_SUPPORT';
ALTER TYPE "WalletTxType" ADD VALUE 'INCENTIVE_REWARD';

CREATE TYPE "RiderPromotionStatus" AS ENUM (
  'DRAFT',
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
  'CANCELLED'
);

CREATE TYPE "RiderPromotionType" AS ENUM (
  'FIRST_RIDE',
  'RIDE_MILESTONE',
  'REFERRAL',
  'PROMO_CODE',
  'SEASONAL'
);

CREATE TYPE "RiderPromotionRewardStatus" AS ENUM (
  'ACTIVE',
  'EXHAUSTED',
  'EXPIRED',
  'REVOKED'
);

CREATE TYPE "RiderPromotionWalletTxType" AS ENUM (
  'REWARD_CREDIT',
  'RIDE_DEBIT',
  'EXPIRY',
  'REVERSAL'
);

CREATE TYPE "DriverIncentiveStatus" AS ENUM (
  'DRAFT',
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
  'CANCELLED'
);

CREATE TYPE "DriverIncentiveType" AS ENUM (
  'NEW_DRIVER',
  'RIDE_MILESTONE',
  'PEAK_HOURS',
  'PERFORMANCE',
  'REFERRAL'
);

CREATE TYPE "DriverIncentiveRewardStatus" AS ENUM (
  'PENDING',
  'PAID',
  'REVOKED'
);

-- رصيد الراكب الترويجي منفصل تماماً عن المحفظة النقدية.
ALTER TABLE "User"
ADD COLUMN "promotionalWalletBalance" DECIMAL(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE "User"
ADD CONSTRAINT "User_promotionalWalletBalance_nonnegative"
CHECK ("promotionalWalletBalance" >= 0);

-- حملات الركاب.
CREATE TABLE "RiderPromotionCampaign" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "type" "RiderPromotionType" NOT NULL,
  "status" "RiderPromotionStatus" NOT NULL DEFAULT 'DRAFT',
  "rewardAmount" DECIMAL(12, 2) NOT NULL,
  "requiredRideCount" INTEGER,
  "rewardExpiryDays" INTEGER,
  "budgetAmount" DECIMAL(12, 2) NOT NULL,
  "spentAmount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "maxRewards" INTEGER,
  "perUserLimit" INTEGER NOT NULL DEFAULT 1,
  "promoCode" TEXT,
  "conditions" JSONB,
  "startsAt" TIMESTAMP(3),
  "endsAt" TIMESTAMP(3),
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "RiderPromotionCampaign_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RiderPromotionCampaign_rewardAmount_positive"
    CHECK ("rewardAmount" > 0),
  CONSTRAINT "RiderPromotionCampaign_budget_valid"
    CHECK (
      "budgetAmount" >= 0
      AND "spentAmount" >= 0
      AND "spentAmount" <= "budgetAmount"
    ),
  CONSTRAINT "RiderPromotionCampaign_requiredRideCount_valid"
    CHECK ("requiredRideCount" IS NULL OR "requiredRideCount" > 0),
  CONSTRAINT "RiderPromotionCampaign_rewardExpiryDays_valid"
    CHECK ("rewardExpiryDays" IS NULL OR "rewardExpiryDays" > 0),
  CONSTRAINT "RiderPromotionCampaign_maxRewards_valid"
    CHECK ("maxRewards" IS NULL OR "maxRewards" > 0),
  CONSTRAINT "RiderPromotionCampaign_perUserLimit_valid"
    CHECK ("perUserLimit" > 0)
);

CREATE UNIQUE INDEX "RiderPromotionCampaign_promoCode_key"
ON "RiderPromotionCampaign"("promoCode");

CREATE INDEX "RiderPromotionCampaign_status_startsAt_endsAt_idx"
ON "RiderPromotionCampaign"("status", "startsAt", "endsAt");

CREATE INDEX "RiderPromotionCampaign_type_createdAt_idx"
ON "RiderPromotionCampaign"("type", "createdAt");

-- سجل استحقاق الراكب للمكافأة.
-- idempotencyKey يمنع منح المكافأة مرتين لنفس الاستحقاق.
CREATE TABLE "RiderPromotionReward" (
  "id" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "riderId" TEXT NOT NULL,
  "amount" DECIMAL(12, 2) NOT NULL,
  "remainingAmount" DECIMAL(12, 2) NOT NULL,
  "status" "RiderPromotionRewardStatus" NOT NULL DEFAULT 'ACTIVE',
  "idempotencyKey" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "RiderPromotionReward_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RiderPromotionReward_amount_valid"
    CHECK (
      "amount" > 0
      AND "remainingAmount" >= 0
      AND "remainingAmount" <= "amount"
    ),

  CONSTRAINT "RiderPromotionReward_campaignId_fkey"
    FOREIGN KEY ("campaignId")
    REFERENCES "RiderPromotionCampaign"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "RiderPromotionReward_riderId_fkey"
    FOREIGN KEY ("riderId")
    REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RiderPromotionReward_idempotencyKey_key"
ON "RiderPromotionReward"("idempotencyKey");

CREATE INDEX "RiderPromotionReward_riderId_status_expiresAt_idx"
ON "RiderPromotionReward"("riderId", "status", "expiresAt");

CREATE INDEX "RiderPromotionReward_campaignId_createdAt_idx"
ON "RiderPromotionReward"("campaignId", "createdAt");

-- دفتر حركات الرصيد الترويجي للراكب.
CREATE TABLE "RiderPromotionWalletTransaction" (
  "id" TEXT NOT NULL,
  "riderId" TEXT NOT NULL,
  "type" "RiderPromotionWalletTxType" NOT NULL,
  "amount" DECIMAL(12, 2) NOT NULL,
  "balanceAfter" DECIMAL(12, 2) NOT NULL,
  "rideId" TEXT,
  "campaignId" TEXT,
  "rewardId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RiderPromotionWalletTransaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RiderPromotionWalletTransaction_amount_valid"
    CHECK ("amount" > 0 AND "balanceAfter" >= 0),

  CONSTRAINT "RiderPromotionWalletTransaction_riderId_fkey"
    FOREIGN KEY ("riderId")
    REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "RiderPromotionWalletTransaction_rideId_fkey"
    FOREIGN KEY ("rideId")
    REFERENCES "Ride"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "RiderPromotionWalletTransaction_campaignId_fkey"
    FOREIGN KEY ("campaignId")
    REFERENCES "RiderPromotionCampaign"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "RiderPromotionWalletTransaction_rewardId_fkey"
    FOREIGN KEY ("rewardId")
    REFERENCES "RiderPromotionReward"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RiderPromotionWalletTransaction_idempotencyKey_key"
ON "RiderPromotionWalletTransaction"("idempotencyKey");

CREATE INDEX "RiderPromotionWalletTransaction_riderId_createdAt_idx"
ON "RiderPromotionWalletTransaction"("riderId", "createdAt");

CREATE INDEX "RiderPromotionWalletTransaction_rideId_idx"
ON "RiderPromotionWalletTransaction"("rideId");

CREATE INDEX "RiderPromotionWalletTransaction_campaignId_createdAt_idx"
ON "RiderPromotionWalletTransaction"("campaignId", "createdAt");

-- تكلفة دعم الشركة الناتجة عن استخدام رصيد الراكب الترويجي.
-- هذا الدفتر مستقل عن CompanyAccount وCompanyAccountTransaction.
CREATE TABLE "RiderPromotionCost" (
  "id" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "rewardId" TEXT NOT NULL,
  "riderId" TEXT NOT NULL,
  "driverId" TEXT NOT NULL,
  "rideId" TEXT NOT NULL,
  "supportWalletTransactionId" TEXT,
  "amount" DECIMAL(12, 2) NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RiderPromotionCost_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RiderPromotionCost_amount_positive"
    CHECK ("amount" > 0),

  CONSTRAINT "RiderPromotionCost_campaignId_fkey"
    FOREIGN KEY ("campaignId")
    REFERENCES "RiderPromotionCampaign"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "RiderPromotionCost_rewardId_fkey"
    FOREIGN KEY ("rewardId")
    REFERENCES "RiderPromotionReward"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "RiderPromotionCost_riderId_fkey"
    FOREIGN KEY ("riderId")
    REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "RiderPromotionCost_driverId_fkey"
    FOREIGN KEY ("driverId")
    REFERENCES "DriverProfile"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "RiderPromotionCost_rideId_fkey"
    FOREIGN KEY ("rideId")
    REFERENCES "Ride"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "RiderPromotionCost_supportWalletTransactionId_fkey"
    FOREIGN KEY ("supportWalletTransactionId")
    REFERENCES "WalletTransaction"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RiderPromotionCost_idempotencyKey_key"
ON "RiderPromotionCost"("idempotencyKey");

CREATE UNIQUE INDEX "RiderPromotionCost_rideId_rewardId_key"
ON "RiderPromotionCost"("rideId", "rewardId");

CREATE INDEX "RiderPromotionCost_campaignId_createdAt_idx"
ON "RiderPromotionCost"("campaignId", "createdAt");

CREATE INDEX "RiderPromotionCost_driverId_createdAt_idx"
ON "RiderPromotionCost"("driverId", "createdAt");

CREATE INDEX "RiderPromotionCost_riderId_createdAt_idx"
ON "RiderPromotionCost"("riderId", "createdAt");

CREATE INDEX "RiderPromotionCost_rideId_idx"
ON "RiderPromotionCost"("rideId");

-- حملات حوافز السائقين مستقلة عن حملات الركاب.
CREATE TABLE "DriverIncentiveCampaign" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "type" "DriverIncentiveType" NOT NULL,
  "status" "DriverIncentiveStatus" NOT NULL DEFAULT 'DRAFT',
  "rewardAmount" DECIMAL(12, 2) NOT NULL,
  "requiredRideCount" INTEGER,
  "budgetAmount" DECIMAL(12, 2) NOT NULL,
  "spentAmount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "maxRewards" INTEGER,
  "conditions" JSONB,
  "startsAt" TIMESTAMP(3),
  "endsAt" TIMESTAMP(3),
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "DriverIncentiveCampaign_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DriverIncentiveCampaign_rewardAmount_positive"
    CHECK ("rewardAmount" > 0),
  CONSTRAINT "DriverIncentiveCampaign_budget_valid"
    CHECK (
      "budgetAmount" >= 0
      AND "spentAmount" >= 0
      AND "spentAmount" <= "budgetAmount"
    ),
  CONSTRAINT "DriverIncentiveCampaign_requiredRideCount_valid"
    CHECK ("requiredRideCount" IS NULL OR "requiredRideCount" > 0),
  CONSTRAINT "DriverIncentiveCampaign_maxRewards_valid"
    CHECK ("maxRewards" IS NULL OR "maxRewards" > 0)
);

CREATE INDEX "DriverIncentiveCampaign_status_startsAt_endsAt_idx"
ON "DriverIncentiveCampaign"("status", "startsAt", "endsAt");

CREATE INDEX "DriverIncentiveCampaign_type_createdAt_idx"
ON "DriverIncentiveCampaign"("type", "createdAt");

-- سجل استحقاقات السائقين.
-- الاستحقاق لا يعني الصرف؛ يتحول إلى PAID عند إضافة المكافأة للمحفظة.
CREATE TABLE "DriverIncentiveReward" (
  "id" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "driverId" TEXT NOT NULL,
  "amount" DECIMAL(12, 2) NOT NULL,
  "status" "DriverIncentiveRewardStatus" NOT NULL DEFAULT 'PENDING',
  "qualifyingRideCount" INTEGER NOT NULL DEFAULT 0,
  "idempotencyKey" TEXT NOT NULL,
  "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "DriverIncentiveReward_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DriverIncentiveReward_amount_positive"
    CHECK ("amount" > 0),
  CONSTRAINT "DriverIncentiveReward_qualifyingRideCount_valid"
    CHECK ("qualifyingRideCount" >= 0),

  CONSTRAINT "DriverIncentiveReward_campaignId_fkey"
    FOREIGN KEY ("campaignId")
    REFERENCES "DriverIncentiveCampaign"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT "DriverIncentiveReward_driverId_fkey"
    FOREIGN KEY ("driverId")
    REFERENCES "DriverProfile"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "DriverIncentiveReward_idempotencyKey_key"
ON "DriverIncentiveReward"("idempotencyKey");

CREATE INDEX "DriverIncentiveReward_driverId_status_createdAt_idx"
ON "DriverIncentiveReward"("driverId", "status", "createdAt");

CREATE INDEX "DriverIncentiveReward_campaignId_status_createdAt_idx"
ON "DriverIncentiveReward"("campaignId", "status", "createdAt");
