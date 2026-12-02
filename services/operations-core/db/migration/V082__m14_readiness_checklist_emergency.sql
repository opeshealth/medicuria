-- MEDICURIA V082 (M14, additive): pre-operative readiness, phase checklist responses, consent proofs, emergency exceptions.
-- Checklist CONTENT is facility configuration (m14_config_entries kind CHECKLIST_ITEM); nothing is seeded.
-- Consent proofs are issued by an independent consent system: the runtime role can only SELECT them (opaque references, no consent text).
BEGIN;
CREATE TABLE medicuria_operations.m14_consent_proofs(
 proof_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 external_ref varchar(160) NOT NULL CHECK(external_ref<>''), issuer_ref varchar(160) NOT NULL CHECK(issuer_ref<>''),
 valid_from timestamptz NOT NULL, valid_until timestamptz NOT NULL, revoked_at timestamptz,
 digest_sha256 char(64) NOT NULL CHECK(digest_sha256 ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(valid_until>valid_from),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 UNIQUE(cell_id,facility_id,case_id,external_ref)
);
CREATE TABLE medicuria_operations.m14_emergency_exceptions(
 exception_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 scope varchar(10) NOT NULL CHECK(scope IN('CONSENT','CHECKLIST')),
 phase varchar(10) CHECK(phase IN('SIGN_IN','TIME_OUT','SIGN_OUT')),
 reason_code varchar(80) NOT NULL, rationale varchar(1000) NOT NULL CHECK(length(btrim(rationale))>0),
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid, approved_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 CONSTRAINT m14_exc_phase CHECK((scope='CHECKLIST')=(phase IS NOT NULL)),
 CONSTRAINT m14_exc_independent CHECK(approved_by IS NULL OR approved_by<>recorded_by),
 CONSTRAINT m14_exc_approval_pair CHECK((approved_by IS NULL)=(approved_at IS NULL))
);
CREATE UNIQUE INDEX m14_exc_one_per_scope ON medicuria_operations.m14_emergency_exceptions(cell_id,facility_id,case_id,scope,COALESCE(phase,''));
CREATE FUNCTION medicuria_operations.m14_exception_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.approved_by IS NOT NULL THEN RAISE EXCEPTION 'm14_exception_must_start_unapproved'; END IF;
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id
                AND c.priority='EMERGENCY' AND c.state NOT IN('COMPLETED','CANCELLED')) THEN RAISE EXCEPTION 'm14_exception_requires_open_emergency_case'; END IF;
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='EMERGENCY_REASON' AND e.code=NEW.reason_code AND e.status='ACTIVE') THEN
   RAISE EXCEPTION 'm14_emergency_reason_not_configured'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND OLD.approved_by IS NULL AND NEW.approved_by IS NOT NULL
    AND ROW(NEW.exception_id,NEW.cell_id,NEW.facility_id,NEW.case_id,NEW.scope,NEW.phase,NEW.reason_code,NEW.rationale,NEW.recorded_by,NEW.recorded_at)
        IS NOT DISTINCT FROM ROW(OLD.exception_id,OLD.cell_id,OLD.facility_id,OLD.case_id,OLD.scope,OLD.phase,OLD.reason_code,OLD.rationale,OLD.recorded_by,OLD.recorded_at) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm14_exception_frozen' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m14_exception_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m14_emergency_exceptions FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_exception_guard();

CREATE TABLE medicuria_operations.m14_checklist_responses(
 response_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 phase varchar(10) NOT NULL CHECK(phase IN('SIGN_IN','TIME_OUT','SIGN_OUT')),
 item_code varchar(80) NOT NULL, result varchar(14) NOT NULL CHECK(result IN('CONFIRMED','NOT_APPLICABLE')),
 note varchar(500), recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 UNIQUE(cell_id,facility_id,case_id,phase,item_code),
 CONSTRAINT m14_na_needs_note CHECK(result='CONFIRMED' OR length(btrim(COALESCE(note,'')))>0)
);
CREATE FUNCTION medicuria_operations.m14_checklist_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE st varchar;
BEGIN
 SELECT state INTO st FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF NOT ((NEW.phase='SIGN_IN' AND st='BOOKED') OR (NEW.phase='TIME_OUT' AND st='PRE_OP_VERIFIED') OR (NEW.phase='SIGN_OUT' AND st='IN_PROCEDURE')) THEN
  RAISE EXCEPTION 'm14_checklist_wrong_case_state'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='CHECKLIST_ITEM'
               AND e.code=NEW.item_code AND e.phase=NEW.phase AND e.status='ACTIVE') THEN RAISE EXCEPTION 'm14_checklist_item_not_configured'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_checklist_guard BEFORE INSERT ON medicuria_operations.m14_checklist_responses FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_checklist_guard();
