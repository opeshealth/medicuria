#!/bin/sh
# Apply one service's migration files and their receipts under a single database-session lock.
set -eu
: "${PGHOST:?}" "${PGUSER:?}" "${PGDATABASE:?}" "${MEDICURIA_SERVICE_DIR:?}" "${MEDICURIA_RUNTIME_ROLE:?}" "${MEDICURIA_MIGRATOR_PASSWORD_FILE:?}"
PGPASSWORD=$(cat "$MEDICURIA_MIGRATOR_PASSWORD_FILE"); export PGPASSWORD
# The image holds the services under /opt/medicuria/services. The override exists for the tests of this script.
ROOT=${MEDICURIA_MIGRATOR_SERVICES_ROOT:-/opt/medicuria/services}/$MEDICURIA_SERVICE_DIR/db
[ -d "$ROOT/migration" ] || { echo "REFUSED: migration directory missing" >&2; exit 1; }
PLAN=$(mktemp)
FILES=$(mktemp)
ERR=$(mktemp)
trap 'rm -f "$PLAN" "$FILES" "$ERR"' EXIT
trap 'exit 1' HUP INT TERM

# The ledger guards (all refuse, none repairs):
#  1. two files of one kind with the same version number are refused before the database is contacted;
#  2. a file the ledger records as applied but that this release no longer ships is refused;
#  3. a pending file with a lower version than one already applied is refused. Emergency only: name the exact files, as the
#     refusal prints them, comma-separated in MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER. Every use is written to the job log, and a
#     name left in that variable permits nothing else.
# How long a file may wait for a table that is in use.
LOCK_TIMEOUT=${MEDICURIA_MIGRATOR_LOCK_TIMEOUT:-10s}
case "$LOCK_TIMEOUT" in *[!0-9smin]*|'') echo "REFUSED: MEDICURIA_MIGRATOR_LOCK_TIMEOUT must be like 10s" >&2; exit 1 ;; esac
ALLOW_OUT_OF_ORDER=${MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER:-}
case "$ALLOW_OUT_OF_ORDER" in *[!a-zA-Z0-9_./,-]*) echo "REFUSED: MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER must be comma-separated migration file names" >&2; exit 1 ;; esac
[ -z "$ALLOW_OUT_OF_ORDER" ] || echo "OVERRIDE requested: out-of-order migrations permitted for $ALLOW_OUT_OF_ORDER" >&2

# One line per file: kind order (V before R), version digits, relative name, part. Applied in numeric version order.
# A V file with the line "-- Apply R<its number> straight after this file" and that R file are applied in ONE transaction, so the running service never sees
# one without the other. Everything with a lower number, V and then R, comes before the two (part 0), the two are part 1, the rest follows (part 2).
PAIRS=" "
for f in "$ROOT"/migration/V[0-9]*.sql; do
  [ -f "$f" ] || continue
  n=${f##*/V}; n=${n%%[!0-9]*}
  if grep -q "^-- Apply R$n straight after this file" "$f" || grep -qxE "$n[[:space:]]*" "$ROOT/apply-together.txt" 2>/dev/null; then
    set -- "$ROOT/runtime-authority/R${n}"[!0-9]*.sql
    [ -f "$1" ] || { echo "REFUSED: ${f##*/} needs its R$n, which is missing" >&2; exit 1; }
    PAIRS="$PAIRS$n "
  fi
done
for f in "$ROOT"/migration/V[0-9]*.sql "$ROOT"/runtime-authority/R[0-9]*.sql; do
  [ -f "$f" ] || continue
  rel=${f#"$ROOT"/}
  case "$rel" in *[!a-zA-Z0-9_./-]*) echo "REFUSED: unsupported migration filename" >&2; exit 1 ;; esac
  base=${rel##*/}
  digits=${base#?}; digits=${digits%%[!0-9]*}
  case "$base" in V*) kind=1 ;; *) kind=2 ;; esac
  part=0
  for n in $PAIRS; do if [ "$digits" -gt "$n" ]; then part=$((part+2)); elif [ "$digits" -eq "$n" ]; then part=$((part+1)); fi; done
  printf '%s %s %s %s\n' "$kind" "$digits" "$rel" "$part"
done > "$FILES"
LC_ALL=C sort -k4,4n -k1,1n -k2,2n -k3,3 -o "$FILES" "$FILES"
[ -s "$FILES" ] || { echo "REFUSED: no migrations found" >&2; exit 1; }
awk '{ key=$1 " " ($2+0)
       if (key in seen) { print "REFUSED: duplicate migration version: " seen[key] " and " $3 > "/dev/stderr"; bad=1 }
       else seen[key]=$3 }
     END { exit bad }' "$FILES" || exit 1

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
  # A file that cannot get its lock stops cleanly: behind one long open transaction every reader of the table would wait too. It is tried again below.
  echo "SET lock_timeout='$LOCK_TIMEOUT';"
  check_role
  # Decided inside the lock, against the ledger as it is now, and before any file of this run is applied.
  echo "CREATE TEMP TABLE medicuria_present (file text PRIMARY KEY, kind text NOT NULL, version numeric NOT NULL);"
  awk -v q="'" '{ printf "INSERT INTO pg_temp.medicuria_present VALUES (%s%s%s,%s%s%s,%s%s%s::numeric);\n", q, $3, q, q, ($1==1 ? "V" : "R"), q, q, $2, q }' "$FILES"
  cat <<'SQL'
