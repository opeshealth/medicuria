-- MEDICURIA V1221 - M11 laboratory: two second-person steps become hospital choices (owner, 22 December 2026: who approves is a setting, and the
-- default is the shortest path that works in a small laboratory).
--   same_person_receipt_allowed  lab.samePersonMayReceive: the person who collected a sample may also receive it at the bench. Default ON.
--   self_review_allowed          lab.managerMayApproveOwnProposal: the laboratory manager may approve a test, range, limit, reason, timer or
--                                retirement they proposed themselves. Default ON.
-- The value in force is stamped on the row by a trigger at the moment of the receipt or the review, never by the caller, and a CHECK compares it with the two
-- people on the same row. So the service cannot bypass the setting, and a later change of the setting does not rewrite what was decided.
-- Unchanged, and never a setting: nobody validates a result they entered (V092); two identity checks and the label read-back at collection and receipt.
-- No grant: lab_settings_versions has table-wide SELECT and INSERT for the runtime role; the stamps are written by triggers and the runtime role has no
-- UPDATE right on them (R090, R091, R1178). No row is changed.
BEGIN;
ALTER TABLE lab_settings_versions
 ADD COLUMN same_person_receipt_allowed boolean NOT NULL DEFAULT true,
 ADD COLUMN self_review_allowed boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN lab_settings_versions.same_person_receipt_allowed IS 'lab.samePersonMayReceive: true = laboratory staff may receive a sample they collected; false = another person must';
COMMENT ON COLUMN lab_settings_versions.self_review_allowed IS 'lab.managerMayApproveOwnProposal: true = the laboratory manager may approve their own proposal; false = another person must';

-- ---------------------------------------------------------------- receipt of one's own collection
ALTER TABLE lab_specimens ADD COLUMN same_person_receipt_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN lab_specimens.same_person_receipt_allowed IS 'lab.samePersonMayReceive as it was when the sample was received; written by the database';
CREATE FUNCTION lab_specimens_receipt_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN
  NEW.same_person_receipt_allowed := false;
 ELSIF OLD.status = 'COLLECTED' AND NEW.status = 'RECEIVED' THEN
  NEW.same_person_receipt_allowed := coalesce((SELECT s.same_person_receipt_allowed FROM lab_settings_versions s
   WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id ORDER BY s.version DESC LIMIT 1), true);
 ELSE
  NEW.same_person_receipt_allowed := OLD.same_person_receipt_allowed;
 END IF;
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION lab_specimens_receipt_stamp() FROM PUBLIC;
CREATE TRIGGER lab_specimens_receipt_stamp BEFORE INSERT OR UPDATE ON lab_specimens FOR EACH ROW EXECUTE FUNCTION lab_specimens_receipt_stamp();
-- NOT VALID: until now only the service refused this, so an old row is not judged by a rule the database did not have. Every new receipt is checked.
ALTER TABLE lab_specimens ADD CONSTRAINT lab_specimens_receipt_two_people
 CHECK (received_by IS NULL OR received_by <> collected_by OR same_person_receipt_allowed) NOT VALID;

-- ---------------------------------------------------------------- review of one's own proposal
ALTER TABLE lab_config_versions ADD COLUMN self_review_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE lab_config_retirements ADD COLUMN self_review_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN lab_config_versions.self_review_allowed IS 'lab.managerMayApproveOwnProposal as it was when the proposal was reviewed; written by the database';
COMMENT ON COLUMN lab_config_retirements.self_review_allowed IS 'lab.managerMayApproveOwnProposal as it was when the proposal was reviewed; written by the database';
CREATE FUNCTION lab_self_review_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN
  NEW.self_review_allowed := false;
 ELSIF OLD.status = 'PROPOSED' AND NEW.status <> 'PROPOSED' THEN
  NEW.self_review_allowed := coalesce((SELECT s.self_review_allowed FROM lab_settings_versions s
   WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id ORDER BY s.version DESC LIMIT 1), true);
 ELSE
  NEW.self_review_allowed := OLD.self_review_allowed;
 END IF;
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION lab_self_review_stamp() FROM PUBLIC;
CREATE TRIGGER lab_config_versions_self_review_stamp BEFORE INSERT OR UPDATE ON lab_config_versions FOR EACH ROW EXECUTE FUNCTION lab_self_review_stamp();
CREATE TRIGGER lab_config_retirements_self_review_stamp BEFORE INSERT OR UPDATE ON lab_config_retirements FOR EACH ROW EXECUTE FUNCTION lab_self_review_stamp();

-- V090 wrote the two-person check of a proposal without a name: it is found by what it says, and exactly one must be found.
DO $swap$
DECLARE found text[];
BEGIN
 SELECT array_agg(conname::text) INTO found FROM pg_constraint
  WHERE conrelid = 'lab_config_versions'::regclass AND contype = 'c'
   AND pg_get_constraintdef(oid) LIKE '%reviewed_by <> proposed_by%';
 IF coalesce(cardinality(found), 0) <> 1 THEN
  RAISE EXCEPTION 'V1221 expected one two-person check on lab_config_versions, found %', coalesce(cardinality(found), 0);
 END IF;
 EXECUTE format('ALTER TABLE lab_config_versions DROP CONSTRAINT %I', found[1]);
END
$swap$;
ALTER TABLE lab_config_versions ADD CONSTRAINT lab_config_versions_two_people
 CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by OR self_review_allowed);
ALTER TABLE lab_config_retirements DROP CONSTRAINT lab_config_retirements_two_people;
ALTER TABLE lab_config_retirements ADD CONSTRAINT lab_config_retirements_two_people
 CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by OR self_review_allowed);

-- As V1178, except that the newer version may be the reviewer's own proposal when the hospital allows it. The check above still judges that review.
CREATE OR REPLACE FUNCTION lab_config_retire_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE second_person boolean; own_review boolean;
BEGIN
 -- config_key is a generated column: PostgreSQL has not filled it in NEW yet in a BEFORE trigger, so OLD is read below.
 SELECT retire_second_person, self_review_allowed INTO second_person, own_review FROM lab_settings_versions
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY version DESC LIMIT 1;
 IF NOT coalesce(second_person, true) THEN RETURN NEW; END IF;
 IF EXISTS (SELECT 1 FROM lab_config_versions n WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.config_key = OLD.config_key
     AND n.status = 'PROPOSED' AND (n.proposed_by <> NEW.retired_by OR coalesce(own_review, true))) THEN RETURN NEW; END IF;
 IF EXISTS (SELECT 1 FROM lab_config_retirements r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.config_id = NEW.config_id
     AND r.status = 'APPROVED' AND r.reviewed_by = NEW.retired_by) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'retirement_proposal_required' USING ERRCODE = '23514';
END
$guard$;
COMMIT;
