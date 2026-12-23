#!/usr/bin/env bash
# The one installation command of a hospital: the full file set the demo and the live server run (sign-in, staff accounts, links between services,
# pharmacy, insurance, specialties), then the receivers of urgent alerts, then a check of every link. It stops with a clear list when a link is missing.
#   bash install-hospital.sh                build, start and set up
#   bash install-hospital.sh --nobuild      with images that are already here
# Extra overlays (for example compose.live.yaml) go in MEDICURIA_SYNTHETIC_EXTRA_COMPOSE, as for upgrade.sh. A machine that already has the stack keeps
# its data, but is updated with upgrade.sh or deploy/release/deploy.sh, not with this script. Settings with their defaults:
#   MEDICURIA_FACILITY_TIME_ZONE            Africa/Douala   the hospital's time zone, for every service
#   MEDICURIA_HAND_OFF_LATE_MINUTES         15              when something waiting between two services is shown as late
#   MEDICURIA_M03_BILLING_NOT_ANSWERING     CONTINUE        CONTINUE or HOLD: a routine patient while billing does not answer
set -uo pipefail
cd "$(dirname "$0")" || exit 2
export MSYS_NO_PATHCONV=1
. ./data-guards.sh
if medicuria_stack_has_data; then
  echo "refused: this machine already has the hospital's stack. Nothing was changed. Use upgrade.sh to update it."; exit 2
fi
case "${1:-}" in ''|--nobuild) ;; *) echo "unknown option: $1" >&2; exit 2;; esac
SITE="compose.staff-signin.yaml,compose.identity.yaml"
export MEDICURIA_SYNTHETIC_EXTRA_COMPOSE="${MEDICURIA_SYNTHETIC_EXTRA_COMPOSE:+$MEDICURIA_SYNTHETIC_EXTRA_COMPOSE,}$SITE"
export MEDICURIA_E2E_BFF_BACKENDS=1 MEDICURIA_FACILITY_TIME_ZONE="${MEDICURIA_FACILITY_TIME_ZONE:-Africa/Douala}"
DC=(docker compose -f compose.yaml -f compose.e2e.yaml)
[ "${MEDICURIA_SYNTHETIC_FAILOVER:-}" = 1 ] && DC+=(-f compose.ha.yaml)
for f in ${MEDICURIA_SYNTHETIC_EXTRA_COMPOSE//,/ }; do [ -f "$f" ] || { echo "refused: $f is not here"; exit 2; }; DC+=(-f "$f"); done
"${DC[@]}" config -q || { echo "refused: the compose files do not fit together. Nothing was started."; exit 2; }

echo "== 1/4 services"
bash ./e2e/up-e2e.sh "$@" || { echo "STOPPED: a service did not start (see above)."; exit 1; }
echo "== 2/4 staff sign-in and staff accounts"
# Every compose call names the database volume once it exists, or an empty database would start beside the real one.
if medicuria_uses_pgdata; then DC+=(-f compose.pgdata.yaml); fi
BUILD=(--build); [ "${1:-}" = --nobuild ] && BUILD=(--no-build)
"${DC[@]}" up -d "${BUILD[@]}" staff-signin m33-grant-sync || { echo "STOPPED: the staff sign-in did not start."; exit 1; }
bash ./readiness.sh --wait "${MEDICURIA_SYNTHETIC_TIMEOUT:-420}" staff-signin m33-grant-sync || { echo "STOPPED: the staff sign-in is not ready."; exit 1; }
echo "== 3/4 who receives urgent alerts, and the texts of the messages"
bash ./set-urgent-alert-receivers.sh --apply || { echo "STOPPED: urgent alerts have no receivers. Repair the reason above and run: bash set-urgent-alert-receivers.sh --apply && bash check-links.sh"; exit 1; }
echo "== 4/4 links between the services"
bash ./check-links.sh || { echo "STOPPED: the hospital is installed, but the links listed above are missing. Do not open it to staff before they are repaired."; exit 3; }
echo "INSTALLED"
