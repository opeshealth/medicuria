-- MEDICURIA V210 (M15, additive): administrators propose blood bank authority rows (storage location, screening rule, compatibility rule) and the
-- revocation of an existing row from the M15 settings screen. A proposal does nothing by itself. Only a DIFFERENT person decides it; an approval
-- writes the authority row with approved_by = that person in the same transaction. The proposal row is the permanent audit record: its content is
-- frozen, only the one decision can be added, and it can never be deleted. No screening test, result, blood group, crossmatch rule or validity
-- period is added here: the tables stay empty until the hospital enters reviewed values and a second person approves them (Issue #71 stays open).
BEGIN;
CREATE TABLE medicuria_operations.blood_policy_proposals(
 proposal_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(16) NOT NULL CHECK(kind IN('STORAGE','SCREENING','COMPATIBILITY')),
 action varchar(8) NOT NULL CHECK(action IN('ADD','REVOKE')),
 target_policy_id uuid,
 body jsonb NOT NULL CHECK(jsonb_typeof(body)='object' AND octet_length(body::text)<=4096),
 source_ref varchar(160) NOT NULL CHECK(char_length(btrim(source_ref)) BETWEEN 3 AND 160),
 valid_from timestamptz,
 valid_until timestamptz,
 proposed_by uuid NOT NULL,
 command_id uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status varchar(10) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','APPROVED','REJECTED')),
 decided_by uuid,
 decided_at timestamptz,
 decision_note varchar(300),
 row_version integer NOT NULL DEFAULT 1 CHECK(row_version>=1),
 UNIQUE(cell_id,facility_id,proposed_by,command_id),
 CHECK((action='ADD')=(target_policy_id IS NULL)),
 CHECK(action='REVOKE' OR (valid_from IS NOT NULL AND valid_until IS NOT NULL AND valid_until>valid_from)),
 CHECK((status='PROPOSED')=(decided_by IS NULL AND decided_at IS NULL)),
 CONSTRAINT blood_policy_second_person CHECK(decided_by IS NULL OR decided_by<>proposed_by)
);
CREATE INDEX blood_policy_proposals_open ON medicuria_operations.blood_policy_proposals(cell_id,facility_id,proposed_at DESC);
CREATE FUNCTION medicuria_operations.blood_policy_proposal_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'blood policy proposals are permanent' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='PROPOSED' AND NEW.status IN('APPROVED','REJECTED') AND NEW.row_version=OLD.row_version+1
    AND ROW(NEW.proposal_id,NEW.cell_id,NEW.facility_id,NEW.kind,NEW.action,NEW.target_policy_id,NEW.body,NEW.source_ref,NEW.valid_from,NEW.valid_until,NEW.proposed_by,NEW.command_id,NEW.proposed_at)
        IS NOT DISTINCT FROM
        ROW(OLD.proposal_id,OLD.cell_id,OLD.facility_id,OLD.kind,OLD.action,OLD.target_policy_id,OLD.body,OLD.source_ref,OLD.valid_from,OLD.valid_until,OLD.proposed_by,OLD.command_id,OLD.proposed_at) THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'blood policy proposal is frozen' USING ERRCODE='integrity_constraint_violation';
END $g$;
CREATE TRIGGER blood_policy_proposals_guard BEFORE UPDATE OR DELETE ON medicuria_operations.blood_policy_proposals FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_policy_proposal_guard();
CREATE TRIGGER blood_policy_proposals_no_truncate BEFORE TRUNCATE ON medicuria_operations.blood_policy_proposals FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.blood_policy_proposal_guard();
REVOKE ALL ON FUNCTION medicuria_operations.blood_policy_proposal_guard() FROM PUBLIC;
ALTER TABLE medicuria_operations.blood_policy_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.blood_policy_proposals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.blood_policy_proposals FROM PUBLIC;
CREATE POLICY blood_cell_facility ON medicuria_operations.blood_policy_proposals FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.blood_policy_proposals TO medicuria_operations_runtime;
-- The runtime may now add an approved authority row and set revoked_at; nothing else. The rows stay scoped by the V090 RLS policies.
GRANT INSERT ON medicuria_operations.blood_storage_locations,medicuria_operations.blood_screening_policy,medicuria_operations.blood_compat_policy TO medicuria_operations_runtime;
GRANT UPDATE(revoked_at) ON medicuria_operations.blood_storage_locations,medicuria_operations.blood_screening_policy,medicuria_operations.blood_compat_policy TO medicuria_operations_runtime;
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;
COMMIT;
