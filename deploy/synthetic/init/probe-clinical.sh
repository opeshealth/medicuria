#!/bin/bash
# Proves clinical-core's pinned-issuer path end to end: no token is refused, a roster token signed with this stack's key is admitted.
# The JRE image ships no curl, so the request is written directly over bash's /dev/tcp.
set -eu
. /run/medicuria/ids.env
ENCOUNTER=$(cat /proc/sys/kernel/random/uuid)
PATH_URL="/api/v1/clinical/synthetic/patients/$PATIENT/encounters/$ENCOUNTER/provision"

# usage: code [bearer-token]; prints the HTTP status.
code() {
  local auth=""
  [ $# -gt 0 ] && auth="Authorization: Bearer $1"$'\r\n'
  exec 3<>/dev/tcp/clinical-core/8480
  printf 'POST %s HTTP/1.1\r\nHost: clinical-core\r\n%sConnection: close\r\n\r\n' "$PATH_URL" "$auth" >&3
  head -n1 <&3 | cut -d' ' -f2
  exec 3<&- 3>&-
}

anon=$(code)
TOKEN=$(java -cp /app/app.jar org.medicuria.testdeployment.SyntheticTestKit mint /run/medicuria/signing.pk8 "$KID" "$ACTOR" "$TENANT" "$FACILITY")
authed=$(code "$TOKEN")
echo "clinical-core anonymous=$anon authenticated=$authed"
# The synthetic patient is not registered, so an admitted call reaches the patient gate (404); 401 would mean the token was refused.
[ "$anon" = 401 ] && [ -n "$authed" ] && [ "$authed" != 401 ]
