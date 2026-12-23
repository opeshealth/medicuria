#!/usr/bin/env bash
# Boots the synthetic stack with the e2e overlay (TLS edge + web sign-in). Synthetic data and throw-away secrets only.
# HR and nutrition start with the SYNTHETIC-DEMO values in compose.e2e.yaml (not real policy); compose.yaml has no default for them. Nothing is approved by running this.
#   up-e2e.sh           build, boot, seed; leave running
#   up-e2e.sh --nobuild reuse already built images
# A stack that already exists keeps its data. MEDICURIA_SYNTHETIC_WIPE=yes-delete-everything deletes it first and starts from nothing.
set -uo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1
# The compose default for the backup copy folder is a Windows path. Anywhere else, use a folder beside the stack unless one is set.
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) ;; *) if [ -z "${MEDICURIA_BACKUP_HOST_DIR:-}" ]; then export MEDICURIA_BACKUP_HOST_DIR="$PWD/.backup-host-disk"; mkdir -p "$MEDICURIA_BACKUP_HOST_DIR"; fi ;; esac
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) ;; *) if [ -z "${MEDICURIA_DOCUMENT_STORE_HOST_DIR:-}" ]; then export MEDICURIA_DOCUMENT_STORE_HOST_DIR="$PWD/.document-store"; mkdir -p "$MEDICURIA_DOCUMENT_STORE_HOST_DIR"; fi ;; esac
DC=(docker compose -f compose.yaml -f compose.e2e.yaml)
# Opt-in database failover set (compose.ha.yaml): two PostgreSQL nodes, a witness and a router instead of the single database container.
[ "${MEDICURIA_SYNTHETIC_FAILOVER:-}" = 1 ] && DC+=(-f compose.ha.yaml)
# Optional site overlay, e.g. compose.live.yaml on the live server (ports bound for the reverse proxy).
# Several overlays may be named, separated by spaces or commas (e.g. "compose.staff-signin.yaml,compose.identity.yaml"), applied in that order.
medicuria_extras=${MEDICURIA_SYNTHETIC_EXTRA_COMPOSE:-}; for medicuria_extra in ${medicuria_extras//,/ }; do DC+=(-f "$medicuria_extra"); done
CORE=(oidc-issuer clinical-core operations-core scheduling-core privacy-core web tls-edge)
PROFILES=()
# Opt-in: also start the services behind the seven staff BFF proxies. Off by default so the browser journey boots exactly the services it uses.
if [ "${MEDICURIA_E2E_BFF_BACKENDS:-}" = 1 ]; then
  CORE+=(analytics-core audit-core clinical-content-core cell-lifecycle-core integration-management-core offline-sync-core programmes-core reliability-core
         referrals-core audit-relay analytics-feed)
  PROFILES=(--profile workers)
fi
# compose.e2e.yaml switches the Issue #71 gated modules on with SYNTHETIC-CI-NOT-AUTHORIZED and carries SYNTHETIC-DEMO HR and nutrition values (not real
# policy), so the browser lanes always start these services. The default stack (compose.yaml, up.sh) still keeps every one of them dark.
CORE+=(hr-payroll-core nutrition-core m07-nutrition-delivery pharmacy-core specialty-core insurance-core portal-core m13-feed-relay)
PROFILES+=(--profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
TIMEOUT=${MEDICURIA_SYNTHETIC_TIMEOUT:-420}
# This script never deletes a stack's data by itself (data-guards.sh). A stack that already exists is kept and refreshed. Only
# MEDICURIA_SYNTHETIC_WIPE=yes-delete-everything deletes the database, the secrets, the backups and the backup key first, and the live
# hospital stack also needs MEDICURIA_LIVE_WIPE=yes-delete-the-live-hospital-data. The hand-made file .pilot-keep still stops this
# script altogether. Use upgrade.sh to update a stack that people are using.
. ./data-guards.sh
medicuria_decide_wipe
medicuria_refuse_unmoved_pgdata
# The database lives in the named volume "pgdata" once that volume exists (compose.pgdata.yaml): then every compose call must name it.
if medicuria_uses_pgdata; then DC+=(-f compose.pgdata.yaml); fi
if [ "$MEDICURIA_WIPE" = 1 ]; then
  # Every profile is named, workers included: a worker left running keeps the old secrets volume, and new databases would then start with old secrets.
  "${DC[@]}" --profile tools --profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance down -v --remove-orphans >/dev/null 2>&1
fi
if [ "${1:-}" != "--nobuild" ]; then
  for s in "${CORE[@]}"; do
    { [ "$s" = tls-edge ] || [ "$s" = m07-nutrition-delivery ] || [ "$s" = m13-feed-relay ]; } && continue # they use an image built above
    echo "-- build $s"; "${DC[@]}" "${PROFILES[@]}" build "$s" >"/tmp/e2e-build-$s.log" 2>&1 || { echo "build failed: $s"; tail -20 "/tmp/e2e-build-$s.log" | cut -c1-200; exit 1; }
  done
fi
"${DC[@]}" "${PROFILES[@]}" up -d --no-build "${CORE[@]}" 2>&1 | tail -12
# SYNTHETIC: keeps operations-core's M02 roster token fresh (web image, no build of its own; no health endpoint, so not in readiness).
"${DC[@]}" up -d --no-build m37-roster-token clinical-peer-tokens 2>&1 | tail -2
ok=1
bash ./readiness.sh --wait "$TIMEOUT" "${CORE[@]}" | tee /tmp/e2e-readiness.txt
if [ "${PIPESTATUS[0]}" != 0 ]; then
  ok=0
  for s in $(awk '$2=="NOT-READY"{print $1}' /tmp/e2e-readiness.txt); do echo "--- $s"; "${DC[@]}" logs --tail 15 --no-log-prefix "$s" 2>&1 | cut -c1-240; done
fi
# SYNTHETIC-DEMO records from the owner's fictional demo baseline (PR #432): extracted on the host, mapped by the seed, encounters through the API.
DEMO_ZIP="../../demo-data/MEDICURIA_Demo_Dataset_v3.zip"
# MEDICURIA_SYNTHETIC_DEMO_RECORDS=0 leaves them out (install-hospital.sh sets it).
if [ -f "$DEMO_ZIP" ] && [ "${MEDICURIA_SYNTHETIC_DEMO_RECORDS:-1}" != 0 ]; then
  export MEDICURIA_DEMO_DATA_DIR; MEDICURIA_DEMO_DATA_DIR=$(mktemp -d)
  # Docker Desktop on Windows (Git Bash) cannot bind a POSIX /tmp path; hand it the Windows form of the same folder.
  command -v cygpath >/dev/null 2>&1 && MEDICURIA_DEMO_DATA_DIR=$(cygpath -m "$MEDICURIA_DEMO_DATA_DIR")
  python3 -I init/demo_dataset.py "$DEMO_ZIP" "$MEDICURIA_DEMO_DATA_DIR" || ok=0
  chmod -R a+rX "$MEDICURIA_DEMO_DATA_DIR"
fi
"${DC[@]}" --profile tools run --rm --no-deps seed || ok=0
# SYNTHETIC M37 role routing through the real M02 and M37 APIs (two personas); needs the grants seed just wrote.
"${DC[@]}" --profile tools run --rm --no-deps m37-seed || ok=0
[ -n "${MEDICURIA_DEMO_DATA_DIR:-}" ] && { "${DC[@]}" --profile tools run --rm --no-deps clinical-seed || ok=0; }
# SYNTHETIC-DEMO placeholder dose administration policy (not a clinical policy), opt-in, so the M09 "doses due" list can open. Two personas, real API.
[ "${MEDICURIA_SYNTHETIC_DEMO_DOSE_POLICY:-0}" = 1 ] && { "${DC[@]}" --profile tools run --rm --no-deps --entrypoint bash clinical-seed /init/seed-dose-policy.sh || ok=0; }
[ "$ok" = 1 ] && { echo "STACK READY"; exit 0; }
echo "STACK NOT READY"; exit 1
