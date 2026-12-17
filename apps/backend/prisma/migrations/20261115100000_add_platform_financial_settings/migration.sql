
-- MISHWAR: إعداد الحد الائتماني العام للمنصة
-- لا نضع قيمة افتراضية؛ يجب أن تضبط الإدارة الحد صراحةً.

CREATE TABLE "PlatformFinancialSettings" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "driverCreditLimit" DECIMAL(12,2),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformFinancialSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PlatformFinancialSettings_singleton_check"
        CHECK ("id" = 'global'),
    CONSTRAINT "PlatformFinancialSettings_credit_limit_check"
        CHECK (
            "driverCreditLimit" IS NULL
            OR "driverCreditLimit" < 0
        )
);

-- منع تكرار قيد العمولة للرحلة نفسها.
-- القيد لا يؤثر على معاملات المحفظة غير المرتبطة برحلة.
CREATE UNIQUE INDEX "WalletTransaction_rideId_type_key"
ON "WalletTransaction" ("rideId", "type");
