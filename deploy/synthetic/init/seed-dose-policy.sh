#!/bin/bash
# SYNTHETIC-DEMO only. NOT A CLINICAL POLICY. Loads a placeholder M09 dose administration policy so the "doses due" worklist can open in the demo.
# Every value below is a SYNTHETIC_DEMO placeholder: no time window, reason code, witness rule or privilege here was chosen or approved by a clinician,
# and none may be carried into a real hospital. A hospital's own policy is proposed and approved by its own medication safety leads on the same route.
#
# The policy goes through clinical-core's real two-person route, never SQL: the configuration maker proposes a DRAFT, a different person (the
# configuration checker) approves it. Idempotent: when the worklist already answers 200 an active policy exists and nothing is proposed.
# The demo still records no real doses: its composition serves orders only (DoseAdministrationPorts.ordersOnly).
set -eu
. /run/medicuria/ids.env
[ -n "${MEDCFGMAKER:-}" ] && [ -n "${MEDCFGCHECK:-}" ] && [ -n "${CLINICIAN:-}" ] || { echo "dose policy personas not in ids.env: skipped"; exit 0; }
mint() { java -cp /app/app.jar org.medicuria.testdeployment.SyntheticTestKit mint /run/medicuria/signing.pk8 "$KID" "$1" "$TENANT" "$FACILITY"; }
B=/api/v1/clinical

# call METHOD PATH TOKEN [JSON] -> STATUS and BODY
call() {
  local body="${4:-}" raw
  exec 3<>/dev/tcp/clinical-core/8480
  if [ -n "$body" ]; then
    printf '%s %s HTTP/1.1\r\nHost: clinical-core\r\nAuthorization: Bearer %s\r\nContent-Type: application/json\r\nContent-Length: %s\r\nConnection: close\r\n\r\n%s' "$1" "$2" "$3" "${#body}" "$body" >&3
  else
    printf 'GET %s HTTP/1.1\r\nHost: clinical-core\r\nAuthorization: Bearer %s\r\nAccept: application/json\r\nConnection: close\r\n\r\n' "$2" "$3" >&3
  fi
  raw=$(tr -d '\r' <&3); exec 3<&- 3>&-
  STATUS=$(printf '%s\n' "$raw" | head -n1 | cut -d' ' -f2); BODY=$(printf '%s\n' "$raw" | sed '1,/^$/d')
}
uuid() { cat /proc/sys/kernel/random/uuid; }

call GET "$B/medication-administration-worklist?page=0&size=1" "$(mint "$CLINICIAN")"
if [ "$STATUS" = 200 ]; then echo "SYNTHETIC-DEMO dose policy: an active policy already exists, nothing proposed"; exit 0; fi

PAYLOAD='{"requiredSafetyInputIds":["m07.allergy_status"],
"identityMethods":["SYNTHETIC_DEMO_SCAN","SYNTHETIC_DEMO_MANUAL"],"manualIdentityMethods":["SYNTHETIC_DEMO_MANUAL"],
"doseUnitSystems":["urn:synthetic-demo:units"],"routeSystems":["urn:synthetic-demo:routes"],"siteSystems":["urn:synthetic-demo:sites"],
"checkValidSeconds":600,"earlyToleranceSeconds":3600,"lateToleranceSeconds":3600,"lateEntryAfterSeconds":900,
"witnessRequiredFlags":["SYNTHETIC_DEMO_ALERT"],"correctionWitnessRequired":true,"requiredPrivilegeCodes":["SYNTHETIC_DEMO_ADMINISTER"],
"reasonCodes":{"OMITTED":["SYNTHETIC_DEMO_OMIT"],"REFUSED":["SYNTHETIC_DEMO_REFUSE"],"HELD":["SYNTHETIC_DEMO_HOLD"],"CORRECTION":["SYNTHETIC_DEMO_FIX"],"LATE":["SYNTHETIC_DEMO_LATE"]},
"escalationRequiredOutcomes":["OMITTED"],"downtimeProcedureRef":null}'
PAYLOAD=$(printf '%s' "$PAYLOAD" | tr -d '\n')

call POST "$B/medication-administration-policies" "$(mint "$MEDCFGMAKER")" "{\"commandId\":\"$(uuid)\",\"evidenceRef\":\"SYNTHETIC-DEMO-NOT-A-CLINICAL-POLICY-0001\",\"payload\":$PAYLOAD}"
[ "$STATUS" = 200 ] || [ "$STATUS" = 201 ] || { echo "SYNTHETIC-DEMO dose policy: proposal answered $STATUS $BODY"; exit 1; }
V=$(printf '%s' "$BODY" | grep -o '"policyVersion":[0-9]*' | cut -d: -f2)
[ -n "$V" ] || { echo "SYNTHETIC-DEMO dose policy: no version in $BODY"; exit 1; }
call POST "$B/medication-administration-policies/$V/approve" "$(mint "$MEDCFGCHECK")" "{\"commandId\":\"$(uuid)\"}"
[ "$STATUS" = 200 ] || { echo "SYNTHETIC-DEMO dose policy: approval of version $V answered $STATUS $BODY"; exit 1; }
echo "SYNTHETIC-DEMO dose policy version $V is ACTIVE (placeholder values, not a clinical policy)"
