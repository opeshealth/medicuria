#!/bin/sh
# Idempotently creates per-service databases and login roles. Runs once per release with the cluster admin credential; services never receive it.
# Input: MEDICURIA_PROVISION_MANIFEST, lines of database|migrator role|runtime role. Passwords are files named after the role under MEDICURIA_SECRET_DIR.
# Keep log_statement below ddl on the server while this runs: ALTER ROLE ... PASSWORD would otherwise reach the server log.
set -eu
: "${PGHOST:?}" "${PGUSER:?}" "${MEDICURIA_SECRET_DIR:?}" "${MEDICURIA_PROVISION_MANIFEST:?}"
PGPASSWORD=$(cat "$MEDICURIA_SECRET_DIR/admin-password"); export PGPASSWORD
PSQL="psql -X -q -v ON_ERROR_STOP=1 -d ${MEDICURIA_ADMIN_DATABASE:-postgres}"
RUNTIME_ATTRS="LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS"
# FORCE RLS applies to table owners, so a non-superuser migrator needs BYPASSRLS for data-changing migrations. It never serves traffic.
MIGRATOR_ATTRS="LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION BYPASSRLS"
HELPER_ATTRS="NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS"

ensure_role() { # role attrs [password file]
  if [ -n "${3:-}" ]; then
    $PSQL -v role="$1" <<SQL
\set pw \`cat "$3"\`
SELECT format('CREATE ROLE %I $2 PASSWORD %L', :'role', :'pw') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'role') \gexec
SELECT format('ALTER ROLE %I $2 PASSWORD %L', :'role', :'pw') \gexec
SQL
  else
    $PSQL -v role="$1" <<SQL
SELECT format('CREATE ROLE %I $2', :'role') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'role') \gexec
SQL
  fi
}

# Roles the migrations grant to across service boundaries. Nobody can log in as them; a deployment that needs one as a login provisions it separately.
for r in ${MEDICURIA_HELPER_ROLES:-}; do ensure_role "$r" "$HELPER_ATTRS"; done

printf '%s\n' "$MEDICURIA_PROVISION_MANIFEST" | while IFS='|' read -r db migrator runtime; do
  [ -n "$db" ] || continue
  ensure_role "$migrator" "$MIGRATOR_ATTRS" "$MEDICURIA_SECRET_DIR/$migrator"
  ensure_role "$runtime" "$RUNTIME_ATTRS" "$MEDICURIA_SECRET_DIR/$runtime"
  $PSQL -v db="$db" -v owner="$migrator" <<'SQL'
SELECT format('CREATE DATABASE %I OWNER %I', :'db', :'owner') WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db') \gexec
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'db') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db', :'owner') \gexec
SQL
  $PSQL -v db="$db" -v runtime="$runtime" <<'SQL'
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db', :'runtime') \gexec
SQL
  echo "provisioned $db"
done
