-- MEDICURIA V1870 (M22, additive): the opening stock of the stores, loaded from an Excel file (owner, 28 December 2026).
-- "Stock will be loaded via Excel. Build a template for them to download and fill and upload."
--  * stock_opening_imports: one row per file sent in. It says which file (name, SHA-256), what it holds (lines, items to create, batches, quantity,
--    value), who sent it and who decided. WAITING until it is applied or refused; decided once; never deleted.
--  * stock_opening_import_lines: the lines of the file as they were read. Only ever added.
--  * The quantities enter the stock ledger as movements of a new kind, OPENING_BALANCE, each naming its file: the database refuses such a movement
--    unless its file was applied in the same transaction. That file is the trusted evidence of the figure, as a goods receipt is of a RECEIVE.
--  * One file is applied once: the same SHA-256 cannot wait or be applied twice in one hospital (a refused file may be sent again).
--  * Who decides is the hospital's choice, stamped on the row by the database at the decision and never taken from the writer:
--      M22 opening_stock_second_person (ships 1): another person than the one who sent the file applies it. 0: the sender may.
--      M22 opening_stock_approvers (ships STORES_MANAGER,FINANCE_MANAGER): the leader jobs that may apply a file another person sent.
--    The checks read the stamps, so no writer applies their own file where two people are required, nor under a job the hospital did not pick.
-- Needs V1326 (hospital_setting) and V1316 (m22_refuse_retired_item, m22_refuse_retired_bin). The earlier service runs on unchanged: it never writes
-- the new kind. Undo: U1870.
BEGIN;

CREATE TABLE medicuria_operations.stock_opening_imports(
 import_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 file_name varchar(200) NOT NULL CHECK(btrim(file_name)<>''),
 file_sha256 char(64) NOT NULL CHECK(file_sha256 ~ '^[0-9a-f]{64}$'),
 file_kind varchar(4) NOT NULL CHECK(file_kind IN('XLSX','CSV')),
 row_count integer NOT NULL CHECK(row_count BETWEEN 1 AND 20000),
 items_to_create integer NOT NULL CHECK(items_to_create>=0),
 batch_count integer NOT NULL CHECK(batch_count>=0),
 total_quantity bigint NOT NULL CHECK(total_quantity>0),
 -- The value of the lines that give a cost; unvalued_lines says how many give none.
 total_value_minor bigint NOT NULL CHECK(total_value_minor>=0),
 unvalued_lines integer NOT NULL DEFAULT 0 CHECK(unvalued_lines>=0),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 state varchar(8) NOT NULL CHECK(state IN('WAITING','APPLIED','REFUSED')),
 -- Stamped by the trigger below from the hospital's settings: when the file came in, and again at the decision.
 single_person_allowed boolean NOT NULL DEFAULT false,
 approver_jobs varchar(120) NOT NULL DEFAULT '',
 uploaded_by uuid NOT NULL,
 uploaded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 decided_by uuid,
 -- Under which job the person decided: one of the leader jobs, or UPLOADER for the person who sent the file.
 decided_as varchar(20) CHECK(decided_as IS NULL OR decided_as IN('UPLOADER','STORES_MANAGER','FINANCE_MANAGER','HOSPITAL_DIRECTOR','ADMINISTRATOR')),
 decided_at timestamptz,
 decision_note varchar(500),
 decide_command_id uuid,
 UNIQUE(cell_id,facility_id,uploaded_by,command_id),
 UNIQUE(cell_id,facility_id,import_id),
 CONSTRAINT stock_opening_imports_decided CHECK((state='WAITING')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)
  AND (decided_by IS NULL)=(decided_as IS NULL) AND (decided_by IS NULL)=(decide_command_id IS NULL)),
 -- Nobody applies the file they sent in, unless the hospital lets one person do both (single_person_allowed is the setting
 -- opening_stock_second_person, stamped at the decision). The row says truthfully whether the sender decided: decided_as is UPLOADER
 -- for the sender and for nobody else.
 CONSTRAINT stock_opening_imports_second_person CHECK((decided_as='UPLOADER')=(decided_by=uploaded_by)
  AND (state<>'APPLIED' OR decided_by<>uploaded_by OR single_person_allowed)),
 -- Another person applies it only under a job the hospital picked (approver_jobs is the setting opening_stock_approvers, stamped at the decision).
 CONSTRAINT stock_opening_imports_approver CHECK(state<>'APPLIED' OR decided_as='UPLOADER' OR decided_as=ANY(string_to_array(approver_jobs,',')))
);
CREATE UNIQUE INDEX stock_opening_imports_file_once ON medicuria_operations.stock_opening_imports(cell_id,facility_id,file_sha256) WHERE state<>'REFUSED';
CREATE INDEX stock_opening_imports_newest ON medicuria_operations.stock_opening_imports(cell_id,facility_id,uploaded_at DESC);

