#!/usr/bin/env bash
# SYNTHETIC/LOCAL STACK. Restore drill for one backup set written by backup-nightly.sh.
# Usage: restore-drill.sh /path/to/medicuria-<UTCSTAMP>.sha256
# Verifies checksums, creates the cluster roles from the set's globals export (no passwords), restores every dump of the set WITH its
# owners and grants into a NEW throw-away PostgreSQL 18.6 container published only on a random 127.0.0.1 port, checks tables and row
# counts, prints PASS/FAIL, and removes only that container and its anonymous volume. It never touches the running compose stack or its
# volumes. A database listed in the set's database list without a dump fails the drill.
# An encrypted set (members ending in .enc, written since 12 December 2026) needs MEDICURIA_BACKUP_PASSPHRASE_FILE, the same file the
# backup used. Members are decrypted straight into the drill container: nothing is written to disk in clear. The drill also checks that
# the set's secrets archive opens and holds the patient-data key file; it does not unpack it.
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
    "medicuria-$2-globals.sql"|"medicuria-$2-globals.sql.enc") echo globals ;;
    "medicuria-$2-databases.txt") echo databases ;;
    "medicuria-$2-secrets.tar.gz.enc") echo secrets ;;
    "medicuria-$2-documents.tar.gz.enc") echo documents ;;
    "medicuria-$2-settings.env.enc") echo settings ;;
    medicuria-"$2"-*.dump|medicuria-"$2"-*.dump.enc) echo dump ;;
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
    for f in "$@"; do if [ "$f" = "medicuria-$stamp-$db.dump" ] || [ "$f" = "medicuria-$stamp-$db.dump.enc" ]; then found=1; fi; done
    [ "$found" -eq 1 ] || echo "$db"
  done <<<"$list"
}

# The database a dump member belongs to: medicuria-<stamp>-<db>.dump or .dump.enc.
dump_database() { local db="${1#medicuria-$2-}"; db="${db%.enc}"; echo "${db%.dump}"; }

# One member of the set in clear on stdout. Encrypted members are opened with the passphrase (same openssl settings as backup-nightly.sh).
plain() {
  case "$1" in
    *.enc) MEDICURIA_BACKUP_PASSPHRASE="$DRILL_PASS" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:MEDICURIA_BACKUP_PASSPHRASE <"$DIR/$1" ;;
    *) cat -- "$DIR/$1" ;;
  esac
}

