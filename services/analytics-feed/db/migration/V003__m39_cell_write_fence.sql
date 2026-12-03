-- GENERATED from tools/m39_cell_write_fence/fence.sql.tmpl for analytics-feed by tools/m39_cell_write_fence/generate.py. Do not edit: the drift check refuses a hand-made difference.
-- M39 cell write fence. Every INSERT, UPDATE, DELETE and TRUNCATE on a medicuria_analytics_feed table locks the local placement record in its own transaction.
-- Same rules as clinical-core V145 and checked against it. The fence lives in its own schema, so a service grant or a count over medicuria_analytics_feed never includes it.
-- Authority-free (no GRANT): the functions run as the migration owner, so no runtime role needs a privilege here.
--
-- STANDALONE (the state this migration creates): no placement was ever provisioned. Writes are allowed and nothing has to be configured.
-- FLEET: the first m39_cell_route_fence row switches this database to FLEET in the same transaction. There is no way back. A write is then allowed only
-- when the session declares this cell and epoch (app.m39_cell_id, app.m39_cell_placements) and every matching placement is ACTIVE at that epoch.
-- The epoch is a fencing token (Kleppmann, 2016): it belongs to the running process, never to the database, so a stale process is refused after a switch.
--
-- Tables created by another migration, earlier or later, are covered when a placement is provisioned, when an order is delivered and after every run of the
-- production migrator. Until then a fleet process refuses to start. Every statement below can be applied again after the service schema was recreated.

CREATE SCHEMA IF NOT EXISTS medicuria_analytics_feed_fence;
REVOKE ALL ON SCHEMA medicuria_analytics_feed_fence FROM PUBLIC;

CREATE TABLE IF NOT EXISTS medicuria_analytics_feed_fence.m39_cell_route_fence (
 route_key VARCHAR(120) PRIMARY KEY,
 cell_id UUID NOT NULL,
 facility_id UUID NOT NULL,
 placement_epoch BIGINT NOT NULL CHECK (placement_epoch > 0),
 directory_version BIGINT NOT NULL CHECK (directory_version > 0),
 state VARCHAR(12) NOT NULL CHECK (state IN ('ACTIVE','FENCED')),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 CHECK (route_key ~ '^[a-z0-9][a-z0-9.-]{2,119}$')
);
CREATE UNIQUE INDEX IF NOT EXISTS m39_cell_route_fence_identity ON medicuria_analytics_feed_fence.m39_cell_route_fence(cell_id,facility_id,route_key);

