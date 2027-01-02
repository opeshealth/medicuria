-- MEDICURIA M13 V1583 (additive): the opening stock of medicines from an Excel file (owner, 28 December 2026: "Stock will be loaded via Excel").
-- A file is checked by the service, sent in, and applied by another person. Nothing here is a second stock book: when a file is applied, each of its
-- lines is written through the pharmacy's own register, as a RECEIPT in movement_requests (asked by the person who sent the file, approved by the
-- person who applied it) and its entry in stock_ledger, which alone changes stock_balances. The checks of V002 and V1582 on those rows stay as they are:
-- one person does both steps only where the hospital's STOCK rule says so, and never on a controlled medicine. The controlled register reads those very
-- rows, with the person who applied the file as the second person.
-- The two tables of this file hold the file itself: who sent it, its lines as they were checked, who applied or refused it.
--  * The same file (its SHA-256) is sent in once; a refused one may come again.
--  * Who may apply is the hospital's pick of leader jobs (setting DISPENSING/OPENING_STOCK_APPROVERS, HEAD_PHARMACIST as shipped). The database reads the
--    pick itself when the decision is written and stamps it on the row with the STOCK rule in force; the application cannot choose either stamp.
--  * A file is never deleted and its lines are never changed.
-- The runtime grants and the scope policy of both tables are in R013. Undo: undo/U1583__m13_opening_stock_from_excel.sql.
BEGIN;
-- The leader jobs that may apply a file at this hospital, as one text: the approved pick, else the head pharmacist.
CREATE FUNCTION medicuria_pharmacy.opening_stock_approver_jobs(c uuid,f uuid) RETURNS text LANGUAGE sql STABLE AS $f$
 SELECT coalesce((SELECT string_agg(j.code,',' ORDER BY j.code) FROM medicuria_pharmacy.governed_config_versions v
   CROSS JOIN LATERAL jsonb_array_elements_text(v.body->'codes') AS j(code)
  WHERE v.cell_id = c AND v.facility_id = f AND v.kind = 'DISPENSING' AND v.config_key = 'OPENING_STOCK_APPROVERS' AND v.status = 'ACTIVE'
   AND jsonb_typeof(v.body->'codes') = 'array'),'HEAD_PHARMACIST')
$f$;
CREATE TABLE medicuria_pharmacy.opening_imports(
 import_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 file_name varchar(200) NOT NULL CHECK(char_length(btrim(file_name)) >= 1),
 file_sha256 char(64) NOT NULL CHECK(file_sha256 ~ '^[0-9a-f]{64}$'),
 row_count integer NOT NULL CHECK(row_count BETWEEN 1 AND 20000),
 controlled_lines integer NOT NULL CHECK(controlled_lines >= 0),
 new_batches integer NOT NULL CHECK(new_batches >= 0),
 total_quantity numeric(24,4) NOT NULL CHECK(total_quantity > 0),
 total_value numeric(26,4) CHECK(total_value IS NULL OR total_value >= 0),
 unvalued_lines integer NOT NULL CHECK(unvalued_lines >= 0),
 state varchar(8) NOT NULL CHECK(state IN ('WAITING','APPLIED','REFUSED')),
 uploaded_by uuid NOT NULL,
 uploaded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 decided_by uuid,
 decided_at timestamptz,
 decided_as varchar(20) CHECK(decided_as IS NULL OR decided_as ~ '^[A-Z_]{4,20}$'),
 decision_note varchar(500),
 approver_jobs varchar(120),
 single_person_allowed boolean,
 PRIMARY KEY(cell_id,facility_id,import_id),
 CHECK(controlled_lines <= row_count AND unvalued_lines <= row_count AND new_batches <= row_count),
 CHECK((state = 'WAITING') = (decided_by IS NULL) AND (decided_by IS NULL) = (decided_at IS NULL) AND (decided_by IS NULL) = (decided_as IS NULL)),
 -- UPLOADER says the truth, and the person who sent the file applies it only where the stamped rule lets one person do both.
 CONSTRAINT opening_imports_second_person CHECK((decided_as = 'UPLOADER') = (decided_by = uploaded_by)
  AND (state <> 'APPLIED' OR decided_by <> uploaded_by OR single_person_allowed IS TRUE)),
 -- Anybody else applies it under one of the jobs the hospital picked, as the database read them.
 CONSTRAINT opening_imports_approver CHECK(state <> 'APPLIED' OR decided_as = 'UPLOADER' OR decided_as = ANY(string_to_array(approver_jobs,',')))
);
CREATE UNIQUE INDEX opening_imports_one_file ON medicuria_pharmacy.opening_imports(cell_id,facility_id,file_sha256) WHERE state <> 'REFUSED';
CREATE INDEX opening_imports_latest ON medicuria_pharmacy.opening_imports(cell_id,facility_id,uploaded_at DESC);

