-- M19 V170: the facility's routine clearance policy. Same maker-checker life cycle as the other M19 settings. Only m19:config_approve activates one.
-- Without an ACTIVE policy the documented defaults apply: check on; insurance, credit and exemption accepted; coverage up to 366 days; no credit ceiling.
-- A policy never turns a dispute, a partial payment or an unverified payment into a clearance, and never changes a debt.
BEGIN;
CREATE TABLE medicuria_operations.m19_clearance_policies(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 policy_id uuid NOT NULL,
 routine_check boolean NOT NULL,
 accept_insurance boolean NOT NULL,accept_credit boolean NOT NULL,accept_exemption boolean NOT NULL,
 max_coverage_days int NOT NULL CHECK(max_coverage_days BETWEEN 1 AND 366),
 credit_currency char(3) CHECK(credit_currency ~ '^[A-Z]{3}$'),
 max_credit_minor bigint CHECK(max_credit_minor>0),
 basis_ref varchar(160) NOT NULL CHECK(length(btrim(basis_ref))>0),
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,policy_id),
 CONSTRAINT m19_clp_credit CHECK((credit_currency IS NULL)=(max_credit_minor IS NULL)),
 CONSTRAINT m19_clp_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_clp_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
CREATE UNIQUE INDEX m19_clp_one_active ON medicuria_operations.m19_clearance_policies(cell_id,facility_id) WHERE status='ACTIVE';
CREATE FUNCTION medicuria_operations.m19_clearance_policy_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_clearance_policy_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'DRAFT' THEN RAISE EXCEPTION 'm19_clearance_policy_starts_draft' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.cell_id,NEW.facility_id,NEW.policy_id,NEW.routine_check,NEW.accept_insurance,NEW.accept_credit,NEW.accept_exemption,NEW.max_coverage_days,NEW.credit_currency,NEW.max_credit_minor,NEW.basis_ref,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.policy_id,OLD.routine_check,OLD.accept_insurance,OLD.accept_credit,OLD.accept_exemption,OLD.max_coverage_days,OLD.credit_currency,OLD.max_credit_minor,OLD.basis_ref,OLD.created_by,OLD.created_at)
    OR (OLD.approved_by IS NOT NULL AND NEW.approved_by IS DISTINCT FROM OLD.approved_by)
    OR NOT((OLD.status='DRAFT' AND NEW.status='ACTIVE') OR (OLD.status='ACTIVE' AND NEW.status='RETIRED')) THEN
  RAISE EXCEPTION 'm19_clearance_policy_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_clearance_policy_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m19_clearance_policies
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_clearance_policy_guard();
CREATE TRIGGER m19_clearance_policies_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_clearance_policies
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
ALTER TABLE medicuria_operations.m19_clearance_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m19_clearance_policies FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m19_clearance_policies FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_clearance_policies FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_clearance_policies TO medicuria_operations_runtime;
COMMIT;
