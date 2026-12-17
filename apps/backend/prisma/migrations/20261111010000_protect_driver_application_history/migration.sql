
-- Protect driver application history and linked documents.
-- Existing migrations remain unchanged.

-- 1. Protect application history from driver deletion.
ALTER TABLE "DriverApplicationHistory"
DROP CONSTRAINT IF EXISTS "DriverApplicationHistory_driverId_fkey";

ALTER TABLE "DriverApplicationHistory"
ADD CONSTRAINT "DriverApplicationHistory_driverId_fkey"
FOREIGN KEY ("driverId")
REFERENCES "DriverProfile"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

-- 2. Protect reviewer references from physical user deletion.
-- Admin accounts should use UserStatus.DELETED (soft deletion).
ALTER TABLE "DriverApplicationHistory"
DROP CONSTRAINT IF EXISTS "DriverApplicationHistory_reviewedBy_fkey";

ALTER TABLE "DriverApplicationHistory"
ADD CONSTRAINT "DriverApplicationHistory_reviewedBy_fkey"
FOREIGN KEY ("reviewedBy")
REFERENCES "User"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

-- 3. Prevent linked documents from being detached by deleting
-- their application history.
ALTER TABLE "DriverDocument"
DROP CONSTRAINT IF EXISTS "DriverDocument_applicationId_fkey";

ALTER TABLE "DriverDocument"
ADD CONSTRAINT "DriverDocument_applicationId_fkey"
FOREIGN KEY ("applicationId")
REFERENCES "DriverApplicationHistory"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

-- 4. Protect application history records.
-- A PENDING record may transition exactly once to APPROVED or REJECTED.
-- After that transition, every update and every delete is blocked.

CREATE OR REPLACE FUNCTION "protect_driver_application_history"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION
            'Driver application history records cannot be deleted';
    END IF;

    IF OLD."status" <> 'PENDING' THEN
        RAISE EXCEPTION
            'Finalized driver application history records cannot be modified';
    END IF;

    IF NEW."status" NOT IN ('APPROVED', 'REJECTED') THEN
        RAISE EXCEPTION
            'A pending application must transition directly to APPROVED or REJECTED';
    END IF;

    IF NEW."id" IS DISTINCT FROM OLD."id"
       OR NEW."driverId" IS DISTINCT FROM OLD."driverId"
       OR NEW."submittedAt" IS DISTINCT FROM OLD."submittedAt" THEN
        RAISE EXCEPTION
            'Application identity and submission data cannot be modified';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "trg_protect_driver_application_history"
ON "DriverApplicationHistory";

CREATE TRIGGER "trg_protect_driver_application_history"
BEFORE UPDATE OR DELETE
ON "DriverApplicationHistory"
FOR EACH ROW
EXECUTE FUNCTION "protect_driver_application_history"();

-- 5. Protect documents linked to an application history record.
-- Once linked, a document cannot be deleted, detached, or reassigned
-- to another application. Review metadata can still be updated.

CREATE OR REPLACE FUNCTION "protect_linked_driver_application_documents"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD."applicationId" IS NOT NULL THEN
            RAISE EXCEPTION
                'Documents linked to an application cannot be deleted';
        END IF;

        RETURN OLD;
    END IF;

    IF OLD."applicationId" IS NOT NULL
       AND NEW."applicationId" IS DISTINCT FROM OLD."applicationId" THEN
        RAISE EXCEPTION
            'A linked document cannot be detached or reassigned to another application';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "trg_protect_linked_driver_application_documents"
ON "DriverDocument";

CREATE TRIGGER "trg_protect_linked_driver_application_documents"
BEFORE UPDATE OR DELETE
ON "DriverDocument"
FOR EACH ROW
EXECUTE FUNCTION "protect_linked_driver_application_documents"();
