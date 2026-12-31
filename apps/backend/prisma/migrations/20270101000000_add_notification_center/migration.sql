-- Notification center: campaigns and per-user inbox/delivery records.

CREATE TYPE "NotificationAudience" AS ENUM (
  'ALL',
  'RIDERS',
  'DRIVERS',
  'USER'
);

CREATE TYPE "NotificationCategory" AS ENUM (
  'MARKETING',
  'IMPORTANT',
  'ACCOUNT',
  'TRIP',
  'MAINTENANCE'
);

CREATE TYPE "NotificationCampaignStatus" AS ENUM (
  'DRAFT',
  'SCHEDULED',
  'PROCESSING',
  'COMPLETED',
  'PARTIALLY_FAILED',
  'FAILED',
  'CANCELLED'
);

CREATE TYPE "NotificationDeliveryStatus" AS ENUM (
  'PENDING',
  'SENT',
  'FAILED'
);

CREATE TABLE "NotificationCampaign" (
  "id" TEXT NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "body" VARCHAR(2000) NOT NULL,
  "category" "NotificationCategory" NOT NULL,
  "audience" "NotificationAudience" NOT NULL,
  "targetUserId" TEXT,
  "scheduledAt" TIMESTAMP(3),
  "status" "NotificationCampaignStatus" NOT NULL DEFAULT 'DRAFT',
  "totalRecipients" INTEGER NOT NULL DEFAULT 0,
  "sentCount" INTEGER NOT NULL DEFAULT 0,
  "failedCount" INTEGER NOT NULL DEFAULT 0,
  "createdBy" TEXT,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "NotificationCampaign_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NotificationCampaign_title_length_check"
    CHECK (char_length("title") BETWEEN 1 AND 120),
  CONSTRAINT "NotificationCampaign_body_length_check"
    CHECK (char_length("body") BETWEEN 1 AND 2000),
  CONSTRAINT "NotificationCampaign_counts_check"
    CHECK (
      "totalRecipients" >= 0
      AND "sentCount" >= 0
      AND "failedCount" >= 0
      AND "sentCount" + "failedCount" <= "totalRecipients"
    ),
  CONSTRAINT "NotificationCampaign_target_check"
    CHECK (
      ("audience" = 'USER' AND "targetUserId" IS NOT NULL)
      OR
      ("audience" <> 'USER' AND "targetUserId" IS NULL)
    )
);

CREATE TABLE "Notification" (
  "id" TEXT NOT NULL,
  "campaignId" TEXT,
  "userId" TEXT NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "body" VARCHAR(2000) NOT NULL,
  "category" "NotificationCategory" NOT NULL,
  "deliveryStatus" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "providerMessageId" TEXT,
  "lastError" VARCHAR(2000),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "sentAt" TIMESTAMP(3),
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Notification_attempts_check"
    CHECK ("attempts" >= 0),
  CONSTRAINT "Notification_title_length_check"
    CHECK (char_length("title") BETWEEN 1 AND 120),
  CONSTRAINT "Notification_body_length_check"
    CHECK (char_length("body") BETWEEN 1 AND 2000)
);

CREATE UNIQUE INDEX "Notification_campaignId_userId_key"
  ON "Notification"("campaignId", "userId");

CREATE INDEX "Notification_userId_readAt_createdAt_idx"
  ON "Notification"("userId", "readAt", "createdAt");

CREATE INDEX "Notification_deliveryStatus_createdAt_idx"
  ON "Notification"("deliveryStatus", "createdAt");

CREATE INDEX "Notification_campaignId_deliveryStatus_idx"
  ON "Notification"("campaignId", "deliveryStatus");

CREATE INDEX "NotificationCampaign_status_scheduledAt_idx"
  ON "NotificationCampaign"("status", "scheduledAt");

CREATE INDEX "NotificationCampaign_createdAt_idx"
  ON "NotificationCampaign"("createdAt");

CREATE INDEX "NotificationCampaign_targetUserId_idx"
  ON "NotificationCampaign"("targetUserId");

ALTER TABLE "NotificationCampaign"
  ADD CONSTRAINT "NotificationCampaign_targetUserId_fkey"
  FOREIGN KEY ("targetUserId")
  REFERENCES "User"("id")
  ON DELETE SET NULL
  ON UPDATE CASCADE;

ALTER TABLE "NotificationCampaign"
  ADD CONSTRAINT "NotificationCampaign_createdBy_fkey"
  FOREIGN KEY ("createdBy")
  REFERENCES "User"("id")
  ON DELETE SET NULL
  ON UPDATE CASCADE;

ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_campaignId_fkey"
  FOREIGN KEY ("campaignId")
  REFERENCES "NotificationCampaign"("id")
  ON DELETE SET NULL
  ON UPDATE CASCADE;

ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_userId_fkey"
  FOREIGN KEY ("userId")
  REFERENCES "User"("id")
  ON DELETE CASCADE
  ON UPDATE CASCADE;
