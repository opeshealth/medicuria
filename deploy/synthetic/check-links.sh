#!/usr/bin/env bash
# Lists the links between services that are missing on the running stack, in plain words. Reads only: it changes nothing and prints no secret.
#   bash check-links.sh        exit 0 = every link is there, 3 = at least one is missing
#   bash check-links.sh must   asks only the links that stop a release when they do not answer: medicines received by departments (operations to
#                              pharmacy) and who holds a job (pharmacy to the identity database, HR to staff sign-in). Same exit codes.
# It also names the lists of message receivers (role routes) on which nobody works here. That is a line to act on, not a missing link: such a message
# goes to the holders of the role's jobs until an administrator corrects the list.
# Each service says at its start which connection it has no settings for; this script reads those lines, and asks the pharmacy relay for its state.
set -uo pipefail
cd "$(dirname "$0")" || exit 2
export MSYS_NO_PATHCONV=1
PROJECT=${MEDICURIA_SYNTHETIC_PROJECT:-medicuria-synthetic}
missing=0
# For every database session of this script: the server itself refuses any change in it.
READONLY='-c default_transaction_read_only=on'
container() { docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$1" --filter "label=com.docker.compose.oneoff=False" | head -n1; }
lacks() { echo "MISSING  $1"; echo "         $2"; missing=$((missing + 1)); }

# Three links are asked a real question, each with the settings the asking service itself has. Nothing is written and no secret is printed.
answers() {
  local web net only="" said id pg="" x ask_jobs
  web=$(container web)
  net=$(docker network ls -q --filter "label=com.docker.compose.project=$PROJECT" --filter label=com.docker.compose.network=backend | head -n1)
  [ -z "$(container operations-core)" ] || [ -z "$(container pharmacy-core)" ] || only="pharmacy-core"
  [ -z "$(container hr-payroll-core)" ] || only="${only:+$only }staff-signin"
  if [ -z "$web" ] || [ -z "$net" ]; then lacks "The links between the services could not be asked" "start the web service, then run this script again"
  elif [ -n "$only" ]; then
    said=$(docker run --rm -i --network "$net" --user 0:0 --read-only --cap-drop ALL --cap-add DAC_OVERRIDE -v "${PROJECT}_secrets:/s:ro" -e NODE_EXTRA_CA_CERTS=/s/m37-roster-token/ca.pem \
      -e TOKEN_CHECK_LINKS=1 -e TOKEN_CHECK_ONLY="$only" --entrypoint node "$(docker inspect -f '{{.Image}}' "$web")" --input-type=module - < ../release/token-check.mjs 2>&1) || {
      echo "$said"
      case "$said" in *"REFUSED by pharmacy-core"*) lacks "A medicine a department receives does not lower the stock of the pharmacy: the pharmacy does not answer" "run init/refresh-personas.sh in the secrets-init container, then recreate oidc-issuer, pharmacy-core and operations-core, in this order" ;; esac
      case "$said" in *"REFUSED by staff-signin"*) lacks "HR cannot ask who holds a job: nobody is told that an overtime has no one to pay it" "run init/hr-signin-link.sh in the staff-signin-init container, then recreate staff-signin and hr-payroll-core, in this order" ;; esac
      case "$said" in *"REFUSED by"*) ;; *) lacks "The links between the services could not be asked" "see the lines above" ;; esac
    }
  fi
  # pharmacy-core asks the identity database itself, so the same question is put with its own login, from a database container and over the network.
  id=$(container pharmacy-core); [ -n "$id" ] || return 0
  for x in pg-a pg-b postgres; do [ -n "$pg" ] || pg=$(container "$x"); done
  ask_jobs="BEGIN READ ONLY; SET LOCAL ROLE medicuria_identity_grant_feed_reader; SELECT set_config('medicuria.cell',:'cell',true),set_config('medicuria.facility',:'cell',true);
SELECT medicuria_identity.any_pharmacy_job_held(:'cell'::uuid,:'cell'::uuid,ARRAY['JOB_PHARMACIST']); ROLLBACK;"
  { docker exec "$id" sh -c '. /run/medicuria/service.env; p=MEDICURIA_M13_STAFF_IDENTITY_; for v in DB_URL DB_USER DB_PASSWORD CELL_ID; do eval "x=\${$p$v:-}"; printf "%s\n" "$x"; done' </dev/null 2>/dev/null; echo "$ask_jobs"; } |
    docker exec -i -e PGOPTIONS="$READONLY" "$pg" sh -c 'IFS= read -r url; IFS= read -r user; IFS= read -r PGPASSWORD; IFS= read -r cell; [ -n "$url" ] && [ -n "$cell" ] || exit 1
      export PGPASSWORD PGCONNECT_TIMEOUT=10; at=${url#*//}; db=${at#*/}; db=${db%%\?*}; at=${at%%/*}; port=${at##*:}; [ "$port" != "$at" ] || port=5432
      exec psql -X -w -v ON_ERROR_STOP=1 -v cell="$cell" -qAt -h "${at%%:*}" -p "$port" -U "$user" -d "$db" -f -' >/dev/null 2>&1 ||
    lacks "The pharmacy cannot ask who holds a job: a pick of jobs that nobody holds is not refused" "run identity-init again, then recreate pharmacy-core"
}

