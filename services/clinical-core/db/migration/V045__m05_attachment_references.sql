-- MEDICURIA V045 - M05 note attachment REFERENCES. This is a fail-closed contract, not a file store: the bytes live in an external object store and are
-- scanned by an external scanner (both are open platform decisions). A row is born PENDING and stays unreleasable until an INDEPENDENT scanner identity
-- records a result with its engine and report digest; the registering actor can never mark their own upload clean. SCAN_FAILED, INFECTED and PENDING are never
-- released. Consent is a required opaque reference (its meaning belongs to M32); withdrawal permanently blocks release. Additive; authority-free (grants and
-- policies live in db/runtime-authority/R045).

CREATE TABLE note_attachment_refs (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 attachment_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 note_ref uuid NOT NULL,
 storage_ref text NOT NULL CHECK (storage_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{7,255}$'),
 content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
 media_type text NOT NULL CHECK (media_type ~ '^[a-z]+/[a-z0-9.+\-]{1,80}$'),
 size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 536870912),
 consent_ref uuid NOT NULL,
 scan_status text NOT NULL CHECK (scan_status IN ('PENDING','CLEAN','INFECTED','SCAN_FAILED')),
 scan_engine text CHECK (scan_engine IS NULL OR scan_engine ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{1,63}$'),
 scan_report_sha256 text CHECK (scan_report_sha256 IS NULL OR scan_report_sha256 ~ '^[0-9a-f]{64}$'),
 scanned_by uuid,
 scanned_at timestamptz,
 consent_withdrawn_by uuid,
 consent_withdrawn_at timestamptz,
 registered_by uuid NOT NULL,
 registered_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, attachment_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((scan_status = 'PENDING') = (scanned_at IS NULL AND scanned_by IS NULL AND scan_engine IS NULL AND scan_report_sha256 IS NULL)),
 CHECK (scanned_by IS NULL OR scanned_by <> registered_by),
 CHECK ((consent_withdrawn_at IS NULL) = (consent_withdrawn_by IS NULL))
);
CREATE INDEX note_attachment_note_idx ON note_attachment_refs(tenant_id, facility_id, note_ref);
CREATE INDEX note_attachment_patient_idx ON note_attachment_refs(tenant_id, patient_id, registered_at);
ALTER TABLE note_attachment_refs ENABLE ROW LEVEL SECURITY;
ALTER TABLE note_attachment_refs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON note_attachment_refs FROM PUBLIC;

-- Content is immutable. A scan result is written once from PENDING, by the acting identity; consent withdrawal is written once, by the acting identity;
-- nothing is ever deleted. The actor binding lives here (not only in policy) because OLD values are visible to a trigger.
CREATE FUNCTION note_attachment_refs_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE actor uuid := NULLIF(current_setting('app.actor_id', true), '')::uuid;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'attachment references are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.attachment_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.note_ref,NEW.storage_ref,NEW.content_sha256,NEW.media_type,NEW.size_bytes,NEW.consent_ref,NEW.registered_by,NEW.registered_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.attachment_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.note_ref,OLD.storage_ref,OLD.content_sha256,OLD.media_type,OLD.size_bytes,OLD.consent_ref,OLD.registered_by,OLD.registered_at) THEN
  RAISE EXCEPTION 'attachment reference content is immutable' USING ERRCODE = '23514';
 END IF;
 IF ROW(NEW.scan_status,NEW.scan_engine,NEW.scan_report_sha256,NEW.scanned_by,NEW.scanned_at)
    IS DISTINCT FROM ROW(OLD.scan_status,OLD.scan_engine,OLD.scan_report_sha256,OLD.scanned_by,OLD.scanned_at) THEN
  IF OLD.scan_status <> 'PENDING' THEN RAISE EXCEPTION 'a recorded scan result is final; register a new reference to rescan' USING ERRCODE = '23514'; END IF;
  IF NEW.scan_status = 'PENDING' OR NEW.scanned_by IS DISTINCT FROM actor THEN RAISE EXCEPTION 'a scan result must be recorded by the acting scanner identity' USING ERRCODE = '23514'; END IF;
 END IF;
 IF ROW(NEW.consent_withdrawn_by,NEW.consent_withdrawn_at) IS DISTINCT FROM ROW(OLD.consent_withdrawn_by,OLD.consent_withdrawn_at) THEN
  IF OLD.consent_withdrawn_at IS NOT NULL THEN RAISE EXCEPTION 'consent withdrawal is final' USING ERRCODE = '23514'; END IF;
  IF NEW.consent_withdrawn_by IS DISTINCT FROM actor THEN RAISE EXCEPTION 'withdrawal must be attributed to the acting identity' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER note_attachment_refs_guard BEFORE UPDATE OR DELETE ON note_attachment_refs FOR EACH ROW EXECUTE FUNCTION note_attachment_refs_guard();
