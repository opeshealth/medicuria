#!/usr/bin/env bash
# SYNTHETIC/LOCAL STACK. Nightly logical backup of every Medicuria database on the running compose project.
# Read-only: runs pg_dump as the stack's own medicuria_backup_reader role (pg_read_all_data, created by init/db-init.sh)
# over the container's local socket, so no password is read, passed or logged.
# Writes medicuria-<UTCSTAMP>-<db>.dump, medicuria-<UTCSTAMP>-globals.sql (roles, no passwords), medicuria-<UTCSTAMP>-databases.txt
# plus medicuria-<UTCSTAMP>.sha256 into $MEDICURIA_BACKUP_DIR.
# Deletes only its own files (exact name pattern) older than $MEDICURIA_BACKUP_KEEP_DAYS (default 14).
# See docs/program/handoffs/ui-v24-2026-12-05/backup-restore.md.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd -P)"
PROJECT="${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}"
KEEP_DAYS="${MEDICURIA_BACKUP_KEEP_DAYS:-14}"
READER="medicuria_backup_reader"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_RE='^medicuria-[0-9]{8}T[0-9]{6}Z-([a-z0-9_]+\.dump|globals\.sql|databases\.txt)$'
SUM_RE='^medicuria-[0-9]{8}T[0-9]{6}Z\.sha256$'
LOG=""

log() {
  local line="$(date -u +%Y-%m-%dT%H:%M:%SZ) medicuria-backup $*"
  echo "$line" >&2
  if [ -n "$LOG" ]; then echo "$line" >>"$LOG"; fi
}
fail() { log "FAIL: $*"; exit 1; }

# --- output folder: required, must exist, must be outside the git worktree ---
[ -n "${MEDICURIA_BACKUP_DIR:-}" ] || fail "MEDICURIA_BACKUP_DIR is not set; refusing to choose a folder"
[ -d "$MEDICURIA_BACKUP_DIR" ] || fail "MEDICURIA_BACKUP_DIR does not exist: $MEDICURIA_BACKUP_DIR"
OUT="$(cd "$MEDICURIA_BACKUP_DIR" && pwd -P)" || fail "cannot resolve MEDICURIA_BACKUP_DIR"
REPO="$(git -C "$HERE" rev-parse --show-toplevel 2>/dev/null)" || REPO=""
[ -n "$REPO" ] || REPO="$(cd "$HERE/../.." && pwd -P)"
REPO="$(cd "$REPO" && pwd -P)"
OUT_LC="$(printf '%s/' "$OUT" | tr '[:upper:]' '[:lower:]')"
REPO_LC="$(printf '%s/' "$REPO" | tr '[:upper:]' '[:lower:]')"
case "$OUT_LC" in "$REPO_LC"*) fail "MEDICURIA_BACKUP_DIR is inside the git worktree ($REPO); refusing" ;; esac
case "$KEEP_DAYS" in ''|*[!0-9]*) fail "MEDICURIA_BACKUP_KEEP_DAYS must be a whole number of days" ;; esac
[ "$KEEP_DAYS" -ge 1 ] || fail "MEDICURIA_BACKUP_KEEP_DAYS must be at least 1"
LOG="$OUT/medicuria-backup.log"
log "start stamp=$STAMP out=$OUT keep_days=$KEEP_DAYS"

# --- compose access ---
FILES=(-f "$HERE/compose.yaml")
running="$(docker compose -p "$PROJECT" "${FILES[@]}" ps --status running --services 2>/dev/null)" \
  || fail "docker compose ps failed for project $PROJECT"
if printf '%s\n' "$running" | grep -qx 'pg-a\|pg-b'; then FILES+=(-f "$HERE/compose.ha.yaml"); fi
dc() { docker compose -p "$PROJECT" "${FILES[@]}" "$@"; }

# --- find the current primary; the witness (etcd) and haproxy are never used ---
PRIMARY=""
for node in pg-a pg-b; do
  printf '%s\n' "$running" | grep -qx "$node" || continue
  r="$(dc exec -T "$node" psql -X -U "$READER" -d postgres -Atc 'SELECT pg_is_in_recovery()' 2>/dev/null)" || continue
  if [ "$r" = "f" ]; then
    [ -z "$PRIMARY" ] || fail "both pg-a and pg-b report primary; refusing (split brain?)"
    PRIMARY="$node"
  fi
