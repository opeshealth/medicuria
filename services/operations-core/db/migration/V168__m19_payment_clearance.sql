-- M19 V168: routine payment clearance of one visit (product-owner decision 1, 2026-12-03).
-- The clearance state is always derived from the local ledger; m19_clearance_decisions keeps the append-only history of its changes.
-- Clearance never writes to the ledger: an uncleared amount stays owed, whatever the care decision was.
BEGIN;
ALTER TABLE medicuria_operations.m19_accounts ADD COLUMN visit_ref uuid;   -- M03 triage case; opaque reference, no patient data
CREATE UNIQUE INDEX m19_account_one_per_visit ON medicuria_operations.m19_accounts(cell_id,facility_id,visit_ref) WHERE visit_ref IS NOT NULL;
-- a later visit must be able to open its own account while an earlier visit still has debt
DROP INDEX medicuria_operations.m19_account_one_open;
CREATE UNIQUE INDEX m19_account_one_open ON medicuria_operations.m19_accounts
 (cell_id,facility_id,patient_ref,COALESCE(encounter_ref,visit_ref,'00000000-0000-0000-0000-000000000000'::uuid)) WHERE status='OPEN';
CREATE FUNCTION medicuria_operations.m19_account_visit_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.visit_ref IS NOT NULL AND NEW.visit_ref IS DISTINCT FROM OLD.visit_ref THEN
  RAISE EXCEPTION 'm19_account_visit_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_account_visit_frozen BEFORE UPDATE ON medicuria_operations.m19_accounts
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_account_visit_guard();

-- Approved credit (a limit in the account currency) or approved exemption (the whole visit). Maker and approver differ.
CREATE TABLE medicuria_operations.m19_coverages(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 coverage_id uuid NOT NULL,
 account_id uuid NOT NULL,
 kind varchar(10) NOT NULL CHECK(kind IN('CREDIT','EXEMPTION')),
 limit_minor bigint CHECK(limit_minor>0),
 basis_ref varchar(160) NOT NULL CHECK(length(btrim(basis_ref))>0),
 valid_until timestamptz NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'REQUESTED' CHECK(status IN('REQUESTED','APPROVED','REJECTED','REVOKED')),
 requested_by uuid NOT NULL,requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,decided_at timestamptz,decision_note varchar(240),
 revoked_by uuid,revoked_at timestamptz,revoke_reason varchar(240),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,coverage_id),
 FOREIGN KEY(cell_id,facility_id,account_id) REFERENCES medicuria_operations.m19_accounts(cell_id,facility_id,account_id),
 CONSTRAINT m19_coverage_limit_shape CHECK((kind='CREDIT')=(limit_minor IS NOT NULL)),
 CONSTRAINT m19_coverage_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT m19_coverage_decided_shape CHECK((status='REQUESTED')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 CONSTRAINT m19_coverage_revoked_shape CHECK((status='REVOKED')=(revoked_by IS NOT NULL AND revoked_at IS NOT NULL AND revoke_reason IS NOT NULL))
);
-- no duplicate coverage: one open request or approval per account
CREATE UNIQUE INDEX m19_coverage_one_live ON medicuria_operations.m19_coverages(cell_id,facility_id,account_id) WHERE status IN('REQUESTED','APPROVED');
CREATE FUNCTION medicuria_operations.m19_coverage_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_coverage_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'REQUESTED' OR NEW.version<>1 THEN RAISE EXCEPTION 'm19_coverage_must_start_requested' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.cell_id,NEW.facility_id,NEW.coverage_id,NEW.account_id,NEW.kind,NEW.limit_minor,NEW.basis_ref,NEW.valid_until,NEW.requested_by,NEW.requested_at)
    IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.coverage_id,OLD.account_id,OLD.kind,OLD.limit_minor,OLD.basis_ref,OLD.valid_until,OLD.requested_by,OLD.requested_at)
    OR (OLD.decided_by IS NOT NULL AND (NEW.decided_by,NEW.decided_at,NEW.decision_note) IS DISTINCT FROM (OLD.decided_by,OLD.decided_at,OLD.decision_note)) THEN
  RAISE EXCEPTION 'm19_coverage_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NOT((OLD.status='REQUESTED' AND NEW.status IN('APPROVED','REJECTED')) OR (OLD.status='APPROVED' AND NEW.status='REVOKED')) OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_coverage_invalid_transition' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_coverage_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m19_coverages
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_coverage_guard();

-- Independent check of a non-cash payment that no gateway confirmed (statement or provider evidence). Append-only.
CREATE TABLE medicuria_operations.m19_payment_verifications(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 payment_id uuid NOT NULL,
 evidence_ref varchar(160) NOT NULL CHECK(length(btrim(evidence_ref))>0),
 verified_by uuid NOT NULL,verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,payment_id),
 FOREIGN KEY(cell_id,facility_id,payment_id) REFERENCES medicuria_operations.m19_payments(cell_id,facility_id,payment_id)
);
CREATE FUNCTION medicuria_operations.m19_verification_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE p medicuria_operations.m19_payments%ROWTYPE;
BEGIN
 SELECT * INTO p FROM medicuria_operations.m19_payments WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND payment_id=NEW.payment_id;
 IF p.status IS DISTINCT FROM 'CONFIRMED' OR p.created_by=NEW.verified_by THEN
  RAISE EXCEPTION 'm19_verification_not_allowed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_verification_guard BEFORE INSERT ON medicuria_operations.m19_payment_verifications
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_verification_guard();

CREATE TABLE medicuria_operations.m19_clearance_decisions(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 account_id uuid NOT NULL,
 version bigint NOT NULL CHECK(version>=1),
 state varchar(24) NOT NULL,
 cleared boolean NOT NULL,
 obligation_minor bigint NOT NULL,confirmed_minor bigint NOT NULL,unverified_minor bigint NOT NULL,insured_minor bigint NOT NULL,
 currency char(3) NOT NULL,
 coverage_id uuid,
 decided_by uuid NOT NULL,decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 PRIMARY KEY(cell_id,facility_id,account_id,version),
 FOREIGN KEY(cell_id,facility_id,account_id) REFERENCES medicuria_operations.m19_accounts(cell_id,facility_id,account_id),
 FOREIGN KEY(cell_id,facility_id,coverage_id) REFERENCES medicuria_operations.m19_coverages(cell_id,facility_id,coverage_id),
 CONSTRAINT m19_clearance_matrix CHECK((state IN('PAID','INSURED','CREDIT','EXEMPT') AND cleared) OR (state IN('NO_CHARGE','UNPAID','PARTIAL','DISPUTED','UNVERIFIED_ELECTRONIC') AND NOT cleared))
);

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_payment_verifications','m19_clearance_decisions'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation()',t||'_append_only',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['m19_coverages','m19_payment_verifications','m19_clearance_decisions'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_operations.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation()',t||'_notrunc',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
 END LOOP;
END $g$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_coverages TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m19_payment_verifications,medicuria_operations.m19_clearance_decisions TO medicuria_operations_runtime;
COMMIT;
