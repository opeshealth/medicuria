#!/usr/bin/env bash
# SYNTHETIC/LOCAL STACK. Restore drill for one backup set written by backup-nightly.sh.
# Usage: restore-drill.sh /path/to/medicuria-<UTCSTAMP>.sha256
# Verifies checksums, restores every dump of the set into a NEW throw-away PostgreSQL 18.6 container published only
# on a random 127.0.0.1 port, checks tables and row counts, prints PASS/FAIL, and removes only that container.
# It never touches the running compose stack or its volumes.
set -uo pipefail

IMAGE="postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42"
SUM_RE='^medicuria-[0-9]{8}T[0-9]{6}Z\.sha256$'
say() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) medicuria-restore-drill $*" >&2; }
die() { say "FAIL: $*"; exit 1; }

[ "$#" -eq 1 ] || die "usage: $0 /path/to/medicuria-<UTCSTAMP>.sha256"
[ -f "$1" ] || die "manifest not found: $1"
DIR="$(cd "$(dirname "$1")" && pwd -P)"; MAN="$(basename "$1")"
[[ "$MAN" =~ $SUM_RE ]] || die "not a backup-nightly manifest name: $MAN"
STAMP="${MAN#medicuria-}"; STAMP="${STAMP%.sha256}"

say "verifying checksums of $MAN"
(cd "$DIR" && sha256sum --strict -c -- "$MAN") >&2 || die "checksum verification failed"
mapfile -t DUMPS < <(awk '{f=$2; sub(/^\*/,"",f); print f}' "$DIR/$MAN" | tr -d '\r')
[ "${#DUMPS[@]}" -gt 0 ] || die "manifest lists no dumps"

RUN="$(od -An -N6 -tx1 /dev/urandom | tr -d ' \n')"
NAME="medicuria-restore-drill-$RUN"
PORT=$(( 20000 + $(od -An -N2 -tu2 /dev/urandom | tr -d ' ') % 40000 ))
PW="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"   # generated per run, never printed or stored
CID=""
cleanup() { if [ -n "$CID" ]; then docker rm -f "$CID" >/dev/null 2>&1 && say "removed container $NAME"; fi; }
trap cleanup EXIT

say "starting $NAME on 127.0.0.1:$PORT"
CID="$(POSTGRES_PASSWORD="$PW" docker run -d --name "$NAME" --label medicuria.restore-drill="$RUN" \
  -e POSTGRES_PASSWORD -p "127.0.0.1:$PORT:5432" "$IMAGE")" || { CID=""; die "could not start drill container"; }
ready=0
for _ in $(seq 1 60); do
  if docker exec "$CID" pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1; then ready=1; break; fi
  sleep 2
done
[ "$ready" -eq 1 ] || die "drill container did not become ready"
q() { docker exec -i "$CID" psql -X -U postgres -v ON_ERROR_STOP=1 -Atq "$@"; }

COUNT_SQL="SELECT count(*), coalesce(sum((xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint),0)
FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')"

pass=0; failn=0; summary=()
for f in "${DUMPS[@]}"; do
  db="${f#medicuria-$STAMP-}"; db="${db%.dump}"
  if ! [[ "$db" =~ ^[a-z0-9_]+$ ]]; then summary+=("FAIL $f unexpected name"); failn=$((failn+1)); continue; fi
  expect="$(docker exec -i "$CID" pg_restore -l <"$DIR/$f" 2>/dev/null | grep -c ' TABLE [^D]')"
  if ! q -d postgres -c "CREATE DATABASE \"drill_$db\""; then summary+=("FAIL $db create"); failn=$((failn+1)); continue; fi
  # Any pg_restore error (for example a policy naming a role absent from the drill container) fails this database.
  errs="$(docker exec -i "$CID" pg_restore -U postgres --no-owner --no-acl -d "drill_$db" <"$DIR/$f" 2>&1 >/dev/null | grep -c 'error')"
  if [ "${errs:-0}" -gt 0 ]; then note=" restore_errors=$errs"; else note=""; fi
  res="$(q -d "drill_$db" -c "$COUNT_SQL")" || { summary+=("FAIL $db count query"); failn=$((failn+1)); continue; }
  tables="${res%%|*}"; rows="${res##*|}"
  if [ "$tables" -ge 1 ] && [ "$tables" -ge "$expect" ] && [ -z "$note" ]; then
    summary+=("PASS $db tables=$tables expected=$expect rows=$rows"); pass=$((pass+1))
  else
    summary+=("FAIL $db tables=$tables expected=$expect rows=$rows$note"); failn=$((failn+1))
  fi
done

echo "Restore drill $STAMP  (container $NAME, 127.0.0.1:$PORT)"
printf '  %s\n' "${summary[@]}"
if [ "$failn" -eq 0 ] && [ "$pass" -gt 0 ]; then echo "RESULT: PASS ($pass databases)"; exit 0; fi
echo "RESULT: FAIL ($failn failed, $pass passed)"; exit 1
