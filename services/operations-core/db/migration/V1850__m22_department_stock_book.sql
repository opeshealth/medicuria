-- MEDICURIA V1850 (M22, additive): the stock a department holds, and its book (owner, 28 December 2026).
-- "Each department holds its own stock: medicines and the other things it needs to run. The head of department asks the stores for them, and the
--  department sees what it has and what happened to it."
--  * department_stock_movements: the book of one department, only ever added to. RECEIVED (a delivery the department confirmed, of a department
--    request REQ or a medicine request SR), USED, RETURNED (sent back to the stores), EXPIRED (thrown away), ADJUSTED (a count: the difference).
--    Each line says who and when, and the quantity the department held afterwards.
--  * department_stock_balances: what each department holds now, one line per article. Only the trigger below writes a quantity there, from the book.
--  * An article is a stock item of the stores (item_id) or a medicine named by its code or name, as the medicine requests name it (V1289): the stock
--    office still keeps no medicine item (V027).
--  * The "cupboard" figure of a ward par level (V520) is now the same quantity: the trigger keeps it equal for an item with a par level. The cupboard
--    figures already counted open the book (ADJUSTED, "Opening figure"), so nothing a department counted is lost.
-- A department never holds less than nothing here: a use, return or disposal above what the book holds is refused, and the department counts first.
-- Undo: U1850.
BEGIN;

CREATE TABLE medicuria_operations.department_stock_balances(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 unit_code varchar(160) NOT NULL CHECK(unit_code<>''),
 item_key varchar(200) NOT NULL CHECK(item_key ~ '^(ITEM|MED):.{1,190}$'),
 item_id uuid,
 medicine_code varchar(160),
 item_name varchar(240) NOT NULL CHECK(length(btrim(item_name))>=1),
 unit varchar(40),
 quantity bigint NOT NULL CHECK(quantity>=0 AND quantity<=1000000000),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,unit_code,item_key),
 CONSTRAINT department_stock_balances_article CHECK((item_key LIKE 'ITEM:%')=(item_id IS NOT NULL) AND (item_id IS NULL OR medicine_code IS NULL))
);

CREATE TABLE medicuria_operations.department_stock_movements(
 movement_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 unit_code varchar(160) NOT NULL CHECK(unit_code<>''),
 item_key varchar(200) NOT NULL CHECK(item_key ~ '^(ITEM|MED):.{1,190}$'),
 item_id uuid,
 medicine_code varchar(160),
 item_name varchar(240) NOT NULL CHECK(length(btrim(item_name))>=1),
 unit varchar(40),
 kind varchar(10) NOT NULL CHECK(kind IN('RECEIVED','USED','RETURNED','EXPIRED','ADJUSTED')),
 -- The change of the quantity held: above zero for a delivery, below zero for a use, a return and a disposal, the difference for a count.
 quantity bigint NOT NULL CHECK(quantity BETWEEN -1000000000 AND 1000000000),
 balance_after bigint NOT NULL CHECK(balance_after>=0),
 -- The request the delivery belongs to (REQ-0001, SR-001).
 reference varchar(40),
 note varchar(500),
 actor_id uuid NOT NULL,
 command_id uuid,
 request_hash char(64),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CONSTRAINT department_stock_movements_article CHECK((item_key LIKE 'ITEM:%')=(item_id IS NOT NULL) AND (item_id IS NULL OR medicine_code IS NULL)),
 CONSTRAINT department_stock_movements_direction CHECK((kind='RECEIVED' AND quantity>0) OR (kind IN('USED','RETURNED','EXPIRED') AND quantity<0) OR kind='ADJUSTED'),
 CONSTRAINT department_stock_movements_command CHECK((command_id IS NULL)=(request_hash IS NULL))
);
-- One command of one person writes one line: a repeated request adds nothing.
CREATE UNIQUE INDEX department_stock_movements_command_once ON medicuria_operations.department_stock_movements(cell_id,facility_id,actor_id,command_id) WHERE command_id IS NOT NULL;
CREATE INDEX department_stock_movements_book ON medicuria_operations.department_stock_movements(cell_id,facility_id,unit_code,recorded_at DESC);
CREATE INDEX department_stock_movements_article_book ON medicuria_operations.department_stock_movements(cell_id,facility_id,unit_code,item_key,recorded_at DESC);

