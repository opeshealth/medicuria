#!/usr/bin/env bash
# SYNTHETIC/LOCAL STACK. Nightly backup of every Medicuria database on the running compose project, AND of the secrets needed to read them.
# Read-only: runs pg_dump as the stack's own medicuria_backup_reader role (pg_read_all_data, created by init/db-init.sh)
# over the container's local socket, so no database password is read, passed or logged. The secrets volume is read through a
# short-lived helper container that mounts it read-only and has no network.
#
# Why the secrets are part of the set: clinical-core seals patient registry data, emergency intake and the patient search index with a key
# that exists only in the secrets volume (clinical-core/service.env). Database dumps without that key cannot be read again.
#
# Everything is encrypted before it reaches the disk (openssl, AES-256, key derived from a passphrase with PBKDF2). The passphrase is the
# first line of the file named by MEDICURIA_BACKUP_PASSPHRASE_FILE. Keep a copy of it AWAY from this server (password manager, sealed
# envelope in the safe): a set cannot be opened without it, and it must never sit in the backup folder.
#
# Writes into $MEDICURIA_BACKUP_DIR:
#   medicuria-<UTCSTAMP>-<db>.dump.enc        one per database (pg_dump custom format)
#   medicuria-<UTCSTAMP>-globals.sql.enc      roles and memberships, no passwords
#   medicuria-<UTCSTAMP>-secrets.tar.gz.enc   the whole secrets volume
#   medicuria-<UTCSTAMP>-documents.tar.gz.enc images and attachments: the folder MEDICURIA_DOCUMENT_STORE_HOST_DIR names, else the folder the
#                                             running operations-core keeps them in
#   medicuria-<UTCSTAMP>-settings.env.enc     the installation settings, when install-hospital.sh wrote them (MEDICURIA_HOSPITAL_ENV)
#   medicuria-<UTCSTAMP>-databases.txt        the names of the databases (not secret)
#   medicuria-<UTCSTAMP>.sha256               checksums; written only when the whole set was made AND read back
# The script checks its own work: every file is decrypted and read again, the number of dumps must equal the number of databases, and the
# secrets archive must hold the patient-data key. Any failure gives a FAIL line, no checksum file and a non-zero exit code.
# Deletes only its own files (exact name pattern) older than $MEDICURIA_BACKUP_KEEP_DAYS (default 14).
# A finished set is copied to the second places of the hospital, MEDICURIA_BACKUP_NETWORK_DIR and MEDICURIA_BACKUP_OFFSITE_DIR, when they are
# set. A copy that cannot be made or does not match its checksums fails the night; the set itself stays. A place on a disk of the backup folder
# or of the system is refused (often a share that is no longer mounted); MEDICURIA_BACKUP_SAME_DISK=1 allows it for a rehearsal.
# The installation settings (MEDICURIA_HOSPITAL_ENV) are read as well; a value given to this command wins.
#   status/medicuria-server.status            what only the server can see, for the backup page and the notices of reliability-core (ServerWatch):
#                                             how the last run ended, the newest complete set, whether it left this server, and when the
#                                             certificate of the public address ends. No names, no addresses, no keys. Written on a failed night
#                                             too. The folder "status" holds nothing else and everybody may read it, so that the backup folder
#                                             itself can stay closed (mode 700): the platform is given that one folder only.
# It stops before writing anything when the disk would be left with less than MEDICURIA_BACKUP_MIN_FREE_GB (default 2; 0 = not checked): the
# database often lies on the same disk, and a full one stops the hospital.
# Schedule it with backup-schedule.sh. What a set holds and how to restore it: deploy/recovery/RECOVERY_INVENTORY.md.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd -P)"
READER="medicuria_backup_reader"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_RE='^medicuria-[0-9]{8}T[0-9]{6}Z-([a-z0-9_]+\.dump(\.enc)?|globals\.sql(\.enc)?|databases\.txt|secrets\.tar\.gz\.enc|documents\.tar\.gz\.enc|settings\.env\.enc)$'
# A real secrets volume holds well over a hundred files. Fewer than this means the archive is hollow, whatever its size.
MIN_SECRET_FILES=20
# Files a restore cannot do without. The first is the marker that secrets.sh finished; the second holds the patient-data key.
NEEDED_SECRETS=(secrets/.done secrets/clinical-core/service.env secrets/db/postgres_password secrets/db/role_passwords)
SUM_RE='^medicuria-[0-9]{8}T[0-9]{6}Z\.sha256$'
LOG=""
. "$HERE/hospital-settings.sh"
medicuria_load_settings
KEEP_DAYS="${MEDICURIA_BACKUP_KEEP_DAYS:-14}"; RESERVE_GB="${MEDICURIA_BACKUP_MIN_FREE_GB:-2}"; PROJECT="${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}"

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

