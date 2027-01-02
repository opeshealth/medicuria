#!/usr/bin/env bash
# Finds the failures of every service of this stack and shows them to the IT administrator, with time, place, version and count.
#   bash error-watch.sh              one look at what the services wrote since the look before
#   bash error-watch.sh --install    looks every 5 minutes, from the crontab of this user (who must be allowed to run docker)
#   bash error-watch.sh --remove     stops looking
#   bash error-watch.sh --test       sends one invented failure to the receiver and says whether it was taken
# It runs beside the services, never inside a request: no service waits for it, and when it or the receiver is down nobody notices at work.
# What it keeps: the kind of failure, the place in the program, the commit, the time and the count. Never the message of a failure, because that can
# hold patient data (errors/find-errors.awk). The list of the last 24 hours goes to <backup folder>/status/medicuria-errors.status, which the
# Server page and the notices of reliability-core read (ServerErrors, ServerWatch).
# Settings, from the environment or the installation settings (MEDICURIA_HOSPITAL_ENV, hospital-settings.sh):
#   MEDICURIA_BACKUP_HOST_DIR     the folder the platform may look in; without it, MEDICURIA_BACKUP_DIR
#   MEDICURIA_ERROR_RECEIVER_DSN  optional: the address (DSN) of a receiver inside the hospital, see compose.errors.yaml. Empty = off. An address
#                                 outside a private network is refused: nothing about the hospital leaves it.
#   MEDICURIA_ERROR_STATE_DIR     default ~/.medicuria-errors
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd -P)"
CURRENT="${MEDICURIA_LIVE_ROOT:-/opt/medicuria}/current/deploy/synthetic"
if [ "$(cd "$CURRENT" 2>/dev/null && pwd -P)" = "$HERE" ]; then HERE="$CURRENT"; fi   # the link follows every release
. "$HERE/hospital-settings.sh"; medicuria_load_settings
PROJECT="${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}"
STATE="${MEDICURIA_ERROR_STATE_DIR:-$HOME/.medicuria-errors}"
DSN="${MEDICURIA_ERROR_RECEIVER_DSN:-}"
MARK="# medicuria-error-watch"
export LC_ALL=C
die() { echo "refused: $*" >&2; exit 2; }

