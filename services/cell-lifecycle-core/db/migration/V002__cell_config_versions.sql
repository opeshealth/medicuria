-- M39: versioned, maker-checker governed hospital-cell configuration (non-secret only; secrets stay opaque references).
-- Append-only: a "rollback" is a new version that copies an earlier version's content and is approved like any other.
CREATE TABLE medicuria_fleet.cell_configs(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, tenant_id uuid NOT NULL, target_cell uuid NOT NULL,
 version_no int NOT NULL CHECK(version_no>=1),
 config jsonb NOT NULL CHECK(jsonb_typeof(config)='object' AND octet_length(config::text)<=32768),
 config_hash char(64) NOT NULL CHECK(config_hash ~ '^[0-9a-f]{64}$'),
 based_on_version int CHECK(based_on_version IS NULL OR based_on_version>=1),
 reason varchar(300) NOT NULL CHECK(length(btrim(reason))>=5),
 status varchar(10) NOT NULL CHECK(status IN ('DRAFT','APPROVED','SUPERSEDED','REJECTED')),
 created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,target_cell,version_no),
 FOREIGN KEY(cell_id,facility_id,target_cell) REFERENCES medicuria_fleet.cells(cell_id,facility_id,id),
 CONSTRAINT config_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by),
 CONSTRAINT config_approved CHECK(status NOT IN ('APPROVED','SUPERSEDED') OR approved_by IS NOT NULL));
CREATE UNIQUE INDEX one_approved_config ON medicuria_fleet.cell_configs (cell_id,facility_id,target_cell) WHERE status='APPROVED';
CREATE FUNCTION medicuria_fleet.protect_cell_config() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm39_immutable_record: cell configurations are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF to_jsonb(NEW)-'status'-'approved_by'-'approved_at'-'version' IS DISTINCT FROM to_jsonb(OLD)-'status'-'approved_by'-'approved_at'-'version'
 THEN RAISE EXCEPTION 'm39_immutable_record: configuration content is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='DRAFT' AND NEW.status IN ('APPROVED','REJECTED')) OR (OLD.status='APPROVED' AND NEW.status='SUPERSEDED'))
 THEN RAISE EXCEPTION 'm39_invalid_transition: % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER cell_configs_protect BEFORE UPDATE OR DELETE ON medicuria_fleet.cell_configs FOR EACH ROW EXECUTE FUNCTION medicuria_fleet.protect_cell_config();
GRANT SELECT,INSERT,UPDATE ON medicuria_fleet.cell_configs TO medicuria_fleet_runtime;
ALTER TABLE medicuria_fleet.cell_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_fleet.cell_configs FORCE ROW LEVEL SECURITY;
CREATE POLICY fleet_scoped_access ON medicuria_fleet.cell_configs FOR ALL TO medicuria_fleet_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid
  AND (current_setting('medicuria.tenants',true)='*' OR tenant_id::text = ANY(string_to_array(current_setting('medicuria.tenants',true),','))))
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid
  AND (current_setting('medicuria.tenants',true)='*' OR tenant_id::text = ANY(string_to_array(current_setting('medicuria.tenants',true),','))));
