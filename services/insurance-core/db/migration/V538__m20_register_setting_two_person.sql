-- M20: the hospital setting register_single_person_allowed of the drawn registers (V537) as a two-person change. A change is a proposal with
-- its reason; a different person approves or rejects it (the database refuses the proposer). The newest approved value is in force; with
-- none, the deployment seed applies (default: a second person is required). Rows are never deleted; a decided proposal is frozen.
BEGIN;
CREATE TABLE medicuria_insurance.register_setting_changes(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 setting_key varchar(48) NOT NULL CHECK(setting_key IN('register_single_person_allowed')),
 value boolean NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=3),
 proposed_by uuid NOT NULL,command_id uuid NOT NULL,proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status varchar(10) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','APPROVED','REJECTED')),
 decided_by uuid,decided_at timestamptz,decision_note varchar(500),
 UNIQUE(cell_id,facility_id,proposed_by,command_id),
 CHECK((status='PROPOSED')=(decided_by IS NULL)),
 CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CHECK(status<>'REJECTED' OR length(btrim(COALESCE(decision_note,'')))>=3)
);
CREATE INDEX m20_register_setting_in_force ON medicuria_insurance.register_setting_changes(cell_id,facility_id,setting_key,status,decided_at DESC);
CREATE FUNCTION medicuria_insurance.register_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.status<>'PROPOSED' OR NEW.status NOT IN('APPROVED','REJECTED')
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.setting_key,NEW.value,NEW.reason,NEW.proposed_by,NEW.command_id,NEW.proposed_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.setting_key,OLD.value,OLD.reason,OLD.proposed_by,OLD.command_id,OLD.proposed_at)
 THEN RAISE EXCEPTION 'm20_register_setting_frozen' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_register_setting_guard BEFORE UPDATE OR DELETE ON medicuria_insurance.register_setting_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_setting_guard();
ALTER TABLE medicuria_insurance.register_setting_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_insurance.register_setting_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON medicuria_insurance.register_setting_changes USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_insurance.register_setting_changes TO medicuria_insurance_runtime;
COMMIT;
