-- MEDICURIA V1262: donor eligibility is judged on the corrected values (M15, V621 + V780).
-- V780 keeps the recorded age and haemoglobin unchanged on blood_donors and writes corrections, append-only, to blood_donor_corrections.
-- The V621 table check (blood_donors_check) still compared the limits with the recorded values, so a donor whose haemoglobin was
-- corrected upwards (typed 11.5, meter read 12.5) was refused by the database although Java judged the corrected value eligible.
-- The check is replaced by a trigger that enforces the same rule on the effective values: the latest correction of AGE and HAEMOGLOBIN,
-- else the recorded value. The rule is not weakened: ELIGIBLE or COLLECTED still needs all three stamped limits and the effective
-- age inside them and the effective haemoglobin at or above the minimum, for every insert and update, including owner writes.
BEGIN;

CREATE FUNCTION medicuria_operations.blood_donor_eligibility_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE
 eff_age integer := NEW.age_years;
 eff_hb numeric(4,1) := NEW.haemoglobin_g_dl;
 v text;
BEGIN
 IF NEW.status NOT IN('ELIGIBLE','COLLECTED') THEN RETURN NEW; END IF;
 IF NEW.min_age_years IS NULL OR NEW.max_age_years IS NULL OR NEW.min_haemoglobin_g_dl IS NULL THEN
  RAISE EXCEPTION 'blood_donor_not_eligible' USING ERRCODE='23514'; END IF;
 SELECT c.new_value INTO v FROM medicuria_operations.blood_donor_corrections c
  WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.donor_id=NEW.donor_id AND c.field='AGE'
  ORDER BY c.donor_version DESC LIMIT 1;
 IF FOUND THEN eff_age := v::integer; END IF;
 SELECT c.new_value INTO v FROM medicuria_operations.blood_donor_corrections c
  WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.donor_id=NEW.donor_id AND c.field='HAEMOGLOBIN'
  ORDER BY c.donor_version DESC LIMIT 1;
 IF FOUND THEN eff_hb := v::numeric(4,1); END IF;
 IF eff_age NOT BETWEEN NEW.min_age_years AND NEW.max_age_years OR eff_hb < NEW.min_haemoglobin_g_dl THEN
  RAISE EXCEPTION 'blood_donor_not_eligible' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER blood_donor_eligibility_guard BEFORE INSERT OR UPDATE ON medicuria_operations.blood_donors
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_donor_eligibility_guard();
REVOKE ALL ON FUNCTION medicuria_operations.blood_donor_eligibility_guard() FROM PUBLIC;

-- The V621 eligibility check (named blood_donors_check by PostgreSQL) is found by its definition, and must exist exactly once.
DO $$ DECLARE con text[]; BEGIN
 SELECT array_agg(c.conname) INTO con FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid JOIN pg_namespace n ON n.oid=r.relnamespace
  WHERE n.nspname='medicuria_operations' AND r.relname='blood_donors' AND c.contype='c' AND pg_get_constraintdef(c.oid) LIKE '%min_haemoglobin_g_dl%';
 IF con IS NULL OR cardinality(con)<>1 THEN RAISE EXCEPTION 'v1262_eligibility_check_not_found'; END IF;
 EXECUTE format('ALTER TABLE medicuria_operations.blood_donors DROP CONSTRAINT %I',con[1]);
END $$;

COMMIT;
