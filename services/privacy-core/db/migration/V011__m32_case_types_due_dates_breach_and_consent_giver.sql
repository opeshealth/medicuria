-- M32: more kinds of patient request, a date by which each is answered, the facts of a data breach, and who gave a consent.
-- 1. A person may also object to a use, ask that a use is limited, or ask for a copy to take elsewhere. (Erasure keeps its own requests, V003.)
-- 2. Every case gets an answer-by date from the facility setting case_due_days (30 days unless the hospital chooses another number).
--    An INCIDENT is due from the moment it is opened. Cases opened before this migration keep no date (closed cases are never rewritten).
-- 3. privacy_breaches holds what is known about an INCIDENT: when it was found, what and how many, who was told and when. A correction is a new row.
-- 4. A consent or refusal can name the relative or guardian who gave it, in which language, and which notice was shown. All optional: nothing
--    here stops a registration or care.
BEGIN;
DO $swap$ DECLARE item record;n int:=0; BEGIN
 FOR item IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_privacy.privacy_cases'::regclass AND contype='c'
   AND pg_get_constraintdef(oid) LIKE '%COMPLAINT%' LOOP
  EXECUTE format('ALTER TABLE medicuria_privacy.privacy_cases DROP CONSTRAINT %I',item.conname);n:=n+1;
 END LOOP;
 IF n<>1 THEN RAISE EXCEPTION 'expected 1 category check on privacy_cases, found %',n;END IF;
END $swap$;
ALTER TABLE medicuria_privacy.privacy_cases
 ADD CONSTRAINT m32_case_category CHECK(category IN ('ACCESS','CORRECTION','COMPLAINT','INCIDENT','OBJECTION','RESTRICTION','PORTABILITY')),
 ADD COLUMN due_at timestamptz;

ALTER TABLE medicuria_privacy.care_consent_settings
 ADD COLUMN case_due_days integer NOT NULL DEFAULT 30 CONSTRAINT m32_case_due_days CHECK(case_due_days BETWEEN 1 AND 365);

-- The answer-by date is set here from the facility's own setting, and is never rewritten.
CREATE FUNCTION medicuria_privacy.case_due_date() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE days integer;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.due_at IS NOT NULL AND NEW.due_at IS DISTINCT FROM OLD.due_at THEN RAISE EXCEPTION 'privacy_case_transition_denied' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 SELECT s.case_due_days INTO days FROM medicuria_privacy.care_consent_settings s
  WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id ORDER BY s.version DESC LIMIT 1;
 NEW.due_at:=NEW.created_at+CASE WHEN NEW.category='INCIDENT' THEN interval '0' ELSE make_interval(days=>coalesce(days,30)) END;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_case_due_date BEFORE INSERT OR UPDATE ON medicuria_privacy.privacy_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.case_due_date();

CREATE TABLE medicuria_privacy.privacy_breaches(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 case_id uuid NOT NULL,entry bigint NOT NULL CHECK(entry>=1),
 found_at timestamptz NOT NULL,
 data_kinds varchar(500) NOT NULL CHECK(length(btrim(data_kinds))>0),
 people_count integer CHECK(people_count IS NULL OR people_count>=0),
 authority_told_at timestamptz,persons_told_at timestamptz,
 measures varchar(2000),
 recorded_by uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,case_id,entry),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_privacy.privacy_cases(cell_id,facility_id,id),
 CHECK(authority_told_at IS NULL OR authority_told_at>=found_at),
 CHECK(persons_told_at IS NULL OR persons_told_at>=found_at)
);
CREATE FUNCTION medicuria_privacy.breach_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'privacy_breach_append_only' USING ERRCODE='23514';END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_privacy.privacy_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id
   AND c.id=NEW.case_id AND c.category='INCIDENT' AND c.status='OPEN') THEN
  RAISE EXCEPTION 'privacy_breach_needs_open_incident' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_breach_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_privacy.privacy_breaches
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.breach_guard();
ALTER TABLE medicuria_privacy.privacy_breaches ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_privacy.privacy_breaches FORCE ROW LEVEL SECURITY;
CREATE POLICY cell_facility_boundary ON medicuria_privacy.privacy_breaches TO medicuria_privacy_runtime
 USING (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_privacy.privacy_breaches TO medicuria_privacy_runtime;

ALTER TABLE medicuria_privacy.directives
 ADD COLUMN giver_name varchar(160),ADD COLUMN giver_relationship varchar(80),
 ADD COLUMN consent_language varchar(8),ADD COLUMN notice_version varchar(40);
ALTER TABLE medicuria_privacy.care_consent_refusals
 ADD COLUMN giver_name varchar(160),ADD COLUMN giver_relationship varchar(80),
 ADD COLUMN consent_language varchar(8),ADD COLUMN notice_version varchar(40);
CREATE FUNCTION medicuria_privacy.consent_giver_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF ROW(NEW.giver_name,NEW.giver_relationship,NEW.consent_language,NEW.notice_version)
  IS DISTINCT FROM ROW(OLD.giver_name,OLD.giver_relationship,OLD.consent_language,OLD.notice_version) THEN
  RAISE EXCEPTION 'privacy_directive_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_consent_giver BEFORE UPDATE ON medicuria_privacy.directives
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.consent_giver_guard();
REVOKE ALL ON FUNCTION medicuria_privacy.case_due_date() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.breach_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.consent_giver_guard() FROM PUBLIC;
-- Where the M39 cell write fence (V005) is installed, cover the new table too.
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_privacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_privacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
