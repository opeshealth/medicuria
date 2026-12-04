#!/bin/bash
# SYNTHETIC-DEMO only. Provisions the demo reference encounters (PR #432 baseline, selected by init/demo_dataset.py) through clinical-core's real
# provisioning API, as the synthetic registrar persona, for the one synthetic patient the synthetic roster scopes to staff.
# Encounters are AES-GCM aggregates with an audit chain, so they are never written with SQL. Idempotent: an already provisioned encounter answers 409.
#
# Then it admits the demo baseline's admitted inpatients (/demo/admissions.txt) through the same production commands the M04 screens use, each step as the
# persona who holds that capability: check-in, activation, admission request and bed proposal by the clinician; admission approval by the admission approver
# (a different person, as the server requires); ward ADMIT privilege by the ward manager; consent evidence and the bed assignment by the ward clerk.
# Nothing is written with SQL and no clinical value is invented: these are stage transitions and a bed, labelled SYNTHETIC-DEMO.
set -eu
. /run/medicuria/ids.env
LIST=/demo/encounters.txt
[ -f "$LIST" ] || { echo "demo encounters not mounted: skipped"; exit 0; }
mint() { java -cp /app/app.jar org.medicuria.testdeployment.SyntheticTestKit mint /run/medicuria/signing.pk8 "$KID" "$1" "$TENANT" "$FACILITY"; }
TOKEN=$(mint "$ACTOR")
B=/api/v1/clinical

# call METHOD PATH TOKEN [JSON] -> STATUS and BODY
call() {
  local body="${4:-}" raw
  exec 3<>/dev/tcp/clinical-core/8480
  if [ -n "$body" ]; then
    printf '%s %s HTTP/1.1\r\nHost: clinical-core\r\nAuthorization: Bearer %s\r\nContent-Type: application/json\r\nContent-Length: %s\r\nConnection: close\r\n\r\n%s' "$1" "$2" "$3" "${#body}" "$body" >&3
  elif [ "$1" = POST ]; then
    printf 'POST %s HTTP/1.1\r\nHost: clinical-core\r\nAuthorization: Bearer %s\r\nContent-Length: 0\r\nConnection: close\r\n\r\n' "$2" "$3" >&3
  else
    printf 'GET %s HTTP/1.1\r\nHost: clinical-core\r\nAuthorization: Bearer %s\r\nAccept: application/json\r\nConnection: close\r\n\r\n' "$2" "$3" >&3
  fi
  raw=$(tr -d '\r' <&3); exec 3<&- 3>&-
  STATUS=$(printf '%s\n' "$raw" | head -n1 | cut -d' ' -f2); BODY=$(printf '%s\n' "$raw" | sed '1,/^$/d')
}
uuid() { cat /proc/sys/kernel/random/uuid; }
field() { printf '%s' "$BODY" | grep -o "\"$1\":[^,}]*" | head -n1 | cut -d: -f2- | tr -d '"'; }

ok=0; bad=0
provision() { # PATIENT ENCOUNTER LABEL
  call POST "$B/synthetic/patients/$1/encounters/$2/provision" "$TOKEN"
  case "$STATUS" in 200|201|409) ok=$((ok+1)) ;; *) bad=$((bad+1)); echo "encounter $3 answered $STATUS" ;; esac
}
while read -r enc demo; do
  [ -n "$enc" ] || continue
  provision "$PATIENT" "$enc" "$demo"
done < "$LIST"
echo "seeded SYNTHETIC-DEMO encounters: ok=$ok failed=$bad"

ADM=/demo/admissions.txt
if [ -f "$ADM" ] && [ -n "${DEMO_PATIENTS:-}" ]; then
  TC=$(mint "$CLINICIAN"); TA=$(mint "$ADMITAPPROVER"); TW=$(mint "$WARD"); TM=$(mint "$WARDMGR")
  # One encounter command. A refusal stops this patient's admission and is counted; nothing is retried blindly.
  cmd() { # TOKEN OPERATION INPUTS
    call POST "$P/commands" "$1" "{\"commandId\":\"$(uuid)\",\"expectedRevision\":$REV,\"operation\":\"$2\",\"inputs\":$3}"
    [ "$STATUS" = 200 ] || { echo "$2 for demo inpatient $i answered $STATUS"; return 1; }
    REV=$(field revision)
  }
  admit() { # PATIENT ENCOUNTER BED WARD
    P="$B/patients/$1/encounters/$2"
    call GET "$P/summary" "$TC"; [ "$STATUS" = 200 ] || { echo "summary for demo inpatient $i answered $STATUS"; return 1; }
    REV=$(field revision)
    if [ "$(field stage)" = PLANNED ]; then
      cmd "$TC" encounter.checkin '{}' || return 1
      cmd "$TC" encounter.activate '{}' || return 1
      cmd "$TC" encounter.request_admission '{"reason":"SYNTHETIC-DEMO admission from the demo baseline"}' || return 1
      cmd "$TA" encounter.approve_admission '{}' || return 1
      cmd "$TC" encounter.propose_bed "{\"bedId\":\"$3\"}" || return 1
    fi
    call GET "$B/encounters/$2/bed" "$TW"
    case "$(field assignmentId)" in ''|null) ;; *) [ "$STATUS" = 200 ] && return 0 ;; esac   # already placed (rerun)
    call POST "$B/adt/encounters/$2/consent" "$TW" "{\"commandId\":\"$(uuid)\",\"patientId\":\"$1\",\"decision\":\"GRANTED\",\"basis\":\"PATIENT\",\"evidenceRef\":\"SYNTHETIC-DEMO CONSENT FORM\"}"
    case "$STATUS" in 200|201) ;; *) echo "consent for demo inpatient $i answered $STATUS"; return 1 ;; esac
    case " $GRANTED " in *" $4 "*) ;; *)
      call POST "$B/adt/wards/$4/staff-grants" "$TM" "{\"staffId\":\"$WARD\",\"privilege\":\"ADMIT\"}"
      case "$STATUS" in 200|201|409) GRANTED="$GRANTED $4" ;; *) echo "ward privilege for demo inpatient $i answered $STATUS"; return 1 ;; esac ;;
    esac
    call POST "$B/beds/$3/assignments" "$TW" "{\"commandId\":\"$(uuid)\",\"encounterId\":\"$2\",\"patientId\":\"$1\"}"
    case "$STATUS" in 200|201) ;; *) echo "bed assignment for demo inpatient $i answered $STATUS: $BODY"; return 1 ;; esac
  }
  i=0; admitted=0; GRANTED=""
  while IFS="$(printf '\t')" read -r enc bed ward _rest; do
    [ -n "$enc" ] || continue
    pid=$(printf '%s' "$DEMO_PATIENTS" | cut -d, -f"$((i+1))"); [ -n "$pid" ] || break
    i=$((i+1))
    provision "$pid" "$enc" "inpatient $i"
    if admit "$pid" "$enc" "$bed" "$ward"; then admitted=$((admitted+1)); else bad=$((bad+1)); fi
  done < "$ADM"
  echo "admitted SYNTHETIC-DEMO inpatients: $admitted of $i"
fi
[ "$bad" = 0 ]
