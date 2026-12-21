-- MEDICURIA V1315 (M14, additive): three steps of drawing 13-theatre.html that were not yet kept by the database.
--  * "Consent given by": a recorded consent says who gave it, the patient or the next of kin. When the next of kin gave it, their name and
--    their relationship to the patient are written too. A proof stays unchangeable (the V781 guard now also freezes these columns).
--  * "Team named before entry" and "first count before incision": the case team and the first count of every count item may now be
--    recorded once the case is ready (PRE_OP_VERIFIED), before the operation starts. Specimens and other events still need IN_PROCEDURE.
--    A first count has no items added and before = after (the number counted). It never stands in for the closing count: the outcome
--    gate now needs a count of every item that is not a first count.
--  * Two facility settings (theatre_team_before_entry, theatre_first_count_before_incision; default 1 = on, as drawn) decide whether the
--    team and the first count must exist before "Start the operation". The setting is stamped on the case when it starts, and this database
--    repeats the check from the stamp, so nobody can start around it.
--  * "Allergies checked" before a medicine is given in theatre or recovery: a MEDICINE entry carries the tick. The facility setting
--    theatre_medicine_allergy_tick (default 1 = on, a safety check) is stamped on the row (allergy_check_required) and the database refuses a
--    MEDICINE row that needs the tick and lacks it. Fluids need no tick. Rows written before V1315 are left as they are (NOT VALID).
-- Audit and outbox rows are written by M14Service in the same transaction (m14_audit_events / m14_outbox). Row-level security, grants and
-- the append-only triggers of these tables are unchanged (V082, V083, V781).
BEGIN;

-- ---------- who gave consent ----------
ALTER TABLE medicuria_operations.m14_consent_proofs ADD COLUMN given_by varchar(16) CHECK(given_by IN('PATIENT','NEXT_OF_KIN'));
ALTER TABLE medicuria_operations.m14_consent_proofs ADD COLUMN given_by_name varchar(160);
ALTER TABLE medicuria_operations.m14_consent_proofs ADD COLUMN given_by_relationship varchar(80);
-- Next of kin: name and relationship are required. Patient: neither is stored (the patient is already the case's patient).
ALTER TABLE medicuria_operations.m14_consent_proofs ADD CONSTRAINT m14_consent_giver_shape CHECK(
 (given_by IS NULL AND given_by_name IS NULL AND given_by_relationship IS NULL) OR
 (given_by='PATIENT' AND given_by_name IS NULL AND given_by_relationship IS NULL) OR
 (given_by='NEXT_OF_KIN' AND length(btrim(COALESCE(given_by_name,'')))>=2 AND length(btrim(COALESCE(given_by_relationship,'')))>=2));

CREATE OR REPLACE FUNCTION medicuria_operations.m14_consent_proof_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 -- Only revocation may change a proof, and only once; nothing else about it ever changes, who gave consent included.
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm14_consent_proof_immutable' USING ERRCODE='23514'; END IF;
 IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR
    ROW(NEW.proof_id,NEW.cell_id,NEW.facility_id,NEW.case_id,NEW.external_ref,NEW.issuer_ref,NEW.valid_from,NEW.valid_until,NEW.digest_sha256,NEW.created_at,NEW.recorded_by,NEW.given_by,NEW.given_by_name,NEW.given_by_relationship)
    IS DISTINCT FROM ROW(OLD.proof_id,OLD.cell_id,OLD.facility_id,OLD.case_id,OLD.external_ref,OLD.issuer_ref,OLD.valid_from,OLD.valid_until,OLD.digest_sha256,OLD.created_at,OLD.recorded_by,OLD.given_by,OLD.given_by_name,OLD.given_by_relationship)
 THEN RAISE EXCEPTION 'm14_consent_proof_immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;

-- ---------- first count and team before the operation ----------
ALTER TABLE medicuria_operations.m14_intraop_events ADD COLUMN count_phase varchar(8) CHECK(count_phase IN('FIRST','CLOSING'));
ALTER TABLE medicuria_operations.m14_intraop_events ADD CONSTRAINT m14_intraop_count_phase_shape CHECK(
 count_phase IS NULL OR (event_kind='COUNT' AND (count_phase<>'FIRST' OR (count_added IS NULL AND count_before=count_after))));

CREATE OR REPLACE FUNCTION medicuria_operations.m14_intraop_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE st varchar;
BEGIN
 SELECT c.state INTO st FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id;
 -- The team and the first count may be recorded before the start; every other entry only during the operation (unchanged from V083).
 IF st='PRE_OP_VERIFIED' AND (NEW.event_kind='TEAM_MEMBER' OR (NEW.event_kind='COUNT' AND NEW.count_phase='FIRST')) THEN NULL;
 ELSIF st IS DISTINCT FROM 'IN_PROCEDURE' THEN RAISE EXCEPTION 'm14_intraop_wrong_case_state'; END IF;
 IF NEW.event_kind='COUNT' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='COUNT_ITEM' AND e.code=NEW.item_code AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm14_count_item_not_configured'; END IF;
 RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION medicuria_operations.m14_outcome_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id AND c.state='IN_PROCEDURE') THEN
  RAISE EXCEPTION 'm14_outcome_wrong_case_state'; END IF;
 IF NEW.completed_at>clock_timestamp()+interval '2 minutes' THEN RAISE EXCEPTION 'm14_completed_in_future'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='COUNT_ITEM' AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm14_counts_not_configured'; END IF;
 -- A first count (before incision) is not a closing count: every active item needs a count recorded during or at the end of the operation.
 IF EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='COUNT_ITEM' AND e.status='ACTIVE'
    AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_intraop_events i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.case_id=NEW.case_id AND i.event_kind='COUNT' AND i.item_code=e.code
     AND i.count_phase IS DISTINCT FROM 'FIRST')) THEN
  RAISE EXCEPTION 'm14_counts_incomplete'; END IF;
 RETURN NEW;
