#!/bin/sh
# Re-applies the operations workforce grants of an EXISTING synthetic stack after refresh-personas.sh: the ops_roster and ops_grants
# rows of seed.sh only (one upsert per actor, m27_synthetic_roster.sql). Touches no other seed data. SYNTHETIC stack only.
set -eu
. /run/medicuria/ids.env
export PGHOST=postgres PGUSER=postgres PGPASSWORD="$(cat /run/medicuria/postgres_password)"
export PGOPTIONS="-c medicuria.synthetic_only=yes"
S=/services/operations-core/synthetic-data/m27
PSQL="psql -d operations_synthetic_test -v ON_ERROR_STOP=1 -q -v cell=$CELL -v facility=$FACILITY -v approver=$APPROVER"
n=0
while read -r actor perms; do [ -n "$actor" ] || continue; $PSQL -v actor="$actor" -v perms="$perms" -f "$S/m27_synthetic_roster.sql"; n=$((n+1)); done < /run/medicuria/ops_roster.txt
while IFS='|' read -r who perms; do [ -n "$who" ] || continue; $PSQL -v actor="$who" -v perms="$perms" -f "$S/m27_synthetic_roster.sql"; n=$((n+1)); done < /run/medicuria/ops_grants.txt
echo "operations grants applied: $n"