-- The book is only ever added to, and the quantity held follows it: what a writer sent as balance_after is ignored.
CREATE FUNCTION medicuria_operations.department_stock_movement_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE held bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'the stock book of a department is only ever added to' USING ERRCODE='23514'; END IF;
 INSERT INTO medicuria_operations.department_stock_balances AS b(cell_id,facility_id,unit_code,item_key,item_id,medicine_code,item_name,unit,quantity)
  VALUES(NEW.cell_id,NEW.facility_id,NEW.unit_code,NEW.item_key,NEW.item_id,NEW.medicine_code,NEW.item_name,NEW.unit,0)
  ON CONFLICT(cell_id,facility_id,unit_code,item_key) DO UPDATE SET updated_at=clock_timestamp()
  RETURNING b.quantity INTO held;
 held:=held+NEW.quantity;
 IF held<0 THEN RAISE EXCEPTION 'department % holds less of % than this line takes', NEW.unit_code, NEW.item_key USING ERRCODE='23514'; END IF;
 IF held>1000000000 THEN RAISE EXCEPTION 'quantity out of range' USING ERRCODE='23514'; END IF;
 UPDATE medicuria_operations.department_stock_balances SET quantity=held,updated_at=clock_timestamp()
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND unit_code=NEW.unit_code AND item_key=NEW.item_key;
 NEW.balance_after:=held;
 -- The cupboard figure of the ward par level is this quantity.
 IF NEW.item_id IS NOT NULL THEN
  UPDATE medicuria_operations.stock_par_levels SET cupboard_quantity=held,updated_by=NEW.actor_id,updated_at=clock_timestamp()
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND unit_code=NEW.unit_code AND item_id=NEW.item_id AND cupboard_quantity<>held;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.department_stock_movement_guard() FROM PUBLIC;
CREATE TRIGGER department_stock_movement_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.department_stock_movements
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.department_stock_movement_guard();

-- A par level never shows another figure than the book: set for an article the department already holds, or written by an earlier service, it takes the
-- quantity of the book. Without a line in the book it keeps what was written.
CREATE FUNCTION medicuria_operations.stock_par_level_cupboard_follows_book() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE held bigint;
BEGIN
 SELECT b.quantity INTO held FROM medicuria_operations.department_stock_balances b
  WHERE b.cell_id=NEW.cell_id AND b.facility_id=NEW.facility_id AND b.unit_code=NEW.unit_code AND b.item_key='ITEM:'||NEW.item_id::text;
 IF FOUND THEN NEW.cupboard_quantity:=held; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_par_level_cupboard_follows_book() FROM PUBLIC;
CREATE TRIGGER a_stock_par_level_cupboard_follows_book BEFORE INSERT OR UPDATE ON medicuria_operations.stock_par_levels
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_par_level_cupboard_follows_book();

-- The cupboard figures the departments already counted open the book, with the person and the time of that count.
INSERT INTO medicuria_operations.department_stock_movements(movement_id,cell_id,facility_id,unit_code,item_key,item_id,item_name,unit,kind,quantity,balance_after,note,actor_id,recorded_at)
 SELECT gen_random_uuid(),p.cell_id,p.facility_id,p.unit_code,'ITEM:'||p.item_id::text,p.item_id,
  left(COALESCE(NULLIF(btrim(i.fields->>'title'),''),NULLIF(btrim(i.fields->>'sku'),''),p.item_id::text),240),NULLIF(left(btrim(COALESCE(i.fields->>'unit','')),40),''),
  'ADJUSTED',p.cupboard_quantity,p.cupboard_quantity,'Opening figure: the cupboard count of the ward par level',p.updated_by,p.updated_at
 FROM medicuria_operations.stock_par_levels p JOIN medicuria_operations.items i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.id=p.item_id
 WHERE p.active AND p.cupboard_quantity>0;

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['department_stock_balances','department_stock_movements'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY operations_scoped_access ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '
   || 'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '
   || 'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
-- No UPDATE or DELETE on the book. The quantities are written by the trigger, which runs with the rights of the service: so it may write that table, and
-- the service itself only ever adds a line to the book.
GRANT SELECT,INSERT ON medicuria_operations.department_stock_movements TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.department_stock_balances TO medicuria_operations_runtime;

-- M39 cell write fence on the new tables (as V662, V900 and V1289).
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
