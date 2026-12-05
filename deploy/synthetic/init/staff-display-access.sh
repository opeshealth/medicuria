#!/bin/sh
# Lets every SYNTHETIC staff account read the hospital's display profile (name, print identity, language, date and time display):
#   staff-display-access.sh <secrets root>
# It adds the operations audience with NO permission to each staff line of the issuer's personas file that does not hold that audience yet.
# With it the issuer gives the account an operations token that carries the account's cell and facility and an empty permission list.
# operations-core serves that token on one route only, GET /api/v1/operations/M29/facility-profile/display (FacilityMembership); every other
# operations route refuses a token without a module permission (ModuleGrants: grant_denied). No permission and no workforce grant is written here.
# Accounts that already hold the operations audience are left exactly as they are. Portal (patient) accounts are not staff and are skipped.
# Safe to run again, also on the secrets of a running stack: account ids are never changed. The issuer reads the file when it starts, so restart
# it afterwards. SYNTHETIC stack only; a real identity provider grants the same audience to staff through its own configuration.
set -eu
OUT=$1
PERSONAS="$OUT/issuer/personas.txt"
[ -s "$PERSONAS" ] || { echo "staff display access: $PERSONAS is missing or empty" >&2; exit 1; }
TMP="$PERSONAS.display.tmp"
if ! awk -F'|' -v OFS='|' -v ops=medicuria-synthetic-operations -v portal=medicuria-synthetic-portal '
  /^#/ || NF==0 { print; next }
  NF!=7 { bad=1; exit }
  { n=split($7,e,";"); has=0; patient=0
    for(i=1;i<=n;i++){ split(e[i],kv,"="); if(kv[1]==ops)has=1; if(kv[1]==portal)patient=1 }
    if(!has && !patient) $7=$7 ";" ops "="
    print }
  END { if(bad) exit 1 }
' "$PERSONAS" > "$TMP"; then
  rm -f "$TMP"; echo "staff display access: a persona line does not have 7 fields; nothing was changed" >&2; exit 1
fi
[ "$(wc -l < "$TMP")" = "$(wc -l < "$PERSONAS")" ] || { rm -f "$TMP"; echo "staff display access: line count changed; nothing was changed" >&2; exit 1; }
# Account ids, names and scope (fields 1 to 6) must be exactly as before.
[ "$(cut -d'|' -f1-6 "$TMP")" = "$(cut -d'|' -f1-6 "$PERSONAS")" ] || { rm -f "$TMP"; echo "staff display access: an account id would change; nothing was changed" >&2; exit 1; }
added=$(( $(grep -c 'medicuria-synthetic-operations=' "$TMP" || true) - $(grep -c 'medicuria-synthetic-operations=' "$PERSONAS" || true) ))
# cat keeps the owner and mode of the file the issuer reads.
cat "$TMP" > "$PERSONAS"; rm -f "$TMP"
echo "staff display access: $added account(s) given the display entitlement"
