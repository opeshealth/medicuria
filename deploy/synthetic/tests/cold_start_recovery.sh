#!/usr/bin/env bash
# Restarts already provisioned synthetic services while their issuer is down, then starts the issuer late. Services must refuse to run without it, must be
# reported not ready even though web stays healthy, and must recover by themselves. Synthetic stack only; run after up.sh.
#   cold_start_recovery.sh SERVICE...
set -uo pipefail
cd "$(dirname "$0")/.." || exit 2
PROJECT=${MEDICURIA_SYNTHETIC_PROJECT:-medicuria-synthetic}
[ $# -gt 0 ] || { echo "name the services to restart"; exit 2; }
cid() { docker ps -aq --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$1" --filter "label=com.docker.compose.oneoff=False" | head -n1; }
die() { echo "FAIL: $1"; exit 1; }

bash ./readiness.sh oidc-issuer "$@" || die "the stack must be ready before this check"
issuer=$(cid oidc-issuer); ids=()
for s in "$@"; do ids+=("$(cid "$s")"); done
docker stop "${ids[@]}" "$issuer" >/dev/null || die "stop"
docker start "${ids[@]}" >/dev/null || die "start without the issuer"

echo "== issuer down: every service must fail closed and be retried"
for i in "${!ids[@]}"; do
  for _ in $(seq 1 90); do
    count=$(docker inspect -f '{{.RestartCount}}' "${ids[$i]}")
    [ "$count" -gt 0 ] && break
    sleep 2
  done
  [ "$count" -gt 0 ] || die "${*:$((i+1)):1} did not stop for a missing issuer"
done
web=$(cid web)
if [ -n "$web" ]; then
  bash ./readiness.sh web || die "web should still be healthy"
  set -- web "$@"
fi
bash ./readiness.sh oidc-issuer "$@" && die "readiness passed without an issuer"

echo "== issuer starts late: every service must recover without intervention"
docker start "$issuer" >/dev/null || die "start issuer"
bash ./readiness.sh --wait 420 oidc-issuer "$@" || die "no recovery from the late issuer"
echo "PASS: late issuer recovery"
