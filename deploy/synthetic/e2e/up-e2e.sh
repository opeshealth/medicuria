#!/usr/bin/env bash
# Boots the synthetic stack with the e2e overlay (TLS edge + web sign-in). Synthetic data and throw-away secrets only.
# HR and nutrition start with the SYNTHETIC-DEMO values in compose.e2e.yaml (not real policy); compose.yaml has no default for them. Nothing is approved by running this.
#   up-e2e.sh           build, boot, seed; leave running
#   up-e2e.sh --nobuild reuse already built images
set -uo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1
DC=(docker compose -f compose.yaml -f compose.e2e.yaml)
CORE=(oidc-issuer clinical-core operations-core scheduling-core privacy-core web tls-edge)
PROFILES=()
# Opt-in: also start the services behind the seven staff BFF proxies. Off by default so the browser journey boots exactly the services it uses.
if [ "${MEDICURIA_E2E_BFF_BACKENDS:-}" = 1 ]; then
  CORE+=(analytics-core audit-core clinical-content-core cell-lifecycle-core integration-management-core offline-sync-core reliability-core
         referrals-core audit-relay analytics-feed feed-token)
  PROFILES=(--profile workers)
fi
# compose.e2e.yaml switches the Issue #71 gated modules on with SYNTHETIC-CI-NOT-AUTHORIZED and carries SYNTHETIC-DEMO HR and nutrition values (not real
# policy), so the browser lanes always start these services. The default stack (compose.yaml, up.sh) still keeps every one of them dark.
CORE+=(hr-payroll-core nutrition-core pharmacy-core specialty-core insurance-core portal-core)
PROFILES+=(--profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
TIMEOUT=${MEDICURIA_SYNTHETIC_TIMEOUT:-420}
"${DC[@]}" --profile tools --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance down -v --remove-orphans >/dev/null 2>&1
if [ "${1:-}" != "--nobuild" ]; then
  for s in "${CORE[@]}"; do
    [ "$s" = tls-edge ] && continue
    echo "-- build $s"; "${DC[@]}" "${PROFILES[@]}" build "$s" >"/tmp/e2e-build-$s.log" 2>&1 || { echo "build failed: $s"; tail -20 "/tmp/e2e-build-$s.log" | cut -c1-200; exit 1; }
  done
fi
"${DC[@]}" "${PROFILES[@]}" up -d --no-build "${CORE[@]}" 2>&1 | tail -12
deadline=$((SECONDS+TIMEOUT)); ok=1
for s in "${CORE[@]}"; do
  while :; do
    st=$(docker inspect -f '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$("${DC[@]}" ps -a -q "$s")" 2>/dev/null)
    case "$st" in */healthy) break ;; exited/*|dead/*) ok=0; break ;; esac
    case " audit-relay analytics-feed feed-token " in *" $s "*) [ "$st" = running/ ] && break ;; esac
    [ $SECONDS -lt $deadline ] || { ok=0; break; }
    sleep 3
  done
  printf '%-22s %s\n' "$s" "$st"
  case "$st" in */healthy|running/) ;; *) "${DC[@]}" logs --tail 15 --no-log-prefix "$s" 2>&1 | cut -c1-240 ;; esac
done
# SYNTHETIC-DEMO records from the owner's fictional demo baseline (PR #432): extracted on the host, mapped by the seed, encounters through the API.
DEMO_ZIP="../../demo data/MEDICURIA_Demo_Dataset_v3.zip"
if [ -f "$DEMO_ZIP" ]; then
  export MEDICURIA_DEMO_DATA_DIR; MEDICURIA_DEMO_DATA_DIR=$(mktemp -d)
  python3 -I init/demo_dataset.py "$DEMO_ZIP" "$MEDICURIA_DEMO_DATA_DIR" || ok=0
  chmod -R a+rX "$MEDICURIA_DEMO_DATA_DIR"
fi
"${DC[@]}" --profile tools run --rm --no-deps seed || ok=0
[ -n "${MEDICURIA_DEMO_DATA_DIR:-}" ] && { "${DC[@]}" --profile tools run --rm --no-deps clinical-seed || ok=0; }
[ "$ok" = 1 ] && { echo "STACK READY"; exit 0; }
echo "STACK NOT READY"; exit 1
