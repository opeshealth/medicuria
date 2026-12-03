-- V004: M32-S02 capture fields, EXPIRED and SUPERSEDED directive states, and re-evaluation of authorized disclosures.
-- A disclosure authorized under a directive that later ends moves to REVIEW_REQUIRED, so the authorization stops standing on its own.
-- Nothing already released is undone here; the record shows that the basis ended.
BEGIN;
ALTER TABLE medicuria_privacy.directives
 ADD COLUMN evidence_ref varchar(160),
 ADD COLUMN interpreter_ref varchar(160),
 ADD COLUMN withdrawal_ref varchar(160),
 ADD COLUMN expired_at timestamptz,
 ADD COLUMN superseded_by uuid,
 ADD CONSTRAINT m32_superseded_by_fk FOREIGN KEY(cell_id,facility_id,superseded_by) REFERENCES medicuria_privacy.directives(cell_id,facility_id,id),
 ADD CONSTRAINT m32_superseded_by_other CHECK(superseded_by IS NULL OR superseded_by<>id);
ALTER TABLE medicuria_privacy.directives DROP CONSTRAINT directives_status_check;
ALTER TABLE medicuria_privacy.directives ADD CONSTRAINT directives_status_check
 CHECK(status IN ('DRAFT','VERIFIED','ACTIVE','REVOKED','EXPIRED','SUPERSEDED'));
ALTER TABLE medicuria_privacy.directives
 ADD CONSTRAINT m32_expired_consistent CHECK((status='EXPIRED')=(expired_at IS NOT NULL)),
 ADD CONSTRAINT m32_superseded_consistent CHECK((status='SUPERSEDED')=(superseded_by IS NOT NULL)),
 ADD CONSTRAINT m32_ended_was_active CHECK(status NOT IN ('EXPIRED','SUPERSEDED') OR activated_by IS NOT NULL);

CREATE OR REPLACE FUNCTION medicuria_privacy.directive_transition_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'privacy_directive_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.purpose,NEW.recipient,NEW.operation,NEW.effective_at,NEW.expires_at,
  NEW.creator_id,NEW.created_at,NEW.evidence_ref,NEW.interpreter_ref,NEW.withdrawal_ref)
 IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.purpose,OLD.recipient,OLD.operation,OLD.effective_at,OLD.expires_at,
  OLD.creator_id,OLD.created_at,OLD.evidence_ref,OLD.interpreter_ref,OLD.withdrawal_ref)
 OR NEW.version<>OLD.version+1 OR
 NOT ((OLD.status='DRAFT' AND NEW.status='VERIFIED') OR
      (OLD.status='VERIFIED' AND NEW.status='ACTIVE') OR
      (OLD.status='ACTIVE' AND NEW.status IN ('REVOKED','EXPIRED','SUPERSEDED')))
 OR (OLD.verified_by IS NOT NULL AND NEW.verified_by IS DISTINCT FROM OLD.verified_by)
 OR (OLD.activated_by IS NOT NULL AND NEW.activated_by IS DISTINCT FROM OLD.activated_by)
 OR (OLD.proof_id IS NOT NULL AND NEW.proof_id IS DISTINCT FROM OLD.proof_id) THEN
  RAISE EXCEPTION 'privacy_directive_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;

ALTER TABLE medicuria_privacy.disclosures ALTER COLUMN status TYPE varchar(16);
ALTER TABLE medicuria_privacy.disclosures DROP CONSTRAINT disclosures_status_check;
ALTER TABLE medicuria_privacy.disclosures ADD CONSTRAINT disclosures_status_check
 CHECK(status IN ('PENDING','AUTHORIZED','DENIED','REVIEW_REQUIRED'));
ALTER TABLE medicuria_privacy.disclosures ADD CONSTRAINT m32_review_required_has_reason CHECK(status<>'REVIEW_REQUIRED' OR reason IS NOT NULL);

CREATE OR REPLACE FUNCTION medicuria_privacy.disclosure_transition_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'privacy_disclosure_no_delete' USING ERRCODE='23514';END IF;
 IF NOT ((OLD.status='PENDING' AND NEW.status IN('AUTHORIZED','DENIED')) OR
         (OLD.status='AUTHORIZED' AND NEW.status='REVIEW_REQUIRED') OR
         (OLD.status='REVIEW_REQUIRED' AND NEW.status IN('AUTHORIZED','DENIED'))) OR
 NEW.version<>OLD.version+1 OR
 ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.directive_id,NEW.purpose,
 NEW.recipient,NEW.operation,NEW.record_class,NEW.requester_id,NEW.created_at)
 IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.directive_id,OLD.purpose,
 OLD.recipient,OLD.operation,OLD.record_class,OLD.requester_id,OLD.created_at) THEN
  RAISE EXCEPTION 'privacy_disclosure_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_privacy.directive_transition_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.disclosure_transition_guard() FROM PUBLIC;
COMMIT;