-- One row that always exists. Without it a writer that saw "no placement" would hold nothing that the first provisioning has to wait for.
CREATE TABLE IF NOT EXISTS medicuria_analytics_feed_fence.m39_cell_write_mode (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 write_mode text NOT NULL CHECK (write_mode IN ('STANDALONE','FLEET')),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO medicuria_analytics_feed_fence.m39_cell_write_mode(write_mode) VALUES ('STANDALONE') ON CONFLICT DO NOTHING;

-- As in V145: no policy and no grant, so only the migration owner reaches these rows. They hold no patient or staff data.
ALTER TABLE medicuria_analytics_feed_fence.m39_cell_route_fence ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_analytics_feed_fence.m39_cell_write_mode ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_analytics_feed_fence.m39_cell_route_fence, medicuria_analytics_feed_fence.m39_cell_write_mode FROM PUBLIC;

-- The lease. Both reads are FOR SHARE and held to commit, so a fence waits for this transaction. Under REPEATABLE READ or SERIALIZABLE a row that changed
-- after the snapshot raises 40001, so an old snapshot can never pass.
CREATE OR REPLACE FUNCTION medicuria_analytics_feed_fence.m39_require_cell_write_placement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $lease$
DECLARE
 mode text;
 cell text := NULLIF(current_setting('app.m39_cell_id',true),'');
 placements text[] := string_to_array(NULLIF(current_setting('app.m39_cell_placements',true),''),',');
 facility text := lower(NULLIF(current_setting('medicuria.facility',true),''));
 placement record;
 matched boolean := false;
BEGIN
 SELECT m.write_mode INTO mode FROM medicuria_analytics_feed_fence.m39_cell_write_mode m FOR SHARE;
 IF mode IS NULL THEN
  RAISE EXCEPTION 'cell_fence_unavailable' USING ERRCODE = '55000';
 END IF;
 IF mode = 'STANDALONE' THEN
  IF cell IS NOT NULL OR placements IS NOT NULL THEN
   RAISE EXCEPTION 'cell_placement_not_provisioned' USING ERRCODE = '55000';
  END IF;
  RETURN NULL;
 END IF;
 IF cell IS NULL OR placements IS NULL THEN
  RAISE EXCEPTION 'cell_placement_undeclared' USING ERRCODE = '55000';
 END IF;
 -- A worker that is not bound to one facility (the outbox dispatcher) needs every placement of this database.
 FOR placement IN SELECT f.route_key,f.cell_id,f.placement_epoch,f.state FROM medicuria_analytics_feed_fence.m39_cell_route_fence f
   WHERE facility IS NULL OR f.facility_id::text = facility ORDER BY f.route_key FOR SHARE LOOP
  IF placement.state <> 'ACTIVE' THEN
   RAISE EXCEPTION 'cell_fenced' USING ERRCODE = '55000';
  END IF;
  IF placement.cell_id::text <> lower(cell) OR NOT (placement.route_key || '=' || placement.placement_epoch) = ANY (placements) THEN
   RAISE EXCEPTION 'cell_placement_stale' USING ERRCODE = '55000';
  END IF;
  matched := true;
 END LOOP;
 IF NOT matched THEN
  RAISE EXCEPTION 'cell_placement_unknown' USING ERRCODE = '55000';
 END IF;
 RETURN NULL;
END $lease$;

-- Tables of medicuria_analytics_feed that the lease does not cover yet.
CREATE OR REPLACE FUNCTION medicuria_analytics_feed_fence.m39_unfenced_tables() RETURNS SETOF regclass LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $gap$
 SELECT c.oid::regclass FROM pg_class c
  WHERE c.relnamespace = 'medicuria_analytics_feed'::regnamespace AND c.relkind IN ('r','p')
   AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgname = 'm39_cell_write_fence' AND t.tgenabled IN ('O','A'))
  ORDER BY c.relname
$gap$;

CREATE OR REPLACE FUNCTION medicuria_analytics_feed_fence.m39_attach_cell_write_fence() RETURNS integer LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $attach$
DECLARE
 target regclass;
 attached integer := 0;
BEGIN
 FOR target IN SELECT medicuria_analytics_feed_fence.m39_unfenced_tables() LOOP
  EXECUTE format('CREATE OR REPLACE TRIGGER m39_cell_write_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics_feed_fence.m39_require_cell_write_placement()',target);
  EXECUTE format('ALTER TABLE %s ENABLE TRIGGER m39_cell_write_fence',target);
  attached := attached + 1;
 END LOOP;
 RETURN attached;
END $attach$;

-- Placement changes. The table lock queues fairly behind the writers in flight (each holds ROW SHARE to commit) and ahead of new ones, so steady traffic
-- cannot starve a fence. Operators set lock_timeout, because new writes wait while the fence waits.
CREATE OR REPLACE FUNCTION medicuria_analytics_feed_fence.m39_guard_cell_placement_statement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $statement$
BEGIN
 IF TG_OP NOT IN ('INSERT','UPDATE') THEN
  RAISE EXCEPTION 'cell placement records are permanent; set FENCED instead' USING ERRCODE = '23514';
 END IF;
 LOCK TABLE medicuria_analytics_feed_fence.m39_cell_write_mode IN EXCLUSIVE MODE;
 IF TG_OP = 'INSERT' THEN
  UPDATE medicuria_analytics_feed_fence.m39_cell_write_mode SET write_mode = 'FLEET', changed_at = clock_timestamp();
  PERFORM medicuria_analytics_feed_fence.m39_attach_cell_write_fence();
 END IF;
 RETURN NULL;
END $statement$;
CREATE OR REPLACE TRIGGER m39_cell_placement_statement BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON medicuria_analytics_feed_fence.m39_cell_route_fence
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics_feed_fence.m39_guard_cell_placement_statement();