# service | text the service writes at its start when the connection is absent | what does not work | what to do
RULES='clinical-core|MEDICURIA_M06_ALERTS_\* is|Critical vital signs, critical imaging findings, triage escalations and nurses’ reports: no message reaches the doctor|set MEDICURIA_M06_ALERTS_* (compose.e2e.yaml and the secrets volume)
clinical-core|MEDICURIA_M11_ALERTS_\* is|Critical laboratory results: no message reaches the doctor|set MEDICURIA_M11_ALERTS_* (compose.e2e.yaml and the secrets volume)
clinical-core|MEDICURIA_M10_REMINDER|Nursing tasks: no reminder before the time|set MEDICURIA_M10_REMINDER_SWEEP_* (compose.yaml) and the alert connection above
clinical-core|MEDICURIA_OUTBOX_DB_URL is not configured|No message leaves the clinical service at all|set MEDICURIA_OUTBOX_DB_* (compose.yaml and the secrets volume)
clinical-core|MEDICURIA_TEST_CELL_ID or MEDICURIA_TEST_TENANT_ID is not configured|Critical vital signs: no message reaches the doctor|the secrets volume was made by an older installation: see init/secrets.sh
clinical-core|MEDICURIA_M01_SCHEDULING_\* is|A corrected identity or a recorded death does not reach scheduling: check-in proofs and appointments stay open|run init/refresh-personas.sh in the secrets-init container, then recreate oidc-issuer and clinical-core
clinical-core|MEDICURIA_M01_PORTAL_\* is|A recorded death does not close the patient’s portal account or the family’s access|run init/refresh-personas.sh in the secrets-init container, then recreate oidc-issuer, portal-core and clinical-core, in this order
clinical-core|MEDICURIA_M01_OPERATIONS_\* is|Theatre, the blood bank and transport do not hear of deaths and merged records|run init/refresh-personas.sh in the secrets-init container, then recreate oidc-issuer, portal-core and clinical-core, in this order
clinical-core|MEDICURIA_M09_STOCK_\* is|A dose given on a ward does not lower the stock of its department|run init/refresh-personas.sh in the secrets-init container, then recreate oidc-issuer and clinical-core
clinical-core|MEDICURIA_M01_PROGRAMMES_\* is|A merged or restored patient record is not told to the programmes service|run init/refresh-personas.sh in the secrets-init container, then recreate oidc-issuer and clinical-core
operations-core|MEDICURIA_M22_PHARMACY_\* is|A medicine a department receives does not lower the stock of the pharmacy|run init/refresh-personas.sh in the secrets-init container, then recreate oidc-issuer, pharmacy-core and operations-core, in this order
pharmacy-core|MEDICURIA_M13_STAFF_IDENTITY_\* is|A pick of jobs that nobody holds is not refused, and nobody is warned when its last holder leaves|run identity-init again, then recreate pharmacy-core
portal-core|MEDICURIA_PORTAL_EVENT_RELAY_\* is|What a patient chose on the portal reaches neither the chart nor the SMS sender|run init/refresh-personas.sh in the secrets-init container and init/portal-dispatcher.sh in the db-init container, then recreate oidc-issuer, clinical-core, operations-core and portal-core
portal-core|portal.relay unavailable|What a patient chose on the portal waits: the relay cannot read the portal database|run init/portal-dispatcher.sh in the db-init container
clinical-core|MEDICURIA_M11_PROGRAMMES_\* is|Verified laboratory results do not reach the health programmes (malaria)|set MEDICURIA_M11_PROGRAMMES_* when the hospital reports through the programmes service
clinical-core|MEDICURIA_M03_QUEUE_CALLS_\* is|A called patient gets no SMS; the waiting-room screen and the portal show the call|set MEDICURIA_M03_QUEUE_CALLS_* and MEDICURIA_M03_QUEUE_CALL_CHANNELS when the hospital has an SMS sender
operations-core|m19 automatic charge capture is not configured|Services given are not charged automatically|run enable-charge-capture.sh'
MUST=${1:-}
[ "$MUST" != must ] || RULES=$(grep -E '^(operations-core\|MEDICURIA_M22_PHARMACY_|pharmacy-core\|MEDICURIA_M13_STAFF_IDENTITY_)' <<< "$RULES")
while IFS='|' read -r service text effect repair; do
  id=$(container "$service")
  # A hospital without the pharmacy has no such link; every other service that does not run is named by the whole list.
  [ "$MUST" != must ] || { [ -n "$id" ] && [ -n "$(container pharmacy-core)" ]; } || continue
  if [ -z "$id" ]; then lacks "$service is not running" "start it, then run this script again"; continue; fi
  # Only the lines of the present start: an older one may have been before the repair.
  since=$(docker inspect -f '{{.State.StartedAt}}' "$id")
  if docker logs --since "$since" "$id" 2>&1 | grep -c -- "$text" >/dev/null; then lacks "$effect" "$repair"; fi
