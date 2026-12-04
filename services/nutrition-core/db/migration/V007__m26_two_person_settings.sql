-- M26 V007 (additive): a governed facility setting has no shipped value and takes force only after a second, independent person approves it.
BEGIN;
CREATE TABLE medicuria_nutrition.facility_setting_proposals(
 proposal_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL CHECK(setting_key ~ '^[a-z][a-z0-9_]{2,59}$'),
 value jsonb NOT NULL CHECK(jsonb_typeof(value) IN('number','array') AND octet_length(value::text)<=16384),
 base_version bigint NOT NULL CHECK(base_version>=0),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status varchar(12) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','APPROVED','REJECTED','SUPERSEDED')),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 command_id uuid NOT NULL,
 CONSTRAINT setting_proposal_independent CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CONSTRAINT setting_proposal_decided CHECK((status='PROPOSED')=(decided_at IS NULL) AND (status NOT IN('APPROVED','REJECTED') OR decided_by IS NOT NULL)),
 UNIQUE(cell_id,facility_id,proposed_by,command_id)
);
CREATE UNIQUE INDEX facility_setting_one_open_proposal ON medicuria_nutrition.facility_setting_proposals(cell_id,facility_id,setting_key) WHERE status='PROPOSED';
CREATE FUNCTION medicuria_nutrition.protect_setting_proposals() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'facility setting proposals are permanent' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status<>'PROPOSED' OR (NEW.proposal_id,NEW.cell_id,NEW.facility_id,NEW.setting_key,NEW.value,NEW.base_version,NEW.reason,NEW.proposed_by,NEW.proposed_at,NEW.command_id)
   IS DISTINCT FROM (OLD.proposal_id,OLD.cell_id,OLD.facility_id,OLD.setting_key,OLD.value,OLD.base_version,OLD.reason,OLD.proposed_by,OLD.proposed_at,OLD.command_id) THEN
  RAISE EXCEPTION 'only an open proposal may be decided, once' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER facility_setting_proposals_protect BEFORE UPDATE OR DELETE ON medicuria_nutrition.facility_setting_proposals FOR EACH ROW EXECUTE FUNCTION medicuria_nutrition.protect_setting_proposals();
CREATE TRIGGER facility_setting_proposals_no_truncate BEFORE TRUNCATE ON medicuria_nutrition.facility_setting_proposals FOR EACH STATEMENT EXECUTE FUNCTION medicuria_nutrition.protect_setting_proposals();
ALTER TABLE medicuria_nutrition.facility_setting_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_nutrition.facility_setting_proposals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_nutrition.facility_setting_proposals FROM PUBLIC;
CREATE POLICY facility_settings_scope ON medicuria_nutrition.facility_setting_proposals FOR ALL TO medicuria_nutrition_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_nutrition.facility_setting_proposals TO medicuria_nutrition_runtime;
REVOKE ALL ON FUNCTION medicuria_nutrition.protect_setting_proposals() FROM PUBLIC;
SELECT medicuria_nutrition_fence.m39_attach_cell_write_fence();
COMMIT;
