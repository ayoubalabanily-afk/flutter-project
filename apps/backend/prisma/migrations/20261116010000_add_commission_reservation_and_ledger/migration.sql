-- Safe creation of OutboxEventStatus ENUM if it does not exist
DO $$ BEGIN
    CREATE TYPE "OutboxEventStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Add outstandingCommission column to DriverProfile safely if it doesn't exist
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "outstandingCommission" DECIMAL(10,2) NOT NULL DEFAULT 0.00;
