#!/bin/sh
# Applies, per service: one database, a restricted NON-OWNER NOBYPASSRLS runtime role, migrations, then runtime-authority overlays.
# Migrations run as the admin role (as in CI); services only ever connect as the restricted role.
set -eu
export PGHOST=postgres PGUSER=postgres PGPASSWORD="$(cat /run/medicuria/postgres_password)"
PSQL="psql -v ON_ERROR_STOP=1 -q"
. "$(dirname "$0")/source-db.sh"
ATTRS="LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS"

until pg_isready -q; do sleep 1; done

# Compose starts this one-time job again whenever a later service names it as a condition (for example the staff sign-in, step 2 of the
# installation). A set-up that finished is marked on the server itself and is left alone; one that stopped half-way has no mark and still fails.
DONE_MARK='medicuria db-init complete'
if [ "$(psql -d postgres -Atc "SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname='postgres'")" = "$DONE_MARK" ]; then
  echo "db-init: already complete, nothing to do"; exit 0
fi

while read -r role pw; do
  $PSQL -d postgres -c "CREATE ROLE $role $ATTRS PASSWORD '$pw'"
done < /run/medicuria/helper_roles

dir_for() {
  case "$1" in
    analytics_synthetic_test) echo analytics-core ;;
    audit_synthetic_test) echo audit-core ;;
    fleet_synthetic_test) echo cell-lifecycle-core ;;
    content_synthetic_test) echo clinical-content-core ;;
    hr_synthetic_test) echo hr-payroll-core ;;
    insurance_synthetic_test) echo insurance-core ;;
    specialty_synthetic_test) echo specialty-core ;;
    integration_synthetic_test) echo integration-management-core ;;
    nutrition_synthetic_test) echo nutrition-core ;;
    offline_synthetic_test) echo offline-sync-core ;;
    programmes_synthetic_test) echo programmes-core ;;
    operations_synthetic_test) echo operations-core ;;
    pharmacy_synthetic_test) echo pharmacy-core ;;
    portal_synthetic_test) echo portal-core ;;
    privacy_synthetic_test) echo privacy-core ;;
    referrals_synthetic_test) echo referrals-core ;;
    reliability_synthetic_test) echo reliability-core ;;
    scheduling_synthetic_test) echo scheduling-core ;;
    clinical_synthetic_test) echo clinical-core ;;
    audit_relay_synthetic_test) echo audit-relay ;;
    analytics_feed_synthetic_test) echo analytics-feed ;;
    *) echo "unknown database $1" >&2; exit 1 ;;
  esac
}

rc=0
while read -r db role pw; do
  svc=$(dir_for "$db")
  $PSQL -d postgres -c "CREATE ROLE $role $ATTRS PASSWORD '$pw'"
  $PSQL -d postgres -c "CREATE DATABASE $db"
  $PSQL -d "$db" -c "GRANT CONNECT ON DATABASE $db TO $role"
  ok=yes
  count=0
  for f in $(printf '%s\n' /services/"$svc"/db/migration/V[0-9]*.sql | sort -V) $(printf '%s\n' /services/"$svc"/db/runtime-authority/R[0-9]*.sql | sort -V); do
    [ -f "$f" ] || continue
    if ! $PSQL -d "$db" -f "$f" >/tmp/out 2>&1; then
      echo "FAIL $svc $(basename "$f"): $(grep -m1 ERROR /tmp/out)"
      ok=no; rc=1; break
    fi
    count=$((count+1))
  done
  # The restricted posture is asserted, not assumed.
  bad=$(psql -d "$db" -Atc "SELECT count(*) FROM pg_roles WHERE rolname='$role' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit)")
  owned=$(psql -d "$db" -Atc "SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE r.rolname='$role'")
  # FORCE row security on every table of the medicuria* schemas and of public, except force-rls-allowlist.txt. Unlisted tables are
  # named on stderr and fail the init (MEDICURIA_FORCE_RLS_ENFORCE=report only prints them); a failed check fails it too.
  norls=$(sh "$(dirname "$0")/force-rls-check.sh" "$svc" "$db") || { norls="${norls:-force_rls_check=failed}"; ok=no; rc=1; }
  if [ "$bad" != 0 ] || [ "$owned" != 0 ]; then echo "FAIL $svc: runtime role not restricted (bad=$bad owned=$owned)"; ok=no; rc=1; fi
  echo "$svc: migrations_applied=$count ok=$ok $norls"
done < /run/medicuria/role_passwords

