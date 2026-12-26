-- MEDICURIA V1640 (M23, additive): who confirms the first inspection of new equipment is a hospital setting.
--  * Until now putting equipment into service always waited for evidence issued by the records office, which no page can issue: new equipment could not
--    be used, nor repaired. Setting M23 commissioning_proof_by_records_office (ships 0): the technician who records the tests confirms them by their
--    reference. 1: the records office issues the evidence first, as before.
--  * The rule in force is stamped on the record at that step, always from the setting, and the database checks it while the stamp says so (V1399).
--  * The right to the step, the reference, the serial number, the place and the audit record are not touched. Accepting the equipment for use stays a
--    step of its own. Calibration certificates and supplier qualification always need issued evidence.
-- The earlier service keeps working: it asks for the evidence in every case. Stored rows are not changed. Needs V1399.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.records_office_proof() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE step text; kind text; reference text;
BEGIN
 step:=CASE NEW.module_id||'|'||NEW.record_type||'|'||OLD.status||'|'||NEW.status
  WHEN 'M21|REQUISITION|ORDERED|RECEIVED' THEN 'RECEIVE'
  WHEN 'M21|REQUISITION|RECEIVED|MATCHED' THEN 'MATCH'
  WHEN 'M23|WORK_ORDER|WORK_ASSIGNED|WORK_COMPLETE_PENDING_VERIFICATION' THEN 'COMPLETE_WORK'
  WHEN 'M23|WORK_ORDER|WORK_COMPLETE_PENDING_VERIFICATION|WORK_VERIFIED' THEN 'VERIFY_WORK'
  WHEN 'M23|ASSET|MAINTENANCE|ACTIVE' THEN 'RETURN_TO_SERVICE'
  WHEN 'M23|ASSET|REGISTERED|COMMISSIONED' THEN 'COMMISSION' END;
 IF step IS NULL THEN NEW.records_office_proof_required:=OLD.records_office_proof_required; RETURN NEW; END IF;
 NEW.records_office_proof_required:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,NEW.module_id,
  CASE WHEN step='COMMISSION' THEN 'commissioning_proof_by_records_office' WHEN NEW.module_id='M21' THEN 'delivery_proof_by_records_office' ELSE 'repair_proof_by_records_office' END,0)=1;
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
COMMIT;
