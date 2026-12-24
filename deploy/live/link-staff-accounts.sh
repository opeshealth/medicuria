#!/bin/sh
# Links the staff files that have no sign-in account to the approved account with EXACTLY the same staff ID (never by name).
# For a hospital whose accounts were prepared at set-up: afterwards the HR service does this by itself (AccountLinkWorker).
#
#   sh link-staff-accounts.sh            dry run: does everything in one transaction, prints the counts, then undoes it
#   sh link-staff-accounts.sh --apply    the same, kept
#
# Prints counts only, no name, staff ID or reference. May be repeated: a linked file is never touched again.
# Left alone: a file that already has an account; a person who left; a staff ID or an account that appears twice; an account another file holds;
# a link Human Resources refused. The audit record is the one the service writes (STAFF / LINK_ACCOUNT, with its outbox event); its author is a
# fixed "set-up" reference that belongs to no person, and its details say so.
# Take the database backup first. Settings: PG_CONTAINER, IDENTITY_DB, HR_DB, PG_PASSWORD_FILE (path inside the container).
set -eu
PG_CONTAINER=${PG_CONTAINER:-medicuria-synthetic-pg-b-1}
IDENTITY_DB=${IDENTITY_DB:-identity_synthetic_test}
HR_DB=${HR_DB:-hr_synthetic_test}
PG_PASSWORD_FILE=${PG_PASSWORD_FILE:-/run/medicuria/postgres_password}
END=ROLLBACK
case "${1:-}" in
  "") echo "Dry run: nothing is kept." ;;
  --apply) END=COMMIT; echo "Applying." ;;
  *) echo "usage: link-staff-accounts.sh [--apply]" >&2; exit 2 ;;
esac
sql() { MSYS_NO_PATHCONV=1 docker exec -i -e DB="$1" -e PWFILE="$PG_PASSWORD_FILE" "$PG_CONTAINER" sh -c 'PGPASSWORD=$(cat "$PWFILE") exec psql -X -q -U postgres -d "$DB" -v ON_ERROR_STOP=1 -At -F ": "'; }

# The approved accounts. They stay in this variable: no file with staff references is left on the server.
ACCOUNTS=$(sql "$IDENTITY_DB" <<'SQL'
COPY (SELECT p.cell_id,p.facility_id,p.staff_id,p.subject_id
 FROM medicuria_identity.staff_account_people p JOIN medicuria_identity.workforce_accounts w USING(account_id)
 WHERE p.superseded_by IS NULL AND w.status='ACTIVE' AND w.subject_id=p.subject_id AND w.expires_at>clock_timestamp()
  AND w.verified_by IS NOT NULL AND w.verified_by<>p.subject_id) TO STDOUT WITH (FORMAT csv);
SQL
)
[ -n "$ACCOUNTS" ] || { echo "No approved account found: nothing to do."; exit 0; }

{
  cat <<'SQL'
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE TEMP TABLE account(cell_id uuid NOT NULL,facility_id uuid NOT NULL,staff_id text NOT NULL,user_ref uuid NOT NULL) ON COMMIT DROP;
COPY account FROM STDIN WITH (FORMAT csv);
SQL
  printf '%s\n' "$ACCOUNTS"
  printf '%s\n' '\.'
  cat <<'SQL'
-- One verdict per approved account; the first reason that applies.
CREATE TEMP TABLE verdict ON COMMIT DROP AS
SELECT a.*,s.id,s.status,s.version,CASE
  WHEN (SELECT count(*) FROM account x WHERE x.cell_id=a.cell_id AND (x.staff_id=a.staff_id OR x.user_ref=a.user_ref))>1 THEN 'refused, staff ID or account appears twice'
  WHEN s.id IS NULL THEN 'no staff file with this staff ID'
  WHEN s.user_ref=a.user_ref THEN 'already linked'
  WHEN s.user_ref IS NOT NULL THEN 'refused, the file has another account'
  WHEN s.status='TERMINATED' THEN 'refused, the person left'
  WHEN EXISTS(SELECT 1 FROM medicuria_hr.staff o WHERE o.cell_id=a.cell_id AND o.user_ref=a.user_ref AND o.status<>'TERMINATED') THEN 'refused, the account is on another file'
  WHEN EXISTS(SELECT 1 FROM medicuria_hr.account_link_requests r WHERE r.cell_id=a.cell_id AND r.facility_id=a.facility_id AND r.user_ref=a.user_ref
    AND r.staff_number=s.staff_number AND r.status='REJECTED') THEN 'refused by Human Resources before'
  ELSE 'to link' END AS verdict
FROM account a LEFT JOIN LATERAL (SELECT f.* FROM medicuria_hr.staff f
  WHERE f.cell_id=a.cell_id AND f.facility_id=a.facility_id AND f.staff_id=a.staff_id FOR UPDATE) s ON true;
SELECT 'approved accounts',count(*) FROM account;
SELECT '  '||verdict,count(*) FROM verdict GROUP BY verdict ORDER BY verdict;

CREATE TEMP TABLE done ON COMMIT DROP AS
WITH u AS (
 UPDATE medicuria_hr.staff s SET user_ref=v.user_ref,version=s.version+1,updated_at=clock_timestamp()
 FROM verdict v WHERE v.verdict='to link' AND s.id=v.id AND s.user_ref IS NULL AND s.status<>'TERMINATED'
 RETURNING s.cell_id,s.facility_id,s.id,s.status,s.version,v.staff_id,s.user_ref)
SELECT gen_random_uuid() AS event_id,* FROM u;
-- As Db.audit writes it: compact details with sorted keys, and the digest over type, file, action, version and details.
INSERT INTO medicuria_hr.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest)
SELECT event_id,cell_id,facility_id,'STAFF',id,'LINK_ACCOUNT',status,status,version,md5('medicuria:set-up:link-staff-accounts')::uuid,
 md5('m24-account-link|'||staff_id||'|'||user_ref)::uuid,d::jsonb,encode(sha256(convert_to('STAFF'||id||'LINK_ACCOUNT'||version||d,'UTF8')),'hex')
FROM done,(VALUES('{"source":"SYSTEM_SETUP","tool":"link-staff-accounts"}')) x(d);
INSERT INTO medicuria_hr.outbox(event_id,cell_id,facility_id,event_type,aggregate_id,payload)
SELECT event_id,cell_id,facility_id,'m24.staff.link_account',id,
 jsonb_build_object('aggregateId',id::text,'type','STAFF','action','LINK_ACCOUNT','status',status,'version',version) FROM done;

-- Stops, and undoes everything, when the files changed are not exactly the files announced.
DO $check$ BEGIN
 IF (SELECT count(*) FROM done)<>(SELECT count(*) FROM verdict WHERE verdict='to link') THEN RAISE EXCEPTION 'link_count_differs'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_hr.staff WHERE user_ref IS NOT NULL AND status<>'TERMINATED' GROUP BY cell_id,user_ref HAVING count(*)>1) THEN RAISE EXCEPTION 'account_on_two_files'; END IF;
END $check$;
SELECT 'files linked',count(*) FROM done;
SELECT 'files still without an account',count(*) FROM medicuria_hr.staff WHERE user_ref IS NULL AND status<>'TERMINATED';
SELECT 'link requests still waiting for these files (HR closes them)',count(*) FROM medicuria_hr.account_link_requests r JOIN done d ON d.user_ref=r.user_ref WHERE r.status='REQUESTED';
SQL
  echo "$END;"
} | sql "$HR_DB"
[ "$END" = COMMIT ] && echo "Kept." || echo "Dry run finished: everything was undone. Run again with --apply to keep it."
