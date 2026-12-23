#!/usr/bin/env bash
# SYNTHETIC stack only. Switches on M19 automatic charge capture on an EXISTING stack WITHOUT touching its data (a fresh stack gets the same through
# init/secrets.sh, init/db-init.sh and compose.yaml). Safe to run again: the login keeps its password, grants and policies are re-applied, nothing is deleted.
#   1. creates the read-only login medicuria_m19_capture_reader (NOSUPERUSER NOBYPASSRLS, no ownership) on the database LEADER
#   2. applies services/operations-core/db/source-authority/{clinical,pharmacy}__m19_capture.sql to the clinical and pharmacy databases
#   3. adds MEDICURIA_M19_CAPTURE_{CELL,TENANT,FACILITY,FROM,DB_PASSWORD} to the operations-core service.env in the secrets volume
#   4. recreates operations-core (no build) so it reads the new environment from compose.yaml
# Then load the tariff and mappings: node e2e/seed-demo-charge-tariff.mjs
# Environment: MEDICURIA_SYNTHETIC_PG (database container, default medicuria-synthetic-pg-b-1, the Patroni leader; a plain stack: medicuria-synthetic-postgres-1),
# MEDICURIA_M19_CAPTURE_FROM (nothing earlier is billed; default the start of today, UTC), MEDICURIA_SYNTHETIC_FAILOVER=1 for the HA overlay.
set -euo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
PG=${MEDICURIA_SYNTHETIC_PG:-medicuria-synthetic-pg-b-1}
VOL=medicuria-synthetic_secrets
FROM=${MEDICURIA_M19_CAPTURE_FROM:-$(date -u +%Y-%m-%dT00:00:00Z)}
AUTH=../../services/operations-core/db/source-authority
IMG=medicuria-synthetic/clinical-core
psql_() { docker exec -i -u postgres "$PG" psql -h /var/run/postgresql -v ON_ERROR_STOP=1 -q "$@"; }
vol() { docker run --rm -i --user 0:0 --network none --entrypoint sh -v "$VOL:/s" "$@"; }

[ "$(psql_ -d postgres -Atc 'select pg_is_in_recovery()')" = f ] || { echo "refused: $PG is not the database leader (set MEDICURIA_SYNTHETIC_PG)"; exit 2; }
for f in clinical pharmacy specialty; do [ -f "$AUTH/${f}__m19_capture.sql" ] || { echo "missing $AUTH/${f}__m19_capture.sql"; exit 2; }; done

echo "-- ids and any password already given to operations-core"
IDS=$(vol "$IMG" -c 'cat /s/seed/ids.env')
CELL=$(printf '%s\n' "$IDS" | sed -n 's/^CELL=//p'); TENANT=$(printf '%s\n' "$IDS" | sed -n 's/^TENANT=//p'); FACILITY=$(printf '%s\n' "$IDS" | sed -n 's/^FACILITY=//p')
[ -n "$CELL" ] && [ -n "$TENANT" ] && [ -n "$FACILITY" ] || { echo "cell, tenant or facility not found in the secrets volume"; exit 2; }
ENVF=$(vol "$IMG" -c 'cat /s/operations-core/service.env')
PW=$(printf '%s\n' "$ENVF" | sed -n "s/.*MEDICURIA_M19_CAPTURE_DB_PASSWORD='\([^']*\)'.*/\1/p" | head -1)
[ -n "$PW" ] || PW=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')

echo "-- login on $PG"
psql_ -d postgres <<SQL
DO \$\$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_m19_capture_reader') THEN
  CREATE ROLE medicuria_m19_capture_reader LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
 END IF;
END \$\$;
ALTER ROLE medicuria_m19_capture_reader LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '$PW';
SQL

echo "-- read-only grants"
for pair in clinical_synthetic_test:clinical pharmacy_synthetic_test:pharmacy specialty_synthetic_test:specialty; do
  db=${pair%%:*}
  psql_ -d "$db" -c "GRANT CONNECT ON DATABASE $db TO medicuria_m19_capture_reader"
  # m19_capture first, then later grants for the same login (inpatient folios, operations V499): names sort in that order.
  for f in "$AUTH/${pair##*:}"__m19_*.sql; do psql_ -d "$db" -f - < "$f"; done
  echo "   $db: applied"
done
bad=$(psql_ -d postgres -Atc "SELECT count(*) FROM pg_roles WHERE rolname='medicuria_m19_capture_reader' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit OR NOT rolcanlogin)")
[ "$bad" = 0 ] || { echo "FAIL: the capture login is not restricted"; exit 1; }

echo "-- service.env of operations-core (from $FROM)"
vol -e CELL="$CELL" -e TENANT="$TENANT" -e FACILITY="$FACILITY" -e FROM="$FROM" -e PW="$PW" "$IMG" -c '
  f=/s/operations-core/service.env; touch "$f"
  grep -v "MEDICURIA_M19_CAPTURE_" "$f" > "$f.new" || true
  printf "export MEDICURIA_M19_CAPTURE_CELL=%s MEDICURIA_M19_CAPTURE_TENANT=%s MEDICURIA_M19_CAPTURE_FACILITY=%s MEDICURIA_M19_CAPTURE_FROM=%s MEDICURIA_M19_CAPTURE_DB_PASSWORD=%s\n" \
    "'"'"'$CELL'"'"'" "'"'"'$TENANT'"'"'" "'"'"'$FACILITY'"'"'" "'"'"'$FROM'"'"'" "'"'"'$PW'"'"'" >> "$f.new"
  cat "$f.new" > "$f"; rm -f "$f.new"; grep -c MEDICURIA_M19_CAPTURE_ "$f"'

echo "-- recreate operations-core"
DC=(docker compose -f compose.yaml -f compose.e2e.yaml)
[ "${MEDICURIA_SYNTHETIC_FAILOVER:-}" = 1 ] && DC+=(-f compose.ha.yaml)
DC+=(--profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
"${DC[@]}" up -d --no-build --no-deps --force-recreate operations-core 2>&1 | tail -3
echo "-- done. Check: docker logs --tail 20 medicuria-synthetic-operations-core-1 | grep -i m19   (no 'not configured' line, no 'capture ... failed')"
