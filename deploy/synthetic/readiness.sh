#!/usr/bin/env bash
# Read-only readiness of the synthetic stack. A healthy web container says nothing about the services behind it, so every required service must be ready.
#   readiness.sh                     everything upgrade.sh installs: its compose files and its profiles, so also staff sign-in, the copy of the
#                                    rights and the prescriptions to the pharmacy
#   readiness.sh [--wait S] SERVICE  exactly the named services, waiting up to S seconds for them
# Exit 0 only if all are ready. A missing, exited, restarting, starting or unhealthy service is not ready.
set -uo pipefail
cd "$(dirname "$0")" || exit 2
export MSYS_NO_PATHCONV=1
PROJECT=${MEDICURIA_SYNTHETIC_PROJECT:-medicuria-synthetic}
WAIT=0
if [ "${1:-}" = "--wait" ]; then WAIT=${2:?seconds}; shift 2; fi
if [ $# -eq 0 ]; then
  # The same files and profiles as upgrade.sh. An installation without one of the profiles names its own: MEDICURIA_READY_PROFILES="workers".
  profiles=(); for p in ${MEDICURIA_READY_PROFILES:-workers needs-governed-config m13-pharmacy m17-specialty m20-insurance}; do profiles+=(--profile "$p"); done
  ha=(); [ "${MEDICURIA_SYNTHETIC_FAILOVER:-}" = 1 ] && ha=(-f compose.ha.yaml)
  services=$(docker compose -f compose.yaml -f compose.e2e.yaml -f compose.staff-signin.yaml -f compose.identity.yaml "${ha[@]}" "${profiles[@]}" config --services) && [ -n "$services" ] || { echo "cannot read the compose files"; exit 2; }
  # shellcheck disable=SC2086
  set -- $(printf '%s\n' "$services" | sort)
fi

# Prints "<state>" and returns 0 ready, 1 may still become ready, 2 will not without a person.
check() {
  local id status health code started age
  id=$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$1" --filter "label=com.docker.compose.oneoff=False" | head -n1)
  # Some one-shot steps need no container of their own, and nothing waits for them to have one. With a container they are judged like the others.
  #   audit-links-init     the update runs it as a throw-away container (deploy/release/deploy.sh)
  #   job-clinicians-init  run by up.sh as a throw-away container or by the first start of the whole stack; an update never starts it, and live has it off
  #   identity-init, staff-signin-init, staff-signin-seed  the update runs the first two as throw-away containers; the accounts are seeded once, at the
  #                        first start. They end when their work is done, so an ended one is right and never "not running"
  # MEDICURIA_READY_WITHOUT="m33-grant-sync": services this installation does not have, named by the person who runs it (the demo has no staff roster feed).
  case " ${MEDICURIA_READY_WITHOUT:-} " in *" $1 "*) echo "not part of this installation"; return 0 ;; esac
  if [ -z "$id" ]; then case "$1" in audit-links-init|job-clinicians-init|identity-init|staff-signin-init|staff-signin-seed) echo "no container needed"; return 0 ;; esac; fi
  [ -n "$id" ] || { echo missing; return 2; }
  read -r status health code started <<<"$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} {{.State.ExitCode}} {{.State.StartedAt}}' "$id")"
  case "$1" in
    secrets-init|db-init|job-clinicians-init|audit-links-init|identity-init|staff-signin-init|staff-signin-seed|*-authority)
      [ "$status/$code" = exited/0 ] && { echo completed; return 0; }
      echo "$status exit=$code"; [ "$status" = exited ] && return 2; return 1 ;;
  esac
  case "$status/$health" in
    running/healthy) echo healthy; return 0 ;;
    running/none)
      # A worker has no port. Staying up for 30 seconds separates it from one that exits on its configuration and is being retried.
      age=$(( $(date +%s) - $(date -d "$started" +%s) ))
      [ "$age" -ge 30 ] && { echo "running ${age}s"; return 0; }
      echo "running ${age}s, not yet stable"; return 1 ;;
    exited/*|dead/*) echo "$status exit=$code"; return 2 ;;
    *) echo "$status $health"; return 1 ;;
  esac
}

deadline=$((SECONDS+WAIT))
while :; do
  report=; pending=0; failed=0; total=0
  for s in "$@"; do
    total=$((total+1))
    state=$(check "$s"); rc=$?
    case $rc in 0) ;; 1) pending=$((pending+1)) ;; *) failed=$((failed+1)) ;; esac
    report+=$(printf '%-30s %-9s %s' "$s" "$([ $rc = 0 ] && echo ready || echo NOT-READY)" "$state")$'\n'
  done
  [ "$pending" -gt 0 ] && [ $SECONDS -lt $deadline ] || break
  sleep 3
done
printf '%s' "$report"
[ $((pending+failed)) = 0 ] && { echo "READY: $total of $total required services"; exit 0; }
echo "NOT READY: $((total-pending-failed)) of $total required services"; exit 1
