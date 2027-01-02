#!/usr/bin/env bash
# After the switch to hospital mode: do the clinical, billing and HR services accept the tokens of the new signing key? Reads settings only, no patient;
# prints no token. The same questions as deploy/release/deploy.sh asks after each swap (token-check.mjs).
#   bash deploy/live/hospital-mode-check.sh <compose project>
set -euo pipefail
PROJECT=${1:?compose project}; HERE=$(cd "$(dirname "$0")" && pwd)
export MSYS_NO_PATHCONV=1
one() { docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$1" --filter label=com.docker.compose.oneoff=False | head -n1; }
net=$(docker network ls -q --filter "label=com.docker.compose.project=$PROJECT" --filter label=com.docker.compose.network=backend | head -n1)
web=$(one web); [ -n "$net" ] && [ -n "$web" ] || { echo "the running web service and its network were not found" >&2; exit 1; }
only=""; for s in clinical-core operations-core hr-payroll-core; do [ -z "$(one "$s")" ] || only+="${only:+ }$s"; done
docker run --rm -i --network "$net" --user 0:0 --read-only --cap-drop ALL --cap-add DAC_OVERRIDE -v "${PROJECT}_secrets:/s:ro" -e NODE_EXTRA_CA_CERTS=/s/m37-roster-token/ca.pem \
  -e TOKEN_CHECK_ONLY="$only" --entrypoint node "$(docker inspect -f '{{.Image}}' "$web")" --input-type=module - < "$HERE/../release/token-check.mjs"