# --- what the platform is told, whatever way this run ends ---
set_ok=0; outside=""
newest_set() { ls -1 -- "$OUT" | grep -E "$SUM_RE" | LC_ALL=C sort | tail -n 1; }
# One status file for each folder the platform may look in: the backup folder, and the folder it was given when that is another one.
write_status() {
  local root dir kept newest at="" end wrong=0
  kept="$outside"; [ -n "$kept" ] || kept="$(sed -n 's/^outside-copy=//p' "$OUT/status/medicuria-server.status" 2>/dev/null | head -n 1)"
  newest="$(newest_set)"; [ -z "$newest" ] || at="$(date -u -r "$OUT/$newest" +%Y-%m-%dT%H:%M:%SZ)"
  end="$(medicuria_public_certificate_end)"
  for root in "$OUT" "${MEDICURIA_BACKUP_HOST_DIR:-}"; do
    root="${root//\\//}"; [ -n "$root" ] && [ -d "$root" ] || continue
    dir="$root/status"
    { mkdir -p -- "$dir" && chmod 755 "$dir" 2>/dev/null; [ -w "$dir" ]; } \
      && { echo "last-attempt=$(date -u +%Y-%m-%dT%H:%M:%SZ)"; if [ "$set_ok" = 1 ]; then echo "last-result=OK"; else echo "last-result=FAILED"; fi
           [ -z "$at" ] || { echo "last-good=$at"; echo "last-good-set=${newest%.sha256}"; }
           [ -z "$kept" ] || echo "outside-copy=$kept"; [ -z "$end" ] || echo "public-certificate-ends=$end"; } >"$dir/medicuria-server.status.new" \
      && chmod 644 "$dir/medicuria-server.status.new" && mv -f -- "$dir/medicuria-server.status.new" "$dir/medicuria-server.status" \
      || { log "FAIL: cannot write $dir/medicuria-server.status; the platform cannot see this backup. Does the folder belong to the user of this script?"; wrong=1; }
  done
  return "$wrong"
}
finish() { local code="$1"; trap - EXIT; write_status || code=1; exit "$code"; }
trap 'finish $?' EXIT
trap 'exit 129' HUP; trap 'exit 130' INT; trap 'exit 143' TERM
case "$RESERVE_GB" in ''|*[!0-9]*) fail "MEDICURIA_BACKUP_MIN_FREE_GB must be a whole number of gigabytes" ;; esac
log "start stamp=$STAMP out=$OUT keep_days=$KEEP_DAYS"

# --- passphrase: required, so an unencrypted set is never written; never kept beside the backups ---
PASSFILE="${MEDICURIA_BACKUP_PASSPHRASE_FILE:-}"
PASSFILE="${PASSFILE//\\//}"
[ -n "$PASSFILE" ] || fail "MEDICURIA_BACKUP_PASSPHRASE_FILE is not set; refusing to write an unencrypted backup"
[ -f "$PASSFILE" ] && [ -r "$PASSFILE" ] || fail "MEDICURIA_BACKUP_PASSPHRASE_FILE cannot be read: $PASSFILE"
PASSDIR="$(cd "$(dirname -- "$PASSFILE")" && pwd -P)" || fail "cannot resolve the folder of MEDICURIA_BACKUP_PASSPHRASE_FILE"
case "$(printf '%s/' "$PASSDIR" | tr '[:upper:]' '[:lower:]')" in
  "$OUT_LC"*) fail "the passphrase file is inside the backup folder; a key kept beside the backups protects nothing" ;;
  "$REPO_LC"*) fail "the passphrase file is inside the git worktree ($REPO); refusing" ;;
