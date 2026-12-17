-- CreateEnum
CREATE TYPE "DriverApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentType" ADD VALUE 'VEHICLE_PHOTO_EXTERIOR';
ALTER TYPE "DocumentType" ADD VALUE 'VEHICLE_PHOTO_INTERIOR';
ALTER TYPE "DocumentType" ADD VALUE 'OWNERSHIP_CONTRACT';

-- AlterTable
ALTER TABLE "DriverDocument" ADD COLUMN     "applicationId" TEXT;

-- CreateTable
CREATE TABLE "DriverApplicationHistory" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "status" "DriverApplicationStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,

    CONSTRAINT "DriverApplicationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DriverApplicationHistory_driverId_submittedAt_idx" ON "DriverApplicationHistory"("driverId", "submittedAt");

-- CreateIndex
CREATE INDEX "DriverApplicationHistory_status_submittedAt_idx" ON "DriverApplicationHistory"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "DriverApplicationHistory_reviewedBy_idx" ON "DriverApplicationHistory"("reviewedBy");

-- CreateIndex
CREATE INDEX "DriverDocument_applicationId_idx" ON "DriverDocument"("applicationId");

-- AddForeignKey
ALTER TABLE "DriverApplicationHistory" ADD CONSTRAINT "DriverApplicationHistory_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverApplicationHistory" ADD CONSTRAINT "DriverApplicationHistory_reviewedBy_fkey" FOREIGN KEY ("reviewedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverDocument" ADD CONSTRAINT "DriverDocument_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "DriverApplicationHistory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

