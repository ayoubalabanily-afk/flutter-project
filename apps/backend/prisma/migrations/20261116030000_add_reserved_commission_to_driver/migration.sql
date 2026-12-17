-- Add reservedCommission column to DriverProfile safely if it doesn't exist
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "reservedCommission" DECIMAL(10,2) NOT NULL DEFAULT 0.00;
