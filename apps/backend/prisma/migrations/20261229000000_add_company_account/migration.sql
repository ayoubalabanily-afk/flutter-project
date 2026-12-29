BEGIN;

-- نوع حركات حساب إدارة مشوار.
CREATE TYPE "CompanyAccountTransactionType" AS ENUM (
    'COMMISSION_COLLECTION',
    'EXPENSE',
    'ADJUSTMENT_CREDIT',
    'ADJUSTMENT_DEBIT'
);

-- حساب إدارة مشوار.
CREATE TABLE "CompanyAccount" (
    "id" TEXT NOT NULL DEFAULT 'mishwar',
    "name" TEXT NOT NULL DEFAULT 'حساب إدارة مشوار',
    "currency" TEXT NOT NULL DEFAULT 'LYD',
    "currentBalance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyAccount_pkey"
        PRIMARY KEY ("id")
);

-- سجل حركات حساب الإدارة.
CREATE TABLE "CompanyAccountTransaction" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "type" "CompanyAccountTransactionType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "balanceAfter" DECIMAL(12,2) NOT NULL,
    "sourceCommissionLedgerId" TEXT,
    "idempotencyKey" TEXT,
    "reference" TEXT,
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyAccountTransaction_pkey"
        PRIMARY KEY ("id"),

    CONSTRAINT "CompanyAccountTransaction_amount_positive_check"
        CHECK ("amount" > 0)
);

-- منع تسجيل تحصيل العمولة نفسها أكثر من مرة.
CREATE UNIQUE INDEX
    "CompanyAccountTransaction_sourceCommissionLedgerId_key"
ON "CompanyAccountTransaction" ("sourceCommissionLedgerId");

-- منع تكرار العملية الإدارية.
CREATE UNIQUE INDEX
    "CompanyAccountTransaction_idempotencyKey_key"
ON "CompanyAccountTransaction" ("idempotencyKey");

-- فهارس الاستعلامات والتقارير.
CREATE INDEX
    "CompanyAccountTransaction_accountId_createdAt_idx"
ON "CompanyAccountTransaction" ("accountId", "createdAt");

CREATE INDEX
    "CompanyAccountTransaction_type_createdAt_idx"
ON "CompanyAccountTransaction" ("type", "createdAt");

CREATE INDEX
    "CompanyAccountTransaction_createdBy_createdAt_idx"
ON "CompanyAccountTransaction" ("createdBy", "createdAt");

-- ربط الحركات بحساب الإدارة.
ALTER TABLE "CompanyAccountTransaction"
ADD CONSTRAINT "CompanyAccountTransaction_accountId_fkey"
FOREIGN KEY ("accountId")
REFERENCES "CompanyAccount"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

-- ربط تحصيل العمولة بقيد العمولة الأصلي.
ALTER TABLE "CompanyAccountTransaction"
ADD CONSTRAINT "CompanyAccountTransaction_sourceCommissionLedgerId_fkey"
FOREIGN KEY ("sourceCommissionLedgerId")
REFERENCES "CommissionLedger"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

COMMIT;