# SYNTHETIC M40 backup logins (secrets.sh). The reader reads every service database and owns nothing; the restore login owns only the empty
# restore database of each target in backup/targets.yml, the single list of targets. Both postures are asserted below.
if [ -f /run/medicuria/backup_roles ]; then
  while read -r role pw; do
    case "$role" in
      medicuria_backup_reader) $PSQL -d postgres -c "CREATE ROLE $role LOGIN INHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION BYPASSRLS CONNECTION LIMIT 40 PASSWORD '$pw'" -c "GRANT pg_read_all_data TO $role" \
        -c "ALTER ROLE $role SET default_transaction_read_only=on" || rc=1 ;;
      medicuria_backup_restore) $PSQL -d postgres -c "CREATE ROLE $role $ATTRS PASSWORD '$pw'" || rc=1 ;;
    esac
  done < /run/medicuria/backup_roles
  for rdb in $(sed -n 's#^ *restore-jdbc-url: *jdbc:postgresql://postgres:5432/\([a-z0-9_]*\) *$#\1#p' /backup/targets.yml); do
    $PSQL -d postgres -c "CREATE DATABASE $rdb OWNER medicuria_backup_restore" -c "REVOKE ALL ON DATABASE $rdb FROM PUBLIC" || rc=1
  done
  bad=$(psql -d postgres -Atc "SELECT count(*) FROM pg_roles WHERE (rolname='medicuria_backup_reader' AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR NOT pg_has_role(oid,'pg_read_all_data','USAGE'))) OR (rolname='medicuria_backup_restore' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))")
  owners=$(psql -d postgres -Atc "SELECT count(*) FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba WHERE r.rolname='medicuria_backup_restore' AND d.datname NOT LIKE 'restore\_%'")
  if [ "$bad" != 0 ] || [ "$owners" != 0 ]; then echo "FAIL backup roles not restricted (bad=$bad owners=$owners)"; rc=1; fi
  echo "backup: restore_databases=$(sed -n 's#^ *restore-jdbc-url: *##p' /backup/targets.yml | wc -l) roles_ok=$([ "$bad" = 0 ] && echo yes || echo no)"
fi

# The optional M07 to M26 delivery login, commissioned with the production script. Its facility binding is written by seed.sh.
$PSQL -d postgres -c "CREATE ROLE medicuria_nutrition_delivery NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS" \
  -c "GRANT medicuria_nutrition_delivery TO medicuria_nutrition_relay WITH ADMIN FALSE, INHERIT FALSE, SET TRUE" || rc=1
if ! $PSQL -d clinical_synthetic_test -c "GRANT CONNECT ON DATABASE clinical_synthetic_test TO medicuria_nutrition_relay" -f /commissioning/m07_nutrition_delivery.sql >/tmp/out 2>&1; then echo "FAIL nutrition delivery: $(grep -m1 ERROR /tmp/out)"; rc=1; fi
# M04 to M26 patient context (V450): same restricted role and binding, plus the one-time backfill of stays that predate the projection (idempotent).
if ! $PSQL -d clinical_synthetic_test -f /commissioning/m04_nutrition_context_delivery.sql -f /commissioning/m04_nutrition_context_backfill.sql >/tmp/out 2>&1; then echo "FAIL nutrition context delivery: $(grep -m1 ERROR /tmp/out)"; rc=1; fi

# Worker source grants, printed by the worker images (see gen-authority.sh). Absent when the workers profile is not used.
for f in /authority/*.sql; do
  [ -f "$f" ] || continue
  filename=$(basename "$f")
  db=${filename%%__*}
  # Staff sign-in and identity have no database yet at this point; audit-links.sh applies theirs.
  made_later "$db" && continue
  # An empty database name makes psql fall back to the current user's database.
  dir_for "$db" >/dev/null || exit 1
  if ! $PSQL -d "$db" -f "$f" >/tmp/out 2>&1; then echo "FAIL authority $(basename "$f"): $(grep -m1 ERROR /tmp/out)"; rc=1; fi
done

# M19 charge capture: the read-only login (created from helper_roles above) and the grants operations-core ships for it. Clinical and pharmacy databases only.
if grep -q '^medicuria_m19_capture_reader ' /run/medicuria/helper_roles; then
  for pair in clinical_synthetic_test:clinical pharmacy_synthetic_test:pharmacy; do
    db=${pair%%:*}
    # m19_capture first, then any later grant for the same login (m19_inpatient_folios, operations V499): names sort in that order.
    for f in /services/operations-core/db/source-authority/${pair##*:}__m19_*.sql; do
    [ -f "$f" ] || continue
    if ! $PSQL -d "$db" -c "GRANT CONNECT ON DATABASE $db TO medicuria_m19_capture_reader" -f "$f" >/tmp/out 2>&1; then echo "FAIL m19 capture grants $db $(basename "$f"): $(grep -m1 ERROR /tmp/out)"; rc=1; fi
    done
  done
  bad=$(psql -d postgres -Atc "SELECT count(*) FROM pg_roles WHERE rolname='medicuria_m19_capture_reader' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit OR NOT rolcanlogin)")
  if [ "$bad" != 0 ]; then echo "FAIL m19 capture login not restricted"; rc=1; fi
  echo "m19 capture: grants applied, login restricted=$([ "$bad" = 0 ] && echo yes || echo no)"
fi
# Query statistics for slow-query diagnosis (pg_stat_statements is preloaded by the postgres command). Admin database only, read by the
# postgres role; runtime roles get nothing. Never fails the init: a server started without the preload simply has no statistics.
if $PSQL -d postgres -c "CREATE EXTENSION IF NOT EXISTS pg_stat_statements" >/tmp/out 2>&1; then echo "pg_stat_statements: ready";
else echo "WARN pg_stat_statements not created: $(grep -m1 ERROR /tmp/out)"; fi
[ "$rc" != 0 ] || $PSQL -d postgres -c "COMMENT ON DATABASE postgres IS '$DONE_MARK'" || rc=1
exit $rc
