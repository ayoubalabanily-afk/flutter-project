BEGIN;

-- 1. Create enums safely.
DO $$
BEGIN
    CREATE TYPE "CommissionReservationStatus" AS ENUM (
        'RESERVED',
        'RELEASED',
        'SETTLED'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
    CREATE TYPE "CommissionLedgerType" AS ENUM (
        'RESERVATION_CREATED',
        'RESERVATION_RELEASED',
        'COMMISSION_CHARGED',
        'OUTSTANDING_CREATED',
        'OUTSTANDING_SETTLED'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END
$$;

-- 2. Align driver commission precision.
ALTER TABLE "DriverProfile"
    ADD COLUMN IF NOT EXISTS "outstandingCommission"
    DECIMAL(12,2) NOT NULL DEFAULT 0.00;

ALTER TABLE "DriverProfile"
    ADD COLUMN IF NOT EXISTS "reservedCommission"
    DECIMAL(12,2) NOT NULL DEFAULT 0.00;

ALTER TABLE "DriverProfile"
    ALTER COLUMN "outstandingCommission" TYPE DECIMAL(12,2);

ALTER TABLE "DriverProfile"
    ALTER COLUMN "reservedCommission" TYPE DECIMAL(12,2);

-- 3. CommissionReservation.
CREATE TABLE IF NOT EXISTS "CommissionReservation" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" "CommissionReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "reservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionReservation_pkey"
        PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS
    "CommissionReservation_rideId_key"
ON "CommissionReservation" ("rideId");

CREATE INDEX IF NOT EXISTS
    "CommissionReservation_driverId_status_createdAt_idx"
ON "CommissionReservation" ("driverId", "status", "createdAt");

-- 4. CommissionReservation integrity constraints.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'CommissionReservation_amount_positive_check'
    ) THEN
        ALTER TABLE "CommissionReservation"
        ADD CONSTRAINT "CommissionReservation_amount_positive_check"
        CHECK ("amount" > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'CommissionReservation_status_dates_check'
    ) THEN
        ALTER TABLE "CommissionReservation"
        ADD CONSTRAINT "CommissionReservation_status_dates_check"
        CHECK (
            (
                "status" = 'RESERVED'
                AND "releasedAt" IS NULL
                AND "settledAt" IS NULL
            )
            OR
            (
                "status" = 'RELEASED'
                AND "releasedAt" IS NOT NULL
                AND "settledAt" IS NULL
                AND "releasedAt" >= "reservedAt"
            )
            OR
            (
                "status" = 'SETTLED'
                AND "settledAt" IS NOT NULL
                AND "releasedAt" IS NULL
                AND "settledAt" >= "reservedAt"
            )
        );
    END IF;
END
$$;

-- 5. CommissionReservation foreign keys.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'CommissionReservation_rideId_fkey'
    ) THEN
        ALTER TABLE "CommissionReservation"
        ADD CONSTRAINT "CommissionReservation_rideId_fkey"
        FOREIGN KEY ("rideId")
        REFERENCES "Ride"("id")
        ON DELETE RESTRICT
        ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'CommissionReservation_driverId_fkey'
    ) THEN
        ALTER TABLE "CommissionReservation"
        ADD CONSTRAINT "CommissionReservation_driverId_fkey"
        FOREIGN KEY ("driverId")
        REFERENCES "DriverProfile"("id")
        ON DELETE RESTRICT
        ON UPDATE CASCADE;
    END IF;
END
$$;

-- 6. CommissionLedger.
CREATE TABLE IF NOT EXISTS "CommissionLedger" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "rideId" TEXT,
    "type" "CommissionLedgerType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "outstandingAfter" DECIMAL(12,2),
    "reservedAfter" DECIMAL(12,2),
    "walletBalanceAfter" DECIMAL(12,2),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommissionLedger_pkey"
        PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS
    "CommissionLedger_driverId_createdAt_idx"
ON "CommissionLedger" ("driverId", "createdAt");

CREATE INDEX IF NOT EXISTS
    "CommissionLedger_rideId_createdAt_idx"
ON "CommissionLedger" ("rideId", "createdAt");

CREATE INDEX IF NOT EXISTS
    "CommissionLedger_driverId_type_createdAt_idx"
ON "CommissionLedger" ("driverId", "type", "createdAt");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'CommissionLedger_amount_positive_check'
    ) THEN
        ALTER TABLE "CommissionLedger"
        ADD CONSTRAINT "CommissionLedger_amount_positive_check"
        CHECK ("amount" > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'CommissionLedger_driverId_fkey'
    ) THEN
        ALTER TABLE "CommissionLedger"
        ADD CONSTRAINT "CommissionLedger_driverId_fkey"
        FOREIGN KEY ("driverId")
        REFERENCES "DriverProfile"("id")
        ON DELETE RESTRICT
        ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'CommissionLedger_rideId_fkey'
    ) THEN
        ALTER TABLE "CommissionLedger"
        ADD CONSTRAINT "CommissionLedger_rideId_fkey"
        FOREIGN KEY ("rideId")
        REFERENCES "Ride"("id")
        ON DELETE RESTRICT
        ON UPDATE CASCADE;
    END IF;
END
$$;

-- 7. IdempotencyRecord.
CREATE TABLE IF NOT EXISTS "IdempotencyRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "responseStatus" INTEGER,
    "responseBody" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdempotencyRecord_pkey"
        PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS
    "IdempotencyRecord_userId_scope_idempotencyKey_key"
ON "IdempotencyRecord" ("userId", "scope", "idempotencyKey");

CREATE INDEX IF NOT EXISTS
    "IdempotencyRecord_expiresAt_idx"
ON "IdempotencyRecord" ("expiresAt");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'IdempotencyRecord_userId_fkey'
    ) THEN
        ALTER TABLE "IdempotencyRecord"
        ADD CONSTRAINT "IdempotencyRecord_userId_fkey"
        FOREIGN KEY ("userId")
        REFERENCES "User"("id")
        ON DELETE CASCADE
        ON UPDATE CASCADE;
    END IF;
END
$$;

-- 8. Align Vehicle deletion behavior with Prisma.
ALTER TABLE "Vehicle"
DROP CONSTRAINT IF EXISTS "Vehicle_driverId_fkey";

ALTER TABLE "Vehicle"
ADD CONSTRAINT "Vehicle_driverId_fkey"
FOREIGN KEY ("driverId")
REFERENCES "DriverProfile"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

COMMIT;
