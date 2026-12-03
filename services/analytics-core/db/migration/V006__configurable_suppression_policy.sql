-- M28: governed, configurable disclosure-control thresholds.
-- Before this migration the minimum cell size floor (5) for patient-level domains was a hard-coded CHECK and the minimum number of
-- contributing facilities (3) a Java constant. Neither number is sourced from an approved policy. They are now a maker-checker
-- governed policy per cell, facility and domain. When no APPROVED policy exists the legacy conservative defaults (5 / 3) still apply,
-- so behaviour stays fail-closed; a policy can be approved to raise or (with a recorded governance reference) change them.
CREATE TABLE medicuria_analytics.suppression_policies(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 domain varchar(10) NOT NULL CHECK(domain IN ('OPERATIONS','CLINICAL','FINANCIAL')),
 version_no int NOT NULL CHECK(version_no>=1),
 min_cell_floor int NOT NULL CHECK(min_cell_floor BETWEEN 1 AND 1000),
 min_facilities int NOT NULL CHECK(min_facilities BETWEEN 2 AND 1000),   -- one facility is not an aggregate
 governance_ref varchar(200) NOT NULL CHECK(length(btrim(governance_ref))>0),
 status varchar(10) NOT NULL CHECK(status IN ('DRAFT','APPROVED','RETIRED','REJECTED')),
 created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,domain,version_no),
 CONSTRAINT policy_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by),
 CONSTRAINT policy_approved CHECK(status NOT IN ('APPROVED','RETIRED') OR approved_by IS NOT NULL));
CREATE UNIQUE INDEX one_approved_policy ON medicuria_analytics.suppression_policies (cell_id,facility_id,domain) WHERE status='APPROVED';
CREATE TRIGGER suppression_policies_protect BEFORE UPDATE OR DELETE ON medicuria_analytics.suppression_policies
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.protect_definition();
GRANT SELECT,INSERT,UPDATE ON medicuria_analytics.suppression_policies TO medicuria_analytics_runtime;
ALTER TABLE medicuria_analytics.suppression_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_analytics.suppression_policies FORCE ROW LEVEL SECURITY;
CREATE POLICY analytics_scoped_access ON medicuria_analytics.suppression_policies FOR ALL TO medicuria_analytics_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);

-- The unconditional floor of 5 moves from a table CHECK into a trigger that consults the approved policy (default 5 when none).
ALTER TABLE medicuria_analytics.metric_definitions DROP CONSTRAINT clinical_min_cell;
CREATE FUNCTION medicuria_analytics.enforce_min_cell_floor() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE floor_value int;
BEGIN
 SELECT p.min_cell_floor INTO floor_value FROM medicuria_analytics.suppression_policies p
  WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.domain=NEW.domain AND p.status='APPROVED';
 IF floor_value IS NULL THEN floor_value:=CASE WHEN NEW.domain='FINANCIAL' THEN 1 ELSE 5 END; END IF;
 IF NEW.min_cell<floor_value THEN
  RAISE EXCEPTION 'm28_min_cell_below_policy_floor: % < %',NEW.min_cell,floor_value USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER metric_definitions_min_cell BEFORE INSERT ON medicuria_analytics.metric_definitions
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.enforce_min_cell_floor();