esac
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) ;; # Windows file permissions are not shown here; protect the file with its Windows permissions
  *) case "$(stat -c %a -- "$PASSFILE" 2>/dev/null)" in
       *00) ;;
       *) fail "the passphrase file can be read by other users of this server; run: chmod 600 $PASSFILE" ;;
     esac ;;
esac
PASS="$(head -n 1 -- "$PASSFILE" | tr -d '\r\n')"
[ "${#PASS}" -ge 20 ] || fail "the passphrase (first line of the file) must be at least 20 characters"
for tool in openssl gzip tar sha256sum; do command -v "$tool" >/dev/null 2>&1 || fail "$tool is not installed on this machine"; done
# seal: stdin in clear, stdout encrypted. unseal FILE: the file in clear on stdout. The passphrase travels in the environment of the
# openssl process only, never on a command line. Restoring by hand uses the same command (RECOVERY_INVENTORY.md).
seal() { MEDICURIA_BACKUP_PASSPHRASE="$PASS" openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt -pass env:MEDICURIA_BACKUP_PASSPHRASE; }
unseal() { MEDICURIA_BACKUP_PASSPHRASE="$PASS" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:MEDICURIA_BACKUP_PASSPHRASE <"$1"; }

# --- room for this set: as much as the newest one took and a fifth more, and the reserve stays free ---
if [ "$RESERVE_GB" -gt 0 ]; then
  free_kb="$(df -k --output=avail "$OUT" 2>/dev/null | tail -n 1 | tr -d ' ')"; newest="$(newest_set)"; last_kb=0
  [ -z "$newest" ] || last_kb="$(du -ck -- "$OUT/${newest%.sha256}"-* 2>/dev/null | tail -n 1 | cut -f 1)"
  need_kb=$(( ${last_kb:-0} * 12 / 10 + RESERVE_GB * 1024 * 1024 ))
  case "$free_kb" in
    ''|*[!0-9]*) log "note: the free space of $OUT could not be read" ;;
    *) [ "$free_kb" -ge "$need_kb" ] || fail "not enough free space in $OUT: $((free_kb/1024)) MB free, $((need_kb/1024)) MB needed. Nothing was written. Free space or use another disk" ;;
  esac
fi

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
  final="medicuria-$STAMP-$db.dump.enc"; part="$OUT/$final.part"
  if ! dc exec -T "$PRIMARY" pg_dump -U "$READER" -d "$db" -Fc --no-password | seal >"$part"; then
    rm -f -- "$part"; log "FAIL: pg_dump db=$db"; rc=1; continue
  fi
  # Read the encrypted file back from start to end (decrypt, then let PostgreSQL turn the whole archive into SQL that is thrown away).
  # An empty, cut-short or damaged dump fails here, tonight, and not on the day somebody needs it.
  if ! unseal "$part" | dc exec -T "$PRIMARY" pg_restore -f - >/dev/null 2>&1; then
    rm -f -- "$part"; log "FAIL: the dump of db=$db cannot be read back (empty, cut short or damaged)"; rc=1; continue
  fi
  mv -f -- "$part" "$OUT/$final"; made+=("$final"); n=$((n+1))
  log "ok db=$db bytes=$(wc -c <"$OUT/$final" | tr -d ' ')"
