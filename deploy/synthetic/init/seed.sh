#!/bin/sh
# Runs the repository's existing synthetic seed scripts against the disposable operations database.
# m27_synthetic_case_proof.sql and m27_synthetic_legal_hold.sql need a mortuary case created through the API first, so they are not run here.
set -eu
. /run/synqoria/ids.env
export PGHOST=postgres PGUSER=postgres PGPASSWORD="$(cat /run/synqoria/postgres_password)"
export PGOPTIONS="-c synqoria.synthetic_only=yes"
DB=operations_synthetic_test
S=/services/operations-core/synthetic-data/m27
PSQL="psql -d $DB -v ON_ERROR_STOP=1 -q -v cell=$CELL -v facility=$FACILITY"

$PSQL -v approver="$APPROVER" -v actor="$ACTOR" -v perms="m27:read,m27:review" -f "$S/m27_synthetic_roster.sql"
$PSQL -v decedent="$DECEDENT" -v issuer="$ISSUER_ACTOR" -v death=DEATH-SYN-1 -v intake=INCOMING-SYN-1 \
  -v authorization=INTAKE-AUTH-SYN-1 -v seal=SEAL-SYN-1 -f "$S/m27_synthetic_incoming_proofs.sql"
echo "seeded: workforce_grants=$(psql -d $DB -Atc 'SELECT count(*) FROM synqoria_operations.workforce_grants') authority_evidence=$(psql -d $DB -Atc 'SELECT count(*) FROM synqoria_operations.mortuary_authority_evidence')"
