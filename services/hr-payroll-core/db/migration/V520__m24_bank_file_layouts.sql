-- M24 V520 (additive): bank file layouts. Each bank gets its own column order and separator for the salary transfer file.
-- A layout is PROPOSED by one person and put into use (ACTIVE) or refused by a different person; an active layout is later
-- RETIRED with a reason. Content never changes and rows are never deleted. Whether a layout must have been tested with the
-- bank before use is the facility setting bank_layout_requires_bank_test, stamped on the row when proposed, so the database
-- enforces the same rule as the service. Apply with the DATABASE MIGRATION role after V510.
BEGIN;
CREATE TABLE medicuria_hr.bank_file_layouts(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 bank_name varchar(80) NOT NULL CHECK(length(btrim(bank_name)) BETWEEN 2 AND 80),
 column_order text[] NOT NULL CHECK(cardinality(column_order) BETWEEN 1 AND 7
  AND column_order <@ ARRAY['STAFF_NUMBER','NAME','ACCOUNT','AMOUNT','CURRENCY','REFERENCE','PERIOD']::text[]),
 separator varchar(10) NOT NULL CHECK(separator IN ('SEMICOLON','COMMA','FIXED')),
 tested_with_bank boolean NOT NULL,
 requires_bank_test boolean NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','ACTIVE','REJECTED','RETIRED')),
 requested_by uuid NOT NULL, decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 retired_by uuid, retired_at timestamptz, retire_reason varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CONSTRAINT layout_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT layout_decided CHECK((status='PROPOSED')=(decided_by IS NULL)),
 CONSTRAINT layout_tested_before_use CHECK(status NOT IN ('ACTIVE','RETIRED') OR tested_with_bank OR NOT requires_bank_test),
 CONSTRAINT layout_retired CHECK((status='RETIRED')=(retired_by IS NOT NULL AND retire_reason IS NOT NULL)));
CREATE UNIQUE INDEX one_live_layout_per_bank ON medicuria_hr.bank_file_layouts(cell_id,facility_id,lower(btrim(bank_name))) WHERE status IN ('PROPOSED','ACTIVE');
CREATE INDEX bank_layouts_status ON medicuria_hr.bank_file_layouts(cell_id,facility_id,status);
CREATE TRIGGER bank_layout_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.bank_file_layouts
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('requested_by','decided_by');
CREATE FUNCTION medicuria_hr.protect_bank_layout() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: bank layouts are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'PROPOSED' THEN RAISE EXCEPTION 'm24_invalid_transition: a bank layout starts PROPOSED' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.bank_name,NEW.column_order,NEW.separator,NEW.tested_with_bank,NEW.requires_bank_test,NEW.requested_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.bank_name,OLD.column_order,OLD.separator,OLD.tested_with_bank,OLD.requires_bank_test,OLD.requested_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: a bank layout''s content is immutable; propose a new one' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='PROPOSED' AND NEW.status IN ('ACTIVE','REJECTED')) OR (OLD.status='ACTIVE' AND NEW.status='RETIRED'))
 THEN RAISE EXCEPTION 'm24_invalid_transition: bank layout % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status<>'PROPOSED' AND (NEW.decided_by,NEW.decided_at,NEW.decision_note) IS DISTINCT FROM (OLD.decided_by,OLD.decided_at,OLD.decision_note)
 THEN RAISE EXCEPTION 'm24_immutable_record: a decision is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='RETIRED' AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'm24_immutable_record: a retired layout is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status='RETIRED' AND OLD.status='ACTIVE' AND current_user='medicuria_hr_runtime' AND NEW.retired_by IS DISTINCT FROM medicuria_hr.session_actor()
 THEN RAISE EXCEPTION 'm24_maker_checker: retired_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER bank_layout_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.bank_file_layouts
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_bank_layout();
REVOKE ALL ON FUNCTION medicuria_hr.protect_bank_layout() FROM PUBLIC;
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['bank_file_layouts'] LOOP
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