private_ip() { [[ "$1" =~ ^(127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)[0-9.]+$ || "$1" == ::1 || "$1" =~ ^[fF][cCdD][0-9a-fA-F]*: ]]; }
# Splits the DSN into URL, KEY and RESOLVE, or says why not. The name is looked up once and curl is held to that address.
receiver() {
  [[ "$DSN" =~ ^(https?)://([A-Za-z0-9]+)@([A-Za-z0-9.-]+)(:([0-9]+))?/([0-9]+)$ ]] || { echo "the DSN is not understood"; return 1; }
  local scheme="${BASH_REMATCH[1]}" host="${BASH_REMATCH[3]}" port="${BASH_REMATCH[5]}" project="${BASH_REMATCH[6]}" ip="" a
  KEY="${BASH_REMATCH[2]}"; [ -n "$port" ] || { port=80; [ "$scheme" = http ] || port=443; }
  if [[ "$host" =~ ^[0-9.]+$ ]]; then ip="$host"
  elif [ "$host" = localhost ]; then ip=127.0.0.1
  else ip="$(getent ahosts "$host" 2>/dev/null | awk '{print $1; exit}')"; fi
  [ -n "$ip" ] || { echo "the name of the receiver is not known here"; return 1; }
  private_ip "$ip" || { echo "the receiver is outside the hospital's network"; return 1; }
  a="$ip"; case "$ip" in *:*) a="[$ip]" ;; esac
  RESOLVE="$host:$port:$a"; URL="$scheme://$host:$port/api/$project/envelope/"
}
# Sends the events on standard input, one envelope a line. Stops at the first that is not taken: a receiver that is down costs 3 seconds, not 3 each.
send() {
  local line n=0
  while IFS= read -r line; do
    printf '%b' "$line" | curl -fsS -o /dev/null --noproxy '*' --connect-timeout 2 --max-time 3 --resolve "$RESOLVE" \
      -H 'Content-Type: application/x-sentry-envelope' -H "X-Sentry-Auth: Sentry sentry_version=7, sentry_client=medicuria-error-watch/1, sentry_key=$KEY" \
      -A medicuria-error-watch --data-binary @- "$URL" 2>/dev/null || { echo "the receiver did not take the failures"; return 1; }
    n=$((n + 1))
  done
  [ "$n" -gt 0 ]
}
run_id() { od -An -N12 -tx1 /dev/urandom | tr -d ' \n'; }

need_root() {
  ROOT="${MEDICURIA_BACKUP_HOST_DIR:-${MEDICURIA_BACKUP_DIR:-}}"; ROOT="${ROOT//\\//}"
  [ -n "$ROOT" ] && [ -d "$ROOT" ] || die "MEDICURIA_BACKUP_HOST_DIR is not an existing folder: the platform could not read the list"
}

case "${1:-}" in
  '') ;;
  --test)
    [ -n "$DSN" ] || die "MEDICURIA_ERROR_RECEIVER_DSN is empty: no receiver is used"
    why="$(receiver)" || die "$why"; receiver
    printf '%s\ttest\ttest\tTestFailure\terror-watch.sh\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" | awk -v run="$(run_id)" -v most=1 -f "$HERE/errors/events.awk" | send || exit 1
    echo "The receiver took the test failure."; exit 0 ;;
  --install|--remove)
    command -v crontab >/dev/null 2>&1 || die "this machine has no crontab command"
    # Said now and not every five minutes to nobody. The schedule reads the settings file, so the folder has to be named there.
    if [ "$1" = --install ]; then need_root; grep -qE '^(export )?MEDICURIA_BACKUP_(HOST_)?DIR=' "$MEDICURIA_SETTINGS_FILE" 2>/dev/null || die "MEDICURIA_BACKUP_HOST_DIR is not in $MEDICURIA_SETTINGS_FILE"; fi
    current="$(crontab -l 2>&1)" || case "$current" in *"no crontab"*) current="" ;; *) die "cannot read the current crontab: $current" ;; esac
    others="$(printf '%s\n' "$current" | grep -vF -- "$MARK" || true)"
    ENVFILE="$MEDICURIA_SETTINGS_FILE"
    case "$HERE$STATE$PROJECT$ENVFILE" in *"'"*|*%*|*$'\n'*) die "a path with a quote or a percent sign cannot be scheduled" ;; esac
    line=""
    [ "$1" = --remove ] || line="2-59/5 * * * * PATH=/usr/local/bin:/usr/bin:/bin MEDICURIA_COMPOSE_PROJECT='$PROJECT' MEDICURIA_ERROR_STATE_DIR='$STATE' MEDICURIA_HOSPITAL_ENV='$ENVFILE' nice -n 10 bash '$HERE/error-watch.sh' >/dev/null 2>&1 $MARK"
    { [ -z "$others" ] || printf '%s\n' "$others"; [ -z "$line" ] || printf '%s\n' "$line"; } | crontab - || die "crontab did not accept the change"
    if [ "$1" = --install ]; then echo "Installed: every 5 minutes."
    else
      # Without its file the platform says nothing about failures; with an old one it would say every day that the watch has stopped.
      for root in "${MEDICURIA_BACKUP_HOST_DIR:-}" "${MEDICURIA_BACKUP_DIR:-}"; do [ -z "$root" ] || rm -f -- "${root//\\//}/status/medicuria-errors.status"; done
      echo "Removed: failures are no longer collected."
    fi
    exit 0 ;;
  *) die "unknown option: $1" ;;
esac

