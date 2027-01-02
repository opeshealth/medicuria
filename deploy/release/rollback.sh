#!/usr/bin/env bash
# Puts the services back on the images that ran before a deploy. Images only: the database is NEVER rolled back here.
#   deploy/release/rollback.sh --target demo|live [--images-local] [--state <backup-dir>/release-previous-<stamp>.env]
# Without --state the newest release-previous-*.env in the backup dir is used. deploy.sh calls this by itself when a swap fails.
# PREVIOUS_STACK        -> the compose folder those services were started from; used when it is still there, else the folder of this script
# PAYMENT_RULES_NEW=1   -> the database asks for a payment check the earlier clinical service cannot write: payment-rules.sql switches it off
# ACCESS_NOTICES_NEW=1  -> notices about access requests came with that release: they are taken out for the earlier sign-in service
# RIGHTS_BEFORE=<stamp>  -> the rights of the staff accounts were renewed: rights-before.sh puts the earlier ones back, before the services start
# KEEP_SERVICE=<name>    -> a service that runs well and that the migrated database needs: it is not put back
# PREVIOUS_PROFILE=hospital -> that release ran in hospital mode. From hospital mode only such a release is put back, never one of test mode
# PREVIOUS_MODE=images  -> recreate with compose.images.yaml and MEDICURIA_IMAGE_TAG=<PREVIOUS_TAG> (pulled earlier, still on disk)
# PREVIOUS_MODE=local   -> recreate without compose.images.yaml, on the locally built medicuria-synthetic/* images
set -euo pipefail
TARGET=demo; STATE_FILE=
while [ $# -gt 0 ]; do
  case "$1" in
    --target) TARGET=${2:?}; shift 2 ;;
    --images-local) export MEDICURIA_DEPLOY_OFFLINE=1; shift ;;   # no registry is asked, also not for the one-shot steps
    --state) STATE_FILE=${2:?}; shift 2 ;;
    *) sed -n '2,12p' "$0"; exit 2 ;;
  esac
done
HERE=$(cd "$(dirname "$0")" && pwd)
STACK=$(cd "$HERE/../synthetic" && pwd)
export MSYS_NO_PATHCONV=1
if [ "$TARGET" = demo ]; then
  export MEDICURIA_SYNTHETIC_BIND_ADDRESS=0.0.0.0 MEDICURIA_SYNTHETIC_WEB_HOST=medicuria.hospital MEDICURIA_SYNTHETIC_OIDC_PORT=443 \
         MEDICURIA_SYNTHETIC_HTTP_PORT=80 MEDICURIA_E2E_BFF_BACKENDS=1 MEDICURIA_SYNTHETIC_FAILOVER=1 MEDICURIA_SYNTHETIC_PILOT_ROLES=1 \
         MEDICURIA_SYNTHETIC_PATIENT_SCOPE=facility-registered MEDICURIA_BACKUP_HOST_DIR=D:/MedicuriaBackups
  FILES=(compose.yaml compose.e2e.yaml compose.ha.yaml compose.staff-signin.yaml compose.identity.yaml compose.tz-m02.yaml)
  # The demo reads the hospital's time zone from its own setting (compose.tz-m02.yaml, made for the demo only). Without this file the care service
  # finds half a connection among its secrets and refuses to start.
  export MEDICURIA_TZ_FROM_M02=1
  BACKUP_DIR=$MEDICURIA_BACKUP_HOST_DIR
else
  LIVE_ENV=${MEDICURIA_LIVE_ENV:-/opt/medicuria/live.env}
  set -a; # shellcheck disable=SC1090
  . "$LIVE_ENV"; set +a
  FILES=(compose.yaml compose.e2e.yaml compose.live.yaml compose.staff-signin.yaml compose.identity.yaml)
  BACKUP_DIR=${MEDICURIA_LIVE_BACKUP_DIR:-/opt/medicuria/backups}
  # Without it compose.yaml falls back to a folder of the demo, and nobody is told that the nightly backup failed.
  export MEDICURIA_BACKUP_HOST_DIR="${MEDICURIA_BACKUP_HOST_DIR:-$BACKUP_DIR}"
fi
if [ -z "$STATE_FILE" ]; then
  # shellcheck disable=SC2012
  STATE_FILE=$(ls -1t "$BACKUP_DIR"/release-previous-*.env 2>/dev/null | head -n1 || true)
fi
[ -r "$STATE_FILE" ] || { echo "no previous-state file found in $BACKUP_DIR" >&2; exit 1; }
PREVIOUS_MODE=$(sed -n 's/^PREVIOUS_MODE=//p' "$STATE_FILE")
PREVIOUS_TAG=$(sed -n 's/^PREVIOUS_TAG=//p' "$STATE_FILE")
NEW_STACK=$STACK
# shellcheck source=/dev/null
. "$STACK/hospital-guard.sh"
if medicuria_hospital_guard; then
  grep -qx 'PREVIOUS_PROFILE=hospital' "$STATE_FILE" || { echo "refused: this installation is in hospital mode, and the release named in $STATE_FILE ran in test mode. Nothing was changed." >&2; exit 2; }
  FILES+=(compose.hospital.yaml)
