#!/usr/bin/env bash
# Live (app.medicuria.com) deploy of one commit from PREBUILT GHCR images. Runs ON the server; nothing is compiled there.
#   bash deploy/live/deploy-release.sh <full-sha> [--images-local] [--dry-run | --rehearse ...]
# --images-local: the images were made here by build-images.sh; no login, no registry, no token.
# Run it from the release folder of that commit: /opt/medicuria/releases/<sha> (git archive of exactly <sha>, LF endings).
# Order: GHCR login from a token file -> keep the running images as :pre-<sha> -> deploy/release/deploy.sh --target live
#   (pg_dumpall + secrets backup, pull, migrations, swap one service at a time with readiness, overlap where safe,
#    automatic image rollback on failure) -> point /opt/medicuria/current at this release -> prune old :pre-* tags.
# Never runs "docker compose down" and never removes a volume. No secret is printed or stored in the repository.
#
# Server-side inputs (not in git):
#   /opt/medicuria/ghcr.token  read-only GitHub token (scope read:packages), mode 600. Not needed if the packages are public.
#   /opt/medicuria/ghcr.user   the GitHub user name that owns the token (or MEDICURIA_GHCR_USER).
#   /opt/medicuria/live.env    the live settings (read by deploy.sh).
set -euo pipefail
SHA=${1:-}
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "usage: deploy-release.sh <full 40-character sha>" >&2; exit 2; }
shift
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
ROOT=${MEDICURIA_LIVE_ROOT:-/opt/medicuria}
TOKEN_FILE=${MEDICURIA_GHCR_TOKEN_FILE:-$ROOT/ghcr.token}
USER_FILE=${MEDICURIA_GHCR_USER_FILE:-$ROOT/ghcr.user}
PROJECT=${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}
KEEP_PRE=${MEDICURIA_KEEP_PRE_RELEASES:-3}
REG=ghcr.io/opeshealth/medicuria-

# The release folder must be this commit (deploy.sh checks a git checkout itself; a git-archive folder has no .git).
if [ -f "$REPO/.release-sha" ]; then
  [ "$(cat "$REPO/.release-sha")" = "$SHA" ] || { echo "refused: $REPO is release $(cat "$REPO/.release-sha"), not $SHA" >&2; exit 1; }
fi

# ---- 1. registry login (token from a file, never on the command line or in the log)
LOGGED_IN=0
case " $* " in *" --images-local "*) LOCAL=1 ;; *) LOCAL=0 ;; esac
if [ "$LOCAL" = 1 ]; then echo "images made on this server: no registry is asked"
elif [ -r "$TOKEN_FILE" ]; then
  perm=$(stat -c %a "$TOKEN_FILE")
  case "$perm" in 600|400) ;; *) echo "refused: $TOKEN_FILE must be mode 600 or 400 (is $perm)" >&2; exit 1 ;; esac
  user=${MEDICURIA_GHCR_USER:-$(cat "$USER_FILE" 2>/dev/null || true)}
  [ -n "$user" ] || { echo "refused: set MEDICURIA_GHCR_USER or write $USER_FILE" >&2; exit 1; }
  docker login ghcr.io -u "$user" --password-stdin < "$TOKEN_FILE" >/dev/null
  LOGGED_IN=1
else
  echo "no $TOKEN_FILE: pulling anonymously (works only if the GHCR packages are public)"
fi
# shellcheck source=/dev/null
. "$REPO/deploy/release/shielded.sh"
cleanup() { [ "$LOGGED_IN" = 1 ] && docker logout ghcr.io >/dev/null 2>&1 || true; }
trap cleanup EXIT
trap 'exit 129' HUP; trap 'exit 130' INT; trap 'exit 143' TERM   # before deploy.sh runs nothing is changed; while it runs they are handed on to it

# A dry run lists what would happen, a rehearsal works on a copy of its own: no tag, no backup, no link.
case " $* " in *" --dry-run "*|*" --rehearse "*) shielded bash "$REPO/deploy/release/deploy.sh" "$SHA" --target live "$@"; exit ;; esac

# ---- 2. keep what runs now as :pre-<sha>, so rollback never needs a pull or a rebuild and a prune never deletes it
echo "== tagging running images as :pre-$SHA"
for id in $(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.oneoff=False"); do
  svc=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.service"}}' "$id")
  img=$(docker inspect -f '{{.Image}}' "$id")
  case "$(docker inspect -f '{{.Config.Image}}' "$id")" in postgres:*|*pg-ha*) continue ;; esac  # databases are never swapped
  # A second attempt with the same commit keeps the first tag: what ran before the FIRST attempt.
  if docker image inspect "${REG}${svc}:pre-$SHA" >/dev/null 2>&1; then echo "  $svc: kept from the first attempt"; continue; fi
  docker tag "$img" "${REG}${svc}:pre-$SHA" || { echo "FAILED: $svc runs from an image that is no longer on this server, so it has no way back. Recreate it from the release that runs now (docker compose up -d --no-deps --force-recreate $svc), then start again. Nothing was changed." >&2; exit 1; }
  echo "  $svc -> ${REG}${svc}:pre-$SHA"
done

# ---- 3. the shared pull-based deploy (backup first, migrations, one-at-a-time swaps, automatic rollback)
export MEDICURIA_SWAP_MODE=${MEDICURIA_SWAP_MODE:-overlap}
shielded bash "$REPO/deploy/release/deploy.sh" "$SHA" --target live "$@"

# ---- 4. success: move the current link, prune older :pre-* tags (keep the newest $KEEP_PRE releases)
trap '' HUP INT TERM; set +e   # the release is done: a lost terminal must not keep the link on the earlier one
ln -sfn "$REPO" "$ROOT/current" || { echo "FAILED: the link $ROOT/current was not moved; run: ln -sfn $REPO $ROOT/current" >&2; exit 1; }
echo "current -> $REPO"
mapfile -t pres < <(docker images --format '{{.Tag}} {{.CreatedAt}}' "${REG}*" | awk '$1 ~ /^pre-/ {print $1}' | sort -u)
if [ "${#pres[@]}" -gt "$KEEP_PRE" ]; then
  # Order by the release folder's age (newest first); tags whose folder is gone count as oldest.
  mapfile -t ordered < <(for t in "${pres[@]}"; do d="$ROOT/releases/${t#pre-}"; printf '%s %s\n' "$( [ -d "$d" ] && stat -c %Y "$d" || echo 0)" "$t"; done | sort -rn | awk '{print $2}')
  for t in "${ordered[@]:$KEEP_PRE}"; do
    docker images --format '{{.Repository}}:{{.Tag}}' "${REG}*" | grep ":$t\$" | xargs -r docker rmi >/dev/null 2>&1 || true
    echo "pruned tag $t"
  done
fi
echo "== live runs $SHA"
