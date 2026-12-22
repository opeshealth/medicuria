#!/usr/bin/env bash
# Puts the services back on the images that ran before a deploy. Images only: the database is NEVER rolled back here.
#   deploy/release/rollback.sh --target demo|live [--state <backup-dir>/release-previous-<stamp>.env]
# Without --state the newest release-previous-*.env in the backup dir is used. deploy.sh calls this by itself when a swap fails.
# PREVIOUS_MODE=images  -> recreate with compose.images.yaml and MEDICURIA_IMAGE_TAG=<PREVIOUS_TAG> (pulled earlier, still on disk)
# PREVIOUS_MODE=local   -> recreate without compose.images.yaml, on the locally built medicuria-synthetic/* images
set -euo pipefail
TARGET=demo; STATE_FILE=
while [ $# -gt 0 ]; do
  case "$1" in
    --target) TARGET=${2:?}; shift 2 ;;
    --state) STATE_FILE=${2:?}; shift 2 ;;
    *) sed -n '2,6p' "$0"; exit 2 ;;
  esac
done
HERE=$(cd "$(dirname "$0")" && pwd)
STACK=$(cd "$HERE/../synthetic" && pwd)
export MSYS_NO_PATHCONV=1
if [ "$TARGET" = demo ]; then
  export MEDICURIA_SYNTHETIC_BIND_ADDRESS=0.0.0.0 MEDICURIA_SYNTHETIC_WEB_HOST=medicuria.hospital MEDICURIA_SYNTHETIC_OIDC_PORT=443 \
         MEDICURIA_SYNTHETIC_HTTP_PORT=80 MEDICURIA_E2E_BFF_BACKENDS=1 MEDICURIA_SYNTHETIC_FAILOVER=1 MEDICURIA_SYNTHETIC_PILOT_ROLES=1 \
         MEDICURIA_SYNTHETIC_PATIENT_SCOPE=facility-registered MEDICURIA_BACKUP_HOST_DIR=D:/MedicuriaBackups
  FILES=(compose.yaml compose.e2e.yaml compose.ha.yaml compose.staff-signin.yaml compose.identity.yaml)
  BACKUP_DIR=$MEDICURIA_BACKUP_HOST_DIR
else
  LIVE_ENV=${MEDICURIA_LIVE_ENV:-/opt/medicuria/live.env}
  set -a; # shellcheck disable=SC1090
  . "$LIVE_ENV"; set +a
  FILES=(compose.yaml compose.e2e.yaml compose.live.yaml compose.staff-signin.yaml compose.identity.yaml)
  BACKUP_DIR=${MEDICURIA_LIVE_BACKUP_DIR:-/opt/medicuria/backups}
fi
if [ -z "$STATE_FILE" ]; then
  # shellcheck disable=SC2012
  STATE_FILE=$(ls -1t "$BACKUP_DIR"/release-previous-*.env 2>/dev/null | head -n1 || true)
fi
[ -r "$STATE_FILE" ] || { echo "no previous-state file found in $BACKUP_DIR" >&2; exit 1; }
PREVIOUS_MODE=$(sed -n 's/^PREVIOUS_MODE=//p' "$STATE_FILE")
PREVIOUS_TAG=$(sed -n 's/^PREVIOUS_TAG=//p' "$STATE_FILE")
echo "rollback from $STATE_FILE: mode=$PREVIOUS_MODE ${PREVIOUS_TAG}"

PROJECT=${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}
export MEDICURIA_SYNTHETIC_PROJECT=$PROJECT
# Two optional files that follow from the machine itself: the named database volume once the database was moved to it (never with the failover
# set), and the second backup place when the hospital has one.
case " ${FILES[*]} " in *" compose.ha.yaml "*) ;; *)
  if docker volume inspect "${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}_pgdata" >/dev/null 2>&1; then FILES+=(compose.pgdata.yaml); fi ;;
esac
if [ -n "${MEDICURIA_BACKUP_NETWORK_DIR:-}" ]; then FILES+=(compose.backup-share.yaml); fi
DC=(docker compose -p "$PROJECT")
for f in "${FILES[@]}"; do DC+=(-f "$f"); done
case "$PREVIOUS_MODE" in
  images) [ -n "$PREVIOUS_TAG" ] || { echo "state has no PREVIOUS_TAG" >&2; exit 1; }
          export MEDICURIA_IMAGE_TAG=$PREVIOUS_TAG; DC+=(-f compose.images.yaml) ;;
  local)  ;;
  *) echo "unknown PREVIOUS_MODE '$PREVIOUS_MODE'" >&2; exit 1 ;;
esac
DC+=(--profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
cd "$STACK"

# Only services whose running image differs from the one recorded before the deploy are recreated.
rc=0
while IFS='=' read -r key value; do
  case "$key" in IMAGE_*) ;; *) continue ;; esac
  svc=${key#IMAGE_}; svc=${svc//_/-}
  want=${value##*@}
  id=$("${DC[@]}" ps -q "$svc" 2>/dev/null | head -n1 || true)
  cur=$([ -n "$id" ] && docker inspect -f '{{.Image}}' "$id" || echo none)
  [ "$cur" = "$want" ] && continue
  echo "-- restore $svc (was ${value%@*})"
  "${DC[@]}" up -d --no-build --no-deps --force-recreate --pull never "$svc" || { rc=1; continue; }
  bash ./readiness.sh --wait 600 "$svc" || rc=1
  now=$(docker inspect -f '{{.Image}}' "$("${DC[@]}" ps -q "$svc" | head -n1)")
  [ "$now" = "$want" ] || { echo "WARNING: $svc now runs $now, not the recorded $want (tag moved?)" >&2; rc=1; }
done < "$STATE_FILE"
if [ "$PREVIOUS_MODE" = images ]; then
  sed -i "s/^DEPLOYED_TAG=.*/DEPLOYED_TAG=$PREVIOUS_TAG/" "$BACKUP_DIR/release-state-$TARGET.env" 2>/dev/null || true
else
  rm -f "$BACKUP_DIR/release-state-$TARGET.env"
fi
echo "rollback finished rc=$rc. The DATABASE WAS NOT ROLLED BACK. If the new migrations must be undone, restore the pre-release dump"
echo "named in the deploy log (pre-release-*.sql.gz or .sql.gz.enc in $BACKUP_DIR) deliberately, following deploy/recovery."
exit "$rc"
