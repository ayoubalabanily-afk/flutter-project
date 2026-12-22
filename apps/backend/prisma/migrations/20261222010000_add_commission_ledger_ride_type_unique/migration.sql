BEGIN;

-- Refuse to create the unique index if duplicate ride/type
-- ledger entries already exist; do not delete financial records.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "CommissionLedger"
        WHERE "rideId" IS NOT NULL
        GROUP BY "rideId", "type"
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Duplicate CommissionLedger entries found for the same ride and type. Resolve them before applying this migration.';
    END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS
    "CommissionLedger_rideId_type_key"
ON "CommissionLedger" ("rideId", "type");

COMMIT;
