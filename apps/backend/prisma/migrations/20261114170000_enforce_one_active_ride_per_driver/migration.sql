
DO $$
DECLARE
    duplicate_summary TEXT;
BEGIN
    SELECT string_agg(
        format(
            'Driver ID: %s (Active Rides Count: %s)',
            "driverId",
            active_count
        ),
        E'\n'
        ORDER BY "driverId"
    )
    INTO duplicate_summary
    FROM (
        SELECT
            "driverId",
            COUNT(*) AS active_count
        FROM "Ride"
        WHERE
            "driverId" IS NOT NULL
            AND "status" IN (
                'REQUESTED',
                'ACCEPTED',
                'DRIVER_ARRIVED',
                'IN_PROGRESS'
            )
        GROUP BY "driverId"
        HAVING COUNT(*) > 1
    ) AS duplicates;

    IF duplicate_summary IS NOT NULL THEN
        RAISE EXCEPTION
            'Cannot create active ride constraint for drivers.'
            USING DETAIL =
                'Found drivers with multiple active rides:'
                || E'\n'
                || duplicate_summary;
    END IF;
END $$;

CREATE UNIQUE INDEX "Ride_one_active_ride_per_driver"
ON "Ride" ("driverId")
WHERE
    "driverId" IS NOT NULL
    AND "status" IN (
        'REQUESTED',
        'ACCEPTED',
        'DRIVER_ARRIVED',
        'IN_PROGRESS'
    );
