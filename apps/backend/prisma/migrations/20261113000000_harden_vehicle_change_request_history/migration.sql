
-- MISHWAR: Harden vehicle change request history immutability.
-- Preserve existing records and allow only one final decision.

CREATE OR REPLACE FUNCTION protect_vehicle_change_request_history()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION
      'Vehicle change request history cannot be deleted';
  END IF;

  IF OLD."status" <> 'PENDING' THEN
    RAISE EXCEPTION
      'Finalized vehicle change requests are immutable';
  END IF;

  -- Submitted vehicle details must never change.
  IF NEW."driverId" IS DISTINCT FROM OLD."driverId"
     OR NEW."submittedAt" IS DISTINCT FROM OLD."submittedAt"
     OR NEW."make" IS DISTINCT FROM OLD."make"
     OR NEW."model" IS DISTINCT FROM OLD."model"
     OR NEW."year" IS DISTINCT FROM OLD."year"
     OR NEW."color" IS DISTINCT FROM OLD."color"
     OR NEW."plateNumber" IS DISTINCT FROM OLD."plateNumber"
     OR NEW."vehicleType" IS DISTINCT FROM OLD."vehicleType" THEN
    RAISE EXCEPTION
      'Submitted vehicle change request data is immutable';
  END IF;

  -- Only a final decision is allowed.
  IF NEW."status" NOT IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION
      'Pending request must receive a final decision';
  END IF;

  -- Every decision must identify its reviewer and review time.
  IF NEW."reviewedBy" IS NULL OR NEW."reviewedAt" IS NULL THEN
    RAISE EXCEPTION
      'Final vehicle change decision requires reviewer and review time';
  END IF;

  -- Approval must reference the newly created active vehicle.
  IF NEW."status" = 'APPROVED' THEN
    IF NEW."approvedVehicleId" IS NULL THEN
      RAISE EXCEPTION
        'Approved vehicle change request requires an approved vehicle';
    END IF;

    IF NEW."rejectionReason" IS NOT NULL THEN
      RAISE EXCEPTION
        'Approved vehicle change request cannot have a rejection reason';
    END IF;
  END IF;

  -- Rejection must have a reason and cannot reference an approved vehicle.
  IF NEW."status" = 'REJECTED' THEN
    IF NEW."approvedVehicleId" IS NOT NULL THEN
      RAISE EXCEPTION
        'Rejected vehicle change request cannot reference an approved vehicle';
    END IF;

    IF NEW."rejectionReason" IS NULL
       OR LENGTH(TRIM(NEW."rejectionReason")) = 0 THEN
      RAISE EXCEPTION
        'Rejected vehicle change request requires a rejection reason';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
