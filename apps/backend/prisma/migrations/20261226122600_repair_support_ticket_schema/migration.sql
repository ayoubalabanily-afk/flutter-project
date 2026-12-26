
-- Repair support schema safely.
-- Works whether the original support migration objects exist or are missing.

-- Create enums only when missing.
DO $$ BEGIN
  CREATE TYPE "SupportTicketStatus" AS ENUM (
    'OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "SupportTicketPriority" AS ENUM (
    'LOW', 'NORMAL', 'HIGH', 'URGENT'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "SupportTicketCategory" AS ENUM (
    'TRIPS', 'PAYMENTS', 'DRIVERS', 'ACCOUNT',
    'SAFETY', 'LOST_AND_FOUND', 'GENERAL', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "SupportRequesterType" AS ENUM ('RIDER', 'DRIVER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "SupportMessageAuthorType" AS ENUM ('USER', 'ADMIN');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Create tables only when missing.
CREATE TABLE IF NOT EXISTS "SupportTicket" (
    "id" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "requesterType" "SupportRequesterType" NOT NULL,
    "rideId" TEXT,
    "assignedAdminId" TEXT,
    "subject" TEXT NOT NULL,
    "category" "SupportTicketCategory" NOT NULL DEFAULT 'GENERAL',
    "priority" "SupportTicketPriority" NOT NULL DEFAULT 'NORMAL',
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "resolvedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SupportMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "authorType" "SupportMessageAuthorType" NOT NULL,
    "content" TEXT NOT NULL,
    "isInternalNote" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- Create indexes only when missing.
CREATE INDEX IF NOT EXISTS "SupportTicket_requesterId_createdAt_idx"
ON "SupportTicket"("requesterId", "createdAt");

CREATE INDEX IF NOT EXISTS "SupportTicket_status_priority_lastMessageAt_idx"
ON "SupportTicket"("status", "priority", "lastMessageAt");

CREATE INDEX IF NOT EXISTS "SupportTicket_assignedAdminId_status_idx"
ON "SupportTicket"("assignedAdminId", "status");

CREATE INDEX IF NOT EXISTS "SupportTicket_rideId_idx"
ON "SupportTicket"("rideId");

CREATE INDEX IF NOT EXISTS "SupportMessage_ticketId_createdAt_idx"
ON "SupportMessage"("ticketId", "createdAt");

CREATE INDEX IF NOT EXISTS "SupportMessage_senderId_createdAt_idx"
ON "SupportMessage"("senderId", "createdAt");

-- Add foreign keys only when missing.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'SupportTicket_requesterId_fkey'
      AND conrelid = '"SupportTicket"'::regclass
  ) THEN
    ALTER TABLE "SupportTicket"
    ADD CONSTRAINT "SupportTicket_requesterId_fkey"
    FOREIGN KEY ("requesterId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'SupportTicket_assignedAdminId_fkey'
      AND conrelid = '"SupportTicket"'::regclass
  ) THEN
    ALTER TABLE "SupportTicket"
    ADD CONSTRAINT "SupportTicket_assignedAdminId_fkey"
    FOREIGN KEY ("assignedAdminId") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'SupportTicket_rideId_fkey'
      AND conrelid = '"SupportTicket"'::regclass
  ) THEN
    ALTER TABLE "SupportTicket"
    ADD CONSTRAINT "SupportTicket_rideId_fkey"
    FOREIGN KEY ("rideId") REFERENCES "Ride"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'SupportMessage_ticketId_fkey'
      AND conrelid = '"SupportMessage"'::regclass
  ) THEN
    ALTER TABLE "SupportMessage"
    ADD CONSTRAINT "SupportMessage_ticketId_fkey"
    FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'SupportMessage_senderId_fkey'
      AND conrelid = '"SupportMessage"'::regclass
  ) THEN
    ALTER TABLE "SupportMessage"
    ADD CONSTRAINT "SupportMessage_senderId_fkey"
    FOREIGN KEY ("senderId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
