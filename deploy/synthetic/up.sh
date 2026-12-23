#!/usr/bin/env bash
# Builds and boots the synthetic stack, seeds synthetic data and health-checks every service. A stack that already exists keeps its data.
# For tests and builds: it starts the base set only, without staff sign-in and without the links between the services. A hospital is installed with
# install-hospital.sh.
# Exit 0 only if every started service is healthy, seeding worked and the clinical auth probe passed.
#   up.sh           leave the stack running
#   up.sh --down    tear it down (with its volumes) afterwards; refused on a stack that already holds data
#   MEDICURIA_SYNTHETIC_WIPE=yes-delete-everything up.sh    delete the existing stack and its data first, then start from nothing
# Only ever touches the compose project "medicuria-synthetic".
set -uo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
# The compose default for the backup copy folder is a Windows path. Anywhere else, use a folder beside the stack unless one is set.
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) ;; *) if [ -z "${MEDICURIA_BACKUP_HOST_DIR:-}" ]; then export MEDICURIA_BACKUP_HOST_DIR="$PWD/.backup-host-disk"; mkdir -p "$MEDICURIA_BACKUP_HOST_DIR"; fi ;; esac
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) ;; *) if [ -z "${MEDICURIA_DOCUMENT_STORE_HOST_DIR:-}" ]; then export MEDICURIA_DOCUMENT_STORE_HOST_DIR="$PWD/.document-store"; mkdir -p "$MEDICURIA_DOCUMENT_STORE_HOST_DIR"; fi ;; esac
DC=(docker compose -f compose.yaml)
TIMEOUT=${MEDICURIA_SYNTHETIC_TIMEOUT:-600}
CORE=(oidc-issuer clinical-core analytics-core audit-core cell-lifecycle-core clinical-content-core integration-management-core
      offline-sync-core programmes-core operations-core portal-core privacy-core referrals-core reliability-core scheduling-core web insurance-core specialty-core)
# Workers have no port and no healthcheck: they must simply stay running.
WORKERS=(audit-relay analytics-feed)
fail=0
report() { printf '%-30s %s\n' "$1" "$2"; }

BLOCKED=()
PROFILES=(--profile workers)
TARGETS=("${CORE[@]}" "${WORKERS[@]}")
# HR and nutrition start without their governed values: minimum rest, allergy freshness and meal window are two-person facility settings
# (refused until approved). A value in the environment is only a seed.
TARGETS+=(hr-payroll-core nutrition-core); PROFILES+=(--profile needs-governed-config)
# M13 is opt-in, gated and dark by default.
if [ "${MEDICURIA_M13_ENABLED:-}" = true ]; then TARGETS+=(pharmacy-core); PROFILES+=(--profile m13-pharmacy); fi
if [ "${MEDICURIA_M17_ENABLED:-}" = true ]; then TARGETS+=(specialty-core); PROFILES+=(--profile m17-specialty); fi
if [ "${MEDICURIA_M20_ENABLED:-}" = true ]; then TARGETS+=(insurance-core); PROFILES+=(--profile m20-insurance); fi

# This script never deletes a stack's data by itself (data-guards.sh). A stack that already exists is kept and refreshed. Only
# MEDICURIA_SYNTHETIC_WIPE=yes-delete-everything deletes the database, the secrets, the backups and the backup key first, and the live
# hospital stack also needs MEDICURIA_LIVE_WIPE=yes-delete-the-live-hospital-data. The hand-made file .pilot-keep still stops this
# script altogether. Use upgrade.sh to update a stack that people are using.
. ./data-guards.sh
medicuria_decide_wipe
if [ "${1:-}" = "--down" ] && [ "$MEDICURIA_HAD_DATA" = 1 ] && [ "$MEDICURIA_WIPE" != 1 ]; then
  echo "refused: --down removes the stack with its volumes afterwards, and this stack already holds data. Nothing was changed."; exit 2
fi
medicuria_refuse_unmoved_pgdata
# The database lives in the named volume "pgdata" once that volume exists (compose.pgdata.yaml): then every compose call must name it.
if medicuria_uses_pgdata; then DC+=(-f compose.pgdata.yaml); fi
if [ "$MEDICURIA_WIPE" = 1 ]; then
  "${DC[@]}" --profile tools --profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance down -v --remove-orphans >/dev/null 2>&1
fi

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

echo "== readiness of every required service (up to ${TIMEOUT}s)"
bash ./readiness.sh --wait "$TIMEOUT" "${TARGETS[@]}" | tee /tmp/synthetic-readiness.txt
if [ "${PIPESTATUS[0]}" != 0 ]; then
  fail=1
  for s in $(awk '$2=="NOT-READY"{print $1}' /tmp/synthetic-readiness.txt); do echo "--- last log lines for $s"; "${DC[@]}" logs --tail 12 --no-log-prefix "$s" 2>&1 | cut -c1-220; done
fi
for b in "${BLOCKED[@]}"; do report "BLOCKED (not started)" "$b"; done

echo "== seed"
if "${DC[@]}" --profile tools run --rm --no-deps seed; then report seed OK; else report seed FAILED; fail=1; fi
echo "== job clinicians in the practitioner register (after the seed: it makes the hospital)"
if "${DC[@]}" run --rm --no-deps job-clinicians-init; then report job-clinicians OK; else report job-clinicians FAILED; fail=1; fi
echo "== clinical-core authenticated probe"
if "${DC[@]}" --profile tools run --rm --no-deps clinical-probe; then report clinical-probe OK; else report clinical-probe FAILED; fail=1; fi

# Reached only on a stack this run created, or after the wipe was asked for (see the refusal above).
if [ "${1:-}" = "--down" ]; then "${DC[@]}" --profile tools --profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance down -v --remove-orphans >/dev/null 2>&1; fi
echo "== result: $([ "$fail" = 0 ] && echo PASS || echo FAIL) (blocked by governed configuration: ${#BLOCKED[@]})"
exit "$fail"
