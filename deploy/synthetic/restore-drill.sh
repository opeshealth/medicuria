#!/usr/bin/env bash
# SYNTHETIC/LOCAL STACK. Restore drill for one backup set written by backup-nightly.sh.
# Usage: restore-drill.sh /path/to/medicuria-<UTCSTAMP>.sha256
# Verifies checksums, creates the cluster roles from the set's globals export (no passwords), restores every dump of the set WITH its
# owners and grants into a NEW throw-away PostgreSQL 18.6 container published only on a random 127.0.0.1 port, checks tables and row
# counts, prints PASS/FAIL, and removes only that container and its anonymous volume. It never touches the running compose stack or its
# volumes. A database listed in the set's database list without a dump fails the drill.
# Independent review 2026-12-09 report 01 R1: the drill restored without owners and grants into a server without the stack's roles (every
# policy failed) and counted ' TABLE [^D]' lines, which also match grants and comments.
set -uo pipefail

IMAGE="postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42"
SUM_RE='^medicuria-[0-9]{8}T[0-9]{6}Z\.sha256$'
say() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) medicuria-restore-drill $*" >&2; }
die() { say "FAIL: $*"; exit 1; }

# Number of TABLE objects in a `pg_restore -l` listing on stdin. Lines are "<id>; <catalog> <oid> <TYPE> <schema> <name> <owner>";
# TABLE DATA, ACL, COMMENT and POLICY lines that mention a table are not tables.
archive_table_count() { awk '$1 ~ /^[0-9]+;$/ && $4=="TABLE" && $5!="DATA" {n++} END {print n+0}'; }

# What a member of the set is: dump, globals (roles, memberships, role settings; no passwords) or databases (the list of databases dumped).
set_member_kind() {
  case "$1" in
    "medicuria-$2-globals.sql") echo globals ;;
    "medicuria-$2-databases.txt") echo databases ;;
    medicuria-"$2"-*.dump) echo dump ;;
    *) echo unknown ;;
  esac
}

# Databases named in the list ($1, one per line) that have no dump among the remaining arguments ($2 is the stamp).
missing_databases() {
  local list="$1" stamp="$2"; shift 2
  local db f found
  while IFS= read -r db; do
    [ -n "$db" ] || continue
    found=0
    for f in "$@"; do [ "$f" = "medicuria-$stamp-$db.dump" ] && found=1; done
    [ "$found" -eq 1 ] || echo "$db"
  done <<<"$list"
}

