#!/bin/sh
# Verified application of the identity database scripts (services/identity/db) by a DBA. No job runs this.
# The order and the sha256 of every file are in services/identity/db/MANIFEST.sha256. The scripts stay marked for DBA review:
# this tool proves which bytes are applied and in which order, it does not review them.
#
#   identity_db_apply.sh verify                 no database: every listed file exists with its checksum, and no .sql file is unlisted
#   identity_db_apply.sh apply [file ...]       verify, then apply the pending identity files (all, or only those named) in manifest order
#   identity_db_apply.sh baseline file [...]    verify, then record files a DBA applied by hand before this tool existed, without running them
#
# Connection: the usual psql variables (PGHOST, PGUSER, PGDATABASE, PGSSLMODE, a password file or service file). PGDATABASE is required.
# MEDICURIA_IDENTITY_OWNER_ROLE: the non-superuser owner role that "owner" files are applied as (SET ROLE). Required when one is pending.
# MEDICURIA_IDENTITY_BASELINE_CONFIRM: must equal PGDATABASE for baseline. A baseline is the DBA's statement, not a check.
#
# Refuses, changing nothing: a missing or unlisted file, a checksum that differs from the manifest, a file recorded in the database
# with another checksum, a file of another database (operations) given to apply. Receipts are kept in medicuria_identity_ledger.applied
# (created on first use, nothing else is created, altered or dropped by this tool). A receipt is written right after its file in the
# same session and under one advisory lock. The scripts carry their own BEGIN/COMMIT, so file and receipt are not one transaction:
# if the session ends between the two, check the database and record that file with baseline.
set -eu
MODE=${1:-}; [ $# -gt 0 ] && shift
HERE=$(cd "$(dirname "$0")" && pwd)
DIR=${MEDICURIA_IDENTITY_DB_DIR:-$HERE/../../../services/identity/db}
MANIFEST=$DIR/MANIFEST.sha256
refuse() { echo "REFUSED: $*" >&2; exit 1; }
case "$MODE" in verify|apply|baseline) ;; *) refuse "usage: identity_db_apply.sh verify | apply [file ...] | baseline file [...]" ;; esac
[ -f "$MANIFEST" ] || refuse "manifest missing: $MANIFEST"
case "$DIR" in *"'"*|*\\*) refuse "unsupported directory name" ;; esac
LIST=$(mktemp); PLAN=$(mktemp)
trap 'rm -f "$LIST" "$PLAN"' EXIT
trap 'exit 1' HUP INT TERM

# Manifest lines: <sha256> <database: identity|operations> <session: dba|owner> <file>. Order is apply order.
awk '{ sub(/\r$/, "") } /^[[:space:]]*(#|$)/ { next }
     NF != 4 || $1 !~ /^[0-9a-f]+$/ || length($1) != 64 || ($2 != "identity" && $2 != "operations") || ($3 != "dba" && $3 != "owner") || $4 !~ /^[a-z0-9_]+\.sql$/ {
       print "REFUSED: malformed manifest line " NR > "/dev/stderr"; bad=1; next }
     seen[$4]++ { print "REFUSED: file listed twice in the manifest: " $4 > "/dev/stderr"; bad=1; next }
     { print } END { exit bad }' "$MANIFEST" > "$LIST" || exit 1
[ -s "$LIST" ] || refuse "manifest lists no file"
while read -r sum database session file; do
  [ -f "$DIR/$file" ] || refuse "listed file is missing: $file"
  actual=$(sha256sum "$DIR/$file" | cut -d' ' -f1)
  [ "$actual" = "$sum" ] || refuse "checksum mismatch: $file (manifest $sum, file $actual)"
