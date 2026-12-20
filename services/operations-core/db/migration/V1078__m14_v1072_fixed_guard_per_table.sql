-- V1078: repair the V1072 fixed-once guard. In PL/pgSQL `TG_TABLE_NAME='x' AND NEW.col ...` is one SQL expression, so NEW.col is
-- resolved even for the other table and fails with `record "new" has no field "confirm_due_at"` on every m14_config_entries update.
-- Same rules as V1072 (no column becomes changeable); each table's fields are now read only inside that table's own branch.
BEGIN;

CREATE OR REPLACE FUNCTION medicuria_operations.m14_v1072_fixed() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_TABLE_NAME='m14_config_entries' THEN
  IF NEW.usual_minutes IS DISTINCT FROM OLD.usual_minutes THEN RAISE EXCEPTION 'm14_config_frozen'; END IF;
 ELSIF TG_TABLE_NAME='m14_emergency_exceptions' THEN
  IF NEW.confirm_due_at IS DISTINCT FROM OLD.confirm_due_at THEN RAISE EXCEPTION 'm14_exception_frozen'; END IF;
  IF OLD.approved_by IS NOT NULL AND NEW.approval_note IS DISTINCT FROM OLD.approval_note THEN RAISE EXCEPTION 'm14_exception_frozen'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_v1072_fixed() FROM PUBLIC;

COMMIT;
