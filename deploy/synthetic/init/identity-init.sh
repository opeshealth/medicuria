#!/bin/sh
# SYNTHETIC stack only: gives the demo an identity database, so the access administration screens (M33), job roles and
# emergency access work (docs/specs/SPEC-job-roles.md, docs/specs/SPEC-emergency-access.md).
# Run by compose.identity.yaml. Safe to run again: passwords already written are kept and every SQL file is re-appliable.
#  - creates identity_synthetic_test, a no-login owner role, the restricted runtime roles and three logins
#  - applies services/identity/db in the order of deploy/production/M33_AUTHORITY_COMMISSIONING.md
#  - names the demo's access administrator, reviewer and the staff who may ask for emergency access (synthetic people only)
#  - installs the jobs an administrator can give (job-access.sh), and lets clinical-core and operations-core follow the people given them
#  - writes the two connection settings the web app reads into web/service.env
set -eu
S=/secrets
H=${MEDICURIA_IDENTITY_DB_HOST:-postgres}
DB=identity_synthetic_test
hex() { head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
mkdir -p "$S/identity"
for n in admin screens roster overview grantwriter grantcloser leaving; do [ -s "$S/identity/$n.pw" ] || hex > "$S/identity/$n.pw"; done
chmod 600 "$S"/identity/*.pw
row() { grep -v '^#' "$S/issuer/personas.txt" | awk -F'|' -v k="$1" '$1==k{print;exit}'; }
sub() { row "$1" | cut -d'|' -f3; }
FIRST=$(grep -v '^#' "$S/issuer/personas.txt" | head -1)
FAC=$(printf '%s' "$FIRST" | cut -d'|' -f5); CELL=$(printf '%s' "$FIRST" | cut -d'|' -f6)

export PGPASSWORD=$(cat "$S/db/postgres_password")
P="psql -h $H -U postgres -v ON_ERROR_STOP=1 -q"
role() { $P -tAc "SELECT 1 FROM pg_roles WHERE rolname='$1'" | grep -q 1 || $P -c "CREATE ROLE $1 $2"; }
role medicuria_identity_owner "NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
for r in medicuria_identity_admin_runtime medicuria_identity_m33_screens_runtime medicuria_identity_break_glass_runtime medicuria_identity_grant_feed_reader medicuria_identity_bg_overview_reader medicuria_identity_leaving_runtime; do
  role "$r" "NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
done
login() { role "$1" "LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"; $P -c "ALTER ROLE $1 PASSWORD '$(cat "$S/identity/$2.pw")'"; }
login medicuria_identity_web_admin admin
login medicuria_identity_web_screens screens
login medicuria_identity_roster roster
login medicuria_identity_overview overview
login medicuria_identity_leaving leaving
$P -c "GRANT medicuria_identity_admin_runtime TO medicuria_identity_web_admin WITH ADMIN FALSE, INHERIT FALSE, SET TRUE"
$P -c "GRANT medicuria_identity_m33_screens_runtime, medicuria_identity_break_glass_runtime TO medicuria_identity_web_screens WITH ADMIN FALSE, INHERIT FALSE, SET TRUE"
$P -c "GRANT medicuria_identity_grant_feed_reader TO medicuria_identity_roster WITH ADMIN FALSE, INHERIT FALSE, SET TRUE"
# People who leave: staff-signin closes or suspends their account on the order of the HR service, and can do nothing else with this login.
$P -c "GRANT medicuria_identity_leaving_runtime TO medicuria_identity_leaving WITH ADMIN FALSE, INHERIT FALSE, SET TRUE"
# Director emergency-access overview, read by the identity deployable (staff-signin): execute-only on read_break_glass_overview.
$P -c "GRANT medicuria_identity_bg_overview_reader TO medicuria_identity_overview WITH ADMIN FALSE, INHERIT TRUE, SET TRUE"
$P -tAc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1 || $P -c "CREATE DATABASE $DB OWNER medicuria_identity_owner"
D="$P -d $DB"
$D -c "CREATE SCHEMA IF NOT EXISTS medicuria_identity AUTHORIZATION medicuria_identity_owner"
# The staff session table creates its own runtime role, so it is applied by the superuser (as the repository's tests do).
# It is the one file here that cannot be applied twice, so it is applied only when its table is absent.
$D -tAc "SELECT to_regclass('medicuria_identity.staff_sessions') IS NOT NULL" | grep -q t || $D -f /services/identity/db/staff_sessions_v1.sql
for f in workforce_grant_admin_v1 workforce_grant_revocation_reason_v1 workforce_grant_feed_reader_v1 hospital_role_profiles_v1 \
         hospital_role_profiles_v2 job_roles_v1 break_glass_v1 break_glass_audit_reader_v1 m33_screens_v1 m33_p03_session_registry_v1 break_glass_care_scope_v1 break_glass_review_overview_v1 m33_account_lifecycle_v1 m33_account_lifecycle_guard_v1 m33_account_changes_fk_index_v1 staff_onboarding_v1 staff_account_approval_v1 staff_leaving_v1 staff_administrator_authority_v1 access_review_viewer_v1 staff_job_holders_feed_v1 break_glass_review_delay_v1 rights_ceiling_v1 job_roles_activity_log_v1 break_glass_request_by_job_v1 job_roles_reserved_rights_v1 job_rights_second_person_v1 job_roles_added_rights_v1 break_glass_review_notice_v1 staff_line_names_v1 staff_current_jobs_v1 administration_settings_v1 grant_request_keeps_job_v1 job_roles_added_rights_v2 job_roles_added_rights_v3 job_roles_added_rights_v4 job_roles_added_rights_v5 job_roles_added_rights_v6 job_roles_added_rights_v7 job_roles_added_rights_v8 access_decisions_v1 module_switch_authority_v1 emergency_access_settings_v1 emergency_access_reviewers_v1 director_stand_in_v1 picked_jobs_v1 access_request_notice_v1; do
  # A release leaves this one out here and applies it itself when the new sign-in service, which words these notices, runs (identity_late in deploy.sh).
  [ "$f" != access_request_notice_v1 ] || [ "${MEDICURIA_IDENTITY_LATE:-1}" = 1 ] || continue
  $D -c "SET ROLE medicuria_identity_owner" -f "/services/identity/db/$f.sql"
done
$D <<SQL
REVOKE ALL ON DATABASE $DB FROM PUBLIC;
GRANT CONNECT ON DATABASE $DB TO medicuria_identity_web_admin, medicuria_identity_web_screens, medicuria_identity_roster, medicuria_identity_overview, medicuria_identity_leaving;
SQL
$P -tAc "SELECT 1 FROM pg_roles WHERE rolname='medicuria_backup_reader'" | grep -q 1 && $P -c "GRANT CONNECT ON DATABASE $DB TO medicuria_backup_reader"
# Its backups are proved by a restore into an empty database of their own (backup/targets.yml, target identity). db-init.sh makes that database
# on a new stack; a stack that already runs gets it here. The identity files accept only an owner that cannot sign in, so the restore login
# works as medicuria_identity_restore_owner, a role with no right on the real identity database.
RDB=restore_identity_synthetic_test
if $P -tAc "SELECT 1 FROM pg_roles WHERE rolname='medicuria_backup_restore'" | grep -q 1; then
  role medicuria_identity_restore_owner "NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
  $P -c "GRANT medicuria_identity_restore_owner TO medicuria_backup_restore WITH ADMIN FALSE, INHERIT FALSE, SET TRUE"
  $P -tAc "SELECT 1 FROM pg_database WHERE datname='$RDB'" | grep -q 1 || $P -c "CREATE DATABASE $RDB OWNER medicuria_backup_restore"
  $P -c "REVOKE ALL ON DATABASE $RDB FROM PUBLIC" -c "GRANT CREATE ON DATABASE $RDB TO medicuria_identity_restore_owner"
else echo "WARNING: no backup logins on this stack; the identity database is not backed up until db-init has made them" >&2; fi

# The jobs an administrator can give, with the rights of the job accounts installed on this stack (docs/specs/SPEC-job-roles.md). When a job
# account is missing nothing of the list changes, and the rest of this script still runs: adding staff then answers unknown_job.
JOBS=$(mktemp)
if sh /init/job-access.sh "$S" /init/job-access.catalog > "$JOBS" && $D -1 -c "SET ROLE medicuria_identity_owner" -f "$JOBS" >/dev/null; then echo "jobs installed"
else echo "WARNING: the list of jobs was not installed; new staff cannot be added until job-access.sh succeeds" >&2; fi
rm -f "$JOBS"

# operations-core reads its own copy of the workforce grants. The m33-grant-sync service (compose.identity.yaml) copies the approved jobs there with
# two logins that can do nothing else (deploy/production/M33_GRANT_SYNC.md).
OPS=operations_synthetic_test
if $P -d "$OPS" -tAc "SELECT to_regclass('medicuria_operations.workforce_grants') IS NOT NULL" 2>/dev/null | grep -q t; then
  role medicuria_operations_grant_sync "NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
  login medicuria_operations_grant_writer grantwriter
  $P -c "GRANT medicuria_operations_grant_sync TO medicuria_operations_grant_writer WITH ADMIN FALSE, INHERIT FALSE, SET TRUE"
  $P -c "GRANT CONNECT ON DATABASE $OPS TO medicuria_operations_grant_writer"
  OPSOWNER=$($P -d "$OPS" -tAc "SELECT tableowner FROM pg_tables WHERE schemaname='medicuria_operations' AND tablename='workforce_grants'")
  $P -d "$OPS" -c "SET ROLE \"$OPSOWNER\"" -f /services/identity/db/operations_workforce_grants_sync_authority_v1.sql
  # Who holds which job, for the urgent alerts to hospital management (operations V1323). An older operations database does without.
  [ -z "$($P -d "$OPS" -Atc "SELECT to_regclass('medicuria_operations.staff_job_holders')")" ] ||
    $P -d "$OPS" -c "SET ROLE \"$OPSOWNER\"" -f /services/identity/db/operations_staff_job_holders_sync_v1.sql
else echo "WARNING: no operations grants table yet; run identity-init again after db-init, or new staff cannot use the operations screens" >&2; fi
# When access ends, the same worker closes the person's ward and professional grants in clinical-core (V208), with a third login that can only do that.
# R208 gives its role the rights. It was skipped where the role did not exist yet, so it is applied here, once: when its last grant is absent.
CLIN=clinical_synthetic_test; CLOSER=
CLOSE='close_clinical_grants_after_m33_revocation(uuid,uuid,uuid,timestamptz)'
if $P -d "$CLIN" -tAc "SELECT to_regprocedure('$CLOSE') IS NOT NULL" 2>/dev/null | grep -q t; then
  role medicuria_clinical_grant_sync "NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
  if $P -d "$CLIN" -tAc "SELECT has_function_privilege('medicuria_clinical_grant_sync','$CLOSE','EXECUTE')" | grep -q t ||
     $P -d "$CLIN" -f /services/clinical-core/db/runtime-authority/R208__m33_clinical_grant_sync_scope.sql; then
    login medicuria_clinical_grant_closer grantcloser
    $P -c "GRANT medicuria_clinical_grant_sync TO medicuria_clinical_grant_closer WITH ADMIN FALSE, INHERIT FALSE, SET TRUE"
    $P -c "GRANT CONNECT ON DATABASE $CLIN TO medicuria_clinical_grant_closer"
    CLOSER=yes
  fi
fi
[ -n "$CLOSER" ] || echo "WARNING: ended access does not close ward and professional grants yet; run identity-init again after db-init" >&2
# The worker's own folder (node, uid 1000): the authority that signed the database certificate and its passwords, nothing else.
mkdir -p "$S/grant-sync"
cp "$S/web/ca.pem" "$S/grant-sync/ca.pem"; cp "$S/identity/roster.pw" "$S/grant-sync/feed.pw"; cp "$S/identity/grantwriter.pw" "$S/grant-sync/operations.pw"
rm -f "$S/grant-sync/clinical.pw"; [ -z "$CLOSER" ] || cp "$S/identity/grantcloser.pw" "$S/grant-sync/clinical.pw"
printf "export MEDICURIA_GRANT_SYNC_CELLS='%s'\n" "$CELL" > "$S/grant-sync/service.env"
chown -R 1000:1000 "$S/grant-sync"; chmod 500 "$S/grant-sync"; chmod 400 "$S"/grant-sync/*

# clinical-core reads the clinical rights of the people added on screen at each request, with the login that may only read grants. The people of the
# roster file keep the file. clinical-core reads these settings when it starts.
if [ -f "$S/clinical-core/service.env" ]; then
  f="$S/clinical-core/service.env"; t=$(mktemp)
  # In hospital mode (init/hospital-mode.sh) the same settings have another name, and the clinical service refuses the ones of test mode.
  M=MEDICURIA_TEST; case "$(cat "$S/issuer/jwk_kid" 2>/dev/null)" in hospital-issuer-*) M=MEDICURIA_HOSPITAL ;; esac
  grep -vE 'MEDICURIA_(TEST|HOSPITAL)_STAFF_IDENTITY_' "$f" > "$t" || true
  { echo "export ${M}_STAFF_IDENTITY_DB_URL='jdbc:postgresql://$H:5432/$DB?logServerErrorDetail=false' ${M}_STAFF_IDENTITY_DB_USER='medicuria_identity_roster'";
    echo "export ${M}_STAFF_IDENTITY_DB_PASSWORD='$(cat "$S/identity/roster.pw")' ${M}_STAFF_IDENTITY_CELL_ID='$CELL'"; } >> "$t"
  cat "$t" > "$f"; rm -f "$t"   # written in place: owner and mode stay as they were
fi
# pharmacy-core asks with the same login whether anybody holds the jobs a hospital picks, and copies its picks (picked_jobs_v1.sql).
if [ -f "$S/pharmacy-core/service.env" ]; then
  f="$S/pharmacy-core/service.env"; t=$(mktemp)
  grep -v 'MEDICURIA_M13_STAFF_IDENTITY_' "$f" > "$t" || true
  { echo "export MEDICURIA_M13_STAFF_IDENTITY_DB_URL='jdbc:postgresql://$H:5432/$DB?logServerErrorDetail=false' MEDICURIA_M13_STAFF_IDENTITY_DB_USER='medicuria_identity_roster'";
    echo "export MEDICURIA_M13_STAFF_IDENTITY_DB_PASSWORD='$(cat "$S/identity/roster.pw")' MEDICURIA_M13_STAFF_IDENTITY_CELL_ID='$CELL'"; } >> "$t"
  cat "$t" > "$f"; rm -f "$t"
fi

# Who may do what on the demo. Synthetic people only; a hospital names its own through the commissioning procedure.
# Emergency access: doctors and nurses may ask; the access reviewer and the privacy reviewer review.
ADMIN=$(sub itadmin); REVIEWER=$(sub identityreviewer); PRIVACY=$(sub privacyreviewer)
# Emergency-access overview (see only, no review power): the hospital director and the acting director.
DIRECTORS="$(sub hospitaldirector) $(sub actingdirector) $(sub jobhospitaldirector) $(sub jobhospitaldirector2) $(sub hospitalreviewer2)"
V="now()+interval '1 year'"
{
  echo "SET ROLE medicuria_identity_owner; SELECT set_config('medicuria.cell','$CELL',false);"
  [ -n "$ADMIN" ] && echo "INSERT INTO medicuria_identity.admin_authorities VALUES('$CELL','$FAC','$ADMIN',true,false,false,true,$V) ON CONFLICT DO NOTHING;
   INSERT INTO medicuria_identity.m33_authorities VALUES('$CELL','$FAC','$ADMIN',true,false,true,false,true,true,$V) ON CONFLICT DO NOTHING;"
  # The "IT administrator" job accounts prepare staff accounts as itadmin does. They cannot approve one: Human Resources do (or a second
  # administrator with the reviewer's authorities, when the hospital sets m33.staff.accountApprover so).
  for k in jobitadministrator jobitadministrator2 hospitalreviewer hospitalreviewer3 hospitalreviewer4 hospitalreviewer5; do
    a=$(sub "$k"); [ -n "$a" ] && echo "INSERT INTO medicuria_identity.admin_authorities VALUES('$CELL','$FAC','$a',true,false,false,true,$V) ON CONFLICT DO NOTHING;
   INSERT INTO medicuria_identity.m33_authorities VALUES('$CELL','$FAC','$a',true,false,true,false,true,true,$V) ON CONFLICT DO NOTHING;"
  done
  # Human Resources approve the extra rights and the clinical privileges IT asks for (there is no access administrator job). Approve only: they
  # cannot ask, prepare or verify, and the database refuses a request about themselves.
  for k in jobhrofficer jobhrofficer2; do
    a=$(sub "$k"); [ -n "$a" ] && echo "INSERT INTO medicuria_identity.admin_authorities VALUES('$CELL','$FAC','$a',false,true,false,true,$V) ON CONFLICT DO NOTHING;
   INSERT INTO medicuria_identity.m33_authorities VALUES('$CELL','$FAC','$a',false,false,false,true,false,true,$V) ON CONFLICT DO NOTHING;"
  done
  # The retired job can no longer be given to anyone. Its rows stay: they are the history of who held it.
  echo "UPDATE medicuria_identity.job_access SET active=false,updated_at=clock_timestamp() WHERE cell_id='$CELL' AND profile_code='JOB_ACCESS_ADMINISTRATOR' AND active;"
  # Staff account requests: the names of all installed accounts, for lists, messages and the activity log, and which of them approve for Human Resources: those
  # whose job holds m33:staff_account_approve (pilot-roles.catalog). Written afresh on every run, so a right taken from a job ends here too.
  echo "UPDATE medicuria_identity.staff_request_people SET approves_staff_accounts=false WHERE cell_id='$CELL';"
  grep -v '^#' "$S/issuer/personas.txt" | awk -F'|' -v c="$CELL" -v f="$FAC" -v v="$V" -v q="'" '
    $3!="" && $2!="" && !seen[$3]++ { a=($7 ~ /(^|[=,])m33:staff_account_approve([,;]|$)/)?"true":"false";
      n=$2; gsub(q,q q,n);
      print "INSERT INTO medicuria_identity.staff_request_people VALUES(" q c q "," q f q "," q $3 q "," q n q "," a ",true," v ") ON CONFLICT(cell_id,facility_id,person_id) DO UPDATE SET display_name=EXCLUDED.display_name,approves_staff_accounts=EXCLUDED.approves_staff_accounts,valid_until=EXCLUDED.valid_until;" }'
  [ -n "$REVIEWER" ] && echo "INSERT INTO medicuria_identity.admin_authorities VALUES('$CELL','$FAC','$REVIEWER',false,true,true,true,$V) ON CONFLICT DO NOTHING;
   INSERT INTO medicuria_identity.m33_authorities VALUES('$CELL','$FAC','$REVIEWER',false,true,false,true,false,true,$V) ON CONFLICT DO NOTHING;
   INSERT INTO medicuria_identity.bg_authorities VALUES('$CELL','$FAC','$REVIEWER',false,true,true,$V) ON CONFLICT DO NOTHING;"
  [ -n "$PRIVACY" ] && echo "INSERT INTO medicuria_identity.bg_authorities VALUES('$CELL','$FAC','$PRIVACY',false,true,true,$V) ON CONFLICT DO NOTHING;"
  # The privacy and audit officer reviews emergency access afterwards, as their drawn page says. Review only: they cannot ask for it.
  # Their menu also has "Access reviews" and "Sessions and devices signed in": see only, no step (access_review_viewer_v1.sql).
  for k in jobprivacyandauditofficer jobprivacyandauditofficer2; do
    a=$(sub "$k"); [ -n "$a" ] && echo "INSERT INTO medicuria_identity.bg_authorities VALUES('$CELL','$FAC','$a',false,true,true,$V) ON CONFLICT DO NOTHING;
   INSERT INTO medicuria_identity.admin_authorities(cell_id,facility_id,admin_id,active,valid_until,can_view_grants) VALUES('$CELL','$FAC','$a',true,$V,true) ON CONFLICT (cell_id,facility_id,admin_id) DO UPDATE SET can_view_grants=true;
   INSERT INTO medicuria_identity.m33_authorities(cell_id,facility_id,admin_id,active,valid_until,can_view_sessions) VALUES('$CELL','$FAC','$a',true,$V,true) ON CONFLICT (cell_id,facility_id,admin_id) DO UPDATE SET can_view_sessions=true;"
  done
  # The system administrator and the hospital administrator see the emergency accesses on their drawn page: no request, no review.
  for k in jobitadministrator jobitadministrator2 orgeditor; do
    a=$(sub "$k"); [ -n "$a" ] && echo "INSERT INTO medicuria_identity.bg_authorities(cell_id,facility_id,actor_id,can_request,can_review,active,valid_until,can_view_queue) VALUES('$CELL','$FAC','$a',false,false,true,$V,true) ON CONFLICT (cell_id,facility_id,actor_id) DO UPDATE SET can_view_queue=true;"
  done
  # The hospital administrator switches modules on and off in the control panel, as the director and the IT administrator do.
  a=$(sub orgeditor); [ -n "$a" ] && echo "INSERT INTO medicuria_identity.m33_authorities(cell_id,facility_id,admin_id,active,valid_until,can_switch_modules) VALUES('$CELL','$FAC','$a',true,$V,true) ON CONFLICT (cell_id,facility_id,admin_id) DO UPDATE SET can_switch_modules=true;"
  # The care jobs may ask too: their accounts hold the same work as the single-role accounts.
  for k in clinician prescriber surgeon specialtyclinician wardnurse triagenurse marnurse theatrenurse \
   jobdoctor jobdoctor2 jobspecialistdoctor jobspecialistdoctor2 jobsurgeon jobsurgeon2 jobanaesthetist jobanaesthetist2 jobnurse jobnurse2 jobtriagenurse jobtriagenurse2 \
   jobwardmanager jobwardmanager2 jobtheatrenurse jobtheatrenurse2 \
   $(tr -d '\r' < /init/demo-titles.catalog | awk -F'|' '!/^#/&&($3=="jobdoctor"||$3=="jobspecialistdoctor"){print $1}'); do
    a=$(sub "$k"); [ -n "$a" ] && echo "INSERT INTO medicuria_identity.bg_authorities VALUES('$CELL','$FAC','$a',true,false,true,$V) ON CONFLICT DO NOTHING;"
  done
  for a in $DIRECTORS; do echo "INSERT INTO medicuria_identity.bg_authorities(cell_id,facility_id,actor_id,can_request,can_review,active,valid_until,can_view_overview) VALUES('$CELL','$FAC','$a',false,false,true,$V,true) ON CONFLICT (cell_id,facility_id,actor_id) DO UPDATE SET can_view_overview=true;"; done
  # The hospital director reviews them unless the hospital switches that off (m33.emergencyAccess.directorReviews, on at the start; the hospital picks its reviewers in m33.emergencyAccess.reviewJobs). Not the acting director.
  for k in hospitaldirector jobhospitaldirector jobhospitaldirector2; do
    a=$(sub "$k"); [ -n "$a" ] && echo "UPDATE medicuria_identity.bg_authorities SET reviews_by_setting=true WHERE cell_id='$CELL' AND facility_id='$FAC' AND actor_id='$a';"
  done
  echo "INSERT INTO medicuria_identity.bg_eligible_permissions VALUES('$CELL','clinical:emergency-patient-access') ON CONFLICT DO NOTHING;"
} | $D >/dev/null

# The web app reads these two addresses (apps/web/app/api/identity-and-access). TLS is verified against the stack's own authority (NODE_EXTRA_CA_CERTS).
if [ -f "$S/web/service.env" ]; then
  sed -i '/MEDICURIA_IDENTITY_M33_SCREENS_DATABASE_URL/d;/MEDICURIA_IDENTITY_ADMIN_DATABASE_URL/d' "$S/web/service.env"
  echo "export MEDICURIA_IDENTITY_M33_SCREENS_DATABASE_URL='postgresql://medicuria_identity_web_screens:$(cat "$S/identity/screens.pw")@$H:5432/$DB'" >> "$S/web/service.env"
  echo "export MEDICURIA_IDENTITY_ADMIN_DATABASE_URL='postgresql://medicuria_identity_web_admin:$(cat "$S/identity/admin.pw")@$H:5432/$DB'" >> "$S/web/service.env"
fi
# The identity deployable (staff-signin) reads the overview with its own execute-only login.
if [ -d "$S/staff-signin" ]; then
  f="$S/staff-signin/identity.env"
  { echo "export MEDICURIA_SIGNIN_IDENTITY_JDBC_URL='jdbc:postgresql://$H:5432/$DB?logServerErrorDetail=false'"; echo "export MEDICURIA_SIGNIN_IDENTITY_DB_USER='medicuria_identity_overview'";
    echo "export MEDICURIA_SIGNIN_IDENTITY_DB_PASSWORD='$(cat "$S/identity/overview.pw")'";
    # Staff account and role lifecycle (StaffAdminController): the screens login, which may SET ROLE medicuria_identity_m33_screens_runtime only.
    echo "export MEDICURIA_SIGNIN_IDENTITY_SCREENS_JDBC_URL='jdbc:postgresql://$H:5432/$DB?logServerErrorDetail=false'"; echo "export MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_USER='medicuria_identity_web_screens'";
    echo "export MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_PASSWORD='$(cat "$S/identity/screens.pw")'";
    # People who leave (LeavingAccessController).
    echo "export MEDICURIA_SIGNIN_IDENTITY_LEAVING_JDBC_URL='jdbc:postgresql://$H:5432/$DB?logServerErrorDetail=false'"; echo "export MEDICURIA_SIGNIN_IDENTITY_LEAVING_DB_USER='medicuria_identity_leaving'";
    echo "export MEDICURIA_SIGNIN_IDENTITY_LEAVING_DB_PASSWORD='$(cat "$S/identity/leaving.pw")'"; } > "$f"; chmod 600 "$f"; chown 10001:10001 "$f"
fi
echo "identity database ready: $DB (cell $CELL)"
