-- The money decisions of the health programmes follow a setting (27 December 2026): the solution of a payment difference (remittance_lines), the monthly
-- close (financial_closes) and the payer prices the hospital enters (uhc_tariffs). Setting money_second_person_required, 1 (two people) by default, so
-- nothing changes until the hospital changes it. As in V109 the database writes the choice on each new row and checks the row, so a later change never
-- reopens an older record and no caller can choose for itself.
-- A rule that asks for a second person is loosened only through facility_setting_proposals: one person asks with a reason, another decides. This holds for
-- money_second_person_required and decision_second_person_required (loose: 0) and register_single_person_verify (loose: 1). The database keeps that too:
-- without an approved proposal the loose value is refused. Going back to two people needs no second person. A value in force before this file stays.
-- Never this setting: amounts, a closed month, the reviewer of a complaint, and what decides what leaves the hospital.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE FUNCTION medicuria_programmes.stamp_single_person_money() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 NEW.single_person_allowed := EXISTS(SELECT 1 FROM medicuria_programmes.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id
  AND f.setting_key='money_second_person_required' AND f.value='0'::jsonb);
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_programmes.stamp_single_person_money() FROM PUBLIC;
DO $m$
DECLARE rel text; first_step text; con record; dropped int;
BEGIN
 FOR rel,first_step IN SELECT * FROM (VALUES('remittance_lines','proposed_by'),('financial_closes','proposed_by'),('uhc_tariffs','created_by')) v LOOP
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false',rel);
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON medicuria_programmes.%I FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_money()',rel||'_stamp',rel);
  dropped:=0;
  -- The older checks have no name of their own; they are found by what they say.
  FOR con IN SELECT conname FROM pg_constraint WHERE conrelid=format('medicuria_programmes.%I',rel)::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%<> '||first_step||'%' LOOP
   EXECUTE format('ALTER TABLE medicuria_programmes.%I DROP CONSTRAINT %I',rel,con.conname);dropped:=dropped+1;
  END LOOP;
  IF dropped<>1 THEN RAISE EXCEPTION 'V110: % second-person checks found on %',dropped,rel; END IF;
 END LOOP;
END $m$;
ALTER TABLE medicuria_programmes.remittance_lines ADD CONSTRAINT remittance_lines_second_person
 CHECK(status<>'RESOLVED' OR (resolved_by IS NOT NULL AND (resolved_by<>proposed_by OR single_person_allowed)));
ALTER TABLE medicuria_programmes.financial_closes ADD CONSTRAINT financial_closes_second_person CHECK(closed_by IS NULL OR closed_by<>proposed_by OR single_person_allowed);
ALTER TABLE medicuria_programmes.uhc_tariffs ADD CONSTRAINT uhc_tariffs_second_person CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);

-- A wish to let one person do both steps. It is kept after its decision; a refusal says why.
CREATE FUNCTION medicuria_programmes.loose_setting(k text,v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $f$
 SELECT COALESCE((k IN('money_second_person_required','decision_second_person_required') AND v='0'::jsonb) OR (k='register_single_person_verify' AND v='1'::jsonb),false)
$f$;
REVOKE ALL ON FUNCTION medicuria_programmes.loose_setting(text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_programmes.loose_setting(text,jsonb) TO medicuria_programmes_runtime;
CREATE TABLE medicuria_programmes.facility_setting_proposals(
 proposal_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, setting_key varchar(60) NOT NULL,
 value jsonb NOT NULL, base_version bigint NOT NULL CHECK(base_version>=0),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300), status varchar(8) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','APPROVED','REJECTED')),
 proposed_by uuid NOT NULL, proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK(medicuria_programmes.loose_setting(setting_key,value)), CHECK(decided_by IS NULL OR decided_by<>proposed_by), CHECK((status='PROPOSED')=(decided_by IS NULL AND decided_at IS NULL)),
 CHECK(status<>'REJECTED' OR char_length(btrim(coalesce(decision_note,'')))>=5));
CREATE UNIQUE INDEX facility_setting_proposals_one_open ON medicuria_programmes.facility_setting_proposals(cell_id,facility_id,setting_key) WHERE status='PROPOSED';
CREATE TRIGGER facility_setting_proposals_row BEFORE UPDATE OR DELETE ON medicuria_programmes.facility_setting_proposals FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','decided_by','decided_at','decision_note','version');
CREATE TRIGGER facility_setting_proposals_status BEFORE UPDATE ON medicuria_programmes.facility_setting_proposals FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('PROPOSED>APPROVED','PROPOSED>REJECTED');
CREATE TRIGGER facility_setting_proposals_no_truncate BEFORE TRUNCATE ON medicuria_programmes.facility_setting_proposals FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation();
ALTER TABLE medicuria_programmes.facility_setting_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_programmes.facility_setting_proposals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_programmes.facility_setting_proposals FROM PUBLIC;
CREATE POLICY programmes_scoped_access ON medicuria_programmes.facility_setting_proposals FOR ALL TO medicuria_programmes_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.facility_setting_proposals TO medicuria_programmes_runtime;

-- The loose value is written only by the person who approved the wish for exactly this version of the setting.
CREATE FUNCTION medicuria_programmes.loose_setting_needs_two() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE before bigint := 0;
BEGIN
 -- The same loose value saved again changes no rule.
 IF TG_OP='UPDATE' THEN
  before:=OLD.version;
  IF medicuria_programmes.loose_setting(OLD.setting_key,OLD.value) AND OLD.value=NEW.value THEN RETURN NEW; END IF;
 END IF;
 IF medicuria_programmes.loose_setting(NEW.setting_key,NEW.value) AND NOT EXISTS(SELECT 1 FROM medicuria_programmes.facility_setting_proposals p
   WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.setting_key=NEW.setting_key AND p.status='APPROVED' AND p.value=NEW.value
    AND p.base_version=before AND p.decided_by=NEW.updated_by) THEN
  RAISE EXCEPTION 'programmes_setting_needs_second_person: %',NEW.setting_key USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_programmes.loose_setting_needs_two() FROM PUBLIC;
CREATE TRIGGER settings_loose_two BEFORE INSERT OR UPDATE ON medicuria_programmes.facility_settings FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.loose_setting_needs_two();
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
