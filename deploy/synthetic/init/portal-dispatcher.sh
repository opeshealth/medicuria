#!/bin/sh
# The login of the portal's relay (portal-core PortalEventRelay) on an EXISTING installation: what a patient chose on the portal then reaches the
# chart and the SMS sender. A new installation gets it from db-init.sh and portal V340; this script gives an older one the same role, grants and
# policies, because V340 applied them only where the role was already there. Run in the db-init container, after init/round3-links.sh made the
# password and after the portal's migrations:
#   docker compose ... run --rm --no-deps -T --entrypoint sh db-init /init/portal-dispatcher.sh
# Safe to run again. It deletes nothing, prints no secret, and the login can read the outbox and change delivery state only.
set -eu
D=${MEDICURIA_DB_SECRETS_DIR:-/run/medicuria}
export PGHOST="${PGHOST:-postgres}" PGUSER="${PGUSER:-postgres}"
PGPASSWORD="$(cat "$D/postgres_password")"; export PGPASSWORD
PW=$(sed -n 's/^medicuria_portal_dispatcher //p' "$D/helper_roles" | head -n1)
case "$PW" in ''|*[!0-9A-Za-z]*) echo "portal relay: no login in helper_roles; run init/refresh-personas.sh in the secrets-init container first" >&2; exit 1 ;; esac
# The password reaches psql on its input, so it is not in any command line.
{
printf '%s\n' "\\set pw '$PW'"
cat <<'SQL'
SELECT to_regclass('medicuria_portal.outbox_dispatch') IS NOT NULL AS ready \gset
\if :ready
\else
 \warn 'portal relay: the portal database is older than V340; run its migrations first'
 SELECT 1/0;
\endif
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('medicuria_portal_dispatcher',0))::text AS locked \gset
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_portal_dispatcher') THEN
  CREATE ROLE medicuria_portal_dispatcher LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
 END IF;
 IF (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication FROM pg_roles WHERE rolname='medicuria_portal_dispatcher') THEN
  RAISE EXCEPTION 'm18_dispatcher_role_too_powerful';
 END IF;
END $$;
SET LOCAL log_statement='none';
ALTER ROLE medicuria_portal_dispatcher LOGIN NOINHERIT PASSWORD :'pw';
GRANT CONNECT ON DATABASE portal_synthetic_test TO medicuria_portal_dispatcher;
GRANT USAGE ON SCHEMA medicuria_portal TO medicuria_portal_dispatcher;
GRANT SELECT ON medicuria_portal.outbox TO medicuria_portal_dispatcher;
GRANT SELECT,INSERT ON medicuria_portal.outbox_dispatch TO medicuria_portal_dispatcher;
GRANT UPDATE(lease_owner,lease_until,fence,attempts,next_attempt_at,last_error_class,delivered_at,dead_lettered_at) ON medicuria_portal.outbox_dispatch TO medicuria_portal_dispatcher;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='medicuria_portal' AND tablename='outbox' AND policyname='dispatcher_read_outbox') THEN
  CREATE POLICY dispatcher_read_outbox ON medicuria_portal.outbox FOR SELECT TO medicuria_portal_dispatcher USING(true);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='medicuria_portal' AND tablename='outbox_dispatch' AND policyname='dispatcher_all') THEN
  CREATE POLICY dispatcher_all ON medicuria_portal.outbox_dispatch FOR ALL TO medicuria_portal_dispatcher USING(true) WITH CHECK(true);
 END IF;
END $$;
COMMIT;
SQL
} | psql -X -q -v ON_ERROR_STOP=1 -d portal_synthetic_test -f -
echo "portal relay login ready"
