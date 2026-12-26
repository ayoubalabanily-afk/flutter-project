
BEGIN;

-- رصيد محفظة الراكب، يبدأ بصفر لجميع المستخدمين الحاليين والجدد.
ALTER TABLE "User"
ADD COLUMN "walletBalance" DECIMAL(12,2) NOT NULL DEFAULT 0.00;

-- أنواع حركات محفظة الراكب مستقلة عن محفظة السائق.
CREATE TYPE "RiderWalletTxType" AS ENUM (
    'TOP_UP',
    'RIDE_PAYMENT',
    'ADJUSTMENT',
    'REFUND'
);

-- سجل مالي مستقل لمحفظة كل راكب.
CREATE TABLE "RiderWalletTransaction" (
    "id" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "type" "RiderWalletTxType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "balanceAfter" DECIMAL(12,2) NOT NULL,
    "rideId" TEXT,
    "note" TEXT,
    "reference" TEXT,
    "createdBy" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiderWalletTransaction_pkey"
        PRIMARY KEY ("id"),

    CONSTRAINT "RiderWalletTransaction_amount_positive_check"
        CHECK ("amount" > 0),

    CONSTRAINT "RiderWalletTransaction_balance_non_negative_check"
        CHECK ("balanceAfter" >= 0)
);

-- منع تكرار مفتاح العملية الواحدة.
CREATE UNIQUE INDEX "RiderWalletTransaction_idempotencyKey_key"
ON "RiderWalletTransaction"("idempotencyKey")
WHERE "idempotencyKey" IS NOT NULL;

-- منع خصم قيمة الرحلة من محفظة الراكب أكثر من مرة.
CREATE UNIQUE INDEX "RiderWalletTransaction_ride_payment_unique"
ON "RiderWalletTransaction"("rideId")
WHERE "type" = 'RIDE_PAYMENT' AND "rideId" IS NOT NULL;

-- فهارس كشف الحساب والبحث.
CREATE INDEX "RiderWalletTransaction_riderId_createdAt_idx"
ON "RiderWalletTransaction"("riderId", "createdAt");

CREATE INDEX "RiderWalletTransaction_rideId_idx"
ON "RiderWalletTransaction"("rideId");

CREATE INDEX "RiderWalletTransaction_type_createdAt_idx"
ON "RiderWalletTransaction"("type", "createdAt");

CREATE INDEX "RiderWalletTransaction_createdBy_createdAt_idx"
ON "RiderWalletTransaction"("createdBy", "createdAt");

-- ربط الحركات بصاحب المحفظة.
ALTER TABLE "RiderWalletTransaction"
ADD CONSTRAINT "RiderWalletTransaction_riderId_fkey"
FOREIGN KEY ("riderId")
REFERENCES "User"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

-- ربط الحركة بالرحلة عند وجودها.
ALTER TABLE "RiderWalletTransaction"
ADD CONSTRAINT "RiderWalletTransaction_rideId_fkey"
FOREIGN KEY ("rideId")
REFERENCES "Ride"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

-- ربط العملية بالمدير الذي نفذها، إن وجدت.
ALTER TABLE "RiderWalletTransaction"
ADD CONSTRAINT "RiderWalletTransaction_createdBy_fkey"
FOREIGN KEY ("createdBy")
REFERENCES "User"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;

COMMIT;
