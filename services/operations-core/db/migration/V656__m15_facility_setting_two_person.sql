-- MEDICURIA V656: two-person change of the M15 (blood bank) facility settings. A change of a donor eligibility limit is first PROPOSED
-- (m15:configure, with a reason) and applied only when another person holding m15:configure APPROVES it; a REJECTED or approved proposal is
-- final. The database refuses a decision by the proposer. Applying writes facility_settings and facility_setting_history (V200) in the
-- same transaction as the decision (Java). Proposals are never deleted.
BEGIN;
CREATE TABLE medicuria_operations.facility_setting_proposals(
 proposal_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 module_id varchar(3) NOT NULL CHECK(module_id IN('M15')),
 setting_key varchar(60) NOT NULL CHECK(setting_key ~ '^[a-z][a-z0-9_]{2,59}$'),
 base_version bigint NOT NULL CHECK(base_version>=0),
 value jsonb NOT NULL CHECK(jsonb_typeof(value) IN('number','array') AND octet_length(value::text)<=16384),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 proposed_by uuid NOT NULL,
 command_id uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status varchar(10) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','APPROVED','REJECTED')),
 decided_by uuid,
 decision_command_id uuid,
 decision_note varchar(300),
 decided_at timestamptz,
 UNIQUE(cell_id,facility_id,proposed_by,command_id),
 CHECK((status='PROPOSED')=(decided_by IS NULL)),
 CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CHECK(status<>'REJECTED' OR char_length(btrim(coalesce(decision_note,'')))>=3)
);
-- One open proposal per setting.
CREATE UNIQUE INDEX facility_setting_proposals_open ON medicuria_operations.facility_setting_proposals(cell_id,facility_id,module_id,setting_key)
 WHERE status='PROPOSED';

CREATE FUNCTION medicuria_operations.facility_setting_proposal_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'facility setting proposals are permanent' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status<>'PROPOSED' OR NEW.status='PROPOSED' THEN RAISE EXCEPTION 'facility setting proposal already decided' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF ROW(NEW.proposal_id,NEW.cell_id,NEW.facility_id,NEW.module_id,NEW.setting_key,NEW.base_version,NEW.value,NEW.reason,NEW.proposed_by,NEW.command_id,NEW.proposed_at)
    IS DISTINCT FROM ROW(OLD.proposal_id,OLD.cell_id,OLD.facility_id,OLD.module_id,OLD.setting_key,OLD.base_version,OLD.value,OLD.reason,OLD.proposed_by,OLD.command_id,OLD.proposed_at) THEN
  RAISE EXCEPTION 'facility setting proposal is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER facility_setting_proposals_guard BEFORE UPDATE OR DELETE ON medicuria_operations.facility_setting_proposals FOR EACH ROW EXECUTE FUNCTION medicuria_operations.facility_setting_proposal_guard();
CREATE TRIGGER facility_setting_proposals_no_truncate BEFORE TRUNCATE ON medicuria_operations.facility_setting_proposals FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.facility_setting_proposal_guard();

ALTER TABLE medicuria_operations.facility_setting_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.facility_setting_proposals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.facility_setting_proposals FROM PUBLIC;
CREATE POLICY facility_setting_proposals_scope ON medicuria_operations.facility_setting_proposals FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.facility_setting_proposals TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.facility_setting_proposal_guard() FROM PUBLIC;
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;
COMMIT;
