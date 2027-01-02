-- MEDICURIA M13 V1585 (additive): who the second person of the pharmacy may be is the hospital's pick of jobs (owner, 2 January 2027).
-- V1582 made "is a second person needed" a setting for five rules: STOCK, SETTINGS, PROBLEMS, SUPPLIER, REFERENCE. Each rule now also has a pick of jobs, any job of
-- the hospital's catalogue (governed configuration DISPENSING / SECOND_PERSON_JOBS_<rule>). Without a pick nothing changes: whoever holds the approving right.
-- The database reads the pick itself when the second step is written by somebody else than the first person, stamps it on the row with the job under which
-- this person decided (second_person_jobs, second_person_job), and refuses a job that is not in it. The service only says which jobs the person holds, from
-- the signed token, in the transaction's own scope (medicuria.jobs), beside the cell and the facility.
--  * Nobody decides what they began: the checks of V1582 stay as they are, and a controlled medicine keeps two people whatever is picked.
--  * The pick itself is decided by the right to review rules and not by the pick, so that a pick of a job nobody holds can be put right.
--  * The lines of an opening stock file follow the pick of their own file (OPENING_STOCK_APPROVERS), stamped on opening_imports.
--  * The supplier's answer, written by procurement, is a record and no approval: it is not limited by the pick.
-- A row decided before this file has no stamp. OPENING_STOCK_APPROVERS now also takes any job of the catalogue: its two columns are made wide enough.
-- Undo: undo/U1585__m13_second_person_job_picks.sql.
BEGIN;
-- The jobs picked for a rule, as one text; empty (NULL) while the hospital picked none.
CREATE FUNCTION medicuria_pharmacy.second_person_jobs(c uuid,f uuid,r text) RETURNS text LANGUAGE sql STABLE AS $f$
 SELECT (SELECT string_agg(j.code,',' ORDER BY j.code) FROM medicuria_pharmacy.governed_config_versions v
   CROSS JOIN LATERAL jsonb_array_elements_text(v.body->'codes') AS j(code)
  WHERE v.cell_id = c AND v.facility_id = f AND v.kind = 'DISPENSING' AND v.config_key = 'SECOND_PERSON_JOBS_'||r AND v.status = 'ACTIVE'
   AND jsonb_typeof(v.body->'codes') = 'array')
$f$;
-- The jobs of the person acting in this transaction.
CREATE FUNCTION medicuria_pharmacy.acting_jobs() RETURNS text[] LANGUAGE sql STABLE AS $f$
 SELECT string_to_array(NULLIF(current_setting('medicuria.jobs',true),''),',')
$f$;
-- TG_ARGV: the rule, the column with the second person, the column with the first. Written with the second person and kept afterwards.
CREATE FUNCTION medicuria_pharmacy.stamp_second_person_job() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE n jsonb := to_jsonb(NEW); who text := n->>TG_ARGV[1]; picked text;
BEGIN
 IF TG_OP = 'UPDATE' AND who IS NOT NULL THEN
  IF to_jsonb(OLD)->>TG_ARGV[1] = who THEN
   NEW.second_person_jobs := OLD.second_person_jobs; NEW.second_person_job := OLD.second_person_job;
   RETURN NEW;
  END IF;
 END IF;
 NEW.second_person_jobs := NULL; NEW.second_person_job := NULL;
 IF who IS NULL OR who IS NOT DISTINCT FROM n->>TG_ARGV[2] THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME = 'governed_config_versions' AND n->>'kind' = 'DISPENSING' AND starts_with(n->>'config_key','SECOND_PERSON_JOBS_') THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME = 'movement_requests' AND n->>'reason_config_id' IS NULL THEN RETURN NEW; END IF;
 picked := medicuria_pharmacy.second_person_jobs(NEW.cell_id,NEW.facility_id,TG_ARGV[0]);
 IF picked IS NULL THEN RETURN NEW; END IF;
 NEW.second_person_jobs := picked;
 SELECT min(j) INTO NEW.second_person_job FROM unnest(medicuria_pharmacy.acting_jobs()) AS j WHERE j = ANY(string_to_array(picked,','));
 RETURN NEW;
END $f$;
DO $d$
DECLARE t record;
BEGIN
 FOR t IN SELECT * FROM (VALUES
  ('governed_config_versions','SETTINGS','reviewed_by','proposed_by'),
  ('batches','STOCK','quarantine_released_by','quarantined_by'),
  ('movement_requests','STOCK','decided_by','proposed_by'),
  ('stock_transfers','STOCK','decided_by','proposed_by'),
  ('stock_counts','STOCK','decided_by','started_by'),
  ('dispense_exceptions','PROBLEMS','resolved_by','proposed_by'),
  ('dispenses','PROBLEMS','reconciled_by','handed_over_by'),
  ('medicine_reference','REFERENCE','decided_by','proposed_by'),
  ('medicine_relations','REFERENCE','decided_by','proposed_by'),
  ('supplier_claims','SUPPLIER','decided_by','proposed_by')) AS v(tbl,rule,second,first) LOOP
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I ADD COLUMN second_person_jobs text, ADD COLUMN second_person_job varchar(40), '
   'ADD CONSTRAINT %I CHECK(second_person_jobs IS NULL OR coalesce(second_person_job = ANY(string_to_array(second_person_jobs,'','')),false))',t.tbl,t.tbl||'_second_person_job');
  EXECUTE format('CREATE TRIGGER a_second_person_job_stamp BEFORE INSERT OR UPDATE ON medicuria_pharmacy.%I FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.stamp_second_person_job(%L,%L,%L)',
   t.tbl,t.rule,t.second,t.first);
 END LOOP;
END $d$;

-- Taking a controlled rule out of use on somebody else's request (V1582 asks for the other person): that person works in a picked job. At the end of the
-- transaction, because a new version retires the old one before it is in force itself, and that version was decided under the pick already.
CREATE FUNCTION medicuria_pharmacy.guard_control_rule_retirement_job() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE picked text := medicuria_pharmacy.second_person_jobs(NEW.cell_id,NEW.facility_id,'SETTINGS');
BEGIN
 IF picked IS NULL OR coalesce(medicuria_pharmacy.acting_jobs() && string_to_array(picked,','),false)
  OR EXISTS(SELECT 1 FROM medicuria_pharmacy.governed_config_versions n WHERE n.cell_id = NEW.cell_id AND n.facility_id = NEW.facility_id AND n.kind = NEW.kind
   AND n.config_key = NEW.config_key AND n.status = 'ACTIVE') THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'this job is not picked to take a control rule out of use' USING ERRCODE = '23514';
END $f$;
CREATE CONSTRAINT TRIGGER control_rule_retired_by_pick AFTER UPDATE ON medicuria_pharmacy.governed_config_versions DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED' AND NEW.kind = 'PRODUCT_CONTROL' AND NEW.body->>'controlled' = 'true')
 EXECUTE FUNCTION medicuria_pharmacy.guard_control_rule_retirement_job();

-- The leaders of an opening stock file: any job of the catalogue, up to the 64 codes one setting holds.
ALTER TABLE medicuria_pharmacy.opening_imports DROP CONSTRAINT opening_imports_decided_as_check;
ALTER TABLE medicuria_pharmacy.opening_imports ALTER COLUMN decided_as TYPE varchar(40), ALTER COLUMN approver_jobs TYPE text;
ALTER TABLE medicuria_pharmacy.opening_imports ADD CONSTRAINT opening_imports_decided_as_check CHECK(decided_as IS NULL OR decided_as ~ '^[A-Z][A-Z0-9_]{3,39}$');
COMMIT;
