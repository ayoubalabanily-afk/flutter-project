-- MISHWAR 2.0
-- Fix the driver credit limit constraint.
-- Credit limit must be NULL or a negative amount.

ALTER TABLE "PlatformFinancialSettings"
DROP CONSTRAINT IF EXISTS "PlatformFinancialSettings_credit_limit_check";

ALTER TABLE "PlatformFinancialSettings"
ADD CONSTRAINT "PlatformFinancialSettings_credit_limit_check"
CHECK (
    "driverCreditLimit" IS NULL
    OR "driverCreditLimit" < 0
);
