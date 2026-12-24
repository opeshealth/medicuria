-- MEDICURIA V1214 - M05: may staff do ordinary work by their job before their professional registration is recorded (setting authority.workByJobAllowed).
--
-- What the check does today (V046, V092, V177): a note is signed, a laboratory result validated, a dose checked, given or witnessed only by a person whom
-- the hospital registered, whose credential a second person verified, and who was then granted the privilege. The rights of the job are not enough.
-- What the setting loosens: when it is ON, the rights of the job approved by Human Resources stand in for that individual entry, for a person about
-- whom the register says nothing. NOBODY'S LICENCE IS THEREBY VERIFIED, and nothing here says so: every use is written to
-- professional_authority_job_uses as JOB_REGISTRATION_NOT_VERIFIED and the version of the setting is stamped on the row it allowed.
--
-- OFF until a hospital switches it on: no row means OFF, so applying this migration changes nothing.
-- Never opened, with the setting on or off:
--  * a person with a privilege that was withdrawn, has expired or is not yet valid, or with a rejected or withdrawn credential: the register has spoken;
--  * anybody but the signed-in person: a bedside witness (PIN, V1161) is somebody else, whose job this transaction cannot see, so they need the entry;
--  * the second person, the witness of a controlled drug, append-only records and the allergy, interaction and dose checks: untouched, other rules.
-- The right of the job itself (medication:administer, lab:verify, note.sign ...) is checked by the service, as for every action: it lives in the identity
-- database, which this one cannot read.
-- Grants and policies: R1214. Rollback: switch the setting off (one new version); the rows already written keep their stamp.
BEGIN;
CREATE TABLE professional_authority_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 work_by_job boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
COMMENT ON COLUMN professional_authority_settings.work_by_job IS 'authority.workByJobAllowed: true = the approved job stands in for a missing registration entry; no row = false';
ALTER TABLE professional_authority_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE professional_authority_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON professional_authority_settings FROM PUBLIC;

CREATE TABLE professional_authority_job_uses (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 use_id uuid NOT NULL DEFAULT gen_random_uuid(),
 practitioner_id uuid NOT NULL,
 privilege_codes text[] NOT NULL CHECK (cardinality(privilege_codes) BETWEEN 1 AND 64),
 operation text NOT NULL CHECK (operation ~ '^[a-z][a-z0-9_.]{2,63}$'),
 basis text NOT NULL DEFAULT 'JOB_REGISTRATION_NOT_VERIFIED' CHECK (basis = 'JOB_REGISTRATION_NOT_VERIFIED'),
 setting_version bigint NOT NULL,
 used_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, use_id),
 FOREIGN KEY (tenant_id, facility_id, setting_version) REFERENCES professional_authority_settings(tenant_id, facility_id, version)
);
COMMENT ON TABLE professional_authority_job_uses IS 'Every act allowed by the job because no professional registration entry exists (V1214). It never means that a licence was checked';
CREATE INDEX professional_authority_job_uses_person ON professional_authority_job_uses (tenant_id, facility_id, practitioner_id, used_at DESC);
CREATE INDEX professional_authority_job_uses_setting ON professional_authority_job_uses (tenant_id, facility_id, setting_version);
ALTER TABLE professional_authority_job_uses ENABLE ROW LEVEL SECURITY;
ALTER TABLE professional_authority_job_uses FORCE ROW LEVEL SECURITY;
REVOKE ALL ON professional_authority_job_uses FROM PUBLIC;

-- The version of the setting that lets the signed-in person work by job for these privileges, or NULL when they may not. Runs with the caller's rights.
CREATE FUNCTION professional_authority_by_job(t uuid, f uuid, person uuid, codes text[]) RETURNS bigint LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT s.version FROM (SELECT version, work_by_job FROM professional_authority_settings
   WHERE tenant_id = t AND facility_id = f ORDER BY version DESC LIMIT 1) s
 WHERE s.work_by_job AND cardinality(codes) > 0
   AND person = NULLIF(current_setting('app.actor_id', true), '')::uuid
   AND NOT EXISTS (SELECT 1 FROM professional_authority_grants g
     WHERE g.tenant_id = t AND g.facility_id = f AND g.practitioner_id = person AND g.privilege_code = ANY (codes))
   AND NOT EXISTS (SELECT 1 FROM practitioner_credentials c
     WHERE c.tenant_id = t AND c.facility_id = f AND c.practitioner_id = person AND (c.verification = 'REJECTED' OR c.revoked_at IS NOT NULL))
$$;
REVOKE ALL ON FUNCTION professional_authority_by_job(uuid,uuid,uuid,text[]) FROM PUBLIC;

CREATE FUNCTION professional_authority_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'settings versions are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> 1 AND NOT EXISTS (SELECT 1 FROM professional_authority_settings s
   WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.version = NEW.version - 1) THEN
  RAISE EXCEPTION 'settings versions have no gaps' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION professional_authority_settings_guard() FROM PUBLIC;
CREATE TRIGGER professional_authority_settings_guard BEFORE INSERT OR UPDATE OR DELETE ON professional_authority_settings
 FOR EACH ROW EXECUTE FUNCTION professional_authority_settings_guard();

-- A use is real or it is not written: the database works out the version itself and ignores what the caller sent.
CREATE FUNCTION professional_authority_job_uses_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the list of work done by job is append-only' USING ERRCODE = '23514'; END IF;
 NEW.setting_version := professional_authority_by_job(NEW.tenant_id, NEW.facility_id, NEW.practitioner_id, NEW.privilege_codes);
 IF NEW.setting_version IS NULL THEN RAISE EXCEPTION 'work by job is not allowed for this person' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION professional_authority_job_uses_guard() FROM PUBLIC;
