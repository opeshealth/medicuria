#!/bin/sh
# Runs the repository's existing synthetic seed scripts against the disposable operations database.
# m27_synthetic_case_proof.sql and m27_synthetic_legal_hold.sql need a mortuary case created through the API first, so they are not run here.
set -eu
. /run/medicuria/ids.env
export PGHOST=postgres PGUSER=postgres PGPASSWORD="$(cat /run/medicuria/postgres_password)"
export PGOPTIONS="-c medicuria.synthetic_only=yes"
DB=operations_synthetic_test
S=/services/operations-core/synthetic-data/m27
PSQL="psql -d $DB -v ON_ERROR_STOP=1 -q -v cell=$CELL -v facility=$FACILITY"

$PSQL -v approver="$APPROVER" -v actor="$ACTOR" -v perms="m27:read,m27:review" -f "$S/m27_synthetic_roster.sql"
$PSQL -v decedent="$DECEDENT" -v issuer="$ISSUER_ACTOR" -v death=DEATH-SYN-1 -v intake=INCOMING-SYN-1 \
  -v authorization=INTAKE-AUTH-SYN-1 -v seal=SEAL-SYN-1 -f "$S/m27_synthetic_incoming_proofs.sql"
$PSQL -v approver="$APPROVER" -v actor="$STORES" -v perms="m21:read,m21:create,m21:submit" -f "$S/m27_synthetic_roster.sql"
# Workforce grants for every operations-audience persona in init/personas.catalog, one row per actor.
while read -r actor perms; do
  [ -n "$actor" ] || continue
  $PSQL -v approver="$APPROVER" -v actor="$actor" -v perms="$perms" -f "$S/m27_synthetic_roster.sql"
done < /run/medicuria/ops_roster.txt
# Login-page demo personas that act on operations-core: the same perms as their issuer entitlements, nothing more.
for row in "$BILLING:m19:read,m19:invoice,m19:capture" "$STOREKEEPER:m22:read,m22:receive,m22:issue,m22:transfer,m22:count" "$FACILITIES:m23:read,m23:maintenance" \
  "$DRIVER:m25:read,m25:track,m25:respond,m25:arrive,m25:complete" "$MORTUARY:m27:read,m27:identify,m27:store,m27:transfer"; do
  $PSQL -v approver="$APPROVER" -v actor="${row%%:*}" -v perms="${row#*:}" -f "$S/m27_synthetic_roster.sql"
done
# Evidence, surgery, blood bank, billing, device and M20 ledger-principal grants: one synthetic roster row per actor.
while IFS='|' read -r who perms; do
  [ -n "$who" ] || continue
  $PSQL -v approver="$APPROVER" -v actor="$who" -v perms="$perms" -f "$S/m27_synthetic_roster.sql"
done < /run/medicuria/ops_grants.txt
# M37 template M06_CRITICAL_OBSERVATION and route role:M06_ON_DUTY_TEAM are not written here: compose.e2e.yaml's m37-seed registers them through
# the M37 API, one persona proposing and another activating (init/seed-m37-routing.mjs), after the M02 roster shifts it ingests.
# Clinical reference data the registry and bed board need; there is no admin API for facilities or wards. Synthetic codes only.
CL="psql -d clinical_synthetic_test -v ON_ERROR_STOP=1 -q"
$CL -c "INSERT INTO hospital_cells(cell_id,cell_status) VALUES('$CELL','ACTIVE')"
$CL -c "INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES('$TENANT','$CELL','ACTIVE')"
$CL -c "INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES('$TENANT','$CELL','$FACILITY','SYNTHETIC-FACILITY','ACTIVE')"
WARD_ID=$(cat /proc/sys/kernel/random/uuid)
$CL -c "INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,created_at) VALUES('$TENANT','$FACILITY','$WARD_ID','SYN-W1','General ward','ACTIVE',now())"
$CL -c "INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,created_at) VALUES('$TENANT','$FACILITY',gen_random_uuid(),'$WARD_ID','SYN-B1','IN_SERVICE',now())"
# The M07 to M26 delivery worker may serve this one facility. No short end date: a kitchen that stops hearing about allergies is a danger. Ended by changing the row.
$CL -c "INSERT INTO m07_nutrition_delivery.bindings VALUES('medicuria_nutrition_relay','$CELL','$TENANT','$FACILITY','$NUTRIWRITER','https://nutrition-api-synthetic.test:8443','medicuria-synthetic-nutrition','${MEDICURIA_SYNTHETIC_ISSUER:-https://oidc-synthetic.test}','https://privacy-api-synthetic.test:8443','CARE_TEAM',now(),now()+interval '20 years')"
# The one synthetic patient the synthetic roster assigns to staff, and independently issued M32 authority evidence for it. Admin SQL because M32 has no API that issues authority
# evidence. The directive itself is created, verified and activated by the browser journey through the real M32 API. Synthetic policy codes only.
$CL -c "INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status) VALUES('$TENANT','$PATIENT','$FACILITY','PROVISIONAL')"
$CL -c "INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,date_of_birth,birth_information_status,preferred_language,recorded_at) VALUES('$TENANT','$PATIENT','$FACILITY','SYNTHETIC Patient','1990-01-01','KNOWN','en',now())"
# M05 register rows for the staff a consultation point can be given (M03 staff picker). Synthetic names only.
for row in "$CONSULT_CLINICIAN|Clinician|DOCTOR" "$CONSULT_TRIAGE|Triage nurse|NURSE" "$CONSULT_WARDNURSE|Ward nurse|NURSE"; do
  IFS='|' read -r who name profession <<EOR
