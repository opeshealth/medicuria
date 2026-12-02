#!/usr/bin/env bash
# Builds and boots the synthetic stack from a clean slate, seeds synthetic data and health-checks every service.
# Exit 0 only if every started service is healthy, seeding worked and the clinical auth probe passed.
#   up.sh           leave the stack running
#   up.sh --down    tear it down (with its volumes) afterwards
# Only ever touches the compose project "medicuria-synthetic".
set -uo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
DC=(docker compose -f compose.yaml)
TIMEOUT=${MEDICURIA_SYNTHETIC_TIMEOUT:-600}
CORE=(oidc-issuer clinical-core analytics-core audit-core cell-lifecycle-core clinical-content-core integration-management-core
      offline-sync-core operations-core portal-core privacy-core referrals-core reliability-core scheduling-core web insurance-core specialty-core)
# Workers have no port and no healthcheck: they must simply stay running.
WORKERS=(audit-relay analytics-feed feed-token)
fail=0
report() { printf '%-30s %s\n' "$1" "$2"; }

BLOCKED=()
PROFILES=(--profile workers)
TARGETS=("${CORE[@]}" "${WORKERS[@]}")
if [ -n "${MEDICURIA_HR_MIN_REST_HOURS:-}" ]; then TARGETS+=(hr-payroll-core); hr=1; else BLOCKED+=("hr-payroll-core: needs MEDICURIA_HR_MIN_REST_HOURS (governed labour-rule value)"); hr=0; fi
if [ -n "${MEDICURIA_NUTRITION_ALLERGY_MAX_AGE_HOURS:-}" ] && [ -n "${MEDICURIA_NUTRITION_MEAL_WINDOW_MINUTES:-}" ]; then TARGETS+=(nutrition-core); nu=1; else BLOCKED+=("nutrition-core: needs MEDICURIA_NUTRITION_ALLERGY_MAX_AGE_HOURS and MEDICURIA_NUTRITION_MEAL_WINDOW_MINUTES (governed clinical values)"); nu=0; fi
[ $((hr+nu)) -gt 0 ] && PROFILES+=(--profile needs-governed-config)
# M13 is opt-in, gated and dark by default.
if [ "${MEDICURIA_M13_ENABLED:-}" = true ]; then TARGETS+=(pharmacy-core); PROFILES+=(--profile m13-pharmacy); fi
if [ "${MEDICURIA_M17_ENABLED:-}" = true ]; then TARGETS+=(specialty-core); PROFILES+=(--profile m17-specialty); fi
if [ "${MEDICURIA_M20_ENABLED:-}" = true ]; then TARGETS+=(insurance-core); PROFILES+=(--profile m20-insurance); fi

"${DC[@]}" --profile tools --profile needs-governed-config --profile m13-pharmacy down -v --remove-orphans >/dev/null 2>&1

echo "== build (one image at a time)"
for s in "${TARGETS[@]}"; do
  echo "-- $s"
  built=0
  for attempt in 1 2 3; do
    if "${DC[@]}" "${PROFILES[@]}" build "$s" >"/tmp/synthetic-build-$s.log" 2>&1; then built=1; break; fi
    grep -qE 'no such host|failed to do request|TLS handshake|i/o timeout|connection reset' "/tmp/synthetic-build-$s.log" || break
    echo "   registry/network error, retrying ($attempt/3)"; sleep 20
  done
  if [ "$built" != 1 ]; then report "$s" "BUILD FAILED"; tail -25 "/tmp/synthetic-build-$s.log" | cut -c1-300; fail=1; fi
done
[ "$fail" = 0 ] || { echo "build failures: stopping"; exit 1; }

echo "== up"
"${DC[@]}" "${PROFILES[@]}" up -d --no-build "${TARGETS[@]}" 2>&1 | tail -30
echo "== migrations"
"${DC[@]}" logs --no-log-prefix db-init
[ "$(docker inspect -f '{{.State.ExitCode}}' "$("${DC[@]}" ps -a -q db-init)")" = 0 ] || { echo "db-init failed"; fail=1; }

echo "== waiting for health (up to ${TIMEOUT}s)"
deadline=$((SECONDS+TIMEOUT))
while [ $SECONDS -lt $deadline ]; do
  pending=0
  for s in "${TARGETS[@]}"; do
    st=$(docker inspect -f '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$("${DC[@]}" ps -a -q "$s")" 2>/dev/null)
    case "$st" in running/starting|created/*|restarting/*) pending=1 ;; esac
  done
  [ "$pending" = 0 ] && break
  sleep 5
done

echo "== service health"
for s in "${TARGETS[@]}"; do
  cid=$("${DC[@]}" ps -a -q "$s")
  st=$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}} exit={{.State.ExitCode}}' "$cid" 2>/dev/null)
  report "$s" "$st"
  case "$st" in
    "running healthy"*) ;;
    "running  exit="*) case " ${WORKERS[*]} " in *" $s "*) ;; *) fail=1 ;; esac ;;
    *) fail=1; echo "--- last log lines for $s"; "${DC[@]}" logs --tail 12 --no-log-prefix "$s" 2>&1 | cut -c1-220 ;;
  esac
done
for b in "${BLOCKED[@]}"; do report "BLOCKED (not started)" "$b"; done

echo "== seed"
if "${DC[@]}" --profile tools run --rm --no-deps seed; then report seed OK; else report seed FAILED; fail=1; fi
echo "== clinical-core authenticated probe"
if "${DC[@]}" --profile tools run --rm --no-deps clinical-probe; then report clinical-probe OK; else report clinical-probe FAILED; fail=1; fi

if [ "${1:-}" = "--down" ]; then "${DC[@]}" --profile tools --profile needs-governed-config --profile m13-pharmacy down -v --remove-orphans >/dev/null 2>&1; fi
echo "== result: $([ "$fail" = 0 ] && echo PASS || echo FAIL) (blocked by governed configuration: ${#BLOCKED[@]})"
exit "$fail"
