-- Undo of V109. A record that one person decided alone has no place in the older rules: this undo stops with an error while there is one.
BEGIN;
DO $u$
DECLARE rel text; who text; n bigint;
BEGIN
 FOR rel,who IN SELECT * FROM (VALUES('code_lists','approved_by'),('sur_conditions','approved_by'),('indicator_definitions','approved_by'),('episode_outcomes','reviewed_by'),
   ('interventions','voided_by'),('applications','reviewer'),('applications','decided_by'),('cost_snapshots','approved_by')) v LOOP
  EXECUTE format('SELECT count(*) FROM medicuria_programmes.%I WHERE %I=created_by',rel,who) INTO n;
  IF n>0 THEN RAISE EXCEPTION 'V109 is in use: % rows of %',n,rel; END IF;
 END LOOP;
END $u$;
ALTER TABLE medicuria_programmes.code_lists DROP CONSTRAINT code_lists_second_person, ADD CHECK(approved_by IS NULL OR approved_by<>created_by);
ALTER TABLE medicuria_programmes.sur_conditions DROP CONSTRAINT sur_conditions_second_person, ADD CHECK(approved_by IS NULL OR approved_by<>created_by);
ALTER TABLE medicuria_programmes.indicator_definitions DROP CONSTRAINT indicator_definitions_second_person, ADD CHECK(approved_by IS NULL OR approved_by<>created_by);
ALTER TABLE medicuria_programmes.episode_outcomes DROP CONSTRAINT episode_outcomes_second_person, ADD CHECK(reviewed_by IS NULL OR reviewed_by<>created_by);
ALTER TABLE medicuria_programmes.interventions DROP CONSTRAINT interventions_second_person;
ALTER TABLE medicuria_programmes.applications DROP CONSTRAINT applications_second_person_review, DROP CONSTRAINT applications_second_person,
 ADD CHECK(decided_by IS NULL OR decided_by<>created_by), ADD CHECK(reviewer IS NULL OR reviewer<>created_by);
ALTER TABLE medicuria_programmes.cost_snapshots DROP CONSTRAINT cost_snapshots_second_person, ADD CHECK(approved_by IS NULL OR approved_by<>created_by);
DO $u$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['code_lists','sur_conditions','indicator_definitions','episode_outcomes','interventions','applications','cost_snapshots'] LOOP
  EXECUTE format('DROP TRIGGER %I ON medicuria_programmes.%I',rel||'_stamp',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I DROP COLUMN single_person_allowed',rel);
 END LOOP;
END $u$;
DROP FUNCTION medicuria_programmes.stamp_single_person_decision();
COMMIT;
