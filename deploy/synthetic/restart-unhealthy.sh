#!/usr/bin/env bash
# Restarts a service of this stack that runs but no longer answers. Docker restarts a service that stops; it leaves one that hangs alone.
#   bash restart-unhealthy.sh              one look: restarts what was already not answering at the look before
#   bash restart-unhealthy.sh --install    looks every 5 minutes, from the crontab of this user (who must be allowed to run docker)
#   bash restart-unhealthy.sh --remove     stops looking
# Careful on purpose: a service must fail its health check at two looks in a row, is restarted at most MEDICURIA_RESTART_HUNG_MAX times an hour
# (default 3, 0 = never), and the database is never restarted. When the database does not answer nothing is restarted at all: that is not the
# fault of the services. Every restart is one line in <state folder>/restarts.log. The state folder: MEDICURIA_RESTART_STATE_DIR, default
# ~/.medicuria-restarts. Restarting loses nothing that was saved; a person who is saving at that second sees an error and saves again.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd -P)"
PROJECT="${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}"
STATE="${MEDICURIA_RESTART_STATE_DIR:-$HOME/.medicuria-restarts}"
MAX="${MEDICURIA_RESTART_HUNG_MAX:-3}"
MARK="# medicuria-restart-hung"
case "$MAX" in ''|*[!0-9]*) echo "refused: MEDICURIA_RESTART_HUNG_MAX must be a whole number" >&2; exit 2 ;; esac
case "${1:-}" in
  '') ;;
  --install|--remove)
    command -v crontab >/dev/null 2>&1 || { echo "refused: this machine has no crontab command" >&2; exit 2; }
    # An error other than "no crontab yet" stops here: writing then would throw away jobs that could not be read.
    current="$(crontab -l 2>&1)" || case "$current" in *"no crontab"*) current="" ;; *) echo "refused: cannot read the current crontab: $current" >&2; exit 2 ;; esac
    others="$(printf '%s\n' "$current" | grep -vF -- "$MARK" || true)"
    case "$HERE$STATE$PROJECT" in *"'"*|*%*|*$'\n'*) echo "refused: a path with a quote or a percent sign cannot be scheduled" >&2; exit 2 ;; esac
    line=""
    [ "$1" = --remove ] || line="*/5 * * * * PATH=/usr/local/bin:/usr/bin:/bin MEDICURIA_COMPOSE_PROJECT='$PROJECT' MEDICURIA_RESTART_STATE_DIR='$STATE' MEDICURIA_RESTART_HUNG_MAX=$MAX bash '$HERE/restart-unhealthy.sh' >/dev/null 2>&1 $MARK"
    { [ -z "$others" ] || printf '%s\n' "$others"; [ -z "$line" ] || printf '%s\n' "$line"; } | crontab - || { echo "refused: crontab did not accept the change" >&2; exit 2; }
    if [ -n "$line" ]; then echo "Installed: every 5 minutes. Log: $STATE/restarts.log"; else echo "Removed: a service that hangs is no longer restarted by itself."; fi
    exit 0 ;;
  *) echo "unknown option: $1" >&2; exit 2 ;;
esac

mkdir -p "$STATE" || exit 2
# One look at a time: a look that takes longer than five minutes is not joined by a second one. A lock left by a power cut ends after an hour.
[ -z "$(find "$STATE/lock" -maxdepth 0 -mmin +60 2>/dev/null)" ] || rmdir "$STATE/lock" 2>/dev/null
mkdir "$STATE/lock" 2>/dev/null || exit 0
trap 'rmdir "$STATE/lock" 2>/dev/null' EXIT
say() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" | tee -a "$STATE/restarts.log"; }

sick="$(docker ps --filter "label=com.docker.compose.project=$PROJECT" --filter health=unhealthy \
  --format '{{.ID}} {{.Label "com.docker.compose.service"}}')" || { say "docker does not answer"; exit 1; }
before="$(cat "$STATE/sick" 2>/dev/null || true)"
printf '%s\n' "$sick" > "$STATE/sick"
[ -n "$sick" ] || exit 0
if grep -qE ' (postgres|pg-a|pg-b|etcd|haproxy)$' <<<"$sick"; then say "the database does not answer; nothing is restarted, a person must look"; exit 1; fi
hour="$(date -u +%Y-%m-%dT%H)"
while read -r id service; do
  [ -n "$id" ] && grep -q "^$id " <<<"$before" || continue
  done_now="$(grep -c "^$hour.* restarted $service\$" "$STATE/restarts.log" 2>/dev/null || true)"
  if [ "${done_now:-0}" -ge "$MAX" ]; then say "$service does not answer and was already restarted $done_now times this hour; a person must look"; continue; fi
  if docker restart -t 30 "$id" >/dev/null </dev/null; then say "restarted $service"; else say "could not restart $service"; fi
done <<<"$sick"
