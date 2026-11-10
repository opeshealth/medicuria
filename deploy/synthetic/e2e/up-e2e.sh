#!/usr/bin/env bash
# Boots the synthetic stack with the e2e overlay (TLS edge + web sign-in). Synthetic data and throw-away secrets only.
# HR and nutrition have governed required values with no default: they start only when the operator exports them for this shell
# (SYNQORIA_HR_MIN_REST_HOURS, SYNQORIA_NUTRITION_ALLERGY_MAX_AGE_HOURS, SYNQORIA_NUTRITION_MEAL_WINDOW_MINUTES). Those values must be SYNTHETIC, set only in
# the local test environment, never committed as defaults. Nothing is approved by running this.
#   up-e2e.sh           build, boot, seed; leave running
#   up-e2e.sh --nobuild reuse already built images
set -uo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1
DC=(docker compose -f compose.yaml -f compose.e2e.yaml)
CORE=(oidc-issuer clinical-core operations-core scheduling-core privacy-core web tls-edge)
PROFILES=()
# Opt-in: also start the services behind the seven staff BFF proxies. Off by default so the browser journey boots exactly the services it uses.
if [ "${SYNQORIA_E2E_BFF_BACKENDS:-}" = 1 ]; then
  CORE+=(analytics-core audit-core clinical-content-core cell-lifecycle-core integration-management-core offline-sync-core reliability-core
         insurance-core specialty-core referrals-core portal-core audit-relay analytics-feed feed-token)
  PROFILES=(--profile workers)
fi
if [ -n "${SYNQORIA_HR_MIN_REST_HOURS:-}" ] && [ -n "${SYNQORIA_NUTRITION_ALLERGY_MAX_AGE_HOURS:-}" ] && [ -n "${SYNQORIA_NUTRITION_MEAL_WINDOW_MINUTES:-}" ]; then
  CORE+=(hr-payroll-core nutrition-core); PROFILES+=(--profile needs-governed-config)
fi
# M13 is opt-in, gated and dark by default.
if [ "${SYNQORIA_M13_ENABLED:-}" = true ]; then CORE+=(pharmacy-core); PROFILES+=(--profile m13-pharmacy); fi
if [ "${SYNQORIA_M17_ENABLED:-}" = true ]; then CORE+=(specialty-core); PROFILES+=(--profile m17-specialty); fi
if [ "${SYNQORIA_M20_ENABLED:-}" = true ]; then CORE+=(insurance-core); PROFILES+=(--profile m20-insurance); fi
TIMEOUT=${SYNQORIA_SYNTHETIC_TIMEOUT:-420}
"${DC[@]}" --profile tools --profile needs-governed-config --profile m13-pharmacy down -v --remove-orphans >/dev/null 2>&1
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
"${DC[@]}" --profile tools run --rm --no-deps seed || ok=0
[ "$ok" = 1 ] && { echo "STACK READY"; exit 0; }
echo "STACK NOT READY"; exit 1
