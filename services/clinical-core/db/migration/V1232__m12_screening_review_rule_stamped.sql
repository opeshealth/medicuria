-- MEDICURIA V1232 (M12, additive): the second review of a risky screening keeps the rule it was decided under.
--  * The rule is the imaging setting risky_screening_second_person (V870, changed with its own audit). V871 and V1187 already check it
--    in the database. From here on both review tables also keep the value in force on the row (second_person_required).
--  * The default is now off (owner decision of 22 December 2026: no second person holds up a doctor): the clinician who reviews finishes
--    alone, recorded and stamped. A hospital switches it on in the imaging settings. A hospital that already saved imaging settings keeps
--    the value it saved. The screening questions, the warnings and the need for a recorded review do not change.
--  * The database writes the stamp itself from the hospital's setting and then checks the stamp, so the row always says which rule applied
--    and a caller cannot choose it.
-- Nothing else in the two guards changes. Reviews written before V1232 keep an empty stamp. No new grant: a trigger fills the column.
BEGIN;
ALTER TABLE imaging_screening_reviews ADD COLUMN second_person_required boolean;
ALTER TABLE imaging_arrival_screenings ADD COLUMN second_person_required boolean;

-- The default, for a hospital without saved imaging settings and for a new row that does not name the rule. Same function as V871, false instead of true.
ALTER TABLE imaging_settings ALTER COLUMN risky_screening_second_person SET DEFAULT false;
CREATE OR REPLACE FUNCTION imaging_risky_screening_second_person(p_tenant uuid, p_facility uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.risky_screening_second_person FROM imaging_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility ORDER BY s.version DESC LIMIT 1), false)
$f$;

CREATE OR REPLACE FUNCTION imaging_screening_reviews_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE r imaging_requests%ROWTYPE;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'screening reviews are append-only' USING ERRCODE = '23514'; END IF;
 SELECT * INTO r FROM imaging_requests WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND request_id = NEW.request_id;
 IF NOT FOUND OR r.screening_state <> 'PENDING_REVIEW' OR r.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'only a pending screening of a live request is reviewed' USING ERRCODE = '23514'; END IF;
 NEW.second_person_required := imaging_risky_screening_second_person(NEW.tenant_id, NEW.facility_id);
 IF NEW.reviewer_id = r.requester_id AND NEW.second_person_required THEN
  RAISE EXCEPTION 'separation of duties: the screening reviewer must differ from the requester' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

CREATE OR REPLACE FUNCTION imaging_arrival_screenings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE latest imaging_arrival_screenings%ROWTYPE;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'arrival screenings are append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM imaging_requests r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id
                AND r.cancelled_at IS NULL AND r.lifecycle_state IN ('REQUESTED','SCHEDULED')) THEN
  RAISE EXCEPTION 'an arrival screening needs a live request that is not yet scanned' USING ERRCODE = '23514'; END IF;
 NEW.second_person_required := NULL;
 IF NEW.kind = 'REVIEW' THEN
  SELECT * INTO latest FROM imaging_arrival_screenings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.request_id = NEW.request_id
   ORDER BY s.recorded_at DESC, s.screening_id DESC LIMIT 1;
  IF NOT FOUND OR latest.outcome <> 'REVIEW' THEN RAISE EXCEPTION 'a review answers an arrival screening waiting for review' USING ERRCODE = '23514'; END IF;
  NEW.second_person_required := imaging_risky_screening_second_person(NEW.tenant_id, NEW.facility_id);
  IF NEW.second_person_required AND latest.recorded_by = NEW.recorded_by THEN
   RAISE EXCEPTION 'separation of duties: the reviewer must differ from the person who asked for the review' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $guard$;
COMMIT;
