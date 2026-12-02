-- V145 - M39 cell write fence. Every INSERT, UPDATE, DELETE and TRUNCATE on a clinical table locks the local placement record in its own transaction.
-- Authority-free (no GRANT / CREATE POLICY): the trigger functions run as the migration owner, so the runtime role needs no privilege on these tables.
--
-- STANDALONE (the state this migration creates): the hospital runs one cell and no placement was ever provisioned. Writes are allowed.
-- FLEET: the first m39_cell_route_fence row switches the database to FLEET in the same transaction. There is no way back. A write is then allowed only
-- when the session declares this cell and epoch (app.m39_cell_id, app.m39_cell_placements) and every matching placement is ACTIVE at that epoch.
-- The epoch is a fencing token: it belongs to the running process, never to the database, so a stale process is refused after a switch.
--
-- Tables created by a LATER migration are covered by ending that migration with: SELECT public.m39_attach_cell_write_fence();

-- Same definition as services/cell-lifecycle-core/db/cell-ingress/V001, which a site may already have applied here.
CREATE TABLE IF NOT EXISTS public.m39_cell_route_fence (
 route_key VARCHAR(120) PRIMARY KEY,
 cell_id UUID NOT NULL,
 facility_id UUID NOT NULL,
 placement_epoch BIGINT NOT NULL CHECK (placement_epoch > 0),
 directory_version BIGINT NOT NULL CHECK (directory_version > 0),
 state VARCHAR(12) NOT NULL CHECK (state IN ('ACTIVE','FENCED')),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 CHECK (route_key ~ '^[a-z0-9][a-z0-9.-]{2,119}$')
);
CREATE UNIQUE INDEX IF NOT EXISTS m39_cell_route_fence_identity ON public.m39_cell_route_fence(cell_id,facility_id,route_key);

-- One row that always exists. Without it a writer that saw "no placement" would hold nothing that the first provisioning has to wait for.
CREATE TABLE public.m39_cell_write_mode (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 write_mode text NOT NULL CHECK (write_mode IN ('STANDALONE','FLEET')),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO public.m39_cell_write_mode(write_mode)
 SELECT CASE WHEN EXISTS (SELECT 1 FROM public.m39_cell_route_fence) THEN 'FLEET' ELSE 'STANDALONE' END;

-- ENABLE without FORCE: the owner-run functions below must read these rows. They hold no patient or staff data and every other role is denied by default.
ALTER TABLE public.m39_cell_route_fence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.m39_cell_write_mode ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.m39_cell_route_fence, public.m39_cell_write_mode FROM PUBLIC;

-- The lease. Both reads are FOR SHARE and held to commit, so a fence waits for this transaction. Under REPEATABLE READ or SERIALIZABLE a row that changed
-- after the snapshot raises 40001, so an old snapshot can never pass.
CREATE FUNCTION public.m39_require_cell_write_placement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $lease$
DECLARE
 mode text;
 cell text := NULLIF(current_setting('app.m39_cell_id',true),'');
 placements text[] := string_to_array(NULLIF(current_setting('app.m39_cell_placements',true),''),',');
 facility text := lower(NULLIF(current_setting('app.facility_id',true),''));
 placement record;
 matched boolean := false;
BEGIN
 SELECT m.write_mode INTO mode FROM public.m39_cell_write_mode m FOR SHARE;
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
 FOR placement IN SELECT f.route_key,f.cell_id,f.placement_epoch,f.state FROM public.m39_cell_route_fence f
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

-- Tables of the public schema that the lease does not cover yet. Reads the catalog only; the service refuses a fleet start while this is not empty.
CREATE FUNCTION public.m39_unfenced_clinical_tables() RETURNS SETOF regclass LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $gap$
 SELECT c.oid::regclass FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')
   AND c.relname NOT IN ('m39_cell_route_fence','m39_cell_write_mode','m39_cell_proof_replay')
   AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgname = 'm39_cell_write_fence' AND t.tgenabled IN ('O','A'))
  ORDER BY c.relname
$gap$;

CREATE FUNCTION public.m39_attach_cell_write_fence() RETURNS integer LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $attach$
DECLARE
 target regclass;
 attached integer := 0;
BEGIN
 FOR target IN SELECT public.m39_unfenced_clinical_tables() LOOP
  EXECUTE format('CREATE OR REPLACE TRIGGER m39_cell_write_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION public.m39_require_cell_write_placement()',target);
  EXECUTE format('ALTER TABLE %s ENABLE TRIGGER m39_cell_write_fence',target);
  attached := attached + 1;
 END LOOP;
 RETURN attached;
END $attach$;

-- Placement changes. The table lock queues fairly behind the writers in flight (each holds ROW SHARE to commit) and ahead of new ones, so steady traffic
-- cannot starve a fence. Operators set lock_timeout, because new writes wait while the fence waits.
CREATE FUNCTION public.m39_guard_cell_placement_statement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $statement$
BEGIN
 IF TG_OP NOT IN ('INSERT','UPDATE') THEN
  RAISE EXCEPTION 'cell placement records are permanent; set FENCED instead' USING ERRCODE = '23514';
 END IF;
 LOCK TABLE public.m39_cell_write_mode IN EXCLUSIVE MODE;
 IF TG_OP = 'INSERT' THEN
  UPDATE public.m39_cell_write_mode SET write_mode = 'FLEET', changed_at = clock_timestamp();
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
 RETURN NULL;
END $statement$;
CREATE TRIGGER m39_cell_placement_statement BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.m39_cell_route_fence
 FOR EACH STATEMENT EXECUTE FUNCTION public.m39_guard_cell_placement_statement();

-- The same epoch may become ACTIVE again only in the same cell (rollback before the switch, when the target never served).
CREATE FUNCTION public.m39_guard_cell_placement_row() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $row$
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
CREATE TRIGGER m39_cell_placement_row BEFORE UPDATE ON public.m39_cell_route_fence
 FOR EACH ROW EXECUTE FUNCTION public.m39_guard_cell_placement_row();

CREATE FUNCTION public.m39_guard_cell_write_mode() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $mode$
BEGIN
 IF TG_OP <> 'UPDATE' THEN
  RAISE EXCEPTION 'the cell write mode record is permanent' USING ERRCODE = '23514';
 END IF;
 IF OLD.write_mode = 'FLEET' AND NEW.write_mode <> 'FLEET' THEN
  RAISE EXCEPTION 'a fleet cell cannot return to STANDALONE' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $mode$;
CREATE TRIGGER m39_cell_write_mode_row BEFORE UPDATE OR DELETE ON public.m39_cell_write_mode
 FOR EACH ROW EXECUTE FUNCTION public.m39_guard_cell_write_mode();
CREATE TRIGGER m39_cell_write_mode_truncate BEFORE TRUNCATE ON public.m39_cell_write_mode
 FOR EACH STATEMENT EXECUTE FUNCTION public.m39_guard_cell_write_mode();

REVOKE ALL ON FUNCTION public.m39_require_cell_write_placement(), public.m39_attach_cell_write_fence(),
 public.m39_guard_cell_placement_statement(), public.m39_guard_cell_placement_row(), public.m39_guard_cell_write_mode() FROM PUBLIC;

SELECT public.m39_attach_cell_write_fence();