CREATE TRIGGER professional_authority_job_uses_guard BEFORE INSERT OR UPDATE OR DELETE ON professional_authority_job_uses
 FOR EACH ROW EXECUTE FUNCTION professional_authority_job_uses_guard();

-- NULL when a current registry entry allows the act; else the setting version, with the use written; an exception when neither allows it.
CREATE FUNCTION professional_authority_require(t uuid, f uuid, person uuid, codes text[], at timestamptz, op text, refusal text) RETURNS bigint
LANGUAGE plpgsql SET search_path = public, pg_temp AS $require$
DECLARE v bigint;
BEGIN
 IF EXISTS (SELECT 1 FROM professional_authority_grants g WHERE g.tenant_id = t AND g.facility_id = f AND g.practitioner_id = person AND g.privilege_code = ANY (codes)
   AND g.revoked_at IS NULL AND g.valid_from <= at AND (g.valid_until IS NULL OR g.valid_until > at)) THEN RETURN NULL; END IF;
 v := professional_authority_by_job(t, f, person, codes);
 IF v IS NULL THEN RAISE EXCEPTION '%', refusal USING ERRCODE = '23514'; END IF;
 INSERT INTO professional_authority_job_uses (tenant_id, facility_id, practitioner_id, privilege_codes, operation, setting_version) VALUES (t, f, person, codes, op, v);
 RETURN v;
END
$require$;
REVOKE ALL ON FUNCTION professional_authority_require(uuid,uuid,uuid,text[],timestamptz,text,text) FROM PUBLIC;

-- The stamp: NULL = the professional register (or a row older than V1214); a number = by job, registration not verified, under that version of the setting.
ALTER TABLE lab_result_verifications ADD COLUMN by_job_setting_version bigint;
ALTER TABLE medication_dose_checks ADD COLUMN by_job_setting_version bigint;
ALTER TABLE medication_dose_witness_attestations ADD COLUMN by_job_setting_version bigint;
ALTER TABLE medication_dose_records ADD COLUMN by_job_setting_version bigint;
ALTER TABLE medication_dose_corrections ADD COLUMN by_job_setting_version bigint;

-- V092 with one change: the register entry, or the setting. Order and wording of the other refusals are kept.
CREATE OR REPLACE FUNCTION lab_result_verifications_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE enterer uuid; st text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'verification decisions are append-only' USING ERRCODE = '23514'; END IF;
 SELECT entered_by, status INTO enterer, st FROM lab_results
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND result_id = NEW.result_id;
 IF st IS DISTINCT FROM 'ENTERED' THEN RAISE EXCEPTION 'only an ENTERED result can be verified or returned' USING ERRCODE = '23514'; END IF;
 IF enterer = NEW.verifier_id THEN RAISE EXCEPTION 'separation of duties: the person who entered a result cannot verify it' USING ERRCODE = '23514'; END IF;
 NEW.by_job_setting_version := professional_authority_require(NEW.tenant_id, NEW.facility_id, NEW.verifier_id, ARRAY['LAB_RESULT_VERIFIER'],
  transaction_timestamp(), 'lab.result.decide', 'the verifier holds no current LAB_RESULT_VERIFIER qualification');
 RETURN NEW;
END
$guard$;

-- M09: the database now makes the privilege check that only the service made before, with the privileges of the active policy. Arguments: person column,
-- time column, operation. The name sorts last, so the older guards still refuse first with their own words.
CREATE FUNCTION medication_dose_authority_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE codes text[]; r jsonb := to_jsonb(NEW);
BEGIN
 SELECT ARRAY(SELECT jsonb_array_elements_text(p.payload -> 'requiredPrivilegeCodes')) INTO codes FROM medication_admin_policy p
  WHERE p.tenant_id = NEW.tenant_id AND p.status = 'ACTIVE';
 IF codes IS NULL THEN RAISE EXCEPTION 'policy_unconfigured' USING ERRCODE = '23514'; END IF;
 NEW.by_job_setting_version := professional_authority_require(NEW.tenant_id, NEW.facility_id, (r ->> TG_ARGV[0])::uuid, codes,
  (r ->> TG_ARGV[1])::timestamptz, TG_ARGV[2], 'no_active_privilege');
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION medication_dose_authority_guard() FROM PUBLIC;
CREATE TRIGGER zz_dose_authority BEFORE INSERT ON medication_dose_checks
 FOR EACH ROW EXECUTE FUNCTION medication_dose_authority_guard('checked_by', 'checked_at', 'medication.check');
CREATE TRIGGER zz_dose_authority BEFORE INSERT ON medication_dose_witness_attestations
 FOR EACH ROW EXECUTE FUNCTION medication_dose_authority_guard('witness_id', 'attested_at', 'medication.witness');
CREATE TRIGGER zz_dose_authority BEFORE INSERT ON medication_dose_records
 FOR EACH ROW EXECUTE FUNCTION medication_dose_authority_guard('actor_id', 'recorded_at', 'medication.dose.record');
CREATE TRIGGER zz_dose_authority BEFORE INSERT ON medication_dose_corrections
 FOR EACH ROW EXECUTE FUNCTION medication_dose_authority_guard('actor_id', 'recorded_at', 'medication.dose.correct');

-- The M39 cell write fence covers the two new tables where it is installed.
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
COMMIT;
