-- MEDICURIA M33 account guard for the lifecycle (m33_account_lifecycle_v1.sql). ADDITIVE. Apply after it, as the owner.
-- m33_screens_v1.sql froze every account once verified, so SUSPEND, CLOSE, REACTIVATE and CHANGE_JOB were refused (INVALID_TRANSITION,
-- ACCOUNT_IMMUTABLE). This guard keeps identity fields frozen and allows only the lifecycle's own moves:
--   PENDING_VERIFICATION -> ACTIVE | REJECTED (verification, sets verified_by/verified_at)
--   ACTIVE -> SUSPENDED | CLOSED, SUSPENDED -> ACTIVE | CLOSED
--   ACTIVE, unchanged status: roles and organization (an approved CHANGE_JOB)
-- REJECTED and CLOSED are final. The functions that make these moves check authority, maker-checker and audit.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_identity.m33s_account_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.account_id,NEW.cell_id,NEW.facility_id,NEW.subject_id,NEW.evidence_ref,NEW.contact_ref,NEW.employment_ref,NEW.expires_at,NEW.submitted_by)
  IS DISTINCT FROM (OLD.account_id,OLD.cell_id,OLD.facility_id,OLD.subject_id,OLD.evidence_ref,OLD.contact_ref,OLD.employment_ref,OLD.expires_at,OLD.submitted_by) THEN
  RAISE EXCEPTION 'ACCOUNT_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF OLD.status='PENDING_VERIFICATION' THEN
  IF (NEW.roles,NEW.organization) IS DISTINCT FROM (OLD.roles,OLD.organization) THEN RAISE EXCEPTION 'ACCOUNT_IMMUTABLE' USING ERRCODE='55000'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.verified_by,NEW.verified_at) IS DISTINCT FROM (OLD.verified_by,OLD.verified_at) THEN RAISE EXCEPTION 'ACCOUNT_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF NEW.status=OLD.status THEN
  IF OLD.status<>'ACTIVE' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.roles,NEW.organization) IS DISTINCT FROM (OLD.roles,OLD.organization) THEN RAISE EXCEPTION 'ACCOUNT_IMMUTABLE' USING ERRCODE='55000'; END IF;
 IF NOT ((OLD.status='ACTIVE' AND NEW.status IN('SUSPENDED','CLOSED')) OR (OLD.status='SUSPENDED' AND NEW.status IN('ACTIVE','CLOSED'))) THEN
  RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
COMMIT;
