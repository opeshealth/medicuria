#!/bin/sh
# Lets the SYNTHETIC staff phone app reach the services through the web mobile gateway (apps/web/lib/mobile-gateway.mjs):
#   mobile-gateway.sh <secrets root> <issuer url>
# 1. The staff app's public client may also exchange for the gateway audience (medicuria-synthetic-mobile-gateway).
# 2. Each staff account gets mobile:gateway on that audience. It grants nothing by itself: the gateway only exchanges it for a service token, and the
#    issuer gives that token the account's own grants for that service, which the service checks as for the web platform. Patients are skipped.
# 3. The gateway's confidential exchange client may turn a gateway token into a token of the listed service audiences only (never offline). Portal: the family-access requests; an account
#    without a portal grant gets no portal token from the issuer, and patients never get a gateway token (step 2).
# 4. The web app gets the gateway client and audience in web/service.env.
# Safe to run again; never changes an existing secret or account id. Restart oidc-issuer and web afterwards.
set -eu
OUT=$1; ISSUER=$2
GW=medicuria-synthetic-mobile-gateway
TARGETS=medicuria-synthetic-clinical,medicuria-synthetic-operations,medicuria-synthetic-pharmacy,medicuria-synthetic-insurance,medicuria-synthetic-hr,medicuria-synthetic-content,medicuria-synthetic-analytics,medicuria-synthetic-audit,medicuria-synthetic-privacy,medicuria-synthetic-reliability,medicuria-synthetic-scheduling,medicuria-synthetic-nutrition,medicuria-synthetic-programmes,medicuria-synthetic-referrals,medicuria-synthetic-specialty,medicuria-synthetic-portal
# The workforce app (apps/workforce-mobile, com.medicuria.app) has its own public client: offline sync, HR self-service and the gateway only.
if [ -f "$OUT/issuer/mobile_clients" ] && ! grep -q '^medicuria-synthetic-workforce-mobile|' "$OUT/issuer/mobile_clients"; then
  printf 'medicuria-synthetic-workforce-mobile|com.medicuria.app://oauth/callback|medicuria-synthetic-offline,medicuria-synthetic-hr,%s
' "$GW" >> "$OUT/issuer/mobile_clients"
fi
[ -f "$OUT/issuer/mobile_clients" ] && sed -i "/^medicuria-synthetic-staff-mobile|/{/$GW/!s/\$/,$GW/}" "$OUT/issuer/mobile_clients"
PERSONAS="$OUT/issuer/personas.txt"
TMP="$PERSONAS.gw.tmp"
awk -F'|' -v OFS='|' -v gw="$GW" -v portal=medicuria-synthetic-portal '
  /^#/ || NF==0 { print; next }
  NF!=7 { bad=1; exit }
  { patient=(index($7, portal "=")>0 && index($7,"m18:")==0)
    if(!patient && index(";" $7, ";" gw "=")==0) $7=$7 ";" gw "=mobile:gateway"
    print }
  END { if(bad) exit 1 }' "$PERSONAS" > "$TMP" || { rm -f "$TMP"; echo "mobile gateway: a persona line does not have 7 fields; nothing was changed" >&2; exit 1; }
[ "$(cut -d'|' -f1-6 "$TMP")" = "$(cut -d'|' -f1-6 "$PERSONAS")" ] || { rm -f "$TMP"; echo "mobile gateway: an account would change; nothing was changed" >&2; exit 1; }
cat "$TMP" > "$PERSONAS"; rm -f "$TMP"
touch "$OUT/issuer/exchange_clients"
if ! grep -q "^$GW|" "$OUT/issuer/exchange_clients"; then
  SECRET=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
  printf '%s|%s|%s|%s\n' "$GW" "$SECRET" "$GW" "$TARGETS" >> "$OUT/issuer/exchange_clients"
  printf "export MEDICURIA_MOBILE_GATEWAY_AUDIENCE='%s' MEDICURIA_MOBILE_GATEWAY_CLIENT_ID='%s' MEDICURIA_MOBILE_GATEWAY_CLIENT_SECRET='%s'\n" "$GW" "$GW" "$SECRET" >> "$OUT/web/service.env"
fi
# A line written by an earlier release lacks the portal: it is added at the end, and the secret stays.
sed -i "/^$GW|/{/medicuria-synthetic-portal/!s/\$/,medicuria-synthetic-portal/}" "$OUT/issuer/exchange_clients"
echo "mobile gateway: staff phone app can reach the services through $ISSUER's exchange for $GW"
