
-- MISHWAR
-- Permanently remove obsolete vehicle categories and their records.
-- No category conversion or record merging is performed.

BEGIN;

-- Collect obsolete vehicle IDs.
CREATE TEMP TABLE "_obsolete_vehicle_ids" ON COMMIT DROP AS
SELECT "id"
FROM "Vehicle"
WHERE "vehicleType"::text IN ('COMFORT', 'FAMILY', 'GOODS');

-- Collect obsolete application IDs.
CREATE TEMP TABLE "_obsolete_application_ids" ON COMMIT DROP AS
SELECT "applicationId"
FROM "DriverApplicationVehicle"
WHERE "vehicleType"::text IN ('COMFORT', 'FAMILY', 'GOODS');

-- Collect obsolete vehicle change request IDs.
CREATE TEMP TABLE "_obsolete_change_request_ids" ON COMMIT DROP AS
SELECT "id"
FROM "VehicleChangeRequest"
WHERE "vehicleType"::text IN ('COMFORT', 'FAMILY', 'GOODS');

-- Collect obsolete ride IDs.
CREATE TEMP TABLE "_obsolete_ride_ids" ON COMMIT DROP AS
SELECT "id"
FROM "Ride"
WHERE "vehicleType"::text IN ('COMFORT', 'FAMILY', 'GOODS');

