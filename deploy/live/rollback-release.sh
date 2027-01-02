#!/usr/bin/env bash
# Puts live back on the images kept as :pre-<sha> before release <sha> was deployed. Images only: the database is NOT restored.
#   bash deploy/live/rollback-release.sh <sha-that-was-deployed> [--images-local]
# It never asks a registry: the :pre-<sha> images exist on this server only.
# Use it when deploy-release.sh finished but the release must be undone later. (A deploy that fails rolls itself back.)
set -euo pipefail
SHA=${1:?usage: rollback-release.sh <full sha of the release to undo>}
HERE=$(cd "$(dirname "$0")" && pwd)
STACK=$(cd "$HERE/../synthetic" && pwd)
LIVE_ENV=${MEDICURIA_LIVE_ENV:-/opt/medicuria/live.env}
PROJECT=${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}
set -a; # shellcheck disable=SC1090
. "$LIVE_ENV"; set +a
case "${2:-}" in ''|--images-local) ;; *) echo "unknown argument: $2" >&2; exit 2 ;; esac
# The folder of the nightly backup, as in deploy/release/deploy.sh.
export MEDICURIA_BACKUP_HOST_DIR="${MEDICURIA_BACKUP_HOST_DIR:-${MEDICURIA_LIVE_BACKUP_DIR:-/opt/medicuria/backups}}"
export MEDICURIA_IMAGE_PULL=never MEDICURIA_IMAGE_TAG="pre-$SHA" MEDICURIA_SYNTHETIC_PROJECT=$PROJECT
cd "$STACK"
# shellcheck source=/dev/null
. ./hospital-guard.sh
HOSPITAL=(); if medicuria_hospital_guard; then HOSPITAL=(-f compose.hospital.yaml); fi
DC=(docker compose -p "$PROJECT" -f compose.yaml -f compose.e2e.yaml -f compose.live.yaml -f compose.staff-signin.yaml -f compose.identity.yaml
    ${HOSPITAL[@]+"${HOSPITAL[@]}"} -f compose.images.yaml --profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
# The named database volume (once the database was moved to it) and the second backup place, as in deploy/release/deploy.sh.
if docker volume inspect "${PROJECT}_pgdata" >/dev/null 2>&1; then DC+=(-f compose.pgdata.yaml); fi
if [ -n "${MEDICURIA_BACKUP_NETWORK_DIR:-}" ]; then DC+=(-f compose.backup-share.yaml); fi
if [ -n "${MEDICURIA_BACKUP_OFFSITE_DIR:-}" ] && [ -f compose.backup-offsite.yaml ]; then DC+=(-f compose.backup-offsite.yaml); fi
if [ "${MEDICURIA_MEMORY_LIMITS:-0}" = 1 ] && [ -f compose.limits.yaml ]; then DC+=(-f compose.limits.yaml); fi
# What deploy.sh wrote down when it deployed that release: services the migrated database needs, and whether the payment rules came with it.
notes=$(grep -lF "before deploying $SHA" "${MEDICURIA_LIVE_BACKUP_DIR:-/opt/medicuria/backups}"/release-previous-*.env 2>/dev/null || true)
noted() { [ -n "$notes" ] && tr '\n' '\0' <<<"$notes" | xargs -0 cat 2>/dev/null | grep -xF "$1" >/dev/null; }
# From hospital mode only to a release that ran in hospital mode, and the other way round.
if noted "PREVIOUS_PROFILE=hospital"; then [ "${#HOSPITAL[@]}" -gt 0 ]; else [ "${#HOSPITAL[@]}" -eq 0 ]; fi \
  || { echo "refused: the release before $SHA ran in the other mode (hospital or test) than this installation now. Nothing was changed." >&2; exit 2; }
rc=0; RESTART=" "
rights=$([ -z "$notes" ] || tr '\n' '\0' <<<"$notes" | xargs -0 cat 2>/dev/null | sed -n 's/^RIGHTS_BEFORE=//p' | sort | tail -n1)
if [ -n "$rights" ]; then
  if "${DC[@]}" run --rm --no-deps -T --entrypoint sh secrets-init -s restore "$rights" < "$HERE/../release/rights-before.sh"; then
    RESTART=" oidc-issuer staff-signin "; rm -f "${MEDICURIA_LIVE_BACKUP_DIR:-/opt/medicuria/backups}/release-personas-live.sha256"   # so the next release renews the rights again
  else echo "WARNING: the new rights are still in the staff accounts: the log and HR refuse the staff who got one" >&2; rc=1; fi
fi
# The notices about access requests came with that release (deploy.sh wrote it down). The earlier sign-in service would word them as a new staff account.
if noted "ACCESS_NOTICES_NEW=1" && ! noted "KEEP_SERVICE=staff-signin"; then
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c \
    'PGPASSWORD=$(cat /run/medicuria/postgres_password) exec psql -X -q -v ON_ERROR_STOP=1 -h postgres -U postgres -d identity_synthetic_test -c "DROP TRIGGER IF EXISTS access_request_waits ON medicuria_identity.grant_requests; DROP TRIGGER IF EXISTS access_request_decided ON medicuria_identity.grant_requests"' </dev/null \
    || { echo "WARNING: a request for access is still announced, and the earlier sign-in service words it as a new staff account" >&2; rc=1; }
fi
# An issuer from 23 December 2026 on writes "mfa":false, which an earlier clinical-core refuses: with that pair nobody can open a patient.
# So the issuer goes back first, it is never kept without the new clinical-core, and clinical-core stays when the issuer did not go back.
ISSUER_BACK=1; CLINICAL_NEW=0; running=$("${DC[@]}" ps --services --status running)
for svc in $(grep -x oidc-issuer <<<"$running" || true) $(grep -vx oidc-issuer <<<"$running" || true); do
  if [ "$svc" = oidc-issuer ] && noted "KEEP_SERVICE=oidc-issuer" && ! noted "KEEP_SERVICE=clinical-core"; then
    echo "REFUSED: KEEP_SERVICE=oidc-issuer without KEEP_SERVICE=clinical-core. The earlier clinical-core refuses every token of the new issuer; the issuer goes back too." >&2
  elif [ "$svc" = clinical-core ] && [ "$ISSUER_BACK" = 0 ]; then
    CLINICAL_NEW=1
    echo "REFUSED: clinical-core stays on the new version, because the issuer did not go back and the earlier clinical-core would refuse everybody. Repair oidc-issuer, then run this again." >&2; rc=1; continue
  elif noted "KEEP_SERVICE=$svc"; then echo "-- $svc stays on the new version: the database now needs it"; continue; fi
  img="ghcr.io/opeshealth/medicuria-$svc:pre-$SHA"
  docker image inspect "$img" >/dev/null 2>&1 || { [ "$svc" != oidc-issuer ] || ISSUER_BACK=0; continue; }
  id=$("${DC[@]}" ps -q "$svc" | head -n1)
  [ "$(docker inspect -f '{{.Image}}' "$id")" = "$(docker image inspect -f '{{.Id}}' "$img")" ] && case "$RESTART" in *" $svc "*) false ;; esac && continue
  echo "-- restore $svc from $img"
  "${DC[@]}" up -d --no-build --no-deps --force-recreate --pull never "$svc" || { rc=1; [ "$svc" != oidc-issuer ] || ISSUER_BACK=0; continue; }
  bash ./readiness.sh --wait 600 "$svc" || { rc=1; [ "$svc" != oidc-issuer ] || ISSUER_BACK=0; }
