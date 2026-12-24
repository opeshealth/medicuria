-- V1295 (M22, additive): a readable number for every stock office record (docs/drawings/7-stock-office.html): adjustment ADJ-, count SC-,
-- disposal DSP-, transfer TR-, return RET-, loan LN-, complaint QC-, recall RCL- and donation DON-, counted per hospital cell and facility.
-- The numbers sit beside the records in one table: the records themselves, several of them append-only, are not touched. A trigger gives
-- the number in the transaction that writes the record, so no service can forget it, and a number is never changed or given twice.
BEGIN;

CREATE TABLE medicuria_operations.stock_record_counters(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 prefix varchar(4) NOT NULL CHECK(prefix ~ '^[A-Z]{2,4}$'),
 last_number bigint NOT NULL CHECK(last_number>=1),
 PRIMARY KEY(cell_id,facility_id,prefix)
);
CREATE TABLE medicuria_operations.stock_record_numbers(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 record_id uuid NOT NULL,
 record_no varchar(16) NOT NULL CHECK(record_no ~ '^[A-Z]{2,4}-[0-9]{4,11}$'),
 PRIMARY KEY(cell_id,facility_id,record_id),
 UNIQUE(cell_id,facility_id,record_no)
);

-- TG_ARGV: the prefix, then the name of the record's id column.
CREATE FUNCTION medicuria_operations.m22_number_stock_record() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE n bigint;
BEGIN
 INSERT INTO medicuria_operations.stock_record_counters AS c(cell_id,facility_id,prefix,last_number)
  VALUES(NEW.cell_id,NEW.facility_id,TG_ARGV[0],1)
  ON CONFLICT(cell_id,facility_id,prefix) DO UPDATE SET last_number=c.last_number+1 RETURNING c.last_number INTO n;
 INSERT INTO medicuria_operations.stock_record_numbers(cell_id,facility_id,record_id,record_no)
  VALUES(NEW.cell_id,NEW.facility_id,(to_jsonb(NEW)->>TG_ARGV[1])::uuid,TG_ARGV[0]||'-'||lpad(n::text,greatest(4,length(n::text)),'0'));
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION medicuria_operations.m22_number_stock_record() FROM PUBLIC;

-- Existing records are numbered in the order they were made. The owner may be a non-superuser, so FORCE is lifted for it while it reads
-- them, inside this transaction only (as V144).
DO $number$
DECLARE t text[]; scope text;
BEGIN
 FOREACH t SLICE 1 IN ARRAY ARRAY[
   ['stock_adjustments','adjustment_id','requested_at','ADJ'],['stock_counts','count_id','requested_at','SC'],
   ['stock_disposals','disposal_id','created_at','DSP'],['stock_transfers','transfer_id','transferred_at','TR'],
   ['stock_movements','movement_id','occurred_at','RET'],['stock_loans','loan_id','created_at','LN'],
   ['stock_quality_complaints','complaint_id','created_at','QC'],['stock_recalls','recall_id','created_at','RCL'],
   ['stock_donations','donation_id','received_at','DON']]
 LOOP
  scope:=CASE WHEN t[1]='stock_movements' THEN ' WHERE movement=''RETURN''' ELSE '' END;
  EXECUTE format('ALTER TABLE medicuria_operations.%I NO FORCE ROW LEVEL SECURITY',t[1]);
  EXECUTE format('INSERT INTO medicuria_operations.stock_record_numbers(cell_id,facility_id,record_id,record_no) '
   ||'SELECT cell_id,facility_id,%1$I,%3$L||''-''||lpad(n::text,greatest(4,length(n::text)),''0'') FROM (SELECT cell_id,facility_id,%1$I,'
   ||'row_number() OVER(PARTITION BY cell_id,facility_id ORDER BY %2$I,%1$I) AS n FROM medicuria_operations.%4$I%5$s) x',t[2],t[3],t[4],t[1],scope);
  EXECUTE format('INSERT INTO medicuria_operations.stock_record_counters(cell_id,facility_id,prefix,last_number) '
   ||'SELECT cell_id,facility_id,%L,count(*) FROM medicuria_operations.%I%s GROUP BY cell_id,facility_id',t[4],t[1],scope);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t[1]);
  EXECUTE format('CREATE TRIGGER m22_number_stock_record AFTER INSERT ON medicuria_operations.%I FOR EACH ROW %s '
   ||'EXECUTE FUNCTION medicuria_operations.m22_number_stock_record(%L,%L)',t[1],
   CASE WHEN t[1]='stock_movements' THEN 'WHEN (NEW.movement=''RETURN'')' ELSE '' END,t[4],t[2]);
 END LOOP;
END $number$;

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['stock_record_counters','stock_record_numbers']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE(last_number) ON medicuria_operations.stock_record_counters TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.stock_record_numbers TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