done
want="$(printf '%s\n' $DBS | grep -c .)"
[ "$n" -eq "$want" ] || { log "FAIL: only $n of $want databases were backed up"; rc=1; }
# --- cluster globals and the database list: a per-database pg_dump never holds roles, memberships or role settings, and the restore
# drill needs to know which databases the set should contain. No role passwords are exported. ---
gfile="medicuria-$STAMP-globals.sql.enc"
# The read-back counts matching lines (grep -c) and so reads to the end. A reader that stops at the first match (grep -q) would cut the
# pipe while openssl is still writing, and the whole step would be reported as failed.
if dc exec -T "$PRIMARY" pg_dumpall -U "$READER" --globals-only --no-role-passwords | seal >"$OUT/$gfile.part" \
   && unseal "$OUT/$gfile.part" | grep -c 'ROLE' >/dev/null; then
  mv -f -- "$OUT/$gfile.part" "$OUT/$gfile"; made+=("$gfile"); log "ok globals"
else
  rm -f -- "$OUT/$gfile.part"; log "FAIL: globals export"; rc=1
fi
lfile="medicuria-$STAMP-databases.txt"
printf '%s\n' $DBS >"$OUT/$lfile" && made+=("$lfile") || { log "FAIL: database list"; rc=1; }

# --- the secrets volume: without it the dumps above cannot be read (patient-data key) and the stack cannot be rebuilt as it was ---
# A helper container from the database's own image (already on this machine, nothing is downloaded) mounts the volume read-only, has no
# network and no write access anywhere, and sends the volume as a compressed tar stream. It is encrypted before it touches the disk.
# Owners are stored as numbers (--numeric-owner): each service reads only the files of its own user id, and a restore must keep that.
sfile="medicuria-$STAMP-secrets.tar.gz.enc"; part="$OUT/$sfile.part"; secret_files=0
secrets_volume="${PROJECT}_secrets"
secrets_problem=""
if ! docker volume inspect "$secrets_volume" >/dev/null 2>&1; then
  secrets_problem="the secrets volume $secrets_volume does not exist"
else
  image="$(docker inspect -f '{{.Image}}' "$(dc ps -q "$PRIMARY" | head -n 1)" 2>/dev/null)"
  if [ -z "$image" ]; then
    secrets_problem="cannot find the image of $PRIMARY for the secrets helper"
  elif ! MSYS_NO_PATHCONV=1 docker run --rm --network none --read-only --user 0:0 --cap-drop ALL --cap-add DAC_READ_SEARCH \
         --security-opt no-new-privileges -v "$secrets_volume:/vol/secrets:ro" --entrypoint tar "$image" --numeric-owner -C /vol -czf - secrets | seal >"$part"; then
    secrets_problem="the secrets volume could not be read"
  elif ! unseal "$part" | gzip -t 2>/dev/null; then
    secrets_problem="the secrets archive is not a readable gzip file"
  else
    listing="$(unseal "$part" | tar -tzf - 2>/dev/null)" || listing=""
    secret_files="$(grep -c '[^/]$' <<<"$listing")"
    for needed in "${NEEDED_SECRETS[@]}"; do
      grep -qxF -- "$needed" <<<"$listing" || secrets_problem="the secrets archive has no ${needed#secrets/}"
    done
    if [ -z "$secrets_problem" ] && [ "$secret_files" -lt "$MIN_SECRET_FILES" ]; then
      secrets_problem="the secrets archive holds only $secret_files files (a real secrets volume holds far more)"
    fi
    # In hospital mode the key has a file of its own (init/hospital-mode.sh); before that it stands in the settings of the clinical service.
    if [ -z "$secrets_problem" ] && ! unseal "$part" | tar -xzOf - secrets/clinical-core/data-key.b64 2>/dev/null | grep -cE '^[A-Za-z0-9+/]{43}=$' >/dev/null \
       && ! unseal "$part" | tar -xzOf - secrets/clinical-core/service.env 2>/dev/null | grep -c "^export MEDICURIA_TEST_DATA_KEY_B64='..*'" >/dev/null; then
      secrets_problem="the secrets archive does not hold the patient-data key (clinical-core/service.env or clinical-core/data-key.b64)"
    fi
  fi