# Checks a set and opens it: checksums, a complete list, the passphrase, the secrets archive. Also used by restore-server.sh.
# Sets DIR, STAMP, DUMPS, GLOBALS, DBLIST, SECRETS, DOCUMENTS, SETTINGS and secret_note; ends the script when the set cannot be used.
read_set() {
  [ "$#" -eq 1 ] || die "usage: $0 /path/to/medicuria-<UTCSTAMP>.sha256"
  [ -f "$1" ] || die "manifest not found: $1"
  DIR="$(cd "$(dirname "$1")" && pwd -P)"; MAN="$(basename "$1")"
  [[ "$MAN" =~ $SUM_RE ]] || die "not a backup-nightly manifest name: $MAN"
  STAMP="${MAN#medicuria-}"; STAMP="${STAMP%.sha256}"

  say "verifying checksums of $MAN"
  (cd "$DIR" && sha256sum --strict -c -- "$MAN") >&2 || die "checksum verification failed"
  local members=() sealed=0 f
  DUMPS=(); GLOBALS=""; DBLIST=""; SECRETS=""; DOCUMENTS=""; SETTINGS=""
  mapfile -t members < <(awk '{f=$2; sub(/^\*/,"",f); print f}' "$DIR/$MAN" | tr -d '\r')
  for f in "${members[@]}"; do
    case "$(set_member_kind "$f" "$STAMP")" in
      dump) DUMPS+=("$f") ;;
      globals) GLOBALS="$f" ;;
      databases) DBLIST="$f" ;;
      secrets) SECRETS="$f" ;;
      documents) DOCUMENTS="$f" ;;
      settings) SETTINGS="$f" ;;
      *) die "unexpected file in the set: $f" ;;
    esac
    case "$f" in *.enc) sealed=1 ;; esac
  done
  [ "${#DUMPS[@]}" -gt 0 ] || die "manifest lists no dumps"
  [ -n "$GLOBALS" ] || die "the set has no globals export (roles and grants); it cannot be restored as the stack ran"
  [ -n "$DBLIST" ] || die "the set has no database list; a missing database could not be detected"
  local missing; missing="$(missing_databases "$(tr -d '\r' <"$DIR/$DBLIST")" "$STAMP" "${DUMPS[@]}")"
  [ -z "$missing" ] || die "databases listed in $DBLIST have no dump: $(echo $missing)"
  DRILL_PASS=""; secret_note=""
  if [ "$sealed" -eq 1 ]; then
    [ -n "${MEDICURIA_BACKUP_PASSPHRASE_FILE:-}" ] && [ -r "$MEDICURIA_BACKUP_PASSPHRASE_FILE" ] \
      || die "this set is encrypted: set MEDICURIA_BACKUP_PASSPHRASE_FILE to the passphrase file the backup used"
    DRILL_PASS="$(head -n 1 -- "$MEDICURIA_BACKUP_PASSPHRASE_FILE" | tr -d '\r\n')"
    # grep -c reads to the end; a reader that stops at the first match would cut the pipe under openssl and look like a failure.
    plain "$GLOBALS" | grep -c 'ROLE' >/dev/null || die "the passphrase does not open this set"
    # Dumps without the secrets volume cannot be read again by the services (the patient-data key is in it).
    [ -n "$SECRETS" ] || die "the set has no secrets archive; the databases could be restored but patient data could not be opened"
    plain "$SECRETS" | gzip -t || die "the secrets archive is not a readable gzip file"
    plain "$SECRETS" | tar -tzf - | grep -cxF secrets/clinical-core/service.env >/dev/null || die "the secrets archive has no clinical-core/service.env (patient-data key)"
    secret_note="PASS secrets archive opens and holds clinical-core/service.env"
    if [ -n "$DOCUMENTS" ]; then
      plain "$DOCUMENTS" | tar -tzf - >/dev/null || die "the archive with images and attachments cannot be read"
      secret_note="$secret_note; PASS images and attachments archive opens"
    fi
  fi
}

drill_main() {
  read_set "$@"
  local f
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
    -e POSTGRES_PASSWORD -p "127.0.0.1:$PORT:5432" "$IMAGE" postgres \
    -c log_parameter_max_length=0 -c log_parameter_max_length_on_error=0 -c log_error_verbosity=terse)" || { CID=""; die "could not start drill container"; }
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
  gerr="$(plain "$GLOBALS" | docker exec -i "$CID" psql -X -U postgres -q -d postgres 2>&1 >/dev/null | grep 'ERROR' | grep -vc 'already exists')"
  [ "${gerr:-0}" -eq 0 ] || die "globals export did not apply cleanly ($gerr errors)"

  COUNT_SQL="SELECT count(*), coalesce(sum((xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint),0)
FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')"

  local pass=0 failn=0 summary=() db expect errs note res tables rows
  for f in "${DUMPS[@]}"; do
    db="$(dump_database "$f" "$STAMP")"
    if ! [[ "$db" =~ ^[a-z0-9_]+$ ]]; then summary+=("FAIL $f unexpected name"); failn=$((failn+1)); continue; fi
    # The listing needs only the start of the archive, so openssl is cut off early here; its complaint about that is not an error.
    expect="$(plain "$f" 2>/dev/null | docker exec -i "$CID" pg_restore -l 2>/dev/null | archive_table_count)"
    if ! q -d postgres -c "CREATE DATABASE \"drill_$db\""; then summary+=("FAIL $db create"); failn=$((failn+1)); continue; fi
    # Owners and grants are restored: any pg_restore error (for example a role missing from the globals export) fails this database.
    errs="$(plain "$f" | docker exec -i "$CID" pg_restore -U postgres -d "drill_$db" 2>&1 >/dev/null | grep -c 'error')"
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
  [ -z "$secret_note" ] || echo "  $secret_note"
  if [ "$failn" -eq 0 ] && [ "$pass" -gt 0 ]; then echo "RESULT: PASS ($pass databases)"; exit 0; fi
  echo "RESULT: FAIL ($failn failed, $pass passed)"; exit 1
}

[ -n "${MEDICURIA_RESTORE_DRILL_LIB:-}" ] || drill_main "$@"
