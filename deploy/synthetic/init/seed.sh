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
$PSQL -v approver="$APPROVER" -v actor="$STORES" -v perms="m21:read,m21:create,m21:submit" -f "$S/m27_synthetic_roster.sql"
# Clinical reference data the registry and bed board need; there is no admin API for facilities or wards. Synthetic codes only.
CL="psql -d clinical_synthetic_test -v ON_ERROR_STOP=1 -q"
$CL -c "INSERT INTO hospital_cells(cell_id,cell_status) VALUES('$CELL','ACTIVE')"
$CL -c "INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES('$TENANT','$CELL','ACTIVE')"
$CL -c "INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES('$TENANT','$CELL','$FACILITY','SYNTHETIC-FACILITY','ACTIVE')"
WARD_ID=$(cat /proc/sys/kernel/random/uuid)
$CL -c "INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,created_at) VALUES('$TENANT','$FACILITY','$WARD_ID','SYN-W1','SYNTHETIC ward','ACTIVE',now())"
$CL -c "INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,created_at) VALUES('$TENANT','$FACILITY',gen_random_uuid(),'$WARD_ID','SYN-B1','IN_SERVICE',now())"
echo "seeded: workforce_grants=$(psql -d $DB -Atc 'SELECT count(*) FROM synqoria_operations.workforce_grants') authority_evidence=$(psql -d $DB -Atc 'SELECT count(*) FROM synqoria_operations.mortuary_authority_evidence')"