fi
if [ -z "$secrets_problem" ]; then
  mv -f -- "$part" "$OUT/$sfile"; made+=("$sfile"); log "ok secrets files=$secret_files bytes=$(wc -c <"$OUT/$sfile" | tr -d ' ')"
else
  rm -f -- "$part"; log "FAIL: secrets backup: $secrets_problem"; rc=1
fi

# --- images and attachments: they lie in a folder of the server, not in a database, so the dumps above do not hold them ---
DOCS="${MEDICURIA_DOCUMENT_STORE_HOST_DIR:-}"; DOCS="${DOCS//\\//}"; doc_note=""; docs_from=""
if [ -z "$DOCS" ]; then
  # Not named: the folder Docker mounted into the running operations-core, read through the same kind of helper container as the secrets.
  docs_from="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/mnt/medicuria-documents"}}{{.Source}}{{end}}{{end}}' \
    "$(dc ps -q operations-core 2>/dev/null | head -n 1)" 2>/dev/null)" || docs_from=""
  case "$docs_from" in /*|[A-Za-z]:*) ;; *) docs_from="" ;; esac
fi
read_docs() {
  if [ -n "$DOCS" ]; then tar --numeric-owner -C "$DOCS" -czf - .
  else MSYS_NO_PATHCONV=1 docker run --rm --network none --read-only --user 0:0 --cap-drop ALL --cap-add DAC_READ_SEARCH --security-opt no-new-privileges \
         -v "$docs_from:/vol/documents:ro" --entrypoint tar "$image" --numeric-owner -C /vol/documents -czf - .; fi
}
if [ -n "$DOCS$docs_from" ]; then
  dfile="medicuria-$STAMP-documents.tar.gz.enc"; part="$OUT/$dfile.part"; docs_problem=""
  DOCS_LC="$( (cd "$DOCS" 2>/dev/null && printf '%s/' "$(pwd -P)") | tr '[:upper:]' '[:lower:]')"
  if [ -z "$DOCS" ] && [ -z "${image:-}" ]; then
    docs_problem="cannot find the image of $PRIMARY for the documents helper"
  elif [ -n "$DOCS" ] && [ -z "$DOCS_LC" ]; then
    docs_problem="the folder $DOCS does not exist or cannot be opened"
  elif [ -n "$DOCS" ] && [ "${OUT_LC#"$DOCS_LC"}" != "$OUT_LC" ]; then
    docs_problem="the backup folder lies inside the document folder; the backup would hold itself"
  # tar answers 1 when a file was added while it read; that file is in the next set. 2 and more is a real failure.
  elif ! { read_docs || [ "$?" -eq 1 ]; } | seal >"$part"; then
    docs_problem="the folder ${DOCS:-$docs_from} could not be read"
  elif ! docs_listing="$(unseal "$part" | tar -tzf - 2>/dev/null)"; then
    docs_problem="the document archive cannot be read back"
  else
    doc_files="$(grep -c '[^/]$' <<<"$docs_listing")"; doc_note=", documents ($doc_files files)"
  fi
  if [ -z "$docs_problem" ]; then
    mv -f -- "$part" "$OUT/$dfile"; made+=("$dfile"); log "ok documents files=$doc_files bytes=$(wc -c <"$OUT/$dfile" | tr -d ' ')"
  else
    rm -f -- "$part"; log "FAIL: documents backup: $docs_problem"; rc=1
  fi
else
  log "note: MEDICURIA_DOCUMENT_STORE_HOST_DIR is not set and operations-core shows no such folder, so images and attachments are not in this set"
fi

# --- the installation settings, so that a new server can be set up as this one was. An installation without the file has none to keep. ---
SETTINGS="${MEDICURIA_HOSPITAL_ENV:-/opt/medicuria/hospital.env}"
if [ -f "$SETTINGS" ]; then
  efile="medicuria-$STAMP-settings.env.enc"; part="$OUT/$efile.part"
  if seal <"$SETTINGS" >"$part" && unseal "$part" | cmp -s - "$SETTINGS"; then
    mv -f -- "$part" "$OUT/$efile"; made+=("$efile"); log "ok settings"
  else rm -f -- "$part"; log "FAIL: the installation settings could not be saved"; rc=1; fi
fi

# --- checksums: written only for a complete set, then checked against the files on disk ---
if [ "$rc" -eq 0 ]; then
  (cd "$OUT" && sha256sum -- "${made[@]}") >"$MANIFEST.part" || { rm -f -- "$MANIFEST.part"; log "FAIL: manifest"; rc=1; }
fi
# The list gets its name only after this check: a set with one counts as good, here, on the backup page and for a restore.
if [ "$rc" -eq 0 ]; then
  (cd "$OUT" && sha256sum --strict -c -- "$(basename -- "$MANIFEST.part")" >/dev/null 2>&1) && mv -f -- "$MANIFEST.part" "$MANIFEST" \
    || { rm -f -- "$MANIFEST.part"; log "FAIL: the files on disk do not match their checksums"; rc=1; }
fi
if [ "$rc" -eq 0 ]; then log "verified: $n of $want databases, roles, secrets ($secret_files files)$doc_note"; fi

# --- the second places: the same files, checked there against the same checksums ---
PLACES=("$OUT")
disk_of() { stat -c %d -- "$1" 2>/dev/null; }
if [ "$rc" -eq 0 ]; then
  set_ok=1
  for place in "${MEDICURIA_BACKUP_NETWORK_DIR:-}" "${MEDICURIA_BACKUP_OFFSITE_DIR:-}"; do
    [ -n "$place" ] || continue
    place="${place//\\//}"
    if [ ! -d "$place" ]; then log "FAIL: the second backup place is not there: $place"; rc=1; outside=FAILED; continue; fi
    # An empty mount point is an ordinary folder of this server: the copy would succeed, stay on the same disk and fill it.
    if [ "${MEDICURIA_BACKUP_SAME_DISK:-}" != 1 ] && { [ "$(disk_of "$place")" = "$(disk_of "$OUT")" ] || [ "$(disk_of "$place")" = "$(disk_of /)" ]; }; then
      log "FAIL: $place is on a disk of this server's backups or system, so it is no second place. Is the share mounted?"; rc=1; outside=FAILED; continue
    fi
    # The checksum file goes last: a copy without it is not complete, there as here.
    if (cd "$OUT" && cp -- "${made[@]}" "$place/") && (cd "$place" && sha256sum --strict -c -- "$MANIFEST" >/dev/null 2>&1) && cp -- "$MANIFEST" "$place/"; then
      PLACES+=("$place"); log "copied to $place"; [ -n "$outside" ] || outside=OK
    else log "FAIL: the copy in $place is not complete"; rc=1; outside=FAILED; fi
  done
  # Starting without a second place is a choice the hospital writes down (install-hospital.sh); only then nobody is reminded of it.
  if [ -z "$outside" ]; then if [ "${MEDICURIA_BACKUP_SECOND_PLACE:-}" = none ]; then outside=NOT_WANTED; else outside=NONE; fi; fi
fi

# --- retention: only this script's own files, only after a complete set, and in a second place only after a complete copy. A second place that
# stays away for weeks must not fill the disk of this server. ---
if [ "$set_ok" -eq 1 ]; then
  for place in "${PLACES[@]}"; do
    while IFS= read -r f; do
      b="$(basename -- "$f")"
      if [[ "$b" =~ $DUMP_RE || "$b" =~ $SUM_RE ]]; then rm -f -- "$place/$b" && log "pruned $b"; fi
    done < <(find "$place" -maxdepth 1 -type f -mtime +"$KEEP_DAYS" -name 'medicuria-*')
  done
else
  log "retention skipped because this run failed"
fi

if [ "$rc" -eq 0 ]; then log "done dumps=$n manifest=$(basename "$MANIFEST")"; else log "FAIL: finished with errors dumps=$n"; fi
exit "$rc"