done
if [ -z "$PRIMARY" ]; then
  if printf '%s\n' "$running" | grep -qx 'pg-a\|pg-b'; then fail "failover nodes are running but none reports primary"; fi
  printf '%s\n' "$running" | grep -qx postgres || fail "service postgres is not running"
  r="$(dc exec -T postgres psql -X -U "$READER" -d postgres -Atc 'SELECT pg_is_in_recovery()' 2>/dev/null)" \
    || fail "cannot query postgres as $READER"
  [ "$r" = "f" ] || fail "postgres reports recovery mode; not a primary"
  PRIMARY="postgres"
fi
log "primary=$PRIMARY"

# --- databases: every non-template database except postgres and the empty restore_* targets ---
DBS="$(dc exec -T "$PRIMARY" psql -X -U "$READER" -d postgres -Atc \
  "SELECT datname FROM pg_database WHERE NOT datistemplate AND datallowconn AND datname <> 'postgres' AND datname NOT LIKE 'restore\_%' ORDER BY 1" | tr -d '\r')" \
  || fail "cannot list databases on $PRIMARY"
[ -n "$DBS" ] || fail "no databases found on $PRIMARY"

MANIFEST="$OUT/medicuria-$STAMP.sha256"
rc=0; n=0; made=()
for db in $DBS; do
  [[ "$db" =~ ^[a-z0-9_]+$ ]] || { log "FAIL: unexpected database name skipped: $db"; rc=1; continue; }
  final="medicuria-$STAMP-$db.dump"; part="$OUT/$final.part"
  if dc exec -T "$PRIMARY" pg_dump -U "$READER" -d "$db" -Fc --no-password >"$part" && [ -s "$part" ]; then
    mv -f -- "$part" "$OUT/$final"; made+=("$final"); n=$((n+1))
    log "ok db=$db bytes=$(wc -c <"$OUT/$final" | tr -d ' ')"
  else
    rm -f -- "$part"; log "FAIL: pg_dump db=$db"; rc=1
  fi
done
# --- cluster globals and the database list: a per-database pg_dump never holds roles, memberships or role settings, and the restore
# drill needs to know which databases the set should contain. No role passwords are exported. ---
gfile="medicuria-$STAMP-globals.sql"
if dc exec -T "$PRIMARY" pg_dumpall -U "$READER" --globals-only --no-role-passwords >"$OUT/$gfile.part" && [ -s "$OUT/$gfile.part" ]; then
  mv -f -- "$OUT/$gfile.part" "$OUT/$gfile"; made+=("$gfile"); log "ok globals"
else
  rm -f -- "$OUT/$gfile.part"; log "FAIL: globals export"; rc=1
fi
lfile="medicuria-$STAMP-databases.txt"
printf '%s\n' $DBS >"$OUT/$lfile" && made+=("$lfile") || { log "FAIL: database list"; rc=1; }

if [ "${#made[@]}" -gt 0 ]; then
  (cd "$OUT" && sha256sum -- "${made[@]}") >"$MANIFEST.part" && mv -f -- "$MANIFEST.part" "$MANIFEST" \
    || { rm -f -- "$MANIFEST.part"; log "FAIL: manifest"; rc=1; }
fi

# --- retention: only this script's own files, only after a fully successful run ---
if [ "$rc" -eq 0 ]; then
  while IFS= read -r f; do
    b="$(basename -- "$f")"
    if [[ "$b" =~ $DUMP_RE || "$b" =~ $SUM_RE ]]; then rm -f -- "$OUT/$b" && log "pruned $b"; fi
  done < <(find "$OUT" -maxdepth 1 -type f -mtime +"$KEEP_DAYS" -name 'medicuria-*')
else
  log "retention skipped because this run failed"
fi

if [ "$rc" -eq 0 ]; then log "done dumps=$n manifest=$(basename "$MANIFEST")"; else log "FAIL: finished with errors dumps=$n"; fi
exit "$rc"
