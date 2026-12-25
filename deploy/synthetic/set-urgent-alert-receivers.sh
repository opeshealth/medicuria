#!/usr/bin/env bash
# Hospital management receives every urgent clinical alert (owner decision, 22 December 2026: "director and hospital administrator receives alerts").
# upgrade.sh and deploy/release/deploy.sh run it with --apply at the end of an update; a refusal there is printed and never fails the update.
# Run it AFTER operations-core with migration V1323 is running and the m33-grant-sync image is rebuilt. Works on the demo and on the live server.
#   bash set-urgent-alert-receivers.sh                 dry run: reads only, prints what would change
#   bash set-urgent-alert-receivers.sh --apply         makes the change; safe to run again (a second run changes nothing)
#   ... --with-demo-accounts                           also counts the one-click director and administrator sign-ins as holders of their job
# What it does:
#   1. lets the grant sync read who holds which job (identity database) and write that list for operations-core;
#   2. adds the texts M37 needs for critical laboratory results (M11_CRITICAL_RESULT, M11_CRITICAL_ESCALATED) and for critical vital signs, imaging
#      findings and triage escalations (M06_CRITICAL_OBSERVATION), for nursing task reminders (M10_TASK_REMINDER) and for messages another service
#      did not receive (HAND_OFF_UNDELIVERED), and for the laboratory's messages to the ordering doctor (request returned, sample rejected, outside result), English and French, when a text is missing: without them M37 refuses every such
#      message. An existing text is never replaced;
#   3. records the decision in the notification settings audit, as made by this script, never by a person who did not act.
# The receiving jobs themselves are the installed default (m37.urgentAlertJobs); an administrator changes them on the notification settings page.
# No role route, no person's rights and no message are changed. Environment: MEDICURIA_SYNTHETIC_PG (database container, the leader; found by itself when unset),
# MEDICURIA_OPS_DB, MEDICURIA_IDENTITY_DB, MEDICURIA_SECRETS_VOLUME.
set -euo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
APPLY=0; DEMO=0
for a in "$@"; do case "$a" in --apply) APPLY=1;; --with-demo-accounts) DEMO=1;; *) echo "unknown option: $a" >&2; exit 2;; esac; done
PG=${MEDICURIA_SYNTHETIC_PG:-}
# Not named: the running database container that leads (two with the failover set, one on the live server).
if [ -z "$PG" ]; then for x in pg-b pg-a postgres; do
  [ "$(docker exec -u postgres "medicuria-synthetic-$x-1" psql -h /var/run/postgresql -X -d postgres -qAt -c 'select pg_is_in_recovery()' 2>/dev/null </dev/null || true)" = f ] && { PG="medicuria-synthetic-$x-1"; break; }
done; fi
[ -n "$PG" ] || { echo "refused: no leading database container found (set MEDICURIA_SYNTHETIC_PG)" >&2; exit 2; }
OPS=${MEDICURIA_OPS_DB:-operations_synthetic_test}
IDN=${MEDICURIA_IDENTITY_DB:-identity_synthetic_test}
VOL=${MEDICURIA_SECRETS_VOLUME:-medicuria-synthetic_secrets}
SQLDIR=../../services/identity/db
q() { docker exec -i -u postgres "$PG" psql -h /var/run/postgresql -X -v ON_ERROR_STOP=1 -qAt "$@"; }
stop() { echo "refused: $*" >&2; exit 2; }

