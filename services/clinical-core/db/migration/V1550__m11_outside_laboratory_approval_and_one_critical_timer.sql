-- MEDICURIA V1550 (M11) - two laboratory choices of the hospital.
-- 1. outside_lab_second_person (lab.outsideLabSecondPerson): whether another person must approve an outside laboratory. Default true, as V620 always asked. The value
--    in force is stamped on the laboratory when it is approved, and the database refuses an approval by the person who added it unless that stamp allows it.
-- 2. critical_escalation_from_panel: true once the hospital has set lab.criticalEscalationMinutes itself. From then on these minutes apply to every new critical
--    alert. While it is false, an escalation timer already approved in the laboratory catalogue (ESCALATION_TIMER) still gives the minutes, as before.
--    The person or role told next is still taken from that timer when there is one.
-- Rows stored so far keep their meaning: approvals were made by another person, and no hospital loses its approved timer.
-- Grants: none needed (R512 and R620 grant the tables; the stamp is written by the trigger). Undo: U1550.
BEGIN;
ALTER TABLE lab_settings_versions
 ADD COLUMN outside_lab_second_person boolean NOT NULL DEFAULT true,
 ADD COLUMN critical_escalation_from_panel boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN lab_settings_versions.outside_lab_second_person IS 'lab.outsideLabSecondPerson: true = another person approves an outside laboratory (V1550)';
COMMENT ON COLUMN lab_settings_versions.critical_escalation_from_panel IS 'true = the hospital set lab.criticalEscalationMinutes itself: it comes before an ESCALATION_TIMER (V1550)';

ALTER TABLE lab_outside_laboratories ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN lab_outside_laboratories.single_person_allowed IS 'Stamped at the approval: the hospital let the person who added it approve it (V1550)';

-- V620 wrote the rule without a name.
DO $c$
DECLARE n text;
BEGIN
 SELECT conname INTO n FROM pg_constraint WHERE conrelid = 'lab_outside_laboratories'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%approved_by <> proposed_by%';
 IF n IS NULL THEN RAISE EXCEPTION 'the rule of V620 on the approval of an outside laboratory was not found'; END IF;
 EXECUTE format('ALTER TABLE lab_outside_laboratories DROP CONSTRAINT %I', n);
END $c$;
ALTER TABLE lab_outside_laboratories ADD CONSTRAINT lab_outside_laboratories_two_people CHECK (approved_by IS NULL OR approved_by <> proposed_by OR single_person_allowed);

-- The stamp is always the hospital's own setting at the moment of the approval, never what the writer sent. Runs with the caller's rights, so the row policies apply.
CREATE FUNCTION lab_outside_laboratories_stamp() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN
  NEW.single_person_allowed := false;
 ELSE
  NEW.single_person_allowed := OLD.single_person_allowed;
 END IF;
 IF NEW.approved_by IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.approved_by IS NULL) THEN
  NEW.single_person_allowed := COALESCE((SELECT NOT s.outside_lab_second_person FROM lab_settings_versions s
   WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id ORDER BY s.version DESC LIMIT 1), false);
 END IF;
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION lab_outside_laboratories_stamp() FROM PUBLIC;
CREATE TRIGGER lab_outside_laboratories_stamp BEFORE INSERT OR UPDATE ON lab_outside_laboratories FOR EACH ROW EXECUTE FUNCTION lab_outside_laboratories_stamp();
COMMIT;
