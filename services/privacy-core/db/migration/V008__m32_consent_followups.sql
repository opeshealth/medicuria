-- M32: consent follow-ups ("consent pending").
-- When Reception registers a patient who cannot answer the consent question now (emergency, unconscious,
-- no guardian present), the answer "Not possible now" is recorded here as an OPEN follow-up with a due time.
-- It stays on the facility worklist until consent is recorded (a directive is created for the subject, which
-- closes it automatically) or a privacy-capable user closes it with a reason code.
-- Applied by migration admin. Never apply from a runtime owner or a hospital-cell API token.
BEGIN;

-- Facility setting: how many hours after registration a pending consent becomes due.
-- One row per hospital cell + facility; when no row exists the service uses the install default (24 h).
-- Rows are only ever added (a new version), so the history of who changed the value is kept.
CREATE TABLE medicuria_privacy.consent_followup_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK(version>=1),
 due_hours integer NOT NULL CHECK(due_hours BETWEEN 1 AND 720),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version)
);

CREATE TABLE medicuria_privacy.consent_followups(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,
 -- Why consent could not be taken (EMERGENCY, PATIENT_UNABLE, GUARDIAN_ABSENT, ...): an upper-case code.
 reason varchar(64) NOT NULL CHECK(reason ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 -- Where it was raised (RECEPTION, EMERGENCY, ...): an upper-case code.
 source varchar(64) NOT NULL CHECK(source ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 status varchar(12) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','CLOSED')),
 -- The due-hours value in force when the follow-up was raised is stamped on the row.
 due_hours integer NOT NULL CHECK(due_hours BETWEEN 1 AND 720),
 due_at timestamptz NOT NULL,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 closed_by uuid,closed_at timestamptz,
 -- CONSENT_RECORDED when a directive closed it; otherwise the closer's reason code.
 close_reason varchar(64) CHECK(close_reason IS NULL OR close_reason ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 directive_id uuid,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,directive_id) REFERENCES medicuria_privacy.directives(cell_id,facility_id,id),
 CHECK(due_at>created_at),
 CHECK((status='CLOSED')=(closed_by IS NOT NULL AND closed_at IS NOT NULL AND close_reason IS NOT NULL))
);
-- At most one open follow-up per patient in a facility: a second "Not possible now" reuses the first.
CREATE UNIQUE INDEX m32_consent_followup_one_open ON medicuria_privacy.consent_followups
 (cell_id,facility_id,subject_ref) WHERE status='OPEN';
CREATE INDEX m32_consent_followup_worklist ON medicuria_privacy.consent_followups
 (cell_id,facility_id,status,due_at,id);
CREATE INDEX m32_consent_followup_directive ON medicuria_privacy.consent_followups
 (cell_id,facility_id,directive_id);

-- A follow-up only moves OPEN -> CLOSED once; identity, subject and due time are never rewritten; no deletes.
CREATE FUNCTION medicuria_privacy.consent_followup_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'privacy_followup_delete_denied' USING ERRCODE='23514'; END IF;
 IF NEW.id<>OLD.id OR NEW.cell_id<>OLD.cell_id OR NEW.facility_id<>OLD.facility_id
  OR NEW.subject_ref<>OLD.subject_ref OR NEW.reason<>OLD.reason OR NEW.source<>OLD.source
  OR NEW.due_at<>OLD.due_at OR NEW.due_hours<>OLD.due_hours
  OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at
  OR OLD.status<>'OPEN' OR NEW.status<>'CLOSED' OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'privacy_followup_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_consent_followup_guard BEFORE UPDATE OR DELETE ON medicuria_privacy.consent_followups
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.consent_followup_guard();

-- Settings rows are append-only.
CREATE FUNCTION medicuria_privacy.consent_followup_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'privacy_followup_setting_append_only' USING ERRCODE='23514';
END $f$;
CREATE TRIGGER m32_consent_followup_setting_guard BEFORE UPDATE OR DELETE ON medicuria_privacy.consent_followup_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.consent_followup_setting_guard();

-- Same hospital-cell + facility row-level boundary as every other M32 table.
DO $policy$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['consent_followups','consent_followup_settings'] LOOP
  EXECUTE format('ALTER TABLE medicuria_privacy.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE medicuria_privacy.%I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY cell_facility_boundary ON medicuria_privacy.%I USING
   (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))
   WITH CHECK (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))',name);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT,UPDATE ON medicuria_privacy.consent_followups TO medicuria_privacy_runtime;
GRANT SELECT,INSERT ON medicuria_privacy.consent_followup_settings TO medicuria_privacy_runtime;
REVOKE ALL ON FUNCTION medicuria_privacy.consent_followup_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.consent_followup_setting_guard() FROM PUBLIC;
-- Where the M39 cell write fence (V005) is installed, cover the two new tables too, or the next cell order
-- would refuse with cell_fence_incomplete.
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_privacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_privacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