done < "$LIST"
for f in "$DIR"/*.sql; do
  [ -f "$f" ] || continue
  awk -v f="$(basename "$f")" '$4 == f { hit=1 } END { exit !hit }' "$LIST" || refuse "file is not in the manifest: $(basename "$f")"
done
echo "verified $(wc -l < "$LIST" | tr -d ' ') identity database files against $(basename "$MANIFEST")"
[ "$MODE" = verify ] && exit 0

: "${PGDATABASE:?PGDATABASE is required}"
for name in "$@"; do
  line=$(awk -v f="$name" '$4 == f' "$LIST")
  [ -n "$line" ] || refuse "not in the manifest: $name"
  case "$line" in *" identity "*) ;; *) refuse "$name belongs to another database and is not applied here (see deploy/production/M33_GRANT_SYNC.md)" ;; esac
done
selected() { [ "$#" -eq 1 ] && return 0; want=$1; shift; for name in "$@"; do [ "$name" = "$want" ] && return 0; done; return 1; }
OWNER=${MEDICURIA_IDENTITY_OWNER_ROLE:-}
case "$OWNER" in *[!a-z0-9_]*) refuse "MEDICURIA_IDENTITY_OWNER_ROLE must be a plain role name" ;; esac
if [ "$MODE" = baseline ]; then
  [ $# -gt 0 ] || refuse "baseline needs the file names; it never records everything"
  [ "${MEDICURIA_IDENTITY_BASELINE_CONFIRM:-}" = "$PGDATABASE" ] || refuse "baseline needs MEDICURIA_IDENTITY_BASELINE_CONFIRM set to the database name ($PGDATABASE)"
  echo "BASELINE requested for database $PGDATABASE without running: $*" >&2
fi

{
  cat <<'SQL'
SELECT pg_advisory_lock(hashtext('medicuria_identity_db_apply'));
CREATE SCHEMA IF NOT EXISTS medicuria_identity_ledger;
REVOKE ALL ON SCHEMA medicuria_identity_ledger FROM PUBLIC;
CREATE TABLE IF NOT EXISTS medicuria_identity_ledger.applied (
  file text PRIMARY KEY, sha256 char(64) NOT NULL, how text NOT NULL CHECK (how IN ('applied','baseline')),
  applied_by name NOT NULL DEFAULT session_user, applied_at timestamptz NOT NULL DEFAULT clock_timestamp());
SQL
  while read -r sum database session file; do
    [ "$database" = identity ] || continue
    selected "$file" "$@" || continue
    printf '%s\n' '\set file '"'$file'" '\set checksum '"'$sum'"
    cat <<'SQL'
SELECT NOT EXISTS (SELECT 1 FROM medicuria_identity_ledger.applied WHERE file=:'file') AS pending,
       EXISTS (SELECT 1 FROM medicuria_identity_ledger.applied WHERE file=:'file' AND sha256<>:'checksum') AS changed \gset
\if :changed
  \warn REFUSED: recorded with another checksum: :file
  DO $$ BEGIN RAISE EXCEPTION 'checksum differs from the recorded version; nothing was changed'; END $$;
\endif
\if :pending
SQL
    if [ "$MODE" = baseline ]; then
      printf '%s\n' '  \echo baseline :file' "  INSERT INTO medicuria_identity_ledger.applied(file,sha256,how) VALUES (:'file',:'checksum','baseline');"
    else
      printf '%s\n' '  \echo applying :file'
      if [ "$session" = owner ]; then
        [ -n "$OWNER" ] || refuse "MEDICURIA_IDENTITY_OWNER_ROLE is required: $file is applied as the owner role"
        echo "  SET ROLE \"$OWNER\";"
      fi
      printf '%s\n' '  \i '"'$DIR/$file'"
      printf '%s\n' "  RESET ROLE;" "  INSERT INTO medicuria_identity_ledger.applied(file,sha256,how) VALUES (:'file',:'checksum','applied');"
    fi
    printf '%s\n' '\endif'
  done < "$LIST"
} > "$PLAN"

psql -X -q -v ON_ERROR_STOP=1 -f "$PLAN"
echo "identity database $PGDATABASE: $MODE finished"
