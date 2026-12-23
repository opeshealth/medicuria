#!/usr/bin/env bash
# Lists the links between services that are missing on the running stack, in plain words. Reads only: it changes nothing and prints no secret.
#   bash check-links.sh        exit 0 = every link is there, 3 = at least one is missing
# Each service says at its start which connection it has no settings for; this script reads those lines, and asks the pharmacy relay for its state.
set -uo pipefail
cd "$(dirname "$0")" || exit 2
export MSYS_NO_PATHCONV=1
PROJECT=${MEDICURIA_SYNTHETIC_PROJECT:-medicuria-synthetic}
missing=0
container() { docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$1" --filter "label=com.docker.compose.oneoff=False" | head -n1; }
lacks() { echo "MISSING  $1"; echo "         $2"; missing=$((missing + 1)); }

# service | text the service writes at its start when the connection is absent | what does not work | what to do
RULES='clinical-core|MEDICURIA_M06_ALERTS_\* is|Critical vital signs, critical imaging findings, triage escalations and nurses’ reports: no message reaches the doctor|set MEDICURIA_M06_ALERTS_* (compose.e2e.yaml and the secrets volume)
clinical-core|MEDICURIA_M11_ALERTS_\* is|Critical laboratory results: no message reaches the doctor|set MEDICURIA_M11_ALERTS_* (compose.e2e.yaml and the secrets volume)
clinical-core|MEDICURIA_M10_REMINDER|Nursing tasks: no reminder before the time|set MEDICURIA_M10_REMINDER_SWEEP_* (compose.yaml) and the alert connection above
clinical-core|MEDICURIA_OUTBOX_DB_URL is not configured|No message leaves the clinical service at all|set MEDICURIA_OUTBOX_DB_* (compose.yaml and the secrets volume)
clinical-core|MEDICURIA_TEST_CELL_ID or MEDICURIA_TEST_TENANT_ID is not configured|Critical vital signs: no message reaches the doctor|the secrets volume was made by an older installation: see init/secrets.sh
clinical-core|MEDICURIA_M01_SCHEDULING_\* is|A corrected identity or a recorded death does not reach scheduling: check-in proofs and appointments stay open|run init/refresh-personas.sh in the secrets-init container, then recreate oidc-issuer and clinical-core
clinical-core|MEDICURIA_M01_PROGRAMMES_\* is|A merged or restored patient record is not told to the programmes service|run init/refresh-personas.sh in the secrets-init container, then recreate oidc-issuer and clinical-core
portal-core|MEDICURIA_PORTAL_EVENT_RELAY_\* is|What a patient chose on the portal reaches neither the chart nor the SMS sender|run init/refresh-personas.sh in the secrets-init container and init/portal-dispatcher.sh in the db-init container, then recreate oidc-issuer, clinical-core, operations-core and portal-core
portal-core|portal.relay unavailable|What a patient chose on the portal waits: the relay cannot read the portal database|run init/portal-dispatcher.sh in the db-init container
operations-core|m19 automatic charge capture is not configured|Services given are not charged automatically|run enable-charge-capture.sh'
while IFS='|' read -r service text effect repair; do
  id=$(container "$service")
  if [ -z "$id" ]; then lacks "$service is not running" "start it, then run this script again"; continue; fi
  # Only the lines of the present start: an older one may have been before the repair.
  since=$(docker inspect -f '{{.State.StartedAt}}' "$id")
  if docker logs --since "$since" "$id" 2>&1 | grep -c -- "$text" >/dev/null; then lacks "$effect" "$repair"; fi
done <<< "$RULES"

id=$(container m13-feed-relay)
if [ -z "$id" ]; then lacks "Prescriptions do not reach the pharmacy" "start m13-feed-relay"
elif ! docker exec "$id" sh -c '. /run/medicuria/service.env && java -Xmx128m -jar /app/app.jar feed-relay status' >/dev/null 2>&1; then
  lacks "Prescriptions wait too long on the way to the pharmacy" "look at the log of m13-feed-relay, and at Links between services on the System health page"
fi
[ -n "$(container m33-grant-sync)" ] || lacks "Rights given on Staff accounts do not reach the services" "start m33-grant-sync (compose.identity.yaml)"

if [ "$missing" = 0 ]; then echo "every link between the services is there"; exit 0; fi
echo "$missing link(s) missing"; exit 3
