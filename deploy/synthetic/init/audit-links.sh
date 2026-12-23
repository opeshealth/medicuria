#!/bin/sh
# Connects the audit relay to every source of its registry, on a new stack and on one that already runs. Safe to run again.
#  - applies the read-only grants printed by audit-relay-authority (/authority/<database>__audit-<key>.sql), each in its own transaction
#  - lets the relay's read-only login reach the staff sign-in and identity databases, where the stack has them
#  - rewrites the list of sources in audit-relay/relay.json; everything else in that file stays as it is
# secrets.sh and db-init.sh run once per stack, so a source added by a later release reaches a running stack only through this script.
# Run it after the migrations and after audit-relay-authority of the same release, then recreate audit-relay.
set -eu
. "$(dirname "$0")/source-db.sh"
S=/secrets
CONFIG="$S/audit-relay/relay.json"
REGISTRY=/services/audit-relay/config/sources.json
READER=medicuria_audit_relay_reader
export PGHOST=postgres PGUSER=postgres PGPASSWORD="$(cat "$S/db/postgres_password")"
PSQL="psql -v ON_ERROR_STOP=1 -q"
[ -f "$CONFIG" ] || { echo "audit links: this stack has no audit relay configuration" >&2; exit 1; }
$PSQL -d postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname='$READER' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb" | grep -q 1 \
  || { echo "audit links: the read-only login $READER is missing or not restricted" >&2; exit 1; }
rc=0; n=0; sep=; list=$(mktemp)
for pair in $(audit_sources "$REGISTRY"); do
  key=${pair%|*}
  database=$(db_for_service "${pair#*|}") || exit 1
  if ! $PSQL -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$database'" | grep -q 1; then
    echo "audit links: $key left out, this stack has no database $database"; continue
  fi
  f="/authority/${database}__audit-$key.sql"
  if [ ! -f "$f" ]; then echo "FAIL audit link $key: no grants printed; run audit-relay-authority of this release first" >&2; rc=1; continue; fi
  ok=0
  # A busy table can hold the lock for a moment; the grants wait for it shortly and try again.
  for attempt in 1 2 3; do
    if PGOPTIONS='-c lock_timeout=10s' $PSQL -d "$database" -c "GRANT CONNECT ON DATABASE $database TO $READER" -f "$f" >/tmp/audit-links.out 2>&1; then ok=1; break; fi
    grep -q 'lock timeout' /tmp/audit-links.out || break
    sleep 3
  done
  # The source stays in the list: the relay then shows it as failing on the technical health page instead of leaving it out in silence.
  if [ "$ok" != 1 ]; then echo "FAIL audit link $key: $(grep -m1 ERROR /tmp/audit-links.out)" >&2; rc=1; fi
  printf '%s' "$sep" >> "$list"; audit_source_json "$key" "$database" >> "$list"; sep=,; n=$((n+1))
done
[ "$n" -gt 0 ] || { echo "audit links: no source found, relay.json left as it was" >&2; exit 1; }
head=$(sed -n '1s/"sources":\[.*$/"sources":[/p' "$CONFIG")
case "$head" in '{'*'"scopes"'*'"sources":[') ;; *) echo "audit links: relay.json has an unknown form, left as it was" >&2; exit 1 ;; esac
new=$(mktemp)
{ printf '%s' "$head"; cat "$list"; printf ']}'; } > "$new"
if cmp -s "$new" "$CONFIG"; then echo "audit links: $n sources, unchanged"
else cat "$new" > "$CONFIG"; echo "audit links: $n sources, changed; recreate audit-relay"; fi
rm -f "$new" "$list"
exit $rc
