-- The hospital chooses whether a second person decides in the health programmes (27 December 2026): code lists, notifiable conditions, indicator
-- definitions, outcomes of an episode, the undoing of an intervention, coverage requests and cost snapshots. Setting decision_second_person_required,
-- 1 (yes) by default, so nothing changes until an administrator changes it. The database writes the choice on each new row itself and checks the row, so
-- a later change of the setting never reopens an older record and no caller can choose for itself.
-- Always two people, never this setting: remittance lines and financial closes (money), the independent reviewer of a grievance, and everything that
-- decides what leaves the hospital (connections, sharing policies, switches, routes, mappings, Health ID links, reports to the authority, adapters, tariffs).
BEGIN;
CREATE FUNCTION medicuria_programmes.stamp_single_person_decision() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 NEW.single_person_allowed := EXISTS(SELECT 1 FROM medicuria_programmes.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id
  AND f.setting_key='decision_second_person_required' AND f.value='0'::jsonb);
 RETURN NEW;
END $t$;
DO $m$
DECLARE rel text; con record; dropped int;
BEGIN
 FOREACH rel IN ARRAY ARRAY['code_lists','sur_conditions','indicator_definitions','episode_outcomes','interventions','applications','cost_snapshots'] LOOP
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false',rel);
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON medicuria_programmes.%I FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_decision()',rel||'_stamp',rel);
  dropped:=0;
  -- The older checks have no name of their own; they are found by what they say.
  FOR con IN SELECT conname FROM pg_constraint WHERE conrelid=format('medicuria_programmes.%I',rel)::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%<> created_by%' LOOP
   EXECUTE format('ALTER TABLE medicuria_programmes.%I DROP CONSTRAINT %I',rel,con.conname);dropped:=dropped+1;
  END LOOP;
  IF dropped<>(CASE rel WHEN 'applications' THEN 2 WHEN 'interventions' THEN 0 ELSE 1 END) THEN RAISE EXCEPTION 'V109: % second-person checks found on %',dropped,rel; END IF;
 END LOOP;
END $m$;
ALTER TABLE medicuria_programmes.code_lists ADD CONSTRAINT code_lists_second_person CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_programmes.sur_conditions ADD CONSTRAINT sur_conditions_second_person CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_programmes.indicator_definitions ADD CONSTRAINT indicator_definitions_second_person CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_programmes.episode_outcomes ADD CONSTRAINT episode_outcomes_second_person CHECK(reviewed_by IS NULL OR reviewed_by<>created_by OR single_person_allowed);
-- Until now only the service refused this one.
ALTER TABLE medicuria_programmes.interventions ADD CONSTRAINT interventions_second_person CHECK(voided_by IS NULL OR voided_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_programmes.applications ADD CONSTRAINT applications_second_person_review CHECK(reviewer IS NULL OR reviewer<>created_by OR (single_person_allowed AND kind<>'GRIEVANCE')),
 ADD CONSTRAINT applications_second_person CHECK(decided_by IS NULL OR decided_by<>created_by OR (single_person_allowed AND kind<>'GRIEVANCE'));
ALTER TABLE medicuria_programmes.cost_snapshots ADD CONSTRAINT cost_snapshots_second_person CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
COMMIT;