$row
EOR
  $CL -c "INSERT INTO practitioner_registry(tenant_id,facility_id,practitioner_id,command_id,display_name,profession_code,recorded_by) VALUES('$TENANT','$FACILITY','$who',gen_random_uuid(),'$name','$profession','$APPROVER') ON CONFLICT DO NOTHING"
done
PV="psql -d privacy_synthetic_test -v ON_ERROR_STOP=1 -q"
PROOF=$(cat /proc/sys/kernel/random/uuid)
$PV -c "INSERT INTO medicuria_privacy.authority_evidence(proof_id,cell_id,facility_id,subject_ref,purpose,recipient,operation,source_ref,issuer,approved_by,valid_from,valid_until,digest_sha256) VALUES('$PROOF','$CELL','$FACILITY','$PATIENT','SYNTHETIC_E2E_CARE','SYNTHETIC_CARE_TEAM','READ','SYNTHETIC-SEED','SYNTHETIC-E2E','$APPROVER',now()-interval '1 minute',now()+interval '45 days',repeat('a',64))"
# The synthetic patient's portal account: the demo patient persona signs in as this account.
psql -d portal_synthetic_test -v ON_ERROR_STOP=1 -q -c "INSERT INTO medicuria_portal.accounts(id,cell_id,facility_id,subject_ref,inviter_id) VALUES('$PORTALACCT','$CELL','$FACILITY','$PATIENT','$APPROVER')"
# ...then checked by a second person and opened by a third, through the same lifecycle the M18 staff screens use, so the demo patient can sign in.
sh /init/activate-demo-portal.sh
# SYNTHETIC-DEMO records from the owner's fictional demo baseline (PR #432), present only when the e2e lane extracted it to /demo.
if [ -f /demo/medicuria-demo.json ]; then
  $CL -v tenant="$TENANT" -v facility="$FACILITY" -v approver="$APPROVER" -v labverifier="$LABVERIFIER" -f /init/seed-demo-clinical.sql
  $PSQL -v storekeeper="$STORESCLERK" -v assetofficer="$ASSETOFFICER" -f /init/seed-demo-operations.sql
  # SYNTHETIC-DEMO inpatients: the demo baseline's admitted patients, registered under the ids init/secrets.sh put in the staff care scope, each with the
  # same synthetic M32 authority evidence as the one synthetic patient. Admin SQL like that patient; init/seed-clinical.sh admits them through the real API.
  if [ -f /demo/admissions.txt ]; then
    i=0
    # reg PATIENT DOB LANG SEX NAME: a fictional demo person with a confirmed identity, as the baseline describes its registered patients.
    # SEX is male or female, or "-" when the baseline records neither (stored as NULL: not recorded, never guessed).
    reg() {
      $CL -v t="$TENANT" -v f="$FACILITY" -v p="$1" -v dob="$2" -v lang="$3" -v sex="$4" -v name="$5" <<'SQL'
INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status) VALUES(:'t',:'p',:'f','VERIFIED') ON CONFLICT DO NOTHING;
INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,date_of_birth,birth_information_status,preferred_language,administrative_sex,recorded_at)
 SELECT :'t',:'p',:'f',:'name',:'dob','KNOWN',:'lang',NULLIF(:'sex','-'),now() WHERE NOT EXISTS(SELECT 1 FROM patient_registration_demographics WHERE tenant_id=:'t' AND patient_id=:'p');
SQL
    }
    while IFS="$(printf '\t')" read -r _enc _bed _ward dob lang sex name; do
      pid=$(printf '%s' "$DEMO_PATIENTS" | cut -d, -f"$((i+1))"); [ -n "$pid" ] || break
      i=$((i+1))
      reg "$pid" "$dob" "$lang" "$sex" "$name"
      $PV -v c="$CELL" -v f="$FACILITY" -v p="$pid" -v a="$APPROVER" <<'SQL'
INSERT INTO medicuria_privacy.authority_evidence(proof_id,cell_id,facility_id,subject_ref,purpose,recipient,operation,source_ref,issuer,approved_by,valid_from,valid_until,digest_sha256)
 SELECT gen_random_uuid(),:'c',:'f',:'p','SYNTHETIC_E2E_CARE','SYNTHETIC_CARE_TEAM','READ','SYNTHETIC-SEED','SYNTHETIC-E2E',:'a',now()-interval '1 minute',now()+interval '45 days',repeat('a',64)
 WHERE NOT EXISTS(SELECT 1 FROM medicuria_privacy.authority_evidence WHERE subject_ref=:'p' AND purpose='SYNTHETIC_E2E_CARE');
SQL
    done < /demo/admissions.txt
    n=0
    if [ -f /demo/patients.txt ]; then
      while IFS="$(printf '\t')" read -r pid dob lang sex name; do
        [ -n "$pid" ] || continue
        reg "$pid" "$dob" "$lang" "$sex" "$name"; n=$((n+1))
      done < /demo/patients.txt
    fi
    echo "seeded SYNTHETIC-DEMO patients outside the care scope: $n"
    echo "seeded SYNTHETIC-DEMO inpatients: $i"
  fi
  echo "seeded SYNTHETIC-DEMO: wards=$($CL -Atc "SELECT count(*) FROM ward_units WHERE ward_code LIKE 'W-%'") demo_items=$(psql -d $DB -Atc "SELECT count(*) FROM medicuria_operations.items WHERE id IN (SELECT item_id FROM medicuria_operations.audit_events WHERE event_id=md5('SYNTHETIC-DEMO:event:'||item_id)::uuid)")"
else
  echo "demo dataset not mounted: SYNTHETIC-DEMO records skipped"
fi
echo "seeded: workforce_grants=$(psql -d $DB -Atc 'SELECT count(*) FROM medicuria_operations.workforce_grants') authority_evidence=$(psql -d $DB -Atc 'SELECT count(*) FROM medicuria_operations.mortuary_authority_evidence')"