-- Remove audit records associated with obsolete records.
DELETE FROM "AuditLog"
WHERE
  ("entityType" = 'Ride'
    AND "entityId" IN (SELECT "id" FROM "_obsolete_ride_ids"))
  OR
  ("entityType" = 'Vehicle'
    AND "entityId" IN (SELECT "id" FROM "_obsolete_vehicle_ids"))
  OR
  ("entityType" = 'VehicleChangeRequest'
    AND "entityId" IN (SELECT "id" FROM "_obsolete_change_request_ids'))
  OR
  ("entityType" = 'DriverApplicationVehicle'
    AND "entityId" IN (
      SELECT av."id"
      FROM "DriverApplicationVehicle" av
      WHERE av."applicationId" IN (
        SELECT "applicationId" FROM "_obsolete_application_ids"
      )
    ));

-- Temporarily disable only the verified history-protection triggers.
ALTER TABLE "DriverDocument"
  DISABLE TRIGGER "trg_protect_linked_driver_application_documents";

ALTER TABLE "DriverApplicationHistory"
  DISABLE TRIGGER "trg_protect_driver_application_history";

ALTER TABLE "DriverApplicationVehicle"
  DISABLE TRIGGER "DriverApplicationVehicle_immutable";

ALTER TABLE "VehicleChangeRequest"
  DISABLE TRIGGER "VehicleChangeRequest_protect_history";

-- Remove documents belonging to obsolete vehicle change requests.
DELETE FROM "DriverDocument"
WHERE "vehicleChangeRequestId" IN (
  SELECT "id" FROM "_obsolete_change_request_ids"
);

-- Remove documents belonging to obsolete applications.
DELETE FROM "DriverDocument"
WHERE "applicationId" IN (
  SELECT "applicationId" FROM "_obsolete_application_ids"
);

-- Remove obsolete application vehicle snapshots.
DELETE FROM "DriverApplicationVehicle"
WHERE "applicationId" IN (
  SELECT "applicationId" FROM "_obsolete_application_ids"
);

-- Remove obsolete application histories.
DELETE FROM "DriverApplicationHistory"
WHERE "id" IN (
  SELECT "applicationId" FROM "_obsolete_application_ids"
);

-- Remove obsolete vehicle change requests.
DELETE FROM "VehicleChangeRequest"
WHERE "id" IN (
  SELECT "id" FROM "_obsolete_change_request_ids"
);

-- Remove obsolete vehicles.
-- Remaining foreign-key references abort the migration safely.
DELETE FROM "Vehicle"
WHERE "id" IN (
  SELECT "id" FROM "_obsolete_vehicle_ids"
);

-- Restore all history-protection triggers.
ALTER TABLE "DriverDocument"
  ENABLE TRIGGER "trg_protect_linked_driver_application_documents";

ALTER TABLE "DriverApplicationHistory"
  ENABLE TRIGGER "trg_protect_driver_application_history";

ALTER TABLE "DriverApplicationVehicle"
  ENABLE TRIGGER "DriverApplicationVehicle_immutable";

ALTER TABLE "VehicleChangeRequest"
  ENABLE TRIGGER "VehicleChangeRequest_protect_history";

-- Remove records directly associated with obsolete rides.
DELETE FROM "OutboxEvent"
WHERE "aggregateType" IN ('Ride', 'ride')
  AND "aggregateId" IN (
    SELECT "id" FROM "_obsolete_ride_ids"
  );

DELETE FROM "SupportMessage"
WHERE "ticketId" IN (
  SELECT "id"
  FROM "SupportTicket"
  WHERE "rideId" IN (
    SELECT "id" FROM "_obsolete_ride_ids"
  )
);

DELETE FROM "SupportTicket"
WHERE "rideId" IN (
  SELECT "id" FROM "_obsolete_ride_ids"
);

DELETE FROM "Payment"
WHERE "rideId" IN (
  SELECT "id" FROM "_obsolete_ride_ids"
);

DELETE FROM "CommissionReservation"
WHERE "rideId" IN (
  SELECT "id" FROM "_obsolete_ride_ids"
);

DELETE FROM "CommissionLedger"
WHERE "rideId" IN (
  SELECT "id" FROM "_obsolete_ride_ids"
);

DELETE FROM "Rating"
WHERE "rideId" IN (
  SELECT "id" FROM "_obsolete_ride_ids"
);

DELETE FROM "WalletTransaction"
WHERE "rideId" IN (
  SELECT "id" FROM "_obsolete_ride_ids"
);

DELETE FROM "RiderWalletTransaction"
WHERE "rideId" IN (
  SELECT "id" FROM "_obsolete_ride_ids"
);

-- RideTrackPoint rows are removed through their cascade relation.
DELETE FROM "Ride"
WHERE "id" IN (
  SELECT "id" FROM "_obsolete_ride_ids"
);

-- Remove obsolete pricing rules.
DELETE FROM "PricingRule"
WHERE "vehicleType"::text IN ('COMFORT', 'FAMILY', 'GOODS');

-- Create the enum with exactly the five approved categories.
CREATE TYPE "VehicleType_new" AS ENUM (
  'ECONOMY',
  'LUXURY',
  'WOMEN',
  'MOTORCYCLE',
  'AUCTION'
);

-- Remove defaults before changing enum types.
ALTER TABLE "DriverApplicationVehicle"
  ALTER COLUMN "vehicleType" DROP DEFAULT;

ALTER TABLE "Vehicle"
  ALTER COLUMN "vehicleType" DROP DEFAULT;

ALTER TABLE "VehicleChangeRequest"
  ALTER COLUMN "vehicleType" DROP DEFAULT;

ALTER TABLE "Ride"
  ALTER COLUMN "vehicleType" DROP DEFAULT;

ALTER TABLE "PricingRule"
  ALTER COLUMN "vehicleType" DROP DEFAULT;

-- Convert only the remaining approved values.
ALTER TABLE "DriverApplicationVehicle"
  ALTER COLUMN "vehicleType"
  TYPE "VehicleType_new"
  USING ("vehicleType"::text::"VehicleType_new");

ALTER TABLE "Vehicle"
  ALTER COLUMN "vehicleType"
  TYPE "VehicleType_new"
  USING ("vehicleType"::text::"VehicleType_new");

ALTER TABLE "VehicleChangeRequest"
  ALTER COLUMN "vehicleType"
  TYPE "VehicleType_new"
  USING ("vehicleType"::text::"VehicleType_new");

ALTER TABLE "Ride"
  ALTER COLUMN "vehicleType"
  TYPE "VehicleType_new"
  USING ("vehicleType"::text::"VehicleType_new");

ALTER TABLE "PricingRule"
  ALTER COLUMN "vehicleType"
  TYPE "VehicleType_new"
  USING ("vehicleType"::text::"VehicleType_new");

-- Restore defaults.
ALTER TABLE "DriverApplicationVehicle"
  ALTER COLUMN "vehicleType"
  SET DEFAULT 'ECONOMY'::"VehicleType_new";

ALTER TABLE "Vehicle"
  ALTER COLUMN "vehicleType"
  SET DEFAULT 'ECONOMY'::"VehicleType_new";

ALTER TABLE "VehicleChangeRequest"
  ALTER COLUMN "vehicleType"
  SET DEFAULT 'ECONOMY'::"VehicleType_new";

ALTER TABLE "Ride"
  ALTER COLUMN "vehicleType"
  SET DEFAULT 'ECONOMY'::"VehicleType_new";

ALTER TABLE "PricingRule"
  ALTER COLUMN "vehicleType"
  SET DEFAULT 'ECONOMY'::"VehicleType_new";

-- Replace the old enum.
DROP TYPE "VehicleType";

ALTER TYPE "VehicleType_new" RENAME TO "VehicleType";

COMMIT;