elif grep -qx 'PREVIOUS_PROFILE=hospital' "$STATE_FILE"; then
  echo "refused: the release named in $STATE_FILE ran in hospital mode, and the settings do not say MEDICURIA_PROFILE=hospital. Nothing was changed." >&2; exit 2
fi
PREVIOUS_STACK=$(sed -n 's/^PREVIOUS_STACK=//p' "$STATE_FILE")
if [ -n "$PREVIOUS_STACK" ] && [ -f "$PREVIOUS_STACK/compose.yaml" ]; then STACK=$PREVIOUS_STACK; fi
STATE_FILE=$(cd "$(dirname "$STATE_FILE")" && pwd)/$(basename "$STATE_FILE")   # read after the change of folder below
echo "rollback from $STATE_FILE: mode=$PREVIOUS_MODE ${PREVIOUS_TAG}"

PROJECT=${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}
export MEDICURIA_SYNTHETIC_PROJECT=$PROJECT
# Two optional files that follow from the machine itself: the named database volume once the database was moved to it (never with the failover
# set), and the second backup place when the hospital has one.
case " ${FILES[*]} " in *" compose.ha.yaml "*) ;; *)
  if docker volume inspect "${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}_pgdata" >/dev/null 2>&1; then FILES+=(compose.pgdata.yaml); fi ;;
esac
if [ -n "${MEDICURIA_BACKUP_NETWORK_DIR:-}" ]; then FILES+=(compose.backup-share.yaml); fi
if [ -n "${MEDICURIA_BACKUP_OFFSITE_DIR:-}" ]; then FILES+=(compose.backup-offsite.yaml); fi
if [ "${MEDICURIA_MEMORY_LIMITS:-0}" = 1 ]; then FILES+=(compose.limits.yaml); fi   # opt-in: the most memory each service may take
if [ "${MEDICURIA_DEPLOY_OFFLINE:-0}" = 1 ]; then export MEDICURIA_IMAGE_PULL=never; fi
DC=(docker compose -p "$PROJECT")
stackfile() { if [ -f "$STACK/$1" ]; then echo "$1"; else echo "$NEW_STACK/$1"; fi; }   # an optional file the earlier release did not have yet
for f in "${FILES[@]}"; do DC+=(-f "$(stackfile "$f")"); done
case "$PREVIOUS_MODE" in
  images) [ -n "$PREVIOUS_TAG" ] || { echo "state has no PREVIOUS_TAG" >&2; exit 1; }
          export MEDICURIA_IMAGE_TAG=$PREVIOUS_TAG; DC+=(-f "$(stackfile compose.images.yaml)") ;;
  local)  ;;
  *) echo "unknown PREVIOUS_MODE '$PREVIOUS_MODE'" >&2; exit 1 ;;