[ "$(q -d postgres -c 'select pg_is_in_recovery()')" = f ] || stop "$PG is not the database leader (set MEDICURIA_SYNTHETIC_PG)"
[ -n "$(q -d "$OPS" -c "select to_regclass('medicuria_operations.staff_job_holders')")" ] || stop "migration V1323 is not on $OPS yet: deploy operations-core first"
for f in staff_job_holders_feed_v1 operations_staff_job_holders_sync_v1; do [ -f "$SQLDIR/$f.sql" ] || stop "missing $SQLDIR/$f.sql"; done
SCOPE=$(q -d "$OPS" -c "select distinct cell_id||' '||facility_id from medicuria_operations.workforce_grants where active")
[ "$(printf '%s\n' "$SCOPE" | grep -c .)" = 1 ] || stop "expected one hospital in the workforce grants"
CELL=${SCOPE% *}; FAC=${SCOPE#* }
echo "hospital: facility $FAC"

# --- what is missing now
feed=$(q -d "$IDN" -c "select has_column_privilege('medicuria_identity_grant_feed_reader','medicuria_identity.staff_assignments','profile_code','SELECT')")
sync=$(q -d "$OPS" -c "select has_function_privilege('medicuria_operations_grant_sync','medicuria_operations.apply_staff_job_holders(uuid,uuid,jsonb)','EXECUTE')")
texts=$(q -d "$OPS" -c "select r||' '||l from unnest(array['M11_CRITICAL_RESULT','M11_CRITICAL_ESCALATED','M06_CRITICAL_OBSERVATION','M10_TASK_REMINDER','M10_TASK_NOT_DONE','HAND_OFF_UNDELIVERED','M11_ORDER_RETURNED','M11_SPECIMEN_REJECTED','M11_OUTSIDE_RESULT']) r, unnest(array['en','fr']) l
 where not exists(select 1 from medicuria_operations.notification_templates t where t.cell_id='$CELL' and t.facility_id='$FAC' and t.template_ref=r and t.locale=l and t.active)")
noted=$(q -d "$OPS" -c "select count(*) from medicuria_operations.notification_settings_audit where cell_id='$CELL' and facility_id='$FAC' and settings->>'setup'='urgent-alert-receivers'")
[ "$feed" = t ] && echo "ok      the sync may read who holds which job" || echo "CHANGE  let the sync read who holds which job ($IDN)"
[ "$sync" = t ] && echo "ok      the sync may write the list of holders" || echo "CHANGE  let the sync write the list of holders ($OPS)"
[ -z "$texts" ] && echo "ok      the urgent alert texts exist" || printf '%s\n' "$texts" | sed 's/^/CHANGE  add the text /'
[ "$noted" != 0 ] && echo "ok      the decision is recorded" || echo "CHANGE  record the owner's decision in the settings audit"

# --- the one-click accounts, only when asked: key of the account -> job
ROWS=""
if [ "$DEMO" = 1 ]; then
  # Only the key and the subject leave the container.
  PERSONAS=$(docker run --rm --user 0:0 --network none --entrypoint sh -v "$VOL:/s:ro" medicuria-synthetic/clinical-core -c 'cut -d"|" -f1,3 /s/issuer/personas.txt')
  while IFS='|' read -r key sub; do
    case "$key" in jobhospitaldirector|jobhospitaldirector2|hospitalreviewer2) job=JOB_HOSPITAL_DIRECTOR;; jobitadministrator|jobitadministrator2|hospitalreviewer) job=JOB_IT_ADMINISTRATOR;; *) continue;; esac
    [[ "$sub" =~ ^[0-9a-f-]{36}$ ]] || continue
    n=$(q -d "$OPS" -c "select count(*) from medicuria_operations.staff_job_holders where cell_id='$CELL' and facility_id='$FAC' and actor_id='$sub' and profile_code='$job' and source_ref='setup-account' and active")
    [ "$n" = 1 ] && echo "ok      $key counts as $job" || echo "CHANGE  $key counts as $job"
    ROWS="$ROWS${ROWS:+,}('$CELL'::uuid,'$FAC'::uuid,'$sub'::uuid,'$job','setup-account','2099-01-01'::timestamptz)"
  done <<< "$PERSONAS"
fi

