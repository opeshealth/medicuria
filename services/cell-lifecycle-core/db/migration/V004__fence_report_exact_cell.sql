-- M39: a cell epoch worker confirms only the orders of its own hospital cell.
-- The service sets medicuria.fence_cell from the signed medicuria_fence_cell claim of the worker token, for the current transaction only.
-- The tenant scope is not enough: one tenant can own the source and the target cell of a migration.
CREATE FUNCTION medicuria_fleet.require_fence_cell() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $t$
BEGIN
 IF current_setting('medicuria.fence_cell',true) IS DISTINCT FROM NEW.target_cell::text
 THEN RAISE EXCEPTION 'm39_fence_cell_denied: the order belongs to another hospital cell' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER cell_fence_orders_exact_cell BEFORE UPDATE ON medicuria_fleet.cell_fence_orders FOR EACH ROW
 WHEN (NEW.status='CONFIRMED' AND OLD.status IS DISTINCT FROM 'CONFIRMED') EXECUTE FUNCTION medicuria_fleet.require_fence_cell();
