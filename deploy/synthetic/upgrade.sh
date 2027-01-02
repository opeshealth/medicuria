#!/usr/bin/env bash
# Updates a running stack WITHOUT touching its data: builds the named services (all when none is named) and swaps each container.
# Never removes a volume, never re-seeds. Run with the same MEDICURIA_SYNTHETIC_* environment the stack was started with.
#   upgrade.sh                    rebuild and swap every running service
#   upgrade.sh web operations-core
set -uo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
# The settings install-hospital.sh wrote for this hospital; without that file the environment of this command counts, as before.
if [ -f ./hospital-settings.sh ]; then . ./hospital-settings.sh; medicuria_load_settings; fi
DC=(docker compose -f compose.yaml -f compose.e2e.yaml)
[ "${MEDICURIA_SYNTHETIC_FAILOVER:-}" = 1 ] && DC+=(-f compose.ha.yaml)
# Optional site overlay, e.g. compose.live.yaml on the live server (ports bound for the reverse proxy).
# Several overlays may be named, separated by spaces or commas (e.g. "compose.staff-signin.yaml,compose.identity.yaml"), applied in that order.
medicuria_extras=${MEDICURIA_SYNTHETIC_EXTRA_COMPOSE:-}; for medicuria_extra in ${medicuria_extras//,/ }; do DC+=(-f "$medicuria_extra"); done
. ./hospital-guard.sh
if medicuria_hospital_guard; then DC+=(-f compose.hospital.yaml); fi
# The database lives in the named volume "pgdata" once that volume exists (compose.pgdata.yaml): then every compose call must name it.
. ./data-guards.sh
medicuria_refuse_unmoved_pgdata
if medicuria_uses_pgdata; then DC+=(-f compose.pgdata.yaml); fi
DC+=(--profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
# Services built from source. Databases, the router and one-off init jobs are never swapped here.
BUILDABLE=" oidc-issuer clinical-core operations-core scheduling-core privacy-core web analytics-core audit-core clinical-content-core cell-lifecycle-core integration-management-core offline-sync-core programmes-core reliability-core referrals-core analytics-feed audit-relay hr-payroll-core nutrition-core pharmacy-core specialty-core insurance-core portal-core "
if [ $# -gt 0 ]; then SERVICES=("$@"); else
  SERVICES=(); for s in $("${DC[@]}" ps --services --status running); do case "$BUILDABLE" in *" $s "*) SERVICES+=("$s");; esac; done
fi
for s in "${SERVICES[@]}"; do
  case "$BUILDABLE" in *" $s "*) ;; *) echo "refused: $s is not a service this script updates"; exit 2;; esac
done
for s in "${SERVICES[@]}"; do
  echo "-- build $s"
  "${DC[@]}" build "$s" >"/tmp/upgrade-build-$s.log" 2>&1 || { echo "build failed: $s (nothing was swapped)"; tail -20 "/tmp/upgrade-build-$s.log" | cut -c1-200; exit 1; }
done
# The login with which the portal hands a patient's choices on, as in deploy/release/deploy.sh. This script applies no migrations: the portal's must be
# in already. Without the login the portal still runs, and it catches up later, so an update never fails because of it.
case " ${SERVICES[*]} " in *" portal-core "*)
  echo "-- portal relay login"
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init /init/portal-dispatcher.sh </dev/null || echo "WARNING: the portal relay login was not made; patients' choices wait. Apply the portal's migrations, then run upgrade.sh portal-core again.";;
esac
for s in "${SERVICES[@]}"; do
  echo "-- swap $s"; "${DC[@]}" up -d --no-build --no-deps --force-recreate "$s" 2>&1 | tail -2
done
# The pharmacy feed relay runs the pharmacy-core image: (re)create it with that service, also on a stack that never started it.
case " ${SERVICES[*]} " in *" pharmacy-core "*)
  echo "-- swap m13-feed-relay"; "${DC[@]}" up -d --no-build --no-deps --force-recreate m13-feed-relay 2>&1 | tail -2
  SERVICES+=(m13-feed-relay);;
esac
bash ./readiness.sh --wait "${MEDICURIA_SYNTHETIC_TIMEOUT:-420}" "${SERVICES[@]}"
medicuria_ready=$?
# The director and the administrator receive every urgent alert. Repeatable; an update never fails because of it.
case " ${SERVICES[*]} " in *" operations-core "*)
  echo "-- urgent alert receivers"
  bash ./set-urgent-alert-receivers.sh --apply || echo "WARNING: the urgent alert receivers were not set. Run: bash deploy/synthetic/set-urgent-alert-receivers.sh --apply";;
esac
# Links between services that are missing, in plain words. A finding, never a failure of the update.
case " ${SERVICES[*]} " in *" clinical-core "*|*" operations-core "*|*" pharmacy-core "*) bash ./check-links.sh || echo "WARNING: links between services are missing (see above).";; esac
exit "$medicuria_ready"