done <<< "$RULES"
answers
if [ "$MUST" = must ]; then
  [ "$missing" != 0 ] || { echo "the links that may stop a release answer"; exit 0; }
  echo "$missing link(s) do not answer"; exit 3
fi

id=$(container m13-feed-relay)
if [ -z "$id" ]; then lacks "Prescriptions do not reach the pharmacy" "start m13-feed-relay"
elif ! docker exec "$id" sh -c '. /run/medicuria/service.env && java -Xmx128m -jar /app/app.jar feed-relay status' >/dev/null 2>&1; then
  lacks "Prescriptions wait too long on the way to the pharmacy" "look at the log of m13-feed-relay, and at Links between services on the System health page"
fi
# The insurance service writes no line at its start about this link, so its setting is looked at. Only whether it is there; no value is read out.
id=$(container insurance-core)
[ -z "$id" ] || docker exec "$id" sh -c '[ -n "${MEDICURIA_INSURANCE_PROGRAMMES_BASE_URL:-}" ]' >/dev/null 2>&1 || \
  lacks "Claims are not sent to the programmes service" "set MEDICURIA_INSURANCE_PROGRAMMES_* when the hospital sends claims through it"
# The token for the insurance module is written by clinical-peer-tokens; only whether it is there.
id=$(container programmes-core)
[ -z "$id" ] || docker exec "$id" sh -c '[ -n "${MEDICURIA_PROGRAMMES_OWNER_M20_ORIGIN:-}" ] && ls /run/medicuria-peers/programmes-owners/*.M20.jwt' >/dev/null 2>&1 || \
  lacks "Insurers’ remittances cannot be matched: the claims are not confirmed" "run init/refresh-personas.sh in the secrets-init container, then recreate oidc-issuer, clinical-peer-tokens and programmes-core"
[ -n "$(container m33-grant-sync)" ] || lacks "Rights given on Staff accounts do not reach the services" "start m33-grant-sync (compose.identity.yaml)"

# Lists of receivers on which nobody works here now: the same rule as NotificationDeliveryService.listRoleRoutes. Two databases;
# the server itself refuses any change in these sessions.
PG=${MEDICURIA_SYNTHETIC_PG:-}
if [ -z "$PG" ]; then for x in pg-b pg-a postgres; do
  id=$(container "$x"); [ -n "$id" ] || continue
  [ "$(docker exec -e PGOPTIONS="$READONLY" -u postgres "$id" psql -h /var/run/postgresql -X -d postgres -qAt -c 'select pg_is_in_recovery()' 2>/dev/null </dev/null)" = f ] && { PG=$id; break; }
done; fi
ask() { docker exec -i -e PGOPTIONS="$READONLY" -u postgres "$PG" psql -h /var/run/postgresql -X -v ON_ERROR_STOP=1 -qAt -d "$1" -c "$2" 2>/dev/null </dev/null | tr -d '\r'; }
OPS=${MEDICURIA_OPS_DB:-operations_synthetic_test}; SCHED=${MEDICURIA_SCHEDULING_DB:-scheduling_synthetic_test}
if [ -z "$PG" ] || ! routes=$(ask "$OPS" "select role_key||'|'||cell_id||'|'||facility_id||'|'||array_to_string(resource_ids,',')||'|'||escalation_ref from medicuria_operations.notification_role_routes where status='ACTIVE' order by role_key"); then
  echo "NOTE     the lists of message receivers were not checked: the database did not answer"
else while IFS='|' read -r role cell fac resources asked; do
  [ -n "$role" ] || continue
  if ! people=$(ask "$SCHED" "select coalesce(string_agg(distinct staff_ref::text,','),'') from medicuria_schedule.roster_shifts where cell_id='$cell' and facility_id='$fac' and resource_id=any(string_to_array('$resources',',')::uuid[]) and revoked_at is null and starts_at<now()+interval '7 days' and ends_at>now()"); then
    echo "NOTE     the receivers of $role were not checked: the rota did not answer"; continue; fi
  case "$people|$asked" in "|staff:"*) people=${asked#staff:};; "|"*) continue;; esac
  if ! here=$(ask "$OPS" "select count(*) from medicuria_operations.staff_job_holders h join medicuria_operations.workforce_grants g on g.cell_id=h.cell_id and g.facility_id=h.facility_id and g.actor_id=h.actor_id where h.cell_id='$cell' and h.facility_id='$fac' and h.actor_id=any(string_to_array('$people',',')::uuid[]) and h.active and h.ends_at>now() and g.active and g.valid_until>now()"); then
    echo "NOTE     the receivers of $role were not checked: the list of staff did not answer"; continue; fi
  [ "$here" != 0 ] || { echo "CORRECT  The list of receivers $role names nobody who works here"; echo "         its messages go to everybody who holds the job; correct the list on the notification settings page"; }
done <<< "$routes"; fi

if [ "$missing" = 0 ]; then echo "every link between the services is there"; exit 0; fi
echo "$missing link(s) missing"; exit 3
