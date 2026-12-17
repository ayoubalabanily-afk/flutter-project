
DO $$
DECLARE
    duplicate_summary TEXT;
BEGIN
    SELECT string_agg(
        format(
            'Rider ID: %s (Active Rides Count: %s)',
            "riderId",
            active_count
        ),
        E'\n'
        ORDER BY "riderId"
    )
    INTO duplicate_summary
    FROM (
        SELECT
            "riderId",
            COUNT(*) AS active_count
        FROM "Ride"
        WHERE "status" IN (
            'REQUESTED',
            'ACCEPTED',
            'DRIVER_ARRIVED',
            'IN_PROGRESS'
        )
        GROUP BY "riderId"
        HAVING COUNT(*) > 1
    ) AS duplicates;

    IF duplicate_summary IS NOT NULL THEN
        RAISE EXCEPTION
            'Cannot create active ride constraint.'
            USING DETAIL =
                'Found riders with multiple active rides:'
                || E'\n'
                || duplicate_summary;
    END IF;
END $$;

CREATE UNIQUE INDEX "Ride_one_active_per_rider"
ON "Ride" ("riderId")
WHERE "status" IN (
    'REQUESTED',
    'ACCEPTED',
    'DRIVER_ARRIVED',
    'IN_PROGRESS'
);
