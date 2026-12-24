-- M32: consent for care recorded at the registration desk.
-- Consent for care by the hospital's own team (CARE / CARE_TEAM / READ), given by the patient or a relative to a member of staff, is in force at once
-- when the facility setting says AT_DESK (the default). SECOND_PERSON keeps the create, verify and activate steps by three people. The mode is stamped
-- on the consent and the database holds each row to the rules of its own mode, so the service cannot skip a step the hospital asked for.
-- Consent for every other purpose keeps the three-person rule: the AT_DESK mode is refused for it by a CHECK.
-- Care without consent is possible only under an OPEN follow-up ("Not possible now") that carries an end, care_until. Existing follow-ups get none:
-- this migration creates no consent and opens no record for anybody.
-- Applied by migration admin. Never apply from a runtime owner or a hospital-cell API token.
BEGIN;
-- Facility settings, append-only versions. Without a row the install defaults apply: AT_DESK, 365 days, 72 hours.
CREATE TABLE medicuria_privacy.care_consent_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK(version>=1),
 approval_mode varchar(16) NOT NULL CHECK(approval_mode IN ('AT_DESK','SECOND_PERSON')),
 valid_days integer NOT NULL CHECK(valid_days BETWEEN 1 AND 3650),
 emergency_hours integer NOT NULL CHECK(emergency_hours BETWEEN 1 AND 720),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version)
);
-- The patient (or a relative) said no, or took the consent back at the desk. Append-only; a later consent is a new directive.
CREATE TABLE medicuria_privacy.care_consent_refusals(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,
 given_by varchar(16) NOT NULL CHECK(given_by IN ('PATIENT','RELATIVE')),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX m32_care_refusal_subject ON medicuria_privacy.care_consent_refusals(cell_id,facility_id,subject_ref,recorded_at DESC);

ALTER TABLE medicuria_privacy.directives
 ADD COLUMN approval_mode varchar(16) NOT NULL DEFAULT 'SECOND_PERSON' CONSTRAINT m32_directive_mode CHECK(approval_mode IN ('AT_DESK','SECOND_PERSON')),
 ADD COLUMN given_by varchar(16) CONSTRAINT m32_directive_given_by CHECK(given_by IS NULL OR given_by IN ('PATIENT','RELATIVE'));

-- The four unnamed V001 checks about the verifier are replaced by the same four, limited to SECOND_PERSON rows.
DO $swap$ DECLARE item record;n int:=0; BEGIN
 FOR item IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_privacy.directives'::regclass AND contype='c'
   AND pg_get_constraintdef(oid) LIKE '%verified_by%' LOOP
  EXECUTE format('ALTER TABLE medicuria_privacy.directives DROP CONSTRAINT %I',item.conname);n:=n+1;
 END LOOP;
 IF n<>4 THEN RAISE EXCEPTION 'expected 4 verifier checks on directives, found %',n;END IF;
END $swap$;
ALTER TABLE medicuria_privacy.directives
 ADD CONSTRAINT m32_verifier_is_other CHECK(approval_mode='AT_DESK' OR verified_by IS NULL OR verified_by<>creator_id),
 ADD CONSTRAINT m32_activator_is_other CHECK(approval_mode='AT_DESK' OR activated_by IS NULL OR (activated_by<>verified_by AND activated_by<>creator_id)),
 ADD CONSTRAINT m32_draft_is_unverified CHECK(approval_mode='AT_DESK' OR (status='DRAFT')=(verified_by IS NULL AND proof_id IS NULL)),
 ADD CONSTRAINT m32_active_was_verified CHECK(approval_mode='AT_DESK' OR status NOT IN ('VERIFIED','ACTIVE','REVOKED') OR verified_by IS NOT NULL),
 ADD CONSTRAINT m32_at_desk_is_care_only CHECK(approval_mode='SECOND_PERSON' OR (purpose='CARE' AND recipient='CARE_TEAM' AND operation='READ'
  AND given_by IS NOT NULL AND status NOT IN ('DRAFT','VERIFIED') AND verified_by IS NULL AND proof_id IS NULL AND activated_by IS NOT NULL AND activated_by=creator_id));

-- A consent in force at once is accepted only while the facility's own setting allows it.
CREATE FUNCTION medicuria_privacy.care_consent_mode_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE mode text;
BEGIN
 IF NEW.approval_mode='AT_DESK' THEN
  SELECT s.approval_mode INTO mode FROM medicuria_privacy.care_consent_settings s
   WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id ORDER BY s.version DESC LIMIT 1;
  IF coalesce(mode,'AT_DESK')<>'AT_DESK' THEN RAISE EXCEPTION 'privacy_care_consent_needs_second_person' USING ERRCODE='23514';END IF;
  IF NEW.status<>'ACTIVE' THEN RAISE EXCEPTION 'privacy_care_consent_starts_active' USING ERRCODE='23514';END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_care_consent_mode BEFORE INSERT ON medicuria_privacy.directives
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.care_consent_mode_guard();

-- The mode and the person who gave the consent are never rewritten (the other columns are guarded by V004).
CREATE FUNCTION medicuria_privacy.care_consent_stamp_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF ROW(NEW.approval_mode,NEW.given_by) IS DISTINCT FROM ROW(OLD.approval_mode,OLD.given_by) THEN
  RAISE EXCEPTION 'privacy_directive_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_care_consent_stamp BEFORE UPDATE ON medicuria_privacy.directives
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.care_consent_stamp_guard();

ALTER TABLE medicuria_privacy.consent_followups ADD COLUMN care_until timestamptz,
 ADD CONSTRAINT m32_followup_care_period CHECK(care_until IS NULL OR care_until<=created_at+interval '721 hours');
CREATE FUNCTION medicuria_privacy.consent_followup_period_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.care_until IS DISTINCT FROM OLD.care_until THEN RAISE EXCEPTION 'privacy_followup_transition_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_consent_followup_period BEFORE UPDATE ON medicuria_privacy.consent_followups
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.consent_followup_period_guard();

CREATE FUNCTION medicuria_privacy.care_consent_append_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'privacy_care_consent_append_only' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m32_care_setting_append_only BEFORE UPDATE OR DELETE ON medicuria_privacy.care_consent_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.care_consent_append_only();
CREATE TRIGGER m32_care_refusal_append_only BEFORE UPDATE OR DELETE ON medicuria_privacy.care_consent_refusals
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.care_consent_append_only();

DO $policy$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['care_consent_settings','care_consent_refusals'] LOOP
  EXECUTE format('ALTER TABLE medicuria_privacy.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE medicuria_privacy.%I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY cell_facility_boundary ON medicuria_privacy.%I TO medicuria_privacy_runtime USING
   (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))
   WITH CHECK (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))',name);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT ON medicuria_privacy.care_consent_settings,medicuria_privacy.care_consent_refusals TO medicuria_privacy_runtime;
REVOKE ALL ON FUNCTION medicuria_privacy.care_consent_mode_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.care_consent_stamp_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.consent_followup_period_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.care_consent_append_only() FROM PUBLIC;
-- Where the M39 cell write fence (V005) is installed, cover the two new tables too.
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_privacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_privacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