-- The same epoch may become ACTIVE again only in the same cell (rollback before the switch, when the target never served).
CREATE OR REPLACE FUNCTION medicuria_analytics_feed_fence.m39_guard_cell_placement_row() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $row$
BEGIN
 IF NEW.route_key <> OLD.route_key OR NEW.facility_id <> OLD.facility_id THEN
  RAISE EXCEPTION 'cell placement identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.placement_epoch < OLD.placement_epoch OR NEW.directory_version < OLD.directory_version THEN
  RAISE EXCEPTION 'cell placement epoch and directory version never go back' USING ERRCODE = '23514';
 END IF;
 IF NEW.cell_id <> OLD.cell_id AND NEW.placement_epoch = OLD.placement_epoch THEN
  RAISE EXCEPTION 'a new cell needs a new placement epoch' USING ERRCODE = '23514';
 END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $row$;
CREATE OR REPLACE TRIGGER m39_cell_placement_row BEFORE UPDATE ON medicuria_analytics_feed_fence.m39_cell_route_fence
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics_feed_fence.m39_guard_cell_placement_row();

CREATE OR REPLACE FUNCTION medicuria_analytics_feed_fence.m39_guard_cell_write_mode() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $mode$
BEGIN
 IF TG_OP <> 'UPDATE' THEN
  RAISE EXCEPTION 'the cell write mode record is permanent' USING ERRCODE = '23514';
 END IF;
 IF OLD.write_mode = 'FLEET' AND NEW.write_mode <> 'FLEET' THEN
  RAISE EXCEPTION 'a fleet cell cannot return to STANDALONE' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $mode$;
CREATE OR REPLACE TRIGGER m39_cell_write_mode_row BEFORE UPDATE OR DELETE ON medicuria_analytics_feed_fence.m39_cell_write_mode
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics_feed_fence.m39_guard_cell_write_mode();
CREATE OR REPLACE TRIGGER m39_cell_write_mode_truncate BEFORE TRUNCATE ON medicuria_analytics_feed_fence.m39_cell_write_mode
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics_feed_fence.m39_guard_cell_write_mode();

REVOKE ALL ON FUNCTION medicuria_analytics_feed_fence.m39_require_cell_write_placement(), medicuria_analytics_feed_fence.m39_unfenced_tables(), medicuria_analytics_feed_fence.m39_attach_cell_write_fence(),
 medicuria_analytics_feed_fence.m39_guard_cell_placement_statement(), medicuria_analytics_feed_fence.m39_guard_cell_placement_row(), medicuria_analytics_feed_fence.m39_guard_cell_write_mode() FROM PUBLIC;

SELECT medicuria_analytics_feed_fence.m39_attach_cell_write_fence();

