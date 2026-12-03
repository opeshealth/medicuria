BEGIN;
CREATE FUNCTION medicuria_insurance.immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm20_immutable_history' USING ERRCODE='23514';END $f$;
DO $t$ DECLARE tbl text;BEGIN
 FOREACH tbl IN ARRAY ARRAY['eligibility_checks','authorization_services','claim_versions','claim_validations','settlements',
  'transition_events','audit_events','outbox'] LOOP
  EXECUTE format('CREATE TRIGGER m20_immutable BEFORE UPDATE OR DELETE ON medicuria_insurance.%I
   FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.immutable()',tbl);
 END LOOP;
END $t$;
CREATE FUNCTION medicuria_insurance.no_delete() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm20_delete_denied' USING ERRCODE='23514';END $f$;
DO $t$ DECLARE tbl text;BEGIN
 FOREACH tbl IN ARRAY ARRAY['payers','payer_rules','coverages','authorizations','claims','adjudications','appeals','commands'] LOOP
  EXECUTE format('CREATE TRIGGER m20_no_delete BEFORE DELETE ON medicuria_insurance.%I
   FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.no_delete()',tbl);
 END LOOP;
END $t$;

CREATE FUNCTION medicuria_insurance.payer_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.name,NEW.created_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.name,OLD.created_by,OLD.created_at)
  OR NOT((OLD.status='DRAFT' AND NEW.status='ACTIVE') OR (OLD.status='ACTIVE' AND NEW.status='SUSPENDED')
         OR (OLD.status='SUSPENDED' AND NEW.status='ACTIVE'))
 THEN RAISE EXCEPTION 'm20_invalid_payer_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_payer_guard BEFORE UPDATE ON medicuria_insurance.payers
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.payer_guard();

CREATE FUNCTION medicuria_insurance.rule_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.retired_at IS NOT NULL OR NEW.retired_at IS NULL OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.payer_id,NEW.rule_kind,
  NEW.code_system,NEW.code,NEW.description,NEW.requires_authorization,NEW.created_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.payer_id,OLD.rule_kind,OLD.code_system,OLD.code,OLD.description,
  OLD.requires_authorization,OLD.created_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm20_rule_is_append_only' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_rule_guard BEFORE UPDATE ON medicuria_insurance.payer_rules
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.rule_guard();

CREATE FUNCTION medicuria_insurance.coverage_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR OLD.status='ENDED' OR NEW.status<>'ENDED' OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,
  NEW.patient_ref,NEW.payer_id,NEW.policy_ref,NEW.member_ref,NEW.holder_ref,NEW.coverage_from,NEW.created_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.payer_id,OLD.policy_ref,OLD.member_ref,
  OLD.holder_ref,OLD.coverage_from,OLD.created_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm20_coverage_is_immutable_except_ending' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_coverage_guard BEFORE UPDATE ON medicuria_insurance.coverages
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.coverage_guard();

CREATE FUNCTION medicuria_insurance.authorization_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.encounter_ref,NEW.coverage_id,
  NEW.payer_id,NEW.eligibility_id,NEW.requested_from,NEW.requested_to,NEW.estimate_minor,NEW.currency,NEW.clinical_support_ref,
  NEW.clinical_support_sha256,NEW.created_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.encounter_ref,OLD.coverage_id,OLD.payer_id,
  OLD.eligibility_id,OLD.requested_from,OLD.requested_to,OLD.estimate_minor,OLD.currency,OLD.clinical_support_ref,
  OLD.clinical_support_sha256,OLD.created_by,OLD.created_at)
  OR NOT((OLD.status='DRAFT' AND NEW.status IN('SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN('APPROVED','DENIED'))
         OR (OLD.status='APPROVED' AND NEW.status IN('EXPIRED','CANCELLED')))
 THEN RAISE EXCEPTION 'm20_invalid_authorization_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_authorization_guard BEFORE UPDATE ON medicuria_insurance.authorizations
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.authorization_guard();

CREATE FUNCTION medicuria_insurance.claim_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.encounter_ref,NEW.coverage_id,
  NEW.payer_id,NEW.prepared_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.encounter_ref,OLD.coverage_id,OLD.payer_id,
  OLD.prepared_by,OLD.created_at)
  OR NEW.claim_version<OLD.claim_version
  OR (NEW.claim_version>OLD.claim_version AND NOT(OLD.status IN('DRAFT','VALIDATED') AND NEW.status='DRAFT' AND NEW.claim_version=OLD.claim_version+1))
  OR (OLD.status IN('SUBMITTED','ADJUDICATED','APPEALED','SETTLED') AND (NEW.claim_version<>OLD.claim_version OR NEW.total_minor<>OLD.total_minor))
  OR NOT((OLD.status='DRAFT' AND NEW.status IN('DRAFT','VALIDATED','CANCELLED')) OR (OLD.status='VALIDATED' AND NEW.status IN('DRAFT','SUBMITTED','CANCELLED'))
         OR (OLD.status='SUBMITTED' AND NEW.status='ADJUDICATED') OR (OLD.status='ADJUDICATED' AND NEW.status IN('APPEALED','SETTLED'))
         OR (OLD.status='APPEALED' AND NEW.status='ADJUDICATED'))
 THEN RAISE EXCEPTION 'm20_invalid_claim_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_claim_guard BEFORE UPDATE ON medicuria_insurance.claims
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.claim_guard();

CREATE FUNCTION medicuria_insurance.adjudication_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.status<>'RECORDED' OR NEW.status<>'CONFIRMED' OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.claim_id,NEW.claim_version,
  NEW.outcome,NEW.approved_minor,NEW.denied_lines,NEW.remittance_ref,NEW.response_sha256,NEW.recorded_by,NEW.recorded_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.claim_id,OLD.claim_version,OLD.outcome,OLD.approved_minor,
  OLD.denied_lines,OLD.remittance_ref,OLD.response_sha256,OLD.recorded_by,OLD.recorded_at)
 THEN RAISE EXCEPTION 'm20_adjudication_is_immutable_once_recorded' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_adjudication_guard BEFORE UPDATE ON medicuria_insurance.adjudications
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.adjudication_guard();

CREATE FUNCTION medicuria_insurance.appeal_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.status<>'SUBMITTED' OR NEW.status<>'DECIDED' OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.claim_id,NEW.adjudication_id,
  NEW.ground_code,NEW.evidence,NEW.submitted_by,NEW.receipt_ref,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.claim_id,OLD.adjudication_id,OLD.ground_code,OLD.evidence,
  OLD.submitted_by,OLD.receipt_ref,OLD.created_at)
 THEN RAISE EXCEPTION 'm20_appeal_is_immutable_once_decided' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_appeal_guard BEFORE UPDATE ON medicuria_insurance.appeals
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.appeal_guard();

DO $r$ DECLARE fn text;BEGIN
 FOREACH fn IN ARRAY ARRAY['immutable','no_delete','payer_guard','rule_guard','coverage_guard','authorization_guard',
  'claim_guard','adjudication_guard','appeal_guard'] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION medicuria_insurance.%I() FROM PUBLIC',fn);
 END LOOP;
END $r$;
COMMIT;