-- One line of the file, as it was checked. batch_id and movement_id are the rows it becomes when the file is applied.
CREATE TABLE medicuria_pharmacy.opening_import_lines(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 import_id uuid NOT NULL,
 line_no integer NOT NULL CHECK(line_no >= 1),
 given_code varchar(80) NOT NULL,
 product_code varchar(80) NOT NULL CHECK(product_code ~ '^[A-Z0-9_.-]{1,80}$'),
 medicine_name varchar(300),
 batch_no varchar(60) NOT NULL CHECK(char_length(btrim(batch_no)) >= 1),
 expiry_date date NOT NULL,
 unit varchar(20) NOT NULL CHECK(unit ~ '^[A-Za-z0-9_.-]{1,20}$'),
 location_code varchar(40) NOT NULL CHECK(location_code ~ '^[A-Z0-9_.-]{1,40}$'),
 quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
 unit_cost numeric(18,4) CHECK(unit_cost IS NULL OR unit_cost >= 0),
 controlled boolean NOT NULL,
 note varchar(300),
 batch_id uuid NOT NULL,
 new_batch boolean NOT NULL,
 movement_id uuid NOT NULL,
 PRIMARY KEY(cell_id,facility_id,import_id,line_no),
 FOREIGN KEY(cell_id,facility_id,import_id) REFERENCES medicuria_pharmacy.opening_imports(cell_id,facility_id,import_id),
 UNIQUE(cell_id,facility_id,import_id,batch_id,location_code),
 UNIQUE(cell_id,facility_id,movement_id)
);

CREATE FUNCTION medicuria_pharmacy.guard_opening_import() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE held integer; marked integer;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'an opening stock file is never deleted' USING ERRCODE = '42501'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.state <> 'WAITING' THEN RAISE EXCEPTION 'an opening stock file is sent in before it is decided' USING ERRCODE = '23514'; END IF;
  NEW.approver_jobs := NULL; NEW.single_person_allowed := NULL;
  RETURN NEW;
 END IF;
 IF OLD.state <> 'WAITING' OR NEW.state NOT IN ('APPLIED','REFUSED')
  OR (NEW.import_id,NEW.cell_id,NEW.facility_id,NEW.file_name,NEW.file_sha256,NEW.row_count,NEW.controlled_lines,NEW.new_batches,NEW.total_quantity,NEW.total_value,
      NEW.unvalued_lines,NEW.uploaded_by,NEW.uploaded_at,NEW.command_id)
   IS DISTINCT FROM (OLD.import_id,OLD.cell_id,OLD.facility_id,OLD.file_name,OLD.file_sha256,OLD.row_count,OLD.controlled_lines,OLD.new_batches,OLD.total_quantity,OLD.total_value,
      OLD.unvalued_lines,OLD.uploaded_by,OLD.uploaded_at,OLD.command_id) THEN
  RAISE EXCEPTION 'an opening stock file is decided once and never changed' USING ERRCODE = '42501';
 END IF;
 SELECT count(*),count(*) FILTER (WHERE l.controlled) INTO held,marked FROM medicuria_pharmacy.opening_import_lines l
  WHERE l.cell_id = NEW.cell_id AND l.facility_id = NEW.facility_id AND l.import_id = NEW.import_id;
 IF NEW.state = 'APPLIED' AND (held <> NEW.row_count OR marked <> NEW.controlled_lines) THEN
  RAISE EXCEPTION 'an opening stock file is applied with all its lines' USING ERRCODE = '23514';
 END IF;
 -- The two stamps: the jobs the hospital picked, and whether one person may do both steps. Never one person with a controlled medicine in the file.
 NEW.approver_jobs := medicuria_pharmacy.opening_stock_approver_jobs(NEW.cell_id,NEW.facility_id);
 NEW.single_person_allowed := marked = 0 AND NOT medicuria_pharmacy.second_person_required(NEW.cell_id,NEW.facility_id,'STOCK');
 RETURN NEW;
END $f$;
CREATE TRIGGER opening_imports_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_pharmacy.opening_imports
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_opening_import();

CREATE FUNCTION medicuria_pharmacy.guard_opening_import_line() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.opening_imports i WHERE i.cell_id = NEW.cell_id AND i.facility_id = NEW.facility_id
   AND i.import_id = NEW.import_id AND i.state = 'WAITING') THEN
  RAISE EXCEPTION 'lines are added only to a file that still waits' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER opening_import_lines_guard BEFORE INSERT ON medicuria_pharmacy.opening_import_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_opening_import_line();
CREATE TRIGGER opening_import_lines_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.opening_import_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

-- Fresh planner statistics for the tables a file has just filled, inside its own transaction. The runtime role owns no table and cannot run ANALYZE
-- itself; this function runs it on these tables only, reads no row out and changes none.
CREATE FUNCTION medicuria_pharmacy.opening_stock_count_again(what text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $f$
BEGIN
 CASE what
  WHEN 'BATCHES' THEN ANALYZE medicuria_pharmacy.batches; ANALYZE medicuria_pharmacy.opening_import_lines;
  WHEN 'MOVEMENTS' THEN ANALYZE medicuria_pharmacy.movement_requests;
  ELSE RAISE EXCEPTION 'unknown table' USING ERRCODE = '22023';
 END CASE;
END $f$;
REVOKE ALL ON FUNCTION medicuria_pharmacy.opening_stock_count_again(text) FROM PUBLIC;

-- The new tables join the M39 cell write fence, as V570 and V1582 did. Idempotent.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_pharmacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_pharmacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