END $f$;

ALTER TABLE medicuria_operations.m14_cases ADD COLUMN start_team_required boolean;
ALTER TABLE medicuria_operations.m14_cases ADD COLUMN start_first_count_required boolean;
CREATE FUNCTION medicuria_operations.m14_case_start_prereq() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.state='PRE_OP_VERIFIED' AND NEW.state='IN_PROCEDURE' THEN
  IF COALESCE(NEW.start_team_required,false) AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_intraop_events i
     WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.case_id=NEW.case_id AND i.event_kind='TEAM_MEMBER') THEN
   RAISE EXCEPTION 'm14_team_missing'; END IF;
  IF COALESCE(NEW.start_first_count_required,false) AND EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e
     WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='COUNT_ITEM' AND e.status='ACTIVE'
     AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_intraop_events i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.case_id=NEW.case_id
      AND i.event_kind='COUNT' AND i.item_code=e.code AND i.count_phase='FIRST')) THEN
   RAISE EXCEPTION 'm14_first_count_missing'; END IF;
 END IF;
 -- A stamp, once written at the start, never changes.
 IF OLD.state NOT IN('PROPOSED','BOOKED','PRE_OP_VERIFIED') AND ROW(NEW.start_team_required,NEW.start_first_count_required) IS DISTINCT FROM ROW(OLD.start_team_required,OLD.start_first_count_required) THEN
  RAISE EXCEPTION 'm14_case_slot_frozen'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_case_start_prereq BEFORE UPDATE ON medicuria_operations.m14_cases FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_case_start_prereq();
REVOKE ALL ON FUNCTION medicuria_operations.m14_case_start_prereq() FROM PUBLIC;

-- ---------- allergy tick before a medicine ----------
ALTER TABLE medicuria_operations.m14_medication_entries ADD COLUMN allergies_checked boolean;
ALTER TABLE medicuria_operations.m14_medication_entries ADD COLUMN allergy_check_required boolean;
ALTER TABLE medicuria_operations.m14_medication_entries ADD CONSTRAINT m14_medication_allergy_tick
 CHECK(kind<>'MEDICINE' OR NOT COALESCE(allergy_check_required,false) OR allergies_checked IS TRUE) NOT VALID;

COMMIT;
