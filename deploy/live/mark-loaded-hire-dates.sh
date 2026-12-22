#!/bin/sh
# Marks the hire date as "not known yet" (V1542) on the staff files that were loaded together with the loading day as hire date.
# Human Resources then enter the true dates: Staff register, "Hire dates to confirm".
#
#   sh mark-loaded-hire-dates.sh            dry run: does everything in one transaction, prints the counts, then undoes it
#   sh mark-loaded-hire-dates.sh --apply    the same, kept
#
# A loaded file is recognised by BOTH: its hire date is the day the file was created, in the hospital's time zone (HOSPITAL_ZONE), and the load
# wrote the number of the old system on the person's note ("[ID 17: ...]", as lib/hr/identity-import.ts reads it). A person hired and
# entered by HR on that same day has no such note and is left alone; their number is printed. Nor is a date HR entered since ever touched.
# Prints counts only, no name, number or date. May be repeated. hire_date itself is not changed. The audit record is the one the service
# writes (STAFF / HIRE_DATE, with its outbox event); its author is a fixed "set-up" reference that belongs to no person.
# Take the database backup first and apply V1542. Settings: PG_CONTAINER, HR_DB, PG_PASSWORD_FILE (path inside the container), HOSPITAL_ZONE.
set -eu
PG_CONTAINER=${PG_CONTAINER:-medicuria-synthetic-pg-b-1}
HR_DB=${HR_DB:-hr_synthetic_test}
PG_PASSWORD_FILE=${PG_PASSWORD_FILE:-/run/medicuria/postgres_password}
HOSPITAL_ZONE=${HOSPITAL_ZONE:-Africa/Douala}
END=ROLLBACK
case "${1:-}" in
  "") echo "Dry run: nothing is kept." ;;
  --apply) END=COMMIT; echo "Applying." ;;
  *) echo "usage: mark-loaded-hire-dates.sh [--apply]" >&2; exit 2 ;;
esac
{
  cat <<'SQL'
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE TEMP TABLE same_day ON COMMIT DROP AS
SELECT s.id,EXISTS(SELECT 1 FROM medicuria_hr.staff_records r WHERE r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND r.kind='note'
  AND r.fields->>'on'=s.id::text AND r.fields->>'note' ~ '\[ID [0-9]{1,10}:') AS loaded
FROM medicuria_hr.staff s
WHERE s.hire_date_known AND s.hire_date=(s.created_at AT TIME ZONE :'zone')::date
 AND NOT EXISTS(SELECT 1 FROM medicuria_hr.audit_events e WHERE e.cell_id=s.cell_id AND e.facility_id=s.facility_id
  AND e.aggregate_type='STAFF' AND e.aggregate_id=s.id AND e.action='HIRE_DATE');
SELECT 'staff files',count(*) FROM medicuria_hr.staff;
SELECT 'hire date is the day the file was created',count(*) FROM same_day;
SELECT '  of these, created by the load: to mark',count(*) FROM same_day WHERE loaded;
SELECT '  of these, without the note of the load: left alone',count(*) FROM same_day WHERE NOT loaded;
CREATE TEMP TABLE done ON COMMIT DROP AS
WITH u AS (
 UPDATE medicuria_hr.staff s SET hire_date_known=false,version=s.version+1,updated_at=clock_timestamp()
 FROM same_day d WHERE d.loaded AND s.id=d.id AND s.hire_date_known
 RETURNING s.cell_id,s.facility_id,s.id,s.status,s.version)
SELECT gen_random_uuid() AS event_id,* FROM u;
-- As Db.audit writes it: compact details with sorted keys, and the digest over type, file, action, version and details.
INSERT INTO medicuria_hr.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest)
SELECT event_id,cell_id,facility_id,'STAFF',id,'HIRE_DATE',status,status,version,md5('medicuria:set-up:mark-loaded-hire-dates')::uuid,
 md5('m24-hire-date|'||id||'|'||version)::uuid,d::jsonb,encode(sha256(convert_to('STAFF'||id||'HIRE_DATE'||version||d,'UTF8')),'hex')
FROM done,(VALUES('{"known":false,"source":"SYSTEM_SETUP","tool":"mark-loaded-hire-dates"}')) x(d);
INSERT INTO medicuria_hr.outbox(event_id,cell_id,facility_id,event_type,aggregate_id,payload)
SELECT event_id,cell_id,facility_id,'m24.staff.hire_date',id,
 jsonb_build_object('aggregateId',id::text,'type','STAFF','action','HIRE_DATE','status',status,'version',version) FROM done;
-- Stops, and undoes everything, when the files changed are not exactly the files announced.
DO $check$ BEGIN
 IF (SELECT count(*) FROM done)<>(SELECT count(*) FROM same_day WHERE loaded) THEN RAISE EXCEPTION 'hire_date_count_differs'; END IF;
END $check$;
SELECT 'files marked',count(*) FROM done;
SELECT 'hire dates to confirm in all',count(*) FROM medicuria_hr.staff WHERE NOT hire_date_known;
SQL
  echo "$END;"
} | MSYS_NO_PATHCONV=1 docker exec -i -e DB="$HR_DB" -e PWFILE="$PG_PASSWORD_FILE" -e ZONE="$HOSPITAL_ZONE" "$PG_CONTAINER" sh -c 'PGPASSWORD=$(cat "$PWFILE") exec psql -X -q -U postgres -d "$DB" -v ON_ERROR_STOP=1 -v zone="$ZONE" -At -F ": "'
[ "$END" = COMMIT ] && echo "Kept." || echo "Dry run finished: everything was undone. Run again with --apply to keep it."