need_root
OUT="$ROOT/status"
umask 077; mkdir -p "$STATE" || exit 2
[ -z "$(find "$STATE/lock" -maxdepth 0 -mmin +60 2>/dev/null)" ] || rmdir "$STATE/lock" 2>/dev/null
mkdir "$STATE/lock" 2>/dev/null || exit 0
trap 'rm -f "$STATE/new" "$STATE/list.new"; rmdir "$STATE/lock" 2>/dev/null' EXIT

now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
since="$(head -n 1 "$STATE/since" 2>/dev/null)"
# The first look, and one after a long stop, goes back one hour and not to the beginning of every log.
hour_ago="$(date -u -d "@$(($(date +%s) - 3600))" +%Y-%m-%dT%H:%M:%SZ)"
[[ "$since" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}Z$ ]] && [[ "$since" > "$hour_ago" ]] || since="$hour_ago"

# Stopped containers too: what a service wrote before it ended is the reason it ended.
list="$(docker ps -a --filter "label=com.docker.compose.project=$PROJECT" --format '{{.ID}} {{.Label "com.docker.compose.service"}}')" || { echo "docker does not answer" >&2; exit 1; }
[ -n "$list" ] || die "no container of $PROJECT was found"
: > "$STATE/new"; : > "$STATE/seen.new"
while read -r id service; do
  case "$service" in ''|etcd|haproxy) continue ;; esac
  IFS='|' read -r version restarts oom < <(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}|{{.RestartCount}}|{{.State.OOMKilled}}' "$id" 2>/dev/null </dev/null)
  docker logs --timestamps --since "$since" --until "$now" "$id" 2>&1 </dev/null | awk -v svc="$service" -v ver="${version:-unknown}" -f "$HERE/errors/find-errors.awk" >> "$STATE/new"
  # Docker started it again by itself since the look before: it had ended.
  echo "$id ${restarts:-0} ${oom:-false}" >> "$STATE/seen.new"
  before="$(grep "^$id " "$STATE/seen" 2>/dev/null)"; read -r _ r0 o0 <<<"${before:-$id ${restarts:-0} ${oom:-false}}"
  [ "${restarts:-0}" -le "${r0:-0}" ] 2>/dev/null || printf '%s\t%s\t%.12s\tservice_ended_and_was_restarted\t-\n' "$now" "$service" "${version:-unknown}" >> "$STATE/new"
  [ "${oom:-false}" != true ] || [ "$o0" = true ] || printf '%s\t%s\t%.12s\tstopped_for_lack_of_memory\t-\n' "$now" "$service" "${version:-unknown}" >> "$STATE/new"
done <<<"$list"

oldest="$(date -u -d "@$(($(date +%s) - 86400))" +%Y-%m-%dT%H)"
touch "$STATE/list"
cat "$STATE/list" "$STATE/new" | awk -v oldest="$oldest" -f "$HERE/errors/add-up.awk" | sort > "$STATE/list.new" && mv -f "$STATE/list.new" "$STATE/list" || exit 1
mv -f "$STATE/seen.new" "$STATE/seen"; echo "$now" > "$STATE/since"
# The folder holds no backup and no key, and the platform runs as another user: everybody may read it.
wrong=0
{ mkdir -p -- "$OUT" && chmod 755 "$OUT" 2>/dev/null; { echo "checked=$now"; cat "$STATE/list"; } > "$OUT/medicuria-errors.status.new" \
  && chmod 644 "$OUT/medicuria-errors.status.new" && mv -f -- "$OUT/medicuria-errors.status.new" "$OUT/medicuria-errors.status"; } || { echo "cannot write $OUT/medicuria-errors.status" >&2; wrong=1; }

if [ -n "$DSN" ] && [ -s "$STATE/new" ]; then
  if why="$(receiver)"; then receiver; awk -v run="$(run_id)" -v most=50 -f "$HERE/errors/events.awk" "$STATE/new" | send >&2 || wrong=1
  else echo "not sent: $why" >&2; wrong=1; fi
fi
exit "$wrong"