CREATE TRIGGER m14_checklist_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_checklist_responses FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

-- Single source of truth for "is this checklist phase satisfied": OK | NOT_CONFIGURED | INCOMPLETE. An APPROVED emergency CHECKLIST exception for the phase waives it.
CREATE FUNCTION medicuria_operations.m14_phase_status(p_cell uuid,p_fac uuid,p_case uuid,p_phase text) RETURNS text LANGUAGE plpgsql STABLE AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m14_emergency_exceptions x WHERE x.cell_id=p_cell AND x.facility_id=p_fac AND x.case_id=p_case
           AND x.scope='CHECKLIST' AND x.phase=p_phase AND x.approved_by IS NOT NULL) THEN RETURN 'OK'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=p_cell AND e.facility_id=p_fac AND e.kind='CHECKLIST_ITEM' AND e.phase=p_phase AND e.status='ACTIVE') THEN
  RETURN 'NOT_CONFIGURED'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=p_cell AND e.facility_id=p_fac AND e.kind='CHECKLIST_ITEM' AND e.phase=p_phase AND e.status='ACTIVE'
           AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_checklist_responses r WHERE r.cell_id=p_cell AND r.facility_id=p_fac AND r.case_id=p_case AND r.phase=p_phase AND r.item_code=e.code)) THEN
  RETURN 'INCOMPLETE'; END IF;
 RETURN 'OK';
END $f$;

CREATE TABLE medicuria_operations.m14_readiness_reviews(
 review_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 reviewer_id uuid NOT NULL,
 identity_confirmed boolean NOT NULL CHECK(identity_confirmed),
 confirmed_laterality varchar(14) NOT NULL,
 consent_proof_id uuid REFERENCES medicuria_operations.m14_consent_proofs(proof_id),
 consent_exception_id uuid REFERENCES medicuria_operations.m14_emergency_exceptions(exception_id),
 investigations_note varchar(1000), equipment_note varchar(1000),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 CONSTRAINT m14_review_consent CHECK((consent_proof_id IS NULL)<>(consent_exception_id IS NULL))
);
CREATE FUNCTION medicuria_operations.m14_review_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE c medicuria_operations.m14_cases%ROWTYPE;
BEGIN
 SELECT * INTO c FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF c.state<>'BOOKED' THEN RAISE EXCEPTION 'm14_review_wrong_case_state'; END IF;
 IF NEW.confirmed_laterality<>c.laterality THEN RAISE EXCEPTION 'm14_site_mismatch'; END IF;
 IF NEW.consent_proof_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_consent_proofs p WHERE p.proof_id=NEW.consent_proof_id
    AND p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.case_id=NEW.case_id AND p.revoked_at IS NULL
    AND clock_timestamp()>=p.valid_from AND clock_timestamp()<p.valid_until) THEN RAISE EXCEPTION 'm14_consent_proof_invalid'; END IF;
 IF NEW.consent_exception_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_emergency_exceptions x WHERE x.exception_id=NEW.consent_exception_id
    AND x.cell_id=NEW.cell_id AND x.facility_id=NEW.facility_id AND x.case_id=NEW.case_id AND x.scope='CONSENT' AND x.approved_by IS NOT NULL) THEN
  RAISE EXCEPTION 'm14_consent_exception_not_approved'; END IF;
 IF medicuria_operations.m14_phase_status(NEW.cell_id,NEW.facility_id,NEW.case_id,'SIGN_IN')<>'OK' THEN RAISE EXCEPTION 'm14_sign_in_not_complete'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_review_guard BEFORE INSERT ON medicuria_operations.m14_readiness_reviews FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_review_guard();
CREATE TRIGGER m14_review_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_readiness_reviews FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['m14_consent_proofs','m14_emergency_exceptions','m14_checklist_responses','m14_readiness_reviews'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY m14_scoped ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
 END LOOP;
END $$;
GRANT SELECT ON medicuria_operations.m14_consent_proofs TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m14_emergency_exceptions TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m14_checklist_responses TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m14_readiness_reviews TO medicuria_operations_runtime;
COMMIT;
