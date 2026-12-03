#!/bin/bash
# SYNTHETIC-DEMO only. Provisions the demo reference encounters (PR #432 baseline, selected by init/demo_dataset.py) through clinical-core's real
# provisioning API, as the synthetic registrar persona, for the one synthetic patient the synthetic roster scopes to staff.
# Encounters are AES-GCM aggregates with an audit chain, so they are never written with SQL. Idempotent: an already provisioned encounter answers 409.
set -eu
. /run/medicuria/ids.env
LIST=/demo/encounters.txt
[ -f "$LIST" ] || { echo "demo encounters not mounted: skipped"; exit 0; }
TOKEN=$(java -cp /app/app.jar org.medicuria.testdeployment.SyntheticTestKit mint /run/medicuria/signing.pk8 "$KID" "$ACTOR" "$TENANT" "$FACILITY")

post() {
  exec 3<>/dev/tcp/clinical-core/8480
  printf 'POST %s HTTP/1.1\r\nHost: clinical-core\r\nAuthorization: Bearer %s\r\nContent-Length: 0\r\nConnection: close\r\n\r\n' "$1" "$TOKEN" >&3
  head -n1 <&3 | cut -d' ' -f2
  exec 3<&- 3>&-
}

ok=0; bad=0
while read -r enc demo; do
  [ -n "$enc" ] || continue
  st=$(post "/api/v1/clinical/synthetic/patients/$PATIENT/encounters/$enc/provision")
  case "$st" in 200|201|409) ok=$((ok+1)) ;; *) bad=$((bad+1)); echo "encounter $demo answered $st" ;; esac
done < "$LIST"
echo "seeded SYNTHETIC-DEMO encounters: ok=$ok failed=$bad"
[ "$bad" = 0 ]
