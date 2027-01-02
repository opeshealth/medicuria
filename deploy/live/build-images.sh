#!/usr/bin/env bash
# Makes the images of one release on the live server itself, because no registry token is kept there. Run it from the release folder of that commit:
#   bash deploy/live/build-images.sh <full-sha> [image ...]
# An image whose source is the same as in the release its running container was built from gets the new tag, nothing more. The others are built one at a time.
# It starts, stops and changes no container and moves no tag that is in use. It stops when memory or disk runs short; run it again and it goes on where it
# stopped. deploy-release.sh <sha> --images-local then uses the images, after checking the commit written in each.
set -euo pipefail
SHA=${1:-}
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { sed -n '3p' "$0" | sed 's/^# *//' >&2; exit 2; }
shift
HERE=$(cd "$(dirname "$0")" && pwd); REPO=$(cd "$HERE/../.." && { pwd -W 2>/dev/null || pwd; }); REG="$REPO/registers/published-images.json"
export MSYS_NO_PATHCONV=1   # the folder is written as D:/... on Windows (pwd -W): git and docker there do not read /d/...
die() { echo "FAILED: $*" >&2; exit 1; }
if [ -f "$REPO/.release-sha" ]; then [ "$(tr -d '\r\n' < "$REPO/.release-sha")" = "$SHA" ] || die "$REPO is release $(cat "$REPO/.release-sha"), not $SHA"
elif git -C "$REPO" rev-parse HEAD >/dev/null 2>&1; then
  [ "$(git -C "$REPO" rev-parse HEAD)" = "$SHA" ] && [ -z "$(git -C "$REPO" status --porcelain)" ] || die "$REPO is not a clean checkout of $SHA"
else die "$REPO does not say which commit it is: write the commit in $REPO/.release-sha when it is unpacked"; fi

bash "$HERE/../release/release-files.sh" check "$REPO" || die "commit the files above first"

LIVE_ENV=${MEDICURIA_LIVE_ENV:-/opt/medicuria/live.env}
[ -r "$LIVE_ENV" ] || die "cannot read $LIVE_ENV"
set -a; # shellcheck disable=SC1090
. "$LIVE_ENV"; set +a
# shellcheck source=/dev/null
. "$HERE/../release/image-source.sh"
PROJECT=${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}
export MEDICURIA_REVISION=$SHA MEDICURIA_SYNTHETIC_PROJECT=$PROJECT
MIN_MB=${MEDICURIA_BUILD_MIN_FREE_MB:-1200}; MIN_GB=${MEDICURIA_BUILD_MIN_FREE_GB:-12}; EVERY=${MEDICURIA_BUILD_WATCH_SECONDS:-5}
WORK=$(mktemp -d); JOB=""
trap '[ -z "$JOB" ] || kill "$JOB" 2>/dev/null || true; rm -rf -- "$WORK"' EXIT
trap 'exit 130' INT TERM HUP

# The failover database image belongs to the demo; live has one ordinary database server.
mapfile -t ALL < <(awk -F'"' '$2=="image"{sub(/.*medicuria-/,"",$4); print $4}' "$REG" | grep -vx pg-ha)
[ "${#ALL[@]}" -gt 0 ] || die "no images in $REG"
WANT=("$@"); [ "$#" -gt 0 ] || WANT=("${ALL[@]}")
for i in "${WANT[@]}"; do grep -qxF -- "$i" <<<"$(printf '%s\n' "${ALL[@]}")" || die "no image $i. There are: ${ALL[*]}"; done

# The compose files and settings of live. The names of the images are changed for the build only: live runs from medicuria-synthetic/* and those stay.
{ echo "services:"
  for i in "${ALL[@]}"; do [ "$i" != migrator ] || continue
    printf '  %s:\n    image: %s%s:%s\n' "$i" "$IMAGE_PREFIX" "$i" "$SHA"
    # The type check needs memory this server does not have; it ran in the checks of the commit.
    [ "$i" != web ] || printf '    build: { args: { MEDICURIA_TYPES_CHECKED: "1", MEDICURIA_BUILD_HEAP_MB: "2048" } }\n'
  done; } > "$WORK/names.yaml"
cd "$REPO/deploy/synthetic"
DC=(docker compose -p "$PROJECT" -f compose.yaml -f compose.e2e.yaml -f compose.live.yaml -f compose.staff-signin.yaml -f compose.identity.yaml -f "$WORK/names.yaml"
    --profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
"${DC[@]}" config -q || die "the compose files do not fit together"
DISK=$(docker info -f '{{.DockerRootDir}}' 2>/dev/null || true); [ -d "$DISK" ] || DISK=$REPO

short() { # says what runs short, or nothing
  local mb gb
  mb=$(awk '/^MemAvailable:/{print int($2/1024)}' "${MEDICURIA_MEMINFO:-/proc/meminfo}" 2>/dev/null || true); gb=$(df -Pk "$DISK" | awk 'NR==2{print int($4/1048576)}')
  [ -z "$mb" ] || [ "$mb" -ge "$MIN_MB" ] || { echo "only $mb MB of memory free (needs $MIN_MB)"; return; }
  [ "$gb" -ge "$MIN_GB" ] || echo "only $gb GB of disk free (needs $MIN_GB)"
}
stop_short() { echo "$1: STOPPED, $2. Run the same command again later; finished images are kept."; exit 1; }
running_image() { # <image>: the image a running container of that service uses
  local id
  id=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$1" --filter label=com.docker.compose.oneoff=False | head -n1)
  [ -z "$id" ] || docker inspect -f '{{.Image}}' "$id"
}
build() { # nice is for this command; the work itself is done by the Docker server
  case "$1" in
    migrator) exec nice -n 15 docker build -f "$REPO/deploy/production/images/migrator/Dockerfile" --build-arg "MEDICURIA_REVISION=$SHA" -t "$IMAGE_PREFIX$1:$SHA" "$REPO" ;;
    *) exec nice -n 15 "${DC[@]}" build "$1" ;;
  esac
}
for i in "${WANT[@]}"; do
  ref=$IMAGE_PREFIX$i:$SHA; since=$SECONDS
  if docker image inspect "$ref" >/dev/null 2>&1; then
    if made_here "$i" "$ref"; then echo "$i: already there"; continue; fi
    [ -z "$(docker ps -aq --filter "ancestor=$ref")" ] || die "$i: $ref is in use and was not made from this commit; nothing was changed"
  fi
  now=$(running_image "$i")
  if [ -n "$now" ] && made_here "$i" "$now"; then
    docker tag "$now" "$ref"; echo "$i: unchanged, the running image is used (made from $(revision_of "$now" | tr -d '\r'))"; continue
  fi
  why=$(short); [ -z "$why" ] || stop_short "$i" "$why"
  build "$i" > "$WORK/log" 2>&1 & JOB=$!
  while kill -0 "$JOB" 2>/dev/null; do
    why=$(short); if [ -n "$why" ]; then kill "$JOB" 2>/dev/null || true; wait "$JOB" 2>/dev/null || true; JOB=""; stop_short "$i" "$why"; fi
    sleep "$EVERY"
  done
  if wait "$JOB"; then JOB=""; else JOB=""; tail -n 30 "$WORK/log" >&2; die "$i was not built"; fi
  made_here "$i" "$ref" || die "$i was built but does not carry the commit $SHA"
  echo "$i: built in $((SECONDS-since)) s"
done
echo "done: ${#WANT[@]} image(s) of $SHA. No container was touched."
