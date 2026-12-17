
ALTER TABLE "Ride"
ADD COLUMN "appliedPricePerKm" DECIMAL(8,2),
ADD COLUMN "appliedMinimumFare" DECIMAL(8,2),
ADD COLUMN "appliedCommissionPercent" DECIMAL(5,2);
