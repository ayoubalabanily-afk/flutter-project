
-- MISHWAR: Driver application vehicle snapshots and vehicle change workflow.
-- This migration is additive and preserves existing driver and vehicle records.

CREATE TYPE "VehicleChangeRequestStatus" AS ENUM (
  'PENDING',
  'APPROVED',
  'REJECTED'
);

-- Preserve all existing vehicles and mark them as currently active.
ALTER TABLE "Vehicle"
ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

-- A driver may now have multiple historical vehicles.
DROP INDEX IF EXISTS "Vehicle_driverId_key";

CREATE INDEX "Vehicle_driverId_createdAt_idx"
ON "Vehicle" ("driverId", "createdAt");

CREATE INDEX "Vehicle_driverId_isActive_idx"
ON "Vehicle" ("driverId", "isActive");

-- Enforce at database level: one active vehicle per driver.
CREATE UNIQUE INDEX "Vehicle_one_active_per_driver"
ON "Vehicle" ("driverId")
WHERE "isActive" = true;

-- Immutable vehicle snapshot submitted with each driver application.
CREATE TABLE "DriverApplicationVehicle" (
  "id" TEXT NOT NULL,
  "applicationId" TEXT NOT NULL,
  "make" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "year" INTEGER NOT NULL,
  "color" TEXT NOT NULL,
  "plateNumber" TEXT NOT NULL,
  "vehicleType" "VehicleType" NOT NULL DEFAULT 'ECONOMY',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DriverApplicationVehicle_pkey"
    PRIMARY KEY ("id"),

  CONSTRAINT "DriverApplicationVehicle_applicationId_key"
    UNIQUE ("applicationId"),

  CONSTRAINT "DriverApplicationVehicle_applicationId_fkey"
    FOREIGN KEY ("applicationId")
    REFERENCES "DriverApplicationHistory"("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE
);

-- Independent vehicle change requests.
CREATE TABLE "VehicleChangeRequest" (
  "id" TEXT NOT NULL,
  "driverId" TEXT NOT NULL,
  "status" "VehicleChangeRequestStatus" NOT NULL DEFAULT 'PENDING',

  "make" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "year" INTEGER NOT NULL,
  "color" TEXT NOT NULL,
  "plateNumber" TEXT NOT NULL,
  "vehicleType" "VehicleType" NOT NULL DEFAULT 'ECONOMY',

  "rejectionReason" TEXT,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  "reviewedBy" TEXT,

  "approvedVehicleId" TEXT,

  CONSTRAINT "VehicleChangeRequest_pkey"
    PRIMARY KEY ("id"),

  CONSTRAINT "VehicleChangeRequest_approvedVehicleId_key"
    UNIQUE ("approvedVehicleId"),

  CONSTRAINT "VehicleChangeRequest_driverId_fkey"
    FOREIGN KEY ("driverId")
    REFERENCES "DriverProfile"("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE,

  CONSTRAINT "VehicleChangeRequest_reviewedBy_fkey"
    FOREIGN KEY ("reviewedBy")
    REFERENCES "User"("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE,

  CONSTRAINT "VehicleChangeRequest_approvedVehicleId_fkey"
    FOREIGN KEY ("approvedVehicleId")
    REFERENCES "Vehicle"("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE
);

CREATE INDEX "VehicleChangeRequest_driverId_submittedAt_idx"
ON "VehicleChangeRequest" ("driverId", "submittedAt");

CREATE INDEX "VehicleChangeRequest_driverId_status_idx"
ON "VehicleChangeRequest" ("driverId", "status");

CREATE INDEX "VehicleChangeRequest_status_submittedAt_idx"
ON "VehicleChangeRequest" ("status", "submittedAt");

CREATE INDEX "VehicleChangeRequest_reviewedBy_idx"
ON "VehicleChangeRequest" ("reviewedBy");

-- Link documents to a vehicle change request without removing
-- their existing application relationship.
ALTER TABLE "DriverDocument"
ADD COLUMN "vehicleChangeRequestId" TEXT;

ALTER TABLE "DriverDocument"
ADD CONSTRAINT "DriverDocument_vehicleChangeRequestId_fkey"
FOREIGN KEY ("vehicleChangeRequestId")
REFERENCES "VehicleChangeRequest"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

CREATE INDEX "DriverDocument_vehicleChangeRequestId_idx"
ON "DriverDocument" ("vehicleChangeRequestId");

-- A document must belong to only one workflow record.
ALTER TABLE "DriverDocument"
ADD CONSTRAINT "DriverDocument_one_workflow_owner_check"
CHECK (
  NOT (
    "applicationId" IS NOT NULL
    AND "vehicleChangeRequestId" IS NOT NULL
  )
);

-- Prevent deletion or modification of submitted vehicle snapshots.
CREATE OR REPLACE FUNCTION prevent_application_vehicle_snapshot_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION
    'Submitted driver application vehicle snapshots are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "DriverApplicationVehicle_immutable"
BEFORE UPDATE OR DELETE ON "DriverApplicationVehicle"
FOR EACH ROW
EXECUTE FUNCTION prevent_application_vehicle_snapshot_mutation();

-- Vehicle change requests cannot be deleted.
-- A pending request can receive one final decision only.
CREATE OR REPLACE FUNCTION protect_vehicle_change_request_history()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Vehicle change request history cannot be deleted';
  END IF;

  IF OLD."status" <> 'PENDING' THEN
    RAISE EXCEPTION 'Finalized vehicle change requests are immutable';
  END IF;

  IF NEW."driverId" IS DISTINCT FROM OLD."driverId"
     OR NEW."submittedAt" IS DISTINCT FROM OLD."submittedAt" THEN
    RAISE EXCEPTION 'Vehicle change request identity is immutable';
  END IF;

  IF NEW."status" NOT IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION 'Pending request must receive a final decision';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "VehicleChangeRequest_protect_history"
BEFORE UPDATE OR DELETE ON "VehicleChangeRequest"
FOR EACH ROW
EXECUTE FUNCTION protect_vehicle_change_request_history();
