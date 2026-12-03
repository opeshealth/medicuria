#!/bin/sh
# Apply one service's migration files and their receipts under a single database-session lock.
set -eu
: "${PGHOST:?}" "${PGUSER:?}" "${PGDATABASE:?}" "${MEDICURIA_SERVICE_DIR:?}" "${MEDICURIA_RUNTIME_ROLE:?}" "${MEDICURIA_MIGRATOR_PASSWORD_FILE:?}"
PGPASSWORD=$(cat "$MEDICURIA_MIGRATOR_PASSWORD_FILE"); export PGPASSWORD
ROOT=/opt/medicuria/services/$MEDICURIA_SERVICE_DIR/db
[ -d "$ROOT/migration" ] || { echo "REFUSED: migration directory missing" >&2; exit 1; }
PLAN=$(mktemp)
trap 'rm -f "$PLAN"' EXIT
trap 'exit 1' HUP INT TERM

check_role() {
  cat <<'SQL'
SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=:'runtime_role' AND rolcanlogin
                AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit OR rolreplication))
   AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner
                   WHERE r.rolname=:'runtime_role') AS role_safe \gset
\if :role_safe
\else
  DO $$ BEGIN RAISE EXCEPTION 'REFUSED: runtime role is missing or not restricted'; END $$;
\endif
SQL
}

# Repository migrations are either plain transactional SQL or a single BEGIN;/COMMIT; pair.
# Only the matched outer delimiter lines are removed. PostgreSQL parses the body and disallows transaction control.
prepare_body() {
  LC_ALL=C awk '
    NR == 1 { sub(/^\357\273\277/, "") }
    {
      lines[NR]=$0
      stmt=$0
      sub(/--.*/, "", stmt)
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", stmt)
      if (!length(stmt)) next
      if (!first) { first=NR; first_stmt=toupper(stmt) }
      last=NR
      last_stmt=toupper(stmt)
    }
    END {
      if (!first) { print "REFUSED: empty migration " FILENAME > "/dev/stderr"; exit 1 }
      wrapped=(first_stmt == "BEGIN;" && last_stmt == "COMMIT;")
      for (i=1;i<=NR;i++) if (!wrapped || (i!=first && i!=last)) print lines[i]
    }
  ' "$1"
}

{
  cat <<'SQL'
SELECT pg_advisory_lock(hashtext('medicuria_migrator'));
-- Execute with the migrator's privileges. PostgreSQL forbids transaction control inside
-- a function. An accidental intermediate COMMIT or client command therefore cannot split the receipt from the DDL.
CREATE FUNCTION pg_temp.apply_migration(body text) RETURNS void LANGUAGE plpgsql AS $runner$
BEGIN
  EXECUTE body;
END
$runner$;
CREATE SCHEMA IF NOT EXISTS medicuria_migrator;
REVOKE ALL ON SCHEMA medicuria_migrator FROM PUBLIC;
CREATE TABLE IF NOT EXISTS medicuria_migrator.applied (
  file text PRIMARY KEY, sha256 char(64) NOT NULL, applied_at timestamptz NOT NULL DEFAULT clock_timestamp());
SQL
  check_role
  count=0
  for f in "$ROOT"/migration/V[0-9]*.sql "$ROOT"/runtime-authority/R[0-9]*.sql; do
    [ -f "$f" ] || continue
    rel=${f#"$ROOT"/}
    case "$rel" in *[!a-zA-Z0-9_./-]*) echo "REFUSED: unsupported migration filename" >&2; exit 1 ;; esac
    sum=$(sha256sum "$f" | cut -d' ' -f1)
    count=$((count+1))
    delimiter="\$medicuria_${sum}\$"
    if grep -Fq "$delimiter" "$f"; then echo "REFUSED: migration delimiter collision" >&2; exit 1; fi
    printf "\\\\set migration '%s'\n\\\\set checksum '%s'\n" "$rel" "$sum"
    cat <<'SQL'
SELECT NOT EXISTS (SELECT 1 FROM medicuria_migrator.applied WHERE file=:'migration') AS pending,
       EXISTS (SELECT 1 FROM medicuria_migrator.applied WHERE file=:'migration' AND sha256<>:'checksum') AS changed \gset
\if :changed
  \warn REFUSED :migration
  DO $$ BEGIN RAISE EXCEPTION 'checksum differs from the applied version'; END $$;
\endif
\if :pending
  \echo applying :migration
  BEGIN;
SQL
    printf 'SELECT pg_temp.apply_migration(%s\n' "$delimiter"
    prepare_body "$f"
    printf '%s);\n' "$delimiter"
    check_role
    cat <<'SQL'
  INSERT INTO medicuria_migrator.applied(file,sha256) VALUES (:'migration',:'checksum');
  COMMIT;
\endif
SQL
  done
  [ "$count" -gt 0 ] || { echo "REFUSED: no migrations found" >&2; exit 1; }
  # Tables from any migration of this run, in whichever order they were merged, join the M39 cell write fence of this database.
  cat <<'SQL'
SELECT format('DO $cover$ BEGIN PERFORM %I.m39_attach_cell_write_fence(); END $cover$', n.nspname)
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proname='m39_attach_cell_write_fence' \gexec
SQL
  check_role
} > "$PLAN"

psql -X -q -v ON_ERROR_STOP=1 -v runtime_role="$MEDICURIA_RUNTIME_ROLE" -f "$PLAN"
echo "migrated $MEDICURIA_SERVICE_DIR"
