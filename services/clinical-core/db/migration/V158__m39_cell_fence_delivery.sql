-- GENERATED from tools/m39_cell_write_fence/delivery.sql.tmpl for clinical-core. Do not edit. The fence itself is V145.
-- The receipts live outside the public schema, so V145 does not count them as clinical tables.
-- Delivery of one M39 placement order. The cell epoch worker calls this function and reports the returned receipt to the management plane. Nothing else has
-- to be granted to that worker, and the receipt exists only when the change committed here.
CREATE SCHEMA IF NOT EXISTS medicuria_clinical_fence;
REVOKE ALL ON SCHEMA medicuria_clinical_fence FROM PUBLIC;
CREATE TABLE IF NOT EXISTS medicuria_clinical_fence.m39_cell_fence_receipts (
 order_id uuid PRIMARY KEY,
 order_no bigint NOT NULL CHECK (order_no > 0),
 route_key varchar(120) NOT NULL,
 cell_id uuid NOT NULL,
 placement_epoch bigint NOT NULL CHECK (placement_epoch > 0),
 directory_version bigint NOT NULL CHECK (directory_version > 0),
 applied_state varchar(12) NOT NULL CHECK (applied_state IN ('ACTIVE','FENCED')),
 previous_state varchar(12) NOT NULL,
 previous_cell uuid NOT NULL,
 previous_epoch bigint NOT NULL,
 covered_tables integer NOT NULL CHECK (covered_tables > 0),
 applied_by name NOT NULL,
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE (route_key, order_no)
);
ALTER TABLE medicuria_clinical_fence.m39_cell_fence_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_clinical_fence.m39_cell_fence_receipts FROM PUBLIC;

CREATE OR REPLACE FUNCTION medicuria_clinical_fence.m39_refuse_receipt_change() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $receipt$
BEGIN
 RAISE EXCEPTION 'cell fence receipts are permanent' USING ERRCODE = '23514';
END $receipt$;
CREATE OR REPLACE TRIGGER m39_cell_fence_receipts_permanent BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_clinical_fence.m39_cell_fence_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_clinical_fence.m39_refuse_receipt_change();

CREATE OR REPLACE FUNCTION medicuria_clinical_fence.m39_deliver_cell_order(p_order uuid, p_order_no bigint, p_route text, p_cell uuid, p_epoch bigint, p_directory bigint, p_state text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $deliver$
DECLARE
 prior medicuria_clinical_fence.m39_cell_fence_receipts;
 placement public.m39_cell_route_fence;
 covered integer;
BEGIN
 IF p_order IS NULL OR p_order_no IS NULL OR p_route IS NULL OR p_cell IS NULL OR p_epoch IS NULL OR p_directory IS NULL
    OR p_state IS NULL OR p_state NOT IN ('ACTIVE','FENCED') THEN
  RAISE EXCEPTION 'cell_order_invalid' USING ERRCODE = '22023';
 END IF;
 -- Tables added since the last coverage run join the fence first. A table without it would make the confirmation untrue.
 PERFORM public.m39_attach_cell_write_fence();
 -- Waits for every write transaction in flight and orders two deliveries of the same order.
 LOCK TABLE public.m39_cell_write_mode IN EXCLUSIVE MODE;
 SELECT r.* INTO prior FROM medicuria_clinical_fence.m39_cell_fence_receipts r WHERE r.order_id = p_order;
 IF FOUND THEN
  IF (prior.order_no,prior.route_key,prior.cell_id,prior.placement_epoch,prior.directory_version,prior.applied_state)
     IS DISTINCT FROM (p_order_no,p_route::varchar,p_cell,p_epoch,p_directory,p_state::varchar) THEN
   RAISE EXCEPTION 'cell_order_conflict' USING ERRCODE = '55000';
  END IF;
  RETURN to_jsonb(prior);
 END IF;
 IF EXISTS (SELECT 1 FROM medicuria_clinical_fence.m39_cell_fence_receipts r WHERE r.route_key = p_route AND r.order_no >= p_order_no) THEN
  RAISE EXCEPTION 'cell_order_superseded' USING ERRCODE = '55000';
 END IF;
 SELECT f.* INTO placement FROM public.m39_cell_route_fence f WHERE f.route_key = p_route FOR UPDATE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'cell_placement_missing' USING ERRCODE = '55000';
 END IF;
 -- A database that is already ahead, or that serves another cell at this epoch, is not the one the management plane means. One that is behind (it never
 -- received its activation) is moved forward, because a fence must also hold there.
 IF placement.placement_epoch > p_epoch OR (placement.placement_epoch = p_epoch AND placement.cell_id <> p_cell) THEN
  RAISE EXCEPTION 'cell_placement_mismatch' USING ERRCODE = '55000';
 END IF;
 UPDATE public.m39_cell_route_fence f SET cell_id = p_cell, placement_epoch = p_epoch, directory_version = GREATEST(f.directory_version,p_directory), state = p_state
  WHERE f.route_key = p_route;
 SELECT count(*) INTO covered FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
  WHERE t.tgname = 'm39_cell_write_fence' AND t.tgenabled IN ('O','A') AND c.relnamespace = 'public'::regnamespace;
 IF EXISTS (SELECT 1 FROM public.m39_unfenced_clinical_tables()) THEN
  RAISE EXCEPTION 'cell_fence_incomplete' USING ERRCODE = '55000';
 END IF;
 INSERT INTO medicuria_clinical_fence.m39_cell_fence_receipts(order_id,order_no,route_key,cell_id,placement_epoch,directory_version,applied_state,
   previous_state,previous_cell,previous_epoch,covered_tables,applied_by)
  VALUES (p_order,p_order_no,p_route,p_cell,p_epoch,p_directory,p_state,placement.state,placement.cell_id,placement.placement_epoch,covered,session_user)
  RETURNING * INTO prior;
 RETURN to_jsonb(prior);
END $deliver$;
REVOKE ALL ON FUNCTION medicuria_clinical_fence.m39_refuse_receipt_change(), medicuria_clinical_fence.m39_deliver_cell_order(uuid,bigint,text,uuid,bigint,bigint,text) FROM PUBLIC;