if [ "$APPLY" = 1 ]; then
  # Each file is its own transaction and repeatable; each runs as the owner of its schema, as identity-init.sh does.
  IDOWNER=$(q -d "$IDN" -c "select tableowner from pg_tables where schemaname='medicuria_identity' and tablename='staff_assignments'")
  OPOWNER=$(q -d "$OPS" -c "select tableowner from pg_tables where schemaname='medicuria_operations' and tablename='staff_job_holders'")
  [ "$feed" = t ] || { echo "SET ROLE \"$IDOWNER\";"; cat "$SQLDIR/staff_job_holders_feed_v1.sql"; } | q -d "$IDN" -f -
  [ "$sync" = t ] || { echo "SET ROLE \"$OPOWNER\";"; cat "$SQLDIR/operations_staff_job_holders_sync_v1.sql"; } | q -d "$OPS" -f -
  q -d "$OPS" -f - <<SQL
BEGIN;
SELECT set_config('medicuria.cell','$CELL',true),set_config('medicuria.facility','$FAC',true) \g /dev/null
-- The author of these rows is the script itself: a fixed identifier that belongs to no person.
INSERT INTO medicuria_operations.notification_templates(cell_id,facility_id,template_ref,version,locale,body,active,created_by)
SELECT '$CELL','$FAC',x.r,COALESCE((SELECT max(version) FROM medicuria_operations.notification_templates t WHERE t.cell_id='$CELL' AND t.facility_id='$FAC' AND t.template_ref=x.r AND t.locale=x.l),0)+1,
 x.l,x.b,true,md5('medicuria-setup:urgent-alert-receivers')::uuid
FROM (VALUES
 ('M10_TASK_REMINDER','en','A nursing task is due soon ({{reference}}). Open your task list.'),
 ('M10_TASK_REMINDER','fr','Une tâche infirmière arrive à échéance ({{reference}}). Ouvrez votre liste de tâches.'),
 ('M10_TASK_NOT_DONE','en','A critical nursing task was not done in time ({{reference}}). Open the task list.'),
 ('M10_TASK_NOT_DONE','fr','Une tâche infirmière critique n’a pas été faite à temps ({{reference}}). Ouvrez la liste des tâches.'),
 ('M11_ORDER_RETURNED','en','The laboratory returned a request to you ({{reference}}). Open Orders.'),
 ('M11_ORDER_RETURNED','fr','Le laboratoire vous a renvoyé une demande ({{reference}}). Ouvrez les demandes.'),
 ('M11_SPECIMEN_REJECTED','en','The laboratory rejected a sample; a new one is needed ({{reference}}). Open Orders.'),
 ('M11_SPECIMEN_REJECTED','fr','Le laboratoire a rejeté un échantillon ; il en faut un nouveau ({{reference}}). Ouvrez les demandes.'),
 ('M11_OUTSIDE_RESULT','en','An outside laboratory result is attached to an order ({{reference}}). Open the order.'),
 ('M11_OUTSIDE_RESULT','fr','Un résultat de laboratoire extérieur est joint à une demande ({{reference}}). Ouvrez la demande.'),
 ('HAND_OFF_UNDELIVERED','en','A message between two services was not received or waits too long ({{reference}}). Open System health, Links between services.'),
 ('HAND_OFF_UNDELIVERED','fr','Un message entre deux services n’a pas été reçu ou attend trop longtemps ({{reference}}). Ouvrez la santé du système, Liaisons entre les services.'),
 ('M06_CRITICAL_OBSERVATION','en','An urgent clinical alert awaits your acknowledgement ({{reference}}). Open the alert list.'),
 ('M06_CRITICAL_OBSERVATION','fr','Une alerte clinique urgente attend votre accusé de réception ({{reference}}). Ouvrez la liste des alertes.'),
 ('M11_CRITICAL_RESULT','en','A critical laboratory result awaits your acknowledgement ({{reference}}). Open the critical results list.'),
 ('M11_CRITICAL_RESULT','fr','Un résultat de laboratoire critique attend votre accusé de réception ({{reference}}). Ouvrez la liste des résultats critiques.'),
 ('M11_CRITICAL_ESCALATED','en','A critical laboratory result was not acknowledged in time ({{reference}}). Open the critical results list.'),
 ('M11_CRITICAL_ESCALATED','fr','Un résultat de laboratoire critique est resté sans accusé de réception à temps ({{reference}}). Ouvrez la liste des résultats critiques.')) x(r,l,b)
