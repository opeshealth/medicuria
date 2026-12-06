#!/usr/bin/env bash
# SYNTHETIC stack only. Gives an EXISTING stack the production release design for pharmacy dispensing WITHOUT touching its data (a fresh stack gets the same
# through init/secrets.sh). M13 asks M08 whether a dispense release is authorized, as the signed-in pharmacist: the pharmacy token of that person is exchanged
# (RFC 8693) at the synthetic issuer for a clinical-core token of the same person, and M08 checks that person's own medication:release:* roster capabilities.
# Nothing is bypassed: the M13 and M08 gates, the roster, maker/checker separation and every refusal stay as they are. Safe to run again (the secret is kept).
#   1. adds the exchange client to the issuer's secrets (issuer/exchange_clients), and checks the pharmacist's roster capabilities
#   2. adds MEDICURIA_M13_M08_* to the pharmacy-core service.env
# Then (the main session): bash deploy/synthetic/upgrade.sh oidc-issuer pharmacy-core     (rebuilds the issuer, which now issues tenant_id and exchanges for M13)
# Environment: MEDICURIA_SYNTHETIC_FAILOVER=1 for the HA overlay is only needed by upgrade.sh.
set -euo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
VOL=medicuria-synthetic_secrets
IMG=medicuria-synthetic/clinical-core
vol() { docker run --rm -i --user 0:0 --network none --entrypoint sh -v "$VOL:/s" "$@"; }

echo "-- checks"
vol "$IMG" -c '
  set -e
  P=$(grep "^pharmacist|" /s/issuer/personas.txt | cut -d"|" -f3)
  [ -n "$P" ] || { echo "no pharmacist persona"; exit 2; }
  N=$(grep "^grant\.[0-9]*\.actor=$P\$" /s/clinical-core/roster.txt | cut -d. -f2)
  [ -n "$N" ] || { echo "the pharmacist has no roster grant"; exit 2; }
  C=$(grep "^grant\.$N\.capabilities=" /s/clinical-core/roster.txt)
  for c in medication:release:request medication:release:consume medication:release:read medication:release:confirm; do
    case ",$C," in *",$c,"*) ;; *) echo "the pharmacist lacks $c in the roster"; exit 2;; esac
  done
  Q=$(grep "^prescriber|" /s/issuer/personas.txt | cut -d"|" -f3)
  Q2=$(grep "^medauthorizer|" /s/issuer/personas.txt | cut -d"|" -f3)
  for who in "$Q" "$Q2"; do
    n=$(grep "^grant\.[0-9]*\.actor=$who\$" /s/clinical-core/roster.txt | cut -d. -f2)
    if grep "^grant\.$n\.capabilities=" /s/clinical-core/roster.txt | grep -q "medication:release:"; then echo "REFUSED: a prescriber or authorizer holds medication:release:*"; exit 2; fi
  done
  echo "pharmacist roster capabilities present; prescriber and authorizer hold none"'

echo "-- exchange client and pharmacy-core settings"
vol "$IMG" -c '
  set -e
  ISSUER=$(cat /s/issuer/issuer_url)
  f=/s/pharmacy-core/service.env
  Q=$(printf "\047")
  SECRET=$(sed -n "s/.*MEDICURIA_M13_TOKEN_EXCHANGE_CLIENT_SECRET=.\([^$Q]*\).*/\1/p" "$f" | head -1)
  [ -n "$SECRET" ] || SECRET=$(od -An -N24 -tx1 /dev/urandom | tr -d " \n")
  printf "medicuria-synthetic-m13-release|%s|medicuria-synthetic-pharmacy|medicuria-synthetic-clinical\n" "$SECRET" > /s/issuer/exchange_clients
  grep -v "MEDICURIA_M13_M08_\|MEDICURIA_M13_TOKEN_EXCHANGE_" "$f" > "$f.new" || true
  printf "export MEDICURIA_M13_M08_BASE_URL=%shttps://clinical-api-synthetic.test:8443%s MEDICURIA_M13_M08_AUDIENCE=%smedicuria-synthetic-clinical%s MEDICURIA_M13_TOKEN_EXCHANGE_ENDPOINT=%s%s/token%s MEDICURIA_M13_TOKEN_EXCHANGE_CLIENT_ID=%smedicuria-synthetic-m13-release%s MEDICURIA_M13_TOKEN_EXCHANGE_CLIENT_SECRET=%s%s%s\n" "$Q" "$Q" "$Q" "$Q" "$Q" "$ISSUER" "$Q" "$Q" "$Q" "$Q" "$SECRET" "$Q" >> "$f.new"
  cat "$f.new" > "$f"; rm -f "$f.new"
  chown 10001:10001 /s/issuer/exchange_clients "$f"
  grep -c MEDICURIA_M13_ "$f"'
echo "-- done. Now: bash deploy/synthetic/upgrade.sh oidc-issuer pharmacy-core"
