-- MEDICURIA M18 V340 - durable, fenced dispatch state for the portal outbox (relay of m18.consent_choice events to clinical-core and operations-core), kept in a SEPARATE table so outbox rows stay untouched.
-- The platform dispatcher role medicuria_portal_dispatcher must be provisioned externally (LOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT, non-owner).
-- Its privileges are applied only when that role exists; it can read the outbox and change dispatch state only. The runtime role gets nothing here.
BEGIN;
CREATE TABLE medicuria_portal.outbox_dispatch(
 outbox_id uuid PRIMARY KEY REFERENCES medicuria_portal.outbox(event_id),
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 lease_owner uuid,lease_until timestamptz,fence bigint NOT NULL DEFAULT 0 CHECK(fence>=0),
 attempts int NOT NULL DEFAULT 0 CHECK(attempts>=0),next_attempt_at timestamptz,
 last_error_class varchar(64) CHECK(last_error_class IS NULL OR last_error_class ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 delivered_at timestamptz,dead_lettered_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((lease_owner IS NULL)=(lease_until IS NULL)),
 CHECK(NOT(delivered_at IS NOT NULL AND dead_lettered_at IS NOT NULL))
);
CREATE INDEX m18_dispatch_pending ON medicuria_portal.outbox_dispatch(created_at,outbox_id) WHERE delivered_at IS NULL AND dead_lettered_at IS NULL;
CREATE FUNCTION medicuria_portal.dispatch_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm18_dispatch_delete_denied' USING ERRCODE='23514';END IF;
 IF ROW(NEW.outbox_id,NEW.cell_id,NEW.facility_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.outbox_id,OLD.cell_id,OLD.facility_id,OLD.created_at)
  THEN RAISE EXCEPTION 'm18_dispatch_identity_immutable' USING ERRCODE='23514';END IF;
 IF (OLD.delivered_at IS NOT NULL OR OLD.dead_lettered_at IS NOT NULL)
  AND ROW(NEW.delivered_at,NEW.dead_lettered_at) IS DISTINCT FROM ROW(OLD.delivered_at,OLD.dead_lettered_at)
  THEN RAISE EXCEPTION 'm18_dispatch_final' USING ERRCODE='23514';END IF;
 IF NEW.fence<OLD.fence OR NEW.attempts<OLD.attempts THEN RAISE EXCEPTION 'm18_dispatch_monotonic' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_dispatch_guard BEFORE UPDATE OR DELETE ON medicuria_portal.outbox_dispatch
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.dispatch_guard();
ALTER TABLE medicuria_portal.outbox_dispatch ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_portal.outbox_dispatch FORCE ROW LEVEL SECURITY;
REVOKE ALL ON FUNCTION medicuria_portal.dispatch_guard() FROM PUBLIC;
DO $dispatcher$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_portal_dispatcher') THEN
  IF (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication FROM pg_roles WHERE rolname='medicuria_portal_dispatcher') THEN
   RAISE EXCEPTION 'm18_dispatcher_role_too_powerful';
  END IF;
  EXECUTE 'GRANT USAGE ON SCHEMA medicuria_portal TO medicuria_portal_dispatcher';
  EXECUTE 'CREATE POLICY dispatcher_read_outbox ON medicuria_portal.outbox FOR SELECT TO medicuria_portal_dispatcher USING(true)';
  EXECUTE 'CREATE POLICY dispatcher_all ON medicuria_portal.outbox_dispatch FOR ALL TO medicuria_portal_dispatcher USING(true) WITH CHECK(true)';
  EXECUTE 'GRANT SELECT ON medicuria_portal.outbox TO medicuria_portal_dispatcher';
  EXECUTE 'GRANT SELECT,INSERT ON medicuria_portal.outbox_dispatch TO medicuria_portal_dispatcher';
  EXECUTE 'GRANT UPDATE(lease_owner,lease_until,fence,attempts,next_attempt_at,last_error_class,delivered_at,dead_lettered_at) ON medicuria_portal.outbox_dispatch TO medicuria_portal_dispatcher';
 END IF;
END $dispatcher$;
COMMIT;