-- Delivery of one M39 placement order. The cell epoch worker calls this function and reports the returned receipt to the management plane. Nothing else has
-- to be granted to that worker, and the receipt exists only when the change committed here.
CREATE SCHEMA IF NOT EXISTS medicuria_analytics_feed_fence;
REVOKE ALL ON SCHEMA medicuria_analytics_feed_fence FROM PUBLIC;
CREATE TABLE IF NOT EXISTS medicuria_analytics_feed_fence.m39_cell_fence_receipts (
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
ALTER TABLE medicuria_analytics_feed_fence.m39_cell_fence_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_analytics_feed_fence.m39_cell_fence_receipts FROM PUBLIC;

CREATE OR REPLACE FUNCTION medicuria_analytics_feed_fence.m39_refuse_receipt_change() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $receipt$
BEGIN
 RAISE EXCEPTION 'cell fence receipts are permanent' USING ERRCODE = '23514';
END $receipt$;
CREATE OR REPLACE TRIGGER m39_cell_fence_receipts_permanent BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_analytics_feed_fence.m39_cell_fence_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics_feed_fence.m39_refuse_receipt_change();

CREATE OR REPLACE FUNCTION medicuria_analytics_feed_fence.m39_deliver_cell_order(p_order uuid, p_order_no bigint, p_route text, p_cell uuid, p_epoch bigint, p_directory bigint, p_state text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $deliver$
DECLARE
 prior medicuria_analytics_feed_fence.m39_cell_fence_receipts;
 placement medicuria_analytics_feed_fence.m39_cell_route_fence;
 covered integer;
BEGIN
 IF p_order IS NULL OR p_order_no IS NULL OR p_route IS NULL OR p_cell IS NULL OR p_epoch IS NULL OR p_directory IS NULL
    OR p_state IS NULL OR p_state NOT IN ('ACTIVE','FENCED') THEN
  RAISE EXCEPTION 'cell_order_invalid' USING ERRCODE = '22023';
 END IF;
 -- Tables added since the last coverage run join the fence first. A table without it would make the confirmation untrue.
 PERFORM medicuria_analytics_feed_fence.m39_attach_cell_write_fence();
 -- Waits for every write transaction in flight and orders two deliveries of the same order.
 LOCK TABLE medicuria_analytics_feed_fence.m39_cell_write_mode IN EXCLUSIVE MODE;
 SELECT r.* INTO prior FROM medicuria_analytics_feed_fence.m39_cell_fence_receipts r WHERE r.order_id = p_order;
 IF FOUND THEN
  IF (prior.order_no,prior.route_key,prior.cell_id,prior.placement_epoch,prior.directory_version,prior.applied_state)
     IS DISTINCT FROM (p_order_no,p_route::varchar,p_cell,p_epoch,p_directory,p_state::varchar) THEN
   RAISE EXCEPTION 'cell_order_conflict' USING ERRCODE = '55000';
  END IF;
  RETURN to_jsonb(prior);
 END IF;
 IF EXISTS (SELECT 1 FROM medicuria_analytics_feed_fence.m39_cell_fence_receipts r WHERE r.route_key = p_route AND r.order_no >= p_order_no) THEN
  RAISE EXCEPTION 'cell_order_superseded' USING ERRCODE = '55000';
 END IF;
 SELECT f.* INTO placement FROM medicuria_analytics_feed_fence.m39_cell_route_fence f WHERE f.route_key = p_route FOR UPDATE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'cell_placement_missing' USING ERRCODE = '55000';
 END IF;
 -- A database that is already ahead, or that serves another cell at this epoch, is not the one the management plane means. One that is behind (it never
 -- received its activation) is moved forward, because a fence must also hold there.
 IF placement.placement_epoch > p_epoch OR (placement.placement_epoch = p_epoch AND placement.cell_id <> p_cell) THEN
  RAISE EXCEPTION 'cell_placement_mismatch' USING ERRCODE = '55000';
 END IF;
 UPDATE medicuria_analytics_feed_fence.m39_cell_route_fence f SET cell_id = p_cell, placement_epoch = p_epoch, directory_version = GREATEST(f.directory_version,p_directory), state = p_state
  WHERE f.route_key = p_route;
 SELECT count(*) INTO covered FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
  WHERE t.tgname = 'm39_cell_write_fence' AND t.tgenabled IN ('O','A') AND c.relnamespace = 'medicuria_analytics_feed'::regnamespace;
 IF EXISTS (SELECT 1 FROM medicuria_analytics_feed_fence.m39_unfenced_tables()) THEN
  RAISE EXCEPTION 'cell_fence_incomplete' USING ERRCODE = '55000';
 END IF;
 INSERT INTO medicuria_analytics_feed_fence.m39_cell_fence_receipts(order_id,order_no,route_key,cell_id,placement_epoch,directory_version,applied_state,
   previous_state,previous_cell,previous_epoch,covered_tables,applied_by)
  VALUES (p_order,p_order_no,p_route,p_cell,p_epoch,p_directory,p_state,placement.state,placement.cell_id,placement.placement_epoch,covered,session_user)
  RETURNING * INTO prior;
 RETURN to_jsonb(prior);
END $deliver$;
REVOKE ALL ON FUNCTION medicuria_analytics_feed_fence.m39_refuse_receipt_change(), medicuria_analytics_feed_fence.m39_deliver_cell_order(uuid,bigint,text,uuid,bigint,bigint,text) FROM PUBLIC;
