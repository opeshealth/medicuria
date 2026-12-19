-- MEDICURIA V780: "Correct details" on a blood donor (M15, drawing 16 record page). What was recorded about the donor never changes
-- (V621 guard): a correction is an append-only row with the field, the previous and the new value, the reason and who made it. The donor
-- row only moves its version by one (status unchanged), so the next action sees a new version; reads show the latest correction of each
-- field. Clinical fields (sex, age, haemoglobin, screening answers) are correctable only while the donor is REGISTERED, before the
-- eligibility limits were applied; the name and telephone at any time. The correction event and its outbox row (opaque ids only) are
-- written in the same transaction. FORCE RLS per cell/facility.
BEGIN;

CREATE TABLE medicuria_operations.blood_donor_corrections(
 correction_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 donor_id uuid NOT NULL,
 donor_version bigint NOT NULL CHECK(donor_version>=2),
 field varchar(20) NOT NULL CHECK(field IN('NAME','TELEPHONE','SEX','AGE','HAEMOGLOBIN','SCREENING_ANSWERS')),
 previous_value varchar(2000),
 new_value varchar(2000),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=3),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 corrected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,donor_id) REFERENCES medicuria_operations.blood_donors(cell_id,facility_id,donor_id),
 UNIQUE(cell_id,facility_id,donor_id,donor_version,field),
 -- the same values the service checks
 CHECK(field<>'NAME' OR length(btrim(COALESCE(new_value,'')))>=2),
 CHECK(field<>'SEX' OR new_value IN('MALE','FEMALE')),
 CHECK(field<>'AGE' OR new_value ~ '^[0-9]{1,3}$'),
 CHECK(field<>'HAEMOGLOBIN' OR new_value ~ '^[0-9]{1,2}(\.[0-9])?$'),
 CHECK(field<>'TELEPHONE' OR new_value IS NULL OR new_value ~ '^[+0-9 ()-]{6,32}$')
);
CREATE INDEX blood_donor_corrections_by_donor ON medicuria_operations.blood_donor_corrections(cell_id,facility_id,donor_id,donor_version DESC);
CREATE TRIGGER blood_donor_corrections_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.blood_donor_corrections
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_append_only();

-- The donor event log accepts CORRECTED (widened from the V621 list).
ALTER TABLE medicuria_operations.blood_donor_events DROP CONSTRAINT IF EXISTS blood_donor_events_action_check;
ALTER TABLE medicuria_operations.blood_donor_events ADD CONSTRAINT blood_donor_events_action_check
 CHECK(action IN('REGISTERED','ELIGIBLE','COLLECTED','DEFERRED','CORRECTED'));

-- The V621 guard, plus one more allowed move: a correction bumps the version by one with the status and every recorded field unchanged,
-- and only when a correction row exists for that new version (written first in the same transaction).
CREATE OR REPLACE FUNCTION medicuria_operations.blood_donor_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF ROW(NEW.donor_id,NEW.cell_id,NEW.facility_id,NEW.donor_ref,NEW.display_name,NEW.sex,NEW.age_years,NEW.telephone,NEW.screening_answers,
        NEW.haemoglobin_g_dl,NEW.registered_by,NEW.command_id,NEW.created_at) IS DISTINCT FROM
    ROW(OLD.donor_id,OLD.cell_id,OLD.facility_id,OLD.donor_ref,OLD.display_name,OLD.sex,OLD.age_years,OLD.telephone,OLD.screening_answers,
        OLD.haemoglobin_g_dl,OLD.registered_by,OLD.command_id,OLD.created_at) THEN
  RAISE EXCEPTION 'blood_donor_immutable' USING ERRCODE='23514'; END IF;
 IF NEW.status=OLD.status THEN
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.blood_donor_corrections c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id
     AND c.donor_id=NEW.donor_id AND c.donor_version=NEW.version)
     OR ROW(NEW.bag_ref,NEW.deferral_reason) IS DISTINCT FROM ROW(OLD.bag_ref,OLD.deferral_reason) THEN
   RAISE EXCEPTION 'blood_donor_transition_invalid' USING ERRCODE='23514'; END IF;
 ELSIF NOT ((OLD.status='REGISTERED' AND NEW.status IN('ELIGIBLE','DEFERRED')) OR (OLD.status='ELIGIBLE' AND NEW.status IN('COLLECTED','DEFERRED'))) THEN
  RAISE EXCEPTION 'blood_donor_transition_invalid' USING ERRCODE='23514'; END IF;
 IF OLD.min_haemoglobin_g_dl IS NOT NULL AND ROW(NEW.min_age_years,NEW.max_age_years,NEW.min_haemoglobin_g_dl)
    IS DISTINCT FROM ROW(OLD.min_age_years,OLD.max_age_years,OLD.min_haemoglobin_g_dl) THEN
  RAISE EXCEPTION 'blood_donor_immutable' USING ERRCODE='23514'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'blood_donor_version_invalid' USING ERRCODE='23514'; END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $g$;

ALTER TABLE medicuria_operations.blood_donor_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.blood_donor_corrections FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.blood_donor_corrections FROM PUBLIC;
CREATE POLICY operations_scoped_access ON medicuria_operations.blood_donor_corrections FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.blood_donor_corrections TO medicuria_operations_runtime;

COMMIT;