CREATE TABLE medicuria_operations.stock_opening_import_lines(
 import_id uuid NOT NULL,
 -- The number of the line in the file, as Excel shows it.
 line_no integer NOT NULL CHECK(line_no BETWEEN 1 AND 1100000),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 action varchar(12) NOT NULL CHECK(action IN('CREATE_ITEM','ADD_STOCK')),
 item_id uuid NOT NULL,
 sku varchar(160) NOT NULL CHECK(sku ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 title varchar(240) NOT NULL CHECK(btrim(title)<>''),
 title_fr varchar(240),
 stock_class varchar(40) NOT NULL,
 unit varchar(40) NOT NULL CHECK(btrim(unit)<>''),
 pack_size numeric(12,4) CHECK(pack_size IS NULL OR pack_size>0),
 bin_code varchar(160) NOT NULL CHECK(bin_code ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 lot_code varchar(160) NOT NULL CHECK(lot_code ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 expiry_date date,
 quantity bigint NOT NULL CHECK(quantity BETWEEN 1 AND 1000000),
 unit_cost_minor bigint CHECK(unit_cost_minor IS NULL OR unit_cost_minor>=0),
 reorder_level bigint CHECK(reorder_level IS NULL OR reorder_level>=0),
 minimum_level bigint CHECK(minimum_level IS NULL OR minimum_level>=0),
 maximum_level bigint CHECK(maximum_level IS NULL OR maximum_level>=0),
 controlled boolean NOT NULL DEFAULT false,
 note varchar(500),
 PRIMARY KEY(import_id,line_no),
 -- One item, batch and location stands on one line of a file.
 UNIQUE(import_id,sku,lot_code,bin_code),
 FOREIGN KEY(cell_id,facility_id,import_id) REFERENCES medicuria_operations.stock_opening_imports(cell_id,facility_id,import_id)
);
-- The ledger looks a line up by its article when it takes the opening figure.
CREATE INDEX stock_opening_import_lines_article ON medicuria_operations.stock_opening_import_lines(import_id,item_id,lot_code,bin_code);

-- The settings in force, read by the database itself. No stored value means the shipped one.
CREATE FUNCTION medicuria_operations.stock_opening_approver_jobs(p_cell uuid,p_facility uuid) RETURNS text LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT CASE WHEN jsonb_typeof(s.value)='string' AND (s.value #>> '{}') ~ '^(STORES_MANAGER|FINANCE_MANAGER|HOSPITAL_DIRECTOR|ADMINISTRATOR)(,(STORES_MANAGER|FINANCE_MANAGER|HOSPITAL_DIRECTOR|ADMINISTRATOR)){0,3}$'
   THEN s.value #>> '{}' END FROM medicuria_operations.facility_settings s
  WHERE s.cell_id=p_cell AND s.facility_id=p_facility AND s.module_id='M22' AND s.setting_key='opening_stock_approvers'),'STORES_MANAGER,FINANCE_MANAGER')
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_opening_approver_jobs(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.stock_opening_approver_jobs(uuid,uuid) TO medicuria_operations_runtime;

-- A file comes in waiting, is decided once, and is never deleted. What was sent in is kept as it was; the rule in force is stamped from the settings.
CREATE FUNCTION medicuria_operations.stock_opening_import_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'an opening stock file is never deleted' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'WAITING' THEN RAISE EXCEPTION 'an opening stock file comes in waiting' USING ERRCODE='23514'; END IF;
 ELSE
  IF OLD.state<>'WAITING' OR NEW.state NOT IN('APPLIED','REFUSED') THEN RAISE EXCEPTION 'an opening stock file is decided once' USING ERRCODE='23514'; END IF;
  IF (NEW.import_id,NEW.cell_id,NEW.facility_id,NEW.file_name,NEW.file_sha256,NEW.file_kind,NEW.row_count,NEW.items_to_create,NEW.batch_count,
      NEW.total_quantity,NEW.total_value_minor,NEW.unvalued_lines,NEW.currency,NEW.uploaded_by,NEW.uploaded_at,NEW.command_id)
     IS DISTINCT FROM
     (OLD.import_id,OLD.cell_id,OLD.facility_id,OLD.file_name,OLD.file_sha256,OLD.file_kind,OLD.row_count,OLD.items_to_create,OLD.batch_count,
      OLD.total_quantity,OLD.total_value_minor,OLD.unvalued_lines,OLD.currency,OLD.uploaded_by,OLD.uploaded_at,OLD.command_id) THEN
   RAISE EXCEPTION 'what an opening stock file holds is never changed' USING ERRCODE='23514';
  END IF;
  NEW.decided_at:=clock_timestamp();
 END IF;
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','opening_stock_second_person',1)=0;
 NEW.approver_jobs:=medicuria_operations.stock_opening_approver_jobs(NEW.cell_id,NEW.facility_id);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_opening_import_guard() FROM PUBLIC;
CREATE TRIGGER stock_opening_import_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.stock_opening_imports
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_opening_import_guard();

-- The lines are written with their file, while it waits, and never again.
CREATE FUNCTION medicuria_operations.stock_opening_line_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'the lines of an opening stock file are only ever added' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_opening_imports i WHERE i.import_id=NEW.import_id AND i.cell_id=NEW.cell_id
   AND i.facility_id=NEW.facility_id AND i.state='WAITING' AND i.uploaded_at>=transaction_timestamp()) THEN
  RAISE EXCEPTION 'the lines of an opening stock file are written with the file' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_opening_line_guard() FROM PUBLIC;
CREATE TRIGGER stock_opening_line_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.stock_opening_import_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_opening_line_guard();

-- ---------------------------------------------------------------- the ledger: a movement of its own kind, with its file as evidence
ALTER TABLE medicuria_operations.stock_movements DROP CONSTRAINT stock_movements_movement_check;
ALTER TABLE medicuria_operations.stock_movements ADD CONSTRAINT stock_movements_movement_check
 CHECK(movement IN ('RECEIVE','RESERVE','ISSUE','RELEASE','RETURN','ADJUST','TRANSFER_OUT','TRANSFER_IN',
  'RETURN_RESTOCKED','RETURN_DISPOSED','RETURN_TO_SUPPLIER','OPENING_BALANCE'));
ALTER TABLE medicuria_operations.stock_movements
 ADD COLUMN opening_import_id uuid REFERENCES medicuria_operations.stock_opening_imports(import_id),
 ADD CONSTRAINT stock_movements_opening_evidence CHECK((movement='OPENING_BALANCE')=(opening_import_id IS NOT NULL)),
 ADD CONSTRAINT stock_movements_opening_adds CHECK(movement<>'OPENING_BALANCE' OR direction='INCREASE');
CREATE INDEX stock_movements_opening_import ON medicuria_operations.stock_movements(opening_import_id) WHERE opening_import_id IS NOT NULL;

-- An opening figure stands in the ledger only with its file, applied in this same transaction, and on a line of that file. A retired item or
-- location takes none, as it takes no delivery (V1316).
CREATE FUNCTION medicuria_operations.stock_opening_movement_evidence() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_opening_imports i WHERE i.import_id=NEW.opening_import_id AND i.cell_id=NEW.cell_id
   AND i.facility_id=NEW.facility_id AND i.state='APPLIED' AND i.decided_at>=transaction_timestamp()) THEN
  RAISE EXCEPTION 'opening_evidence_required' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_opening_import_lines l WHERE l.import_id=NEW.opening_import_id AND l.item_id=NEW.item_id
   AND l.lot_code=NEW.lot_code AND l.bin_code=NEW.bin_code AND l.quantity=NEW.quantity) THEN
  RAISE EXCEPTION 'opening_evidence_required' USING ERRCODE='23514';
 END IF;
 PERFORM medicuria_operations.m22_refuse_retired_item(NEW.cell_id,NEW.facility_id,NEW.item_id);
 PERFORM medicuria_operations.m22_refuse_retired_bin(NEW.cell_id,NEW.facility_id,NEW.bin_code);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_opening_movement_evidence() FROM PUBLIC;
CREATE TRIGGER stock_opening_movement_evidence BEFORE INSERT ON medicuria_operations.stock_movements
 FOR EACH ROW WHEN (NEW.movement='OPENING_BALANCE') EXECUTE FUNCTION medicuria_operations.stock_opening_movement_evidence();
-- One line of a file makes one movement.
CREATE UNIQUE INDEX stock_movements_opening_once ON medicuria_operations.stock_movements(opening_import_id,item_id,lot_code,bin_code)
 WHERE opening_import_id IS NOT NULL;

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['stock_opening_imports','stock_opening_import_lines'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY operations_scoped_access ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '
   || 'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '
   || 'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
-- The service adds a file and decides it once (the row is locked FOR UPDATE for that, which needs UPDATE); the trigger refuses every other change.
-- The lines are only ever added. No DELETE on either.
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_opening_imports TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.stock_opening_import_lines TO medicuria_operations_runtime;

-- M39 cell write fence on the new tables (as V1850 and V1860), inside this transaction.
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
