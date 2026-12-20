-- M24 V761 (additive): drawing 11-payroll registers that had no table yet.
--  * allowance_types: the hospital's list of allowances (code, names, usual amount, taxable).
--  * overtime_rates: the extra paid for each kind of overtime hour (percent).
--  * statutory_declarations: a monthly declaration (CNPS, tax, ...) prepared by one person and marked filed by another.
-- Every row is proposed by one person and decided by a different one (bound to the session actor). Nothing is deleted and content is
-- never edited: a change is a new row; a decision only moves the status forward. Declaration amounts are only ever added, never edited.
BEGIN;
CREATE TABLE medicuria_hr.allowance_types(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 code varchar(32) NOT NULL CHECK(code ~ '^[A-Z0-9_-]{1,32}$'),
 name_en varchar(120) NOT NULL CHECK(length(btrim(name_en)) BETWEEN 2 AND 120),
 name_fr varchar(120) NOT NULL CHECK(length(btrim(name_fr)) BETWEEN 2 AND 120),
 usual_amount numeric(20,4) NOT NULL CHECK(usual_amount>=0), taxable boolean NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPROVED','REJECTED','RETIRED')),
 proposed_by uuid NOT NULL, reason varchar(300),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CONSTRAINT allowance_type_independent CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CONSTRAINT allowance_type_decided CHECK((status='PROPOSED')=(decided_by IS NULL)));
CREATE UNIQUE INDEX allowance_type_one_live ON medicuria_hr.allowance_types(cell_id,facility_id,code) WHERE status='APPROVED';

CREATE TABLE medicuria_hr.overtime_rates(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 code varchar(32) NOT NULL CHECK(code ~ '^[A-Z0-9_-]{1,32}$'),
 name_en varchar(120) NOT NULL CHECK(length(btrim(name_en)) BETWEEN 2 AND 120),
 name_fr varchar(120) NOT NULL CHECK(length(btrim(name_fr)) BETWEEN 2 AND 120),
 extra_percent numeric(6,2) NOT NULL CHECK(extra_percent>=0 AND extra_percent<=500),
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPROVED','REJECTED','RETIRED')),
 proposed_by uuid NOT NULL, reason varchar(300),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CONSTRAINT overtime_rate_independent CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CONSTRAINT overtime_rate_decided CHECK((status='PROPOSED')=(decided_by IS NULL)));
CREATE UNIQUE INDEX overtime_rate_one_live ON medicuria_hr.overtime_rates(cell_id,facility_id,code) WHERE status='APPROVED';

CREATE TABLE medicuria_hr.statutory_declarations(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(32) NOT NULL CHECK(kind ~ '^[A-Z0-9_-]{2,32}$'),
 pay_month date NOT NULL CHECK(extract(day FROM pay_month)=1),
 amount numeric(20,4) NOT NULL CHECK(amount>=0), currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 run_id uuid,
 status varchar(8) NOT NULL CHECK(status IN ('PREPARED','FILED','REJECTED')),
 prepared_by uuid NOT NULL, note varchar(300),
 -- facility setting declaration_filing_two_person (default off, as drawn: one person records the filing) stamped on the row
 single_person_allowed boolean NOT NULL,
 filed_by uuid, filed_at timestamptz, receipt_ref varchar(120), decision_note varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,run_id) REFERENCES medicuria_hr.payroll_runs(cell_id,facility_id,id),
 CONSTRAINT declaration_independent CHECK(filed_by IS NULL OR filed_by<>prepared_by OR single_person_allowed),
 CONSTRAINT declaration_filed CHECK((status='PREPARED')=(filed_by IS NULL) AND (status<>'FILED' OR receipt_ref IS NOT NULL)));
CREATE UNIQUE INDEX declaration_one_live ON medicuria_hr.statutory_declarations(cell_id,facility_id,kind,pay_month) WHERE status IN ('PREPARED','FILED');

CREATE TRIGGER allowance_type_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.allowance_types
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('proposed_by','decided_by');
CREATE TRIGGER overtime_rate_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.overtime_rates
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('proposed_by','decided_by');
-- Declarations: the preparer and the filer are the session actor; they may be the same person only when the stamped setting allows it.
CREATE FUNCTION medicuria_hr.bind_declaration_actor() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE actor uuid;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 actor := medicuria_hr.session_actor();
 IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
 IF TG_OP='INSERT' AND NEW.prepared_by IS DISTINCT FROM actor THEN RAISE EXCEPTION 'm24_maker_checker: prepared_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 IF TG_OP='UPDATE' AND NEW.filed_by IS DISTINCT FROM OLD.filed_by THEN
  IF OLD.filed_by IS NOT NULL THEN RAISE EXCEPTION 'm24_maker_checker: recorded filed_by is immutable' USING ERRCODE='insufficient_privilege'; END IF;
  IF NEW.filed_by IS DISTINCT FROM actor THEN RAISE EXCEPTION 'm24_maker_checker: filed_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
  IF NEW.filed_by=NEW.prepared_by AND NOT NEW.single_person_allowed THEN RAISE EXCEPTION 'm24_maker_checker: a second person must file this declaration' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.bind_declaration_actor() FROM PUBLIC;
CREATE TRIGGER declaration_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.statutory_declarations
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_declaration_actor();

-- Content is immutable, rows are never deleted, and a status only moves forward.
CREATE FUNCTION medicuria_hr.protect_pay_catalogue() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE n jsonb; o jsonb; k text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: % rows are never deleted', TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
 n := to_jsonb(NEW);
 IF TG_OP='INSERT' THEN
  IF n->>'status' NOT IN ('PROPOSED','PREPARED') THEN RAISE EXCEPTION 'm24_invalid_transition: % starts proposed', TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 o := to_jsonb(OLD);
 FOREACH k IN ARRAY ARRAY['id','cell_id','facility_id','code','name_en','name_fr','usual_amount','taxable','extra_percent','kind','pay_month','amount','currency','run_id','single_person_allowed','proposed_by','prepared_by','reason','note','created_at'] LOOP
  IF (n->k) IS DISTINCT FROM (o->k) THEN RAISE EXCEPTION 'm24_immutable_record: % is immutable on %', k, TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
 END LOOP;
 IF o->>'status' IN ('REJECTED','RETIRED','FILED') AND n IS DISTINCT FROM o THEN
  RAISE EXCEPTION 'm24_immutable_record: a closed % row is final', TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
 IF o->>'status'='APPROVED' AND n->>'status' NOT IN ('APPROVED','RETIRED') THEN
  RAISE EXCEPTION 'm24_invalid_transition: an approved row can only be retired' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.protect_pay_catalogue() FROM PUBLIC;
CREATE TRIGGER allowance_type_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.allowance_types FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_pay_catalogue();
CREATE TRIGGER overtime_rate_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.overtime_rates FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_pay_catalogue();
CREATE TRIGGER declaration_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.statutory_declarations FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_pay_catalogue();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['allowance_types','overtime_rates','statutory_declarations'] LOOP
  EXECUTE format('ALTER TABLE medicuria_hr.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_hr.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_hr.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY hr_scoped_access ON medicuria_hr.%I FOR ALL TO medicuria_hr_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON medicuria_hr.%I TO medicuria_hr_runtime',rel);
 END LOOP;
END $rls$;
SELECT medicuria_hr_fence.m39_attach_cell_write_fence();
COMMIT;