done
if [ "$RESTART" != " " ]; then
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh seed /init/refresh-ops-grants.sh </dev/null || { echo "WARNING: the operations rights were not put back" >&2; rc=1; }
fi
# Only when that release brought them in (deploy.sh wrote it down): the earlier clinical service cannot write the payment check the database asks for.
if noted "PAYMENT_RULES_NEW=1" && ! noted "KEEP_SERVICE=clinical-core" && [ "$CLINICAL_NEW" = 0 ]; then   # the new clinical service writes the checks itself
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c \
    'PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -X -q -h postgres -U postgres -d clinical_synthetic_test -v mode=off -f -' < "$HERE/../release/payment-rules.sql" \
    || { echo "WARNING: the payment rules are still on: samples, scans and discharges are refused until they are switched off" >&2; rc=1; }
fi
# What runs now, so that a later release that fails comes back to this and not to the release undone here.
sed -i "s/^DEPLOYED_TAG=$SHA\$/DEPLOYED_TAG=pre-$SHA/" "${MEDICURIA_LIVE_BACKUP_DIR:-/opt/medicuria/backups}/release-state-live.env" 2>/dev/null || true
echo "rollback finished rc=$rc. The database was NOT restored; pre-release dumps are in /opt/medicuria/backups."
exit "$rc"
