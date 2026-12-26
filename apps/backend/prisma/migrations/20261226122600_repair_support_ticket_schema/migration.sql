-- Recreate missing support ticket schema.
-- The original migration is recorded as applied,
-- but its database objects are missing.

-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM (
  'OPEN',
  'IN_PROGRESS',
  'WAITING_FOR_USER',
  'RESOLVED',
  'CLOSED'
);

-- CreateEnum
CREATE TYPE "SupportTicketPriority" AS ENUM (
  'LOW',
  'NORMAL',
  'HIGH',
  'URGENT'
);

-- CreateEnum
CREATE TYPE "SupportTicketCategory" AS ENUM (
  'TRIPS',
  'PAYMENTS',
  'DRIVERS',
  'ACCOUNT',
  'SAFETY',
  'LOST_AND_FOUND',
  'GENERAL',
  'OTHER'
);

-- CreateEnum
CREATE TYPE "SupportRequesterType" AS ENUM (
  'RIDER',
  'DRIVER'
);

-- CreateEnum
CREATE TYPE "SupportMessageAuthorType" AS ENUM (
  'USER',
  'ADMIN'
);

-- CreateTable
CREATE TABLE "SupportTicket" (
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

-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "authorType" "SupportMessageAuthorType" NOT NULL,
    "content" TEXT NOT NULL,
    "isInternalNote" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupportTicket_requesterId_createdAt_idx"
ON "SupportTicket"("requesterId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportTicket_status_priority_lastMessageAt_idx"
ON "SupportTicket"("status", "priority", "lastMessageAt");

-- CreateIndex
CREATE INDEX "SupportTicket_assignedAdminId_status_idx"
ON "SupportTicket"("assignedAdminId", "status");

-- CreateIndex
CREATE INDEX "SupportTicket_rideId_idx"
ON "SupportTicket"("rideId");

-- CreateIndex
CREATE INDEX "SupportMessage_ticketId_createdAt_idx"
ON "SupportMessage"("ticketId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportMessage_senderId_createdAt_idx"
ON "SupportMessage"("senderId", "createdAt");

-- AddForeignKey
ALTER TABLE "SupportTicket"
ADD CONSTRAINT "SupportTicket_requesterId_fkey"
FOREIGN KEY ("requesterId")
REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket"
ADD CONSTRAINT "SupportTicket_assignedAdminId_fkey"
FOREIGN KEY ("assignedAdminId")
REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket"
ADD CONSTRAINT "SupportTicket_rideId_fkey"
FOREIGN KEY ("rideId")
REFERENCES "Ride"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage"
ADD CONSTRAINT "SupportMessage_ticketId_fkey"
FOREIGN KEY ("ticketId")
REFERENCES "SupportTicket"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage"
ADD CONSTRAINT "SupportMessage_senderId_fkey"
FOREIGN KEY ("senderId")
REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
