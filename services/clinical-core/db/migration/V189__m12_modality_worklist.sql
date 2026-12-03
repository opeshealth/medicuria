-- V189 - M12 imaging: what the modality worklist must show for each examination, and what it was last confirmed to show. Additive; authority-free (R189).
-- The wanted state changes in the transaction of the booking, acquisition or cancellation. The worklist server is called afterwards under a short lease, never under a row lock.
CREATE TABLE imaging_worklist_entries (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 request_id uuid NOT NULL,
 wanted text NOT NULL CHECK (wanted IN ('PRESENT','ABSENT')),
 revision bigint NOT NULL CHECK (revision >= 1),
 confirmed_revision bigint NOT NULL DEFAULT 0 CHECK (confirmed_revision >= 0),
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
 last_reason text CHECK (last_reason ~ '^[a-z_]{3,64}$'),
 lease_id uuid,
 lease_until timestamptz,
 updated_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, request_id),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id),
 CHECK (confirmed_revision <= revision),
 CHECK ((lease_id IS NULL) = (lease_until IS NULL))
);
CREATE INDEX imaging_worklist_unconfirmed ON imaging_worklist_entries(tenant_id, facility_id, updated_at, request_id) WHERE confirmed_revision < revision;
ALTER TABLE imaging_worklist_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_worklist_entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_worklist_entries FROM PUBLIC;

CREATE FUNCTION imaging_worklist_entries_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' OR NEW.revision < OLD.revision OR NEW.confirmed_revision < OLD.confirmed_revision OR (NEW.wanted <> OLD.wanted AND NEW.revision = OLD.revision) THEN
  RAISE EXCEPTION 'the wanted worklist state only moves forward' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_worklist_entries_guard BEFORE UPDATE OR DELETE ON imaging_worklist_entries FOR EACH ROW EXECUTE FUNCTION imaging_worklist_entries_guard();
CREATE TRIGGER imaging_worklist_entries_no_truncate BEFORE TRUNCATE ON imaging_worklist_entries FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();

-- Examinations already booked when this migration runs.
INSERT INTO imaging_worklist_entries(tenant_id, facility_id, request_id, wanted, revision, updated_at)
 SELECT tenant_id, facility_id, request_id, 'PRESENT', 1, clock_timestamp() FROM imaging_requests WHERE lifecycle_state = 'SCHEDULED' AND cancelled_at IS NULL;
