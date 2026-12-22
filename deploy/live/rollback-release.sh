#!/usr/bin/env bash
# Puts live back on the images kept as :pre-<sha> before release <sha> was deployed. Images only: the database is NOT restored.
#   bash deploy/live/rollback-release.sh <sha-that-was-deployed>
# Use it when deploy-release.sh finished but the release must be undone later. (A deploy that fails rolls itself back.)
set -euo pipefail
SHA=${1:?usage: rollback-release.sh <full sha of the release to undo>}
HERE=$(cd "$(dirname "$0")" && pwd)
STACK=$(cd "$HERE/../synthetic" && pwd)
LIVE_ENV=${MEDICURIA_LIVE_ENV:-/opt/medicuria/live.env}
PROJECT=${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}
set -a; # shellcheck disable=SC1090
. "$LIVE_ENV"; set +a
export MEDICURIA_IMAGE_TAG="pre-$SHA" MEDICURIA_SYNTHETIC_PROJECT=$PROJECT
cd "$STACK"
DC=(docker compose -p "$PROJECT" -f compose.yaml -f compose.e2e.yaml -f compose.live.yaml -f compose.staff-signin.yaml -f compose.identity.yaml
    -f compose.images.yaml --profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
# The named database volume (once the database was moved to it) and the second backup place, as in deploy/release/deploy.sh.
if docker volume inspect "${PROJECT}_pgdata" >/dev/null 2>&1; then DC+=(-f compose.pgdata.yaml); fi
if [ -n "${MEDICURIA_BACKUP_NETWORK_DIR:-}" ]; then DC+=(-f compose.backup-share.yaml); fi
rc=0
for svc in $("${DC[@]}" ps --services --status running); do
  img="ghcr.io/opeshealth/medicuria-$svc:pre-$SHA"
  docker image inspect "$img" >/dev/null 2>&1 || continue
  id=$("${DC[@]}" ps -q "$svc" | head -n1)
  [ "$(docker inspect -f '{{.Image}}' "$id")" = "$(docker image inspect -f '{{.Id}}' "$img")" ] && continue
  echo "-- restore $svc from $img"
  "${DC[@]}" up -d --no-build --no-deps --force-recreate --pull never "$svc" || { rc=1; continue; }
  bash ./readiness.sh --wait 600 "$svc" || rc=1
done
echo "rollback finished rc=$rc. The database was NOT restored; pre-release dumps are in /opt/medicuria/backups."
exit "$rc"
