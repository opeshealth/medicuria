-- MEDICURIA M26 V002 - durable, fenced dispatch state for the transactional outbox (V001 left published_at to an unspecified relay role).
-- Additive: nullable/defaulted columns only; the writers keep inserting exactly what they insert today.
-- The relay role medicuria_nutrition_dispatcher must be provisioned externally (LOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT, non-owner, distinct from
-- medicuria_nutrition_runtime). Its privileges are applied only when that role exists: it reads events and changes dispatch state only.
BEGIN;
ALTER TABLE medicuria_nutrition.outbox
 ADD COLUMN lease_owner uuid,
 ADD COLUMN lease_until timestamptz,
 ADD COLUMN fence bigint NOT NULL DEFAULT 0 CHECK(fence>=0),
 ADD COLUMN attempts int NOT NULL DEFAULT 0 CHECK(attempts>=0),
 ADD COLUMN next_attempt_at timestamptz,
 ADD COLUMN last_error_class varchar(64) CHECK(last_error_class IS NULL OR last_error_class ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 ADD COLUMN dead_lettered_at timestamptz,
 ADD CONSTRAINT outbox_lease_pair CHECK((lease_owner IS NULL)=(lease_until IS NULL)),
 ADD CONSTRAINT outbox_final_state CHECK(NOT(published_at IS NOT NULL AND dead_lettered_at IS NOT NULL));
CREATE INDEX outbox_dispatch_pending ON medicuria_nutrition.outbox(created_at,event_id) WHERE published_at IS NULL AND dead_lettered_at IS NULL;
CREATE FUNCTION medicuria_nutrition.outbox_dispatch_guard() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm26_outbox_delete_denied' USING ERRCODE='23514';END IF;
 IF ROW(NEW.event_id,NEW.cell_id,NEW.facility_id,NEW.event_type,NEW.aggregate_id,NEW.payload,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.event_id,OLD.cell_id,OLD.facility_id,OLD.event_type,OLD.aggregate_id,OLD.payload,OLD.created_at)
  THEN RAISE EXCEPTION 'm26_outbox_content_immutable' USING ERRCODE='23514';END IF;
 IF (OLD.published_at IS NOT NULL OR OLD.dead_lettered_at IS NOT NULL)
    AND ROW(NEW.published_at,NEW.dead_lettered_at) IS DISTINCT FROM ROW(OLD.published_at,OLD.dead_lettered_at)
  THEN RAISE EXCEPTION 'm26_outbox_final' USING ERRCODE='23514';END IF;
 IF NEW.fence<OLD.fence OR NEW.attempts<OLD.attempts THEN RAISE EXCEPTION 'm26_outbox_monotonic' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER outbox_dispatch_guard BEFORE UPDATE OR DELETE ON medicuria_nutrition.outbox
 FOR EACH ROW EXECUTE FUNCTION medicuria_nutrition.outbox_dispatch_guard();
REVOKE ALL ON FUNCTION medicuria_nutrition.outbox_dispatch_guard() FROM PUBLIC;
DO $dispatcher$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_nutrition_dispatcher') THEN
  IF (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication FROM pg_roles WHERE rolname='medicuria_nutrition_dispatcher') THEN
   RAISE EXCEPTION 'm26_dispatcher_role_too_powerful';
  END IF;
  EXECUTE 'GRANT USAGE ON SCHEMA medicuria_nutrition TO medicuria_nutrition_dispatcher';
  EXECUTE 'CREATE POLICY nutrition_dispatcher_select ON medicuria_nutrition.outbox FOR SELECT TO medicuria_nutrition_dispatcher USING(true)';
  EXECUTE 'CREATE POLICY nutrition_dispatcher_update ON medicuria_nutrition.outbox FOR UPDATE TO medicuria_nutrition_dispatcher USING(true) WITH CHECK(true)';
  EXECUTE 'GRANT SELECT ON medicuria_nutrition.outbox TO medicuria_nutrition_dispatcher';
  EXECUTE 'GRANT UPDATE(published_at,lease_owner,lease_until,fence,attempts,next_attempt_at,last_error_class,dead_lettered_at) ON medicuria_nutrition.outbox TO medicuria_nutrition_dispatcher';
 END IF;
END $dispatcher$;
COMMIT;
