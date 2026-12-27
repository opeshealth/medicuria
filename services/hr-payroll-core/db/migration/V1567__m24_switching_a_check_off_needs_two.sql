-- M24 V1567 (additive): the service already asks for a second person when one of these checks is switched off; PostgreSQL now holds that rule as well.
--   declaration_filing_two_person (CNPS and tax declarations; ships off) and every *_second_person_required setting (ship on).
-- Off is written only by the person who approved an open proposal for exactly this value and version. Switching on is not checked here.
-- Values in force stay. Only the service's own role is checked. Apply before the HR service of the same release. The earlier service still works, but can no
-- longer switch declaration_filing_two_person or leaving_second_person_required off. Undo: U1567.
BEGIN;
SET LOCAL lock_timeout='15s';
CREATE FUNCTION medicuria_hr.switching_off_needs_two() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE was text; base bigint := 0;
BEGIN
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF NEW.setting_key<>'declaration_filing_two_person' AND right(NEW.setting_key,23)<>'_second_person_required' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN was := OLD.value #>> '{}'; base := OLD.version;
 ELSE was := CASE WHEN NEW.setting_key='declaration_filing_two_person' THEN '0' ELSE '1' END;   -- nothing saved: the shipped value
 END IF;
 IF was='1' AND (NEW.value #>> '{}') IS DISTINCT FROM '1' AND NOT EXISTS(SELECT 1 FROM medicuria_hr.facility_setting_proposals p
   WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.setting_key=NEW.setting_key AND p.status='APPROVED'
    AND p.value=NEW.value AND p.base_version=base AND p.decided_by=NEW.updated_by) THEN
  RAISE EXCEPTION 'm24_setting_needs_second_person: %',NEW.setting_key USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.switching_off_needs_two() FROM PUBLIC;
CREATE TRIGGER facility_settings_off_needs_two BEFORE INSERT OR UPDATE ON medicuria_hr.facility_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.switching_off_needs_two();
COMMIT;
