#!/bin/sh
# Test and demo stacks: puts the clinicians among the job accounts (init/job-accounts.catalog: jobdoctor, jobnurse, ...) in the practitioner register
# under the id they sign in with, so that they can be given a consultation room. Real staff come into the register when an administrator gives them a
# room; the job accounts have no staff account that page could read. Run by the compose service job-clinicians-init when the whole stack starts, and by up.sh after the seed.
#  - It only adds what is missing, and never changes or removes an entry: an entry of the register is permanent.
#  - Without job accounts, before the hospital exists, or with MEDICURIA_SYNTHETIC_JOB_CLINICIANS=0 (the live server, compose.live.yaml) it does nothing.
#  - A register entry is a name and a profession. No licence, privilege or right is recorded here.
set -eu
S=${MEDICURIA_SECRETS_DIR:-/secrets}; I=${MEDICURIA_INIT_DIR:-/init}
[ "${MEDICURIA_SYNTHETIC_JOB_CLINICIANS:-1}" = 1 ] || { echo "job clinicians: switched off on this installation"; exit 0; }
P="$S/issuer/personas.txt"
if [ ! -f "$P" ] || ! grep -q '^job' "$P"; then echo "job clinicians: no job accounts here, nothing to do"; exit 0; fi
. "$S/seed/ids.env"
PGPASSWORD=$(cat "$S/db/postgres_password"); export PGPASSWORD
CL="psql -h postgres -U postgres -d clinical_synthetic_test -v ON_ERROR_STOP=1 -q"
# Nothing to attach the people to before the first seed: seed.sh makes the facility, then this script runs again.
if [ "$($CL -tAc "SELECT to_regclass('public.practitioner_registry') IS NOT NULL" 2>/dev/null || echo f)" != t ] ||
   [ "$($CL -tAc "SELECT count(*) FROM hospital_facilities WHERE facility_id='$FACILITY' AND facility_code='SYNTHETIC-FACILITY'")" != 1 ]; then
  echo "job clinicians: this is not a seeded test hospital, nothing to do"; exit 0
fi
# The radiographer and the radiologist hold no room: they are here so that the imaging lists say who did a scan by name.
# The professions are those the consultation room page writes (apps/web/lib/consultation/staff-candidates.ts, PROFESSIONS).
# The demo sign-ins for hospital titles (demo-titles.catalog), where this installation has them.
TITLES=$(tr -d '\r' < "$I/demo-titles.catalog" | awk -F'|' '!/^#/&&$6!=""{print $1"|"$6}')
added=0
while IFS='|' read -r job profession; do
  for key in "$job" "${job}2"; do
    line=$(grep "^$key|" "$P" || true); [ -n "$line" ] || continue
    sub=$(printf '%s' "$line" | cut -d'|' -f3)
    printf '%s' "$sub" | grep -Eq '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' || { echo "job clinicians: no usable id for $key" >&2; exit 1; }
    name=$(tr -d '\r' < "$I/job-account-names.catalog" | awk -F'|' -v k="$key" '$1==k{print $2" "$3; exit}')
    [ -n "$name" ] || name=$(tr -d '\r' < "$I/demo-titles.catalog" | awk -F'|' -v k="$key" '$1==k{print $4" "$5; exit}')
    [ -n "$name" ] || name=$(printf '%s' "$line" | cut -d'|' -f2)
    n=$($CL -tA -v t="$TENANT" -v f="$FACILITY" -v who="$sub" -v name="$name" -v prof="$profession" -v by="$APPROVER" <<'SQL'
WITH a AS (INSERT INTO practitioner_registry(tenant_id,facility_id,practitioner_id,command_id,display_name,profession_code,recorded_by)
 VALUES(:'t',:'f',:'who',gen_random_uuid(),:'name',:'prof',:'by') ON CONFLICT DO NOTHING RETURNING 1) SELECT count(*) FROM a;
SQL
)
    added=$((added+n))
  done
done <<EOF
jobanaesthetist|ANAESTHETIST
jobdoctor|DOCTOR
jobmedicaldirector|PHYSICIAN
jobnurse|NURSE
jobradiographer|RADIOGRAPHER
jobradiologist|RADIOLOGIST
jobspecialistdoctor|SPECIALIST_DOCTOR
jobsurgeon|SURGEON
jobtheatrenurse|THEATRE_NURSE
jobtriagenurse|TRIAGE_NURSE
jobwardmanager|NURSE_MANAGER
$TITLES
EOF
echo "job clinicians: $added added to the practitioner register"