esac
DC+=(--profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
cd "$STACK"

# Each service starts the very image that was recorded: that image gets a name of its own, and the last compose file says so. The tag of the earlier
# release may name another image by now, for example after an attempt that kept a new service.
stamp=$(basename "$STATE_FILE" .env); stamp=${stamp#release-previous-}
RECORDED="$BACKUP_DIR/release-recorded-$stamp.yaml"; GONE=" "
echo "services:" > "$RECORDED"
while IFS='=' read -r key value; do
  svc=${key#IMAGE_}; svc=${svc//_/-}
  if docker tag "${value##*@}" "medicuria-recorded/$svc:$stamp" </dev/null; then printf '  %s: { image: "medicuria-recorded/%s:%s", pull_policy: never }\n' "$svc" "$svc" "$stamp" >> "$RECORDED"
  else GONE+="$svc "; fi
done < <(grep '^IMAGE_' "$STATE_FILE")
[ "$(grep -c . "$RECORDED")" -le 1 ] || DC+=(-f "$RECORDED")

# Only services whose running image differs from the one recorded before the deploy are recreated.
rc=0; RESTART=" "
rights=$(sed -n 's/^RIGHTS_BEFORE=//p' "$STATE_FILE" | tail -n1)
if [ -n "$rights" ]; then
  if "${DC[@]}" run --rm --no-deps -T --entrypoint sh secrets-init -s restore "$rights" < "$HERE/rights-before.sh"; then
    rm -f "$BACKUP_DIR/release-personas-$TARGET.sha256"   # so the next release renews the rights again
    RESTART=" oidc-issuer staff-signin clinical-core "   # they read these files when they start, also when their image did not change
  else echo "WARNING: the new rights are still in the staff accounts: the log and HR refuse the staff who got one" >&2; rc=1; fi
fi
# The notices about access requests came with that release (deploy.sh wrote it down). The earlier sign-in service would word them as a new staff account.
if grep -q '^ACCESS_NOTICES_NEW=1' "$STATE_FILE" && ! grep -qxF "KEEP_SERVICE=staff-signin" "$STATE_FILE"; then
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c \
    'PGPASSWORD=$(cat /run/medicuria/postgres_password) exec psql -X -q -v ON_ERROR_STOP=1 -h postgres -U postgres -d identity_synthetic_test -c "DROP TRIGGER IF EXISTS access_request_waits ON medicuria_identity.grant_requests; DROP TRIGGER IF EXISTS access_request_decided ON medicuria_identity.grant_requests"' </dev/null \
    || { echo "WARNING: a request for access is still announced, and the earlier sign-in service words it as a new staff account" >&2; rc=1; }
fi
# An issuer from 23 December 2026 on writes "mfa":false, which an earlier clinical-core refuses: with that pair nobody can open a patient.
# So the issuer goes back first, it is never kept without the new clinical-core, and clinical-core stays when the issuer did not go back.
ISSUER_BACK=1; CLINICAL_NEW=0
image_now() { local id; id=$("${DC[@]}" ps -q "$1" 2>/dev/null | head -n1 || true); if [ -n "$id" ]; then docker inspect -f '{{.Image}}' "$id"; else echo none; fi; }
while IFS='=' read -r key value; do
  case "$key" in IMAGE_*) ;; *) continue ;; esac
  svc=${key#IMAGE_}; svc=${svc//_/-}; want=${value##*@}; cur=$(image_now "$svc")
  if [ "$svc" = oidc-issuer ] && grep -qxF "KEEP_SERVICE=oidc-issuer" "$STATE_FILE" && ! grep -qxF "KEEP_SERVICE=clinical-core" "$STATE_FILE"; then
    echo "REFUSED: KEEP_SERVICE=oidc-issuer without KEEP_SERVICE=clinical-core. The earlier clinical-core refuses every token of the new issuer; the issuer goes back too." >&2
  elif [ "$svc" = clinical-core ] && [ "$ISSUER_BACK" = 0 ] && [ "$cur" != "$want" ]; then
    CLINICAL_NEW=1
    echo "REFUSED: clinical-core stays on the new version, because the issuer did not go back and the earlier clinical-core would refuse everybody. Repair oidc-issuer, then run this again." >&2; rc=1; continue
  elif grep -qxF "KEEP_SERVICE=$svc" "$STATE_FILE"; then echo "-- $svc stays on the new version: the database now needs it"; continue; fi
  if [ "$cur" = "$want" ]; then
    case "$RESTART" in *" $svc "*) ;; *) continue ;; esac
    echo "-- restart $svc (it runs the recorded image and reads its files again)"; back=(docker restart "$("${DC[@]}" ps -q "$svc" | head -n1)")
  else
    case "$GONE" in *" $svc "*) echo "WARNING: $svc is not put back: its recorded image $want is no longer on this machine" >&2; rc=1; [ "$svc" != oidc-issuer ] || ISSUER_BACK=0; continue ;; esac
    echo "-- restore $svc (was ${value%@*})"; back=("${DC[@]}" up -d --no-build --no-deps --force-recreate --pull never "$svc")
  fi
  "${back[@]}" </dev/null || { rc=1; [ "$svc" != oidc-issuer ] || ISSUER_BACK=0; continue; }
  bash ./readiness.sh --wait 600 "$svc" </dev/null || { rc=1; [ "$svc" != oidc-issuer ] || ISSUER_BACK=0; }
  now=$(image_now "$svc")
  [ "$now" = "$want" ] || { echo "WARNING: $svc now runs $now, not the recorded $want" >&2; rc=1; }
done < <(grep '^IMAGE_oidc_issuer=' "$STATE_FILE"; grep -v '^IMAGE_oidc_issuer=' "$STATE_FILE")
# After the issuer: the operations rows may hold more than a sign-in carries, never less.
if [ "$RESTART" != " " ]; then
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh seed /init/refresh-ops-grants.sh </dev/null || { echo "WARNING: the operations rights were not put back" >&2; rc=1; }
fi
if grep -q '^PAYMENT_RULES_NEW=1' "$STATE_FILE" && ! grep -qxF "KEEP_SERVICE=clinical-core" "$STATE_FILE" && [ "$CLINICAL_NEW" = 0 ]; then   # the new clinical service writes the checks itself
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c \
    'PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -X -q -h postgres -U postgres -d clinical_synthetic_test -v mode=off -f -' < "$HERE/payment-rules.sql" \
    || { echo "WARNING: the payment rules are still on: samples, scans and discharges are refused until they are switched off" >&2; rc=1; }
fi
if [ "$PREVIOUS_MODE" = images ]; then
  sed -i "s/^DEPLOYED_TAG=.*/DEPLOYED_TAG=$PREVIOUS_TAG/" "$BACKUP_DIR/release-state-$TARGET.env" 2>/dev/null || true
else
  rm -f "$BACKUP_DIR/release-state-$TARGET.env"
fi
echo "rollback finished rc=$rc. The DATABASE WAS NOT ROLLED BACK. If the new migrations must be undone, restore the pre-release dump"
echo "named in the deploy log (pre-release-*.sql.gz or .sql.gz.enc in $BACKUP_DIR) deliberately, following deploy/recovery."
exit "$rc"
