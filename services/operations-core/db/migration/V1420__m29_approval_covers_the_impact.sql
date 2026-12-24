-- MEDICURIA V1420 (M29, additive): whether the person who puts a change of the hospital configuration in force also confirms its impact is a setting.
--  * Until now PUBLISH, PUBLISH_SERVICE and ROLLBACK waited for impact evidence that two people of the records office ask for and issue, checked by
--    the service alone. Setting M29 approval_covers_impact (ships 1, as drawn: one approval): the person who holds the right to the step has read
--    the impact and confirms it. 0: the records office issues the evidence first.
--  * The rule in force is stamped on the record at each of these steps, always from the setting and never from what the writer sent, and the
--    database now makes the check itself while the stamp says so. Between these steps the stamp does not change.
--  * What never changes: nobody puts in force what they prepared themselves. The database now refuses that too, whatever the setting says.
--  * The step and its audit record are written by OperationsStore in one transaction, as before.
-- The earlier service keeps working: it asks for the evidence in every case. Stored rows are not changed. Needs V1326 (hospital_setting).
BEGIN;
ALTER TABLE medicuria_operations.items ADD COLUMN impact_proof_required boolean;
CREATE FUNCTION medicuria_operations.m29_impact_proof() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE step text;
BEGIN
 step:=CASE OLD.status||'|'||NEW.status
  WHEN 'REVIEWED|PUBLISHED' THEN 'PUBLISH'
  WHEN 'SERVICE_REVIEWED|SERVICE_PUBLISHED' THEN 'PUBLISH_SERVICE'
  WHEN 'SUPERSEDED|PUBLISHED' THEN 'ROLLBACK' END;
 IF step IS NULL THEN NEW.impact_proof_required:=OLD.impact_proof_required; RETURN NEW; END IF;
 IF NEW.last_actor=OLD.created_by THEN RAISE EXCEPTION 'm29_maker_checker' USING ERRCODE='23514'; END IF;
 NEW.impact_proof_required:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M29','approval_covers_impact',1)=0;
 IF NEW.impact_proof_required AND NOT EXISTS(SELECT 1 FROM medicuria_operations.external_evidence e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id
   AND e.item_id=NEW.id AND e.for_action=step AND e.expected_version=OLD.version AND e.evidence_kind='impact_approved'
   AND e.approver_id<>OLD.created_by AND e.revoked_at IS NULL AND e.valid_from<=clock_timestamp() AND e.valid_until>clock_timestamp()) THEN
  RAISE EXCEPTION 'm29_impact_proof_missing' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m29_impact_proof() FROM PUBLIC;
CREATE TRIGGER m29_impact_proof BEFORE UPDATE ON medicuria_operations.items
 FOR EACH ROW WHEN (NEW.module_id='M29') EXECUTE FUNCTION medicuria_operations.m29_impact_proof();
COMMIT;