drill_main() {
  [ "$#" -eq 1 ] || die "usage: $0 /path/to/medicuria-<UTCSTAMP>.sha256"
  [ -f "$1" ] || die "manifest not found: $1"
  DIR="$(cd "$(dirname "$1")" && pwd -P)"; MAN="$(basename "$1")"
  [[ "$MAN" =~ $SUM_RE ]] || die "not a backup-nightly manifest name: $MAN"
  STAMP="${MAN#medicuria-}"; STAMP="${STAMP%.sha256}"

  say "verifying checksums of $MAN"
  (cd "$DIR" && sha256sum --strict -c -- "$MAN") >&2 || die "checksum verification failed"
  local members=() DUMPS=() GLOBALS="" DBLIST="" f
  mapfile -t members < <(awk '{f=$2; sub(/^\*/,"",f); print f}' "$DIR/$MAN" | tr -d '\r')
  for f in "${members[@]}"; do
    case "$(set_member_kind "$f" "$STAMP")" in
      dump) DUMPS+=("$f") ;;
      globals) GLOBALS="$f" ;;
      databases) DBLIST="$f" ;;
      *) die "unexpected file in the set: $f" ;;
    esac
  done
  [ "${#DUMPS[@]}" -gt 0 ] || die "manifest lists no dumps"
  [ -n "$GLOBALS" ] || die "the set has no globals export (roles and grants); it cannot be restored as the stack ran"
  [ -n "$DBLIST" ] || die "the set has no database list; a missing database could not be detected"
  local missing; missing="$(missing_databases "$(tr -d '\r' <"$DIR/$DBLIST")" "$STAMP" "${DUMPS[@]}")"
  [ -z "$missing" ] || die "databases listed in $DBLIST have no dump: $(echo $missing)"

  RUN="$(od -An -N6 -tx1 /dev/urandom | tr -d ' \n')"
  NAME="medicuria-restore-drill-$RUN"
  PORT=$(( 20000 + $(od -An -N2 -tu2 /dev/urandom | tr -d ' ') % 40000 ))
  PW="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"   # generated per run, never printed or stored
  CID=""
  # -v also removes the image's anonymous data volume, on success and on failure.
  cleanup() { if [ -n "$CID" ]; then docker rm -f -v "$CID" >/dev/null 2>&1 && say "removed container $NAME and its volume"; fi; }
  trap cleanup EXIT

  say "starting $NAME on 127.0.0.1:$PORT"
  CID="$(POSTGRES_PASSWORD="$PW" docker run -d --name "$NAME" --label medicuria.restore-drill="$RUN" \
    -e POSTGRES_PASSWORD -p "127.0.0.1:$PORT:5432" "$IMAGE")" || { CID=""; die "could not start drill container"; }
  local ready=0 _
  for _ in $(seq 1 60); do
    if docker exec "$CID" pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1; then ready=1; break; fi
    sleep 2
  done
  [ "$ready" -eq 1 ] || die "drill container did not become ready"
  q() { docker exec -i "$CID" psql -X -U postgres -v ON_ERROR_STOP=1 -Atq "$@"; }

  # Roles first: the export has no passwords, so the roles cannot log in here, which is what a drill wants. "already exists" (postgres)
  # is expected; any other error fails the drill.
  local gerr
  gerr="$(docker exec -i "$CID" psql -X -U postgres -q -d postgres <"$DIR/$GLOBALS" 2>&1 >/dev/null | grep 'ERROR' | grep -vc 'already exists')"
  [ "${gerr:-0}" -eq 0 ] || die "globals export did not apply cleanly ($gerr errors)"

  COUNT_SQL="SELECT count(*), coalesce(sum((xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint),0)
FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')"

  local pass=0 failn=0 summary=() db expect errs note res tables rows
  for f in "${DUMPS[@]}"; do
    db="${f#medicuria-$STAMP-}"; db="${db%.dump}"
    if ! [[ "$db" =~ ^[a-z0-9_]+$ ]]; then summary+=("FAIL $f unexpected name"); failn=$((failn+1)); continue; fi
    expect="$(docker exec -i "$CID" pg_restore -l <"$DIR/$f" 2>/dev/null | archive_table_count)"
    if ! q -d postgres -c "CREATE DATABASE \"drill_$db\""; then summary+=("FAIL $db create"); failn=$((failn+1)); continue; fi
    # Owners and grants are restored: any pg_restore error (for example a role missing from the globals export) fails this database.
    errs="$(docker exec -i "$CID" pg_restore -U postgres -d "drill_$db" <"$DIR/$f" 2>&1 >/dev/null | grep -c 'error')"
    if [ "${errs:-0}" -gt 0 ]; then note=" restore_errors=$errs"; else note=""; fi
    res="$(q -d "drill_$db" -c "$COUNT_SQL")" || { summary+=("FAIL $db count query"); failn=$((failn+1)); continue; }
    tables="${res%%|*}"; rows="${res##*|}"
    if [ "$tables" -ge 1 ] && [ "$tables" -eq "$expect" ] && [ -z "$note" ]; then
      summary+=("PASS $db tables=$tables expected=$expect rows=$rows"); pass=$((pass+1))
    else
      summary+=("FAIL $db tables=$tables expected=$expect rows=$rows$note"); failn=$((failn+1))
    fi
  done

  echo "Restore drill $STAMP  (container $NAME, 127.0.0.1:$PORT)"
  printf '  %s\n' "${summary[@]}"
  if [ "$failn" -eq 0 ] && [ "$pass" -gt 0 ]; then echo "RESULT: PASS ($pass databases)"; exit 0; fi
  echo "RESULT: FAIL ($failn failed, $pass passed)"; exit 1
}

[ -n "${MEDICURIA_RESTORE_DRILL_LIB:-}" ] || drill_main "$@"