WHERE NOT EXISTS(SELECT 1 FROM medicuria_operations.notification_templates t WHERE t.cell_id='$CELL' AND t.facility_id='$FAC' AND t.template_ref=x.r AND t.locale=x.l AND t.active);
$( [ -z "$ROWS" ] || echo "INSERT INTO medicuria_operations.staff_job_holders(cell_id,facility_id,actor_id,profile_code,source_ref,ends_at) VALUES $ROWS
 ON CONFLICT(cell_id,facility_id,actor_id,profile_code,source_ref) DO UPDATE SET active=true,synced_at=clock_timestamp() WHERE NOT staff_job_holders.active;" )
INSERT INTO medicuria_operations.notification_settings_audit(audit_id,cell_id,facility_id,event,revision,settings,content_digest,actor_id)
SELECT gen_random_uuid(),'$CELL','$FAC','M37_SETTINGS_CHANGED',1,k.v,encode(sha256(convert_to(k.v::text,'UTF8')),'hex'),md5('medicuria-setup:urgent-alert-receivers')::uuid
FROM (SELECT jsonb_build_object('setup','urgent-alert-receivers','demoAccounts',$([ "$DEMO" = 1 ] && echo true || echo false),'decision','Owner decision of 22 December 2026: the hospital director and the hospital administrator receive every urgent alert',
 'installedDefault',jsonb_build_array('JOB_HOSPITAL_DIRECTOR','JOB_IT_ADMINISTRATOR'),'appliedBy','deploy/synthetic/set-urgent-alert-receivers.sh') AS v) k
WHERE NOT EXISTS(SELECT 1 FROM medicuria_operations.notification_settings_audit a WHERE a.cell_id='$CELL' AND a.facility_id='$FAC' AND a.settings->>'setup'='urgent-alert-receivers' AND a.settings=k.v);
COMMIT;
SQL
  echo "applied. The sync fills the list of holders within 15 seconds; run this script again to see them."
else echo "dry run: nothing was changed. Add --apply to make the changes."; fi

# --- who receives the alerts: numbers only, no names
echo "receiving jobs and the people who hold them now (0 = nobody; give the job to a person on Staff accounts):"
q -d "$OPS" -F ': ' -c "select j.job,count(distinct h.actor_id) from unnest(coalesce((select urgent_alert_jobs from medicuria_operations.notification_settings where cell_id='$CELL' and facility_id='$FAC'),
 array['JOB_HOSPITAL_DIRECTOR','JOB_IT_ADMINISTRATOR'])) with ordinality j(job,n) left join (medicuria_operations.staff_job_holders h join medicuria_operations.workforce_grants g
 on g.cell_id=h.cell_id and g.facility_id=h.facility_id and g.actor_id=h.actor_id and g.active and g.valid_until>now() and g.permissions && array['m37:inbox','m37:acknowledge'])
 on h.cell_id='$CELL' and h.facility_id='$FAC' and h.profile_code=j.job and h.active and h.ends_at>now() group by j.job,j.n order by j.n"
echo "approved holders in the identity service:"
q -d "$IDN" -F ': ' -c "select profile_code,count(distinct actor_id) from medicuria_identity.staff_assignments where facility_id='$FAC' and status='ACTIVE' and starts_at<=now() and ends_at>now()
 and profile_code in('JOB_HOSPITAL_DIRECTOR','JOB_IT_ADMINISTRATOR') group by 1 order by 1"
