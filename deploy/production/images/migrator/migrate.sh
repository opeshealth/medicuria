#!/bin/sh
# Applies one service's pending migrations as that service's migrator role, under an advisory lock, then asserts the runtime role is still restricted.
# A checksum ledger makes re-runs no-ops and refuses an edited, already-applied file.
set -eu
: "${PGHOST:?}" "${PGUSER:?}" "${PGDATABASE:?}" "${SYNQORIA_SERVICE_DIR:?}" "${SYNQORIA_RUNTIME_ROLE:?}" "${SYNQORIA_MIGRATOR_PASSWORD_FILE:?}"
PGPASSWORD=$(cat "$SYNQORIA_MIGRATOR_PASSWORD_FILE"); export PGPASSWORD
ROOT=/opt/synqoria/services/$SYNQORIA_SERVICE_DIR/db
PSQL="psql -X -q -v ON_ERROR_STOP=1"
PLAN=$(mktemp)
$PSQL <<'SQL'
CREATE SCHEMA IF NOT EXISTS synqoria_migrator;
REVOKE ALL ON SCHEMA synqoria_migrator FROM PUBLIC;
CREATE TABLE IF NOT EXISTS synqoria_migrator.applied (file text PRIMARY KEY, sha256 char(64) NOT NULL, applied_at timestamptz NOT NULL DEFAULT clock_timestamp());
SQL
{
  echo "SELECT pg_advisory_lock(hashtext('synqoria_migrator'));"
  for f in "$ROOT"/migration/V[0-9]*.sql "$ROOT"/runtime-authority/R[0-9]*.sql; do
    [ -f "$f" ] || continue
    rel=${f#"$ROOT"/}
    sum=$(sha256sum "$f" | cut -d' ' -f1)
    known=$($PSQL -Atc "SELECT sha256 FROM synqoria_migrator.applied WHERE file='$rel'")
    if [ -n "$known" ]; then
      [ "$known" = "$sum" ] || { echo "REFUSED $rel: checksum differs from the applied version" >&2; exit 1; }
      continue
    fi
    printf '%s\n' "\\echo applying $rel"
    printf '%s\n' "\\i $f"
    echo "INSERT INTO synqoria_migrator.applied(file,sha256) VALUES ('$rel','$sum');"
  done
} > "$PLAN"
$PSQL -f "$PLAN"
bad=$($PSQL -At -v role="$SYNQORIA_RUNTIME_ROLE" <<'SQL'
SELECT (SELECT count(*) FROM pg_roles WHERE rolname=:'role' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit))
     + (SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE r.rolname=:'role');
SQL
)
[ "$bad" = 0 ] || { echo "REFUSED: runtime role $SYNQORIA_RUNTIME_ROLE is not restricted" >&2; exit 1; }
echo "migrated $SYNQORIA_SERVICE_DIR"
