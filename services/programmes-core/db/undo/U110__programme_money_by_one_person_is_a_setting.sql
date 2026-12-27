-- Undo of V110. A record that one person decided alone has no place in the older rules: this undo stops with an error while there is one. The wishes to
-- loosen a second-person rule are hospital records: it stops while there is one too.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $u$
DECLARE n bigint;
BEGIN
 SELECT (SELECT count(*) FROM medicuria_programmes.remittance_lines WHERE status='RESOLVED' AND resolved_by=proposed_by)
  +(SELECT count(*) FROM medicuria_programmes.financial_closes WHERE closed_by=proposed_by)+(SELECT count(*) FROM medicuria_programmes.uhc_tariffs WHERE approved_by=created_by)
  +(SELECT count(*) FROM medicuria_programmes.facility_setting_proposals) INTO n;
 IF n>0 THEN RAISE EXCEPTION 'V110 is in use: % rows',n; END IF;
END $u$;
DROP TRIGGER settings_loose_two ON medicuria_programmes.facility_settings;
DROP FUNCTION medicuria_programmes.loose_setting_needs_two();
DROP TABLE medicuria_programmes.facility_setting_proposals;
DROP FUNCTION medicuria_programmes.loose_setting(text,jsonb);
ALTER TABLE medicuria_programmes.remittance_lines DROP CONSTRAINT remittance_lines_second_person,
 ADD CHECK(status<>'RESOLVED' OR (resolved_by IS NOT NULL AND resolved_by<>proposed_by));
ALTER TABLE medicuria_programmes.financial_closes DROP CONSTRAINT financial_closes_second_person, ADD CHECK(closed_by IS NULL OR closed_by<>proposed_by);
ALTER TABLE medicuria_programmes.uhc_tariffs DROP CONSTRAINT uhc_tariffs_second_person, ADD CHECK(approved_by IS NULL OR approved_by<>created_by);
DROP TRIGGER remittance_lines_stamp ON medicuria_programmes.remittance_lines;
DROP TRIGGER financial_closes_stamp ON medicuria_programmes.financial_closes;
DROP TRIGGER uhc_tariffs_stamp ON medicuria_programmes.uhc_tariffs;
ALTER TABLE medicuria_programmes.remittance_lines DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_programmes.financial_closes DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_programmes.uhc_tariffs DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_programmes.stamp_single_person_money();
COMMIT;