SELECT count(*) > 0 AS missing, coalesce(string_agg(a.file, ', ' ORDER BY a.file), '') AS missing_files
  FROM medicuria_migrator.applied a
 WHERE NOT EXISTS (SELECT 1 FROM pg_temp.medicuria_present p WHERE p.file = a.file) \gset
\if :missing
  \warn REFUSED: applied migration file is missing from this release: :missing_files
  DO $$ BEGIN RAISE EXCEPTION 'an applied migration file is missing; restore the file, nothing was changed'; END $$;
\endif
WITH ledger AS (
  SELECT substring(file from '/([VR])[0-9]') AS kind, max(substring(file from '/[VR]([0-9]+)')::numeric) AS highest
    FROM medicuria_migrator.applied GROUP BY 1),
late AS (
  SELECT p.file, p.file = ANY (string_to_array(:'allow_out_of_order', ',')) AS allowed
    FROM pg_temp.medicuria_present p JOIN ledger l ON l.kind = p.kind AND p.version < l.highest
   WHERE NOT EXISTS (SELECT 1 FROM medicuria_migrator.applied a WHERE a.file = p.file))
SELECT count(*) FILTER (WHERE NOT allowed) > 0 AS late_refused,
       coalesce(string_agg(file, ',' ORDER BY file) FILTER (WHERE NOT allowed), '') AS late_files,
       count(*) FILTER (WHERE allowed) > 0 AS late_overridden,
       coalesce(string_agg(file, ',' ORDER BY file) FILTER (WHERE allowed), '') AS overridden_files
  FROM late \gset
\if :late_refused
  \warn REFUSED: out-of-order migration, a higher version is already applied: :late_files
  DO $$ BEGIN RAISE EXCEPTION 'out-of-order migration refused; nothing was changed. Renumber the file above the applied versions, or name it in MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER'; END $$;
\endif
\if :late_overridden
  \warn OVERRIDE used: applying out of order by MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER: :overridden_files
\endif
SQL
  count=0
  while read -r kind digits rel part; do
    # In a pair the first file opens the transaction and the second one closes it.
    open='BEGIN;'; close='COMMIT;'
    if [ $((part%2)) = 1 ]; then open=; close=; [ "$kind" = 2 ] || echo 'BEGIN;'; fi
    f=$ROOT/$rel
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
SQL
    printf '  %s\n' "$open"
    printf 'SELECT pg_temp.apply_migration(%s\n' "$delimiter"
    prepare_body "$f"
    printf '%s);\n' "$delimiter"
    check_role
    cat <<'SQL'
  INSERT INTO medicuria_migrator.applied(file,sha256) VALUES (:'migration',:'checksum');
SQL
    printf '  %s\n\\endif\n' "$close"
    if [ $((part%2)) = 1 ] && [ "$kind" = 2 ]; then echo 'COMMIT;'; fi
  done < "$FILES"
  [ "$count" -gt 0 ] || { echo "REFUSED: no migrations found" >&2; exit 1; }
  # Tables from any migration of this run, in whichever order they were merged, join the M39 cell write fence of this database.
  cat <<'SQL'
SELECT format('DO $cover$ BEGIN PERFORM %I.m39_attach_cell_write_fence(); END $cover$', n.nspname)
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proname='m39_attach_cell_write_fence' \gexec
SQL
  check_role
} > "$PLAN"

# Files already applied are skipped, so trying again after a lock that was not free goes on where it stopped.
try=1
until psql -X -q -v ON_ERROR_STOP=1 -v runtime_role="$MEDICURIA_RUNTIME_ROLE" -v allow_out_of_order="$ALLOW_OUT_OF_ORDER" -f "$PLAN" 2>"$ERR"; do
  cat "$ERR" >&2
  grep -q 'due to lock timeout' "$ERR" && [ "$try" -lt 3 ] || exit 3
  echo "a table was busy for $LOCK_TIMEOUT; trying again" >&2; try=$((try+1)); sleep 10
done
cat "$ERR" >&2
echo "migrated $MEDICURIA_SERVICE_DIR"
