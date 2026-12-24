-- MEDICURIA V1399 (M21, M23, additive): who confirms the papers of a delivery and of a repair is a hospital setting.
--  * Until now a delivery (RECEIVE, MATCH) and a repair (COMPLETE_WORK, VERIFY_WORK, RETURN_TO_SERVICE) waited for evidence that only the records
--    office may issue, checked by the service alone. Settings M21 delivery_proof_by_records_office and M23 repair_proof_by_records_office
--    (both ship 0): the person who holds the right to the step confirms its papers. 1: the records office issues the evidence first.
--  * The rule in force is stamped on the record at each of these steps, always from the setting and never from what the writer sent, and the
--    database now makes the check itself while the stamp says so. Between these steps the stamp does not change.
--  * The step and its audit record are written by OperationsStore in one transaction, as before. Permissions, the second person, the recorded goods
--    receipt, the three-way match, the independent verifier and the calibration in date are not touched.
--  * Commissioning, calibration certificates and supplier qualification always need issued evidence.
-- The earlier service keeps working: it asks for the evidence in every case. Stored rows are not changed. Needs V1326 (hospital_setting).
BEGIN;
ALTER TABLE medicuria_operations.items ADD COLUMN records_office_proof_required boolean;
CREATE FUNCTION medicuria_operations.records_office_proof() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE step text; kind text; reference text;
BEGIN
 step:=CASE NEW.module_id||'|'||NEW.record_type||'|'||OLD.status||'|'||NEW.status
  WHEN 'M21|REQUISITION|ORDERED|RECEIVED' THEN 'RECEIVE'
  WHEN 'M21|REQUISITION|RECEIVED|MATCHED' THEN 'MATCH'
  WHEN 'M23|WORK_ORDER|WORK_ASSIGNED|WORK_COMPLETE_PENDING_VERIFICATION' THEN 'COMPLETE_WORK'
  WHEN 'M23|WORK_ORDER|WORK_COMPLETE_PENDING_VERIFICATION|WORK_VERIFIED' THEN 'VERIFY_WORK'
  WHEN 'M23|ASSET|MAINTENANCE|ACTIVE' THEN 'RETURN_TO_SERVICE' END;
 IF step IS NULL THEN NEW.records_office_proof_required:=OLD.records_office_proof_required; RETURN NEW; END IF;
 NEW.records_office_proof_required:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,NEW.module_id,
  CASE NEW.module_id WHEN 'M21' THEN 'delivery_proof_by_records_office' ELSE 'repair_proof_by_records_office' END,0)=1;
 IF NOT NEW.records_office_proof_required THEN RETURN NEW; END IF;
 kind:=CASE step WHEN 'RECEIVE' THEN 'purchase_receipt' WHEN 'MATCH' THEN 'invoice_matched' WHEN 'VERIFY_WORK' THEN 'calibration_safe' ELSE 'biomed_inspection' END;
 -- The verification names no reference of its own, as in the service.
 reference:=CASE step WHEN 'RECEIVE' THEN NEW.fields->>'receiptRef' WHEN 'MATCH' THEN NEW.fields->>'invoiceRef' WHEN 'VERIFY_WORK' THEN NULL ELSE NEW.fields->>'inspectionRef' END;
 IF step<>'VERIFY_WORK' AND reference IS NULL OR NOT EXISTS(SELECT 1 FROM medicuria_operations.external_evidence e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id
   AND e.item_id=NEW.id AND e.for_action=step AND e.expected_version=OLD.version AND e.evidence_kind=kind AND (step='VERIFY_WORK' OR e.external_ref=reference)
   AND e.approver_id<>OLD.created_by AND e.revoked_at IS NULL AND e.valid_from<=clock_timestamp() AND e.valid_until>clock_timestamp()) THEN
  RAISE EXCEPTION 'records_office_proof_missing' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.records_office_proof() FROM PUBLIC;
CREATE TRIGGER records_office_proof BEFORE UPDATE ON medicuria_operations.items
 FOR EACH ROW WHEN (NEW.module_id IN('M21','M23')) EXECUTE FUNCTION medicuria_operations.records_office_proof();
COMMIT;
