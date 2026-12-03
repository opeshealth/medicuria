-- V002: M40 backup/recovery objectives as configurable, independently approved, versioned policy records.
-- No objective value is shipped or assumed: every number is supplied by the facility and approved by a second person.
-- Staleness and drill alarms are derived at read time against the ACTIVE policy; with no active policy the posture is UNKNOWN (fail closed).
BEGIN;
CREATE TABLE medicuria_reliability.backup_policies(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 basis_ref varchar(160) NOT NULL CHECK(length(btrim(basis_ref))>=3),
 rpo_objective_seconds bigint NOT NULL CHECK(rpo_objective_seconds>0),
 rto_objective_seconds bigint NOT NULL CHECK(rto_objective_seconds>0),
 max_verified_backup_age_seconds bigint NOT NULL CHECK(max_verified_backup_age_seconds>0),
 drill_interval_seconds bigint NOT NULL CHECK(drill_interval_seconds>0),
 status varchar(8) NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL, approved_by uuid, retired_by uuid,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CONSTRAINT policy_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by),
 CONSTRAINT policy_draft_unapproved CHECK((status='DRAFT')=(approved_by IS NULL)),
 CONSTRAINT policy_retired_has_actor CHECK((status='RETIRED')=(retired_by IS NOT NULL)));
CREATE UNIQUE INDEX one_active_backup_policy ON medicuria_reliability.backup_policies (cell_id,facility_id) WHERE status='ACTIVE';
CREATE FUNCTION medicuria_reliability.protect_backup_policy() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR NEW.version<>OLD.version+1
    OR to_jsonb(NEW)-'status'-'approved_by'-'retired_by'-'version'-'updated_at' IS DISTINCT FROM to_jsonb(OLD)-'status'-'approved_by'-'retired_by'-'version'-'updated_at'
    OR NOT ((OLD.status='DRAFT' AND NEW.status='ACTIVE') OR (OLD.status='ACTIVE' AND NEW.status='RETIRED'))
    OR (OLD.approved_by IS NOT NULL AND NEW.approved_by IS DISTINCT FROM OLD.approved_by)
 THEN RAISE EXCEPTION 'm40_invalid_transition: backup policy' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER backup_policies_protect BEFORE UPDATE OR DELETE ON medicuria_reliability.backup_policies
 FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.protect_backup_policy();
ALTER TABLE medicuria_reliability.backup_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_reliability.backup_policies FORCE ROW LEVEL SECURITY;
CREATE POLICY reliability_scoped_access ON medicuria_reliability.backup_policies FOR ALL TO medicuria_reliability_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_reliability.backup_policies TO medicuria_reliability_runtime;
REVOKE ALL ON FUNCTION medicuria_reliability.protect_backup_policy() FROM PUBLIC;
COMMIT;
