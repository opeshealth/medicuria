#!/usr/bin/env bash
# Deploys one commit to the demo or to live from PREBUILT images (ghcr.io/opeshealth/medicuria-<image>:<sha>). Nothing is compiled.
#   deploy/release/deploy.sh <full-sha> [--target demo|live] [--baseline-ledger] [--yes]
# Order: preflight -> backup -> pull -> migrations -> swap changed services one at a time -> personas -> post-checks.
# A failure after the first swap runs rollback.sh automatically (images only; the database is never rolled back automatically).
# Never removes a volume. Never runs "docker compose down". Reads no secret into this script's own output.
# The repository checkout this script lives in supplies the compose files and init scripts; it should be at <sha>.
set -euo pipefail

usage() { sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
SHA=${1:-}; [ -n "$SHA" ] || usage; shift
TARGET=demo; BASELINE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --target) TARGET=${2:?}; shift 2 ;;
    --baseline-ledger) BASELINE=1; shift ;;
    -h|--help) usage ;;
    *) echo "unknown argument: $1" >&2; usage ;;
  esac
done
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "refused: give the full 40-character git sha" >&2; exit 2; }
case "$TARGET" in demo|live) ;; *) echo "refused: --target demo|live" >&2; exit 2 ;; esac

HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
STACK="$REPO/deploy/synthetic"
export MSYS_NO_PATHCONV=1
START=$(date +%s)
step() { printf '\n== [%s +%ss] %s\n' "$(date +%H:%M:%S)" "$(( $(date +%s) - START ))" "$*"; }
die() { echo "FAILED: $*" >&2; exit 1; }

# ---------------------------------------------------------------- environment of the target
if [ "$TARGET" = demo ]; then
  # AGENTS.md section 7, exactly.
  export MEDICURIA_SYNTHETIC_BIND_ADDRESS=0.0.0.0 MEDICURIA_SYNTHETIC_WEB_HOST=medicuria.hospital MEDICURIA_SYNTHETIC_OIDC_PORT=443 \
         MEDICURIA_SYNTHETIC_HTTP_PORT=80 MEDICURIA_E2E_BFF_BACKENDS=1 MEDICURIA_SYNTHETIC_FAILOVER=1 MEDICURIA_SYNTHETIC_PILOT_ROLES=1 \
         MEDICURIA_SYNTHETIC_PATIENT_SCOPE=facility-registered MEDICURIA_BACKUP_HOST_DIR=D:/MedicuriaBackups
  FILES=(compose.yaml compose.e2e.yaml compose.ha.yaml compose.staff-signin.yaml compose.identity.yaml compose.images.yaml)
  BACKUP_DIR=${MEDICURIA_BACKUP_HOST_DIR}
  SIGNIN_URL=${MEDICURIA_SIGNIN_URL:-https://medicuria.hospital:13443/staff-signin/}
else
  LIVE_ENV=${MEDICURIA_LIVE_ENV:-/opt/medicuria/live.env}
  [ -r "$LIVE_ENV" ] || die "cannot read $LIVE_ENV"
  set -a; # shellcheck disable=SC1090
  . "$LIVE_ENV"; set +a
  FILES=(compose.yaml compose.e2e.yaml compose.live.yaml compose.staff-signin.yaml compose.identity.yaml compose.images.yaml)
  BACKUP_DIR=${MEDICURIA_LIVE_BACKUP_DIR:-/opt/medicuria/backups}
  SIGNIN_URL=${MEDICURIA_SIGNIN_URL:-https://app.medicuria.com/staff-signin/}
fi
# Two optional files that follow from the machine itself: the named database volume once the database was moved to it (never with the failover
# set), and the second backup place when the hospital has one.
case " ${FILES[*]} " in *" compose.ha.yaml "*) ;; *)
  if docker volume inspect "${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}_pgdata" >/dev/null 2>&1; then FILES+=(compose.pgdata.yaml); fi ;;
esac
if [ -n "${MEDICURIA_BACKUP_NETWORK_DIR:-}" ]; then FILES+=(compose.backup-share.yaml); fi
export MEDICURIA_IMAGE_TAG=$SHA MEDICURIA_REVISION=$SHA
PROJECT=${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}
export MEDICURIA_SYNTHETIC_PROJECT=$PROJECT
PROFILES=(--profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
DC=(docker compose -p "$PROJECT")
for f in "${FILES[@]}"; do DC+=(-f "$f"); done
DC+=("${PROFILES[@]}")
cd "$STACK"

# Long-running services this script may swap, in swap order (identity issuer and sign-in last, the web app at the very end).
SWAPPABLE=(clinical-core operations-core scheduling-core privacy-core analytics-core audit-core clinical-content-core cell-lifecycle-core
  integration-management-core offline-sync-core programmes-core reliability-core referrals-core analytics-feed audit-relay hr-payroll-core
  nutrition-core pharmacy-core m13-feed-relay m07-nutrition-delivery specialty-core insurance-core portal-core oidc-issuer staff-signin tls-edge web)
# Published image names. registers/published-images.json (written by the release workflow) wins when present.
IMAGES=(oidc-issuer clinical-core analytics-core audit-core cell-lifecycle-core clinical-content-core hr-payroll-core nutrition-core
  integration-management-core offline-sync-core programmes-core operations-core pharmacy-core portal-core privacy-core referrals-core
  reliability-core scheduling-core insurance-core specialty-core audit-relay analytics-feed web staff-signin migrator)
REG="$REPO/registers/published-images.json"
if [ -f "$REG" ]; then
  mapfile -t from_reg < <(grep -oE '"medicuria-[a-z0-9-]+"|"(name|service|image)"[[:space:]]*:[[:space:]]*"[a-z0-9-]+"' "$REG" \
    | sed -E 's/.*"([a-z0-9-]+)"$/\1/; s/^medicuria-//' | sort -u)
  [ "${#from_reg[@]}" -gt 0 ] && IMAGES=("${from_reg[@]}")
fi
# Database name -> service folder; the same mapping as deploy/synthetic/init/db-init.sh (dir_for). Keep the two in step.
dir_for() {
  case "$1" in
    analytics_synthetic_test) echo analytics-core ;; audit_synthetic_test) echo audit-core ;; fleet_synthetic_test) echo cell-lifecycle-core ;;
    content_synthetic_test) echo clinical-content-core ;; hr_synthetic_test) echo hr-payroll-core ;; insurance_synthetic_test) echo insurance-core ;;
    specialty_synthetic_test) echo specialty-core ;; integration_synthetic_test) echo integration-management-core ;;
    nutrition_synthetic_test) echo nutrition-core ;; offline_synthetic_test) echo offline-sync-core ;; programmes_synthetic_test) echo programmes-core ;;
    operations_synthetic_test) echo operations-core ;; pharmacy_synthetic_test) echo pharmacy-core ;; portal_synthetic_test) echo portal-core ;;
    privacy_synthetic_test) echo privacy-core ;; referrals_synthetic_test) echo referrals-core ;; reliability_synthetic_test) echo reliability-core ;;
    scheduling_synthetic_test) echo scheduling-core ;; clinical_synthetic_test) echo clinical-core ;; audit_relay_synthetic_test) echo audit-relay ;;
    analytics_feed_synthetic_test) echo analytics-feed ;; *) return 1 ;;
  esac
}

STAMP=$(date +%Y%m%d-%H%M%S)
STATE="$BACKUP_DIR/release-state-$TARGET.env"        # what is deployed now (read by rollback.sh)
PREV_STATE="$BACKUP_DIR/release-previous-$STAMP.env" # what ran before this deploy
SWAPPED=0

on_exit() {
  local rc=$?
  [ "$rc" -eq 0 ] && return
  if [ "$SWAPPED" -gt 0 ]; then
    echo "FAILED after $SWAPPED swap(s): rolling the images back (database NOT rolled back; backup: ${BACKUP_FILE:-none})" >&2
    bash "$HERE/rollback.sh" --target "$TARGET" --state "$PREV_STATE" || echo "ROLLBACK FAILED: run deploy/release/rollback.sh by hand" >&2
  else
    echo "FAILED before any service was swapped; the running system is unchanged. Backup (if taken): ${BACKUP_FILE:-none}" >&2
  fi
  echo "If a migration ran, the database is at the new schema. Restore only on purpose, from ${BACKUP_FILE:-the backup dir}." >&2
}
trap on_exit EXIT

# ---------------------------------------------------------------- 1. preflight
step "1/8 preflight: $TARGET, release $SHA"
command -v docker >/dev/null || die "docker not found"
if command -v git >/dev/null && git -C "$REPO" rev-parse HEAD >/dev/null 2>&1; then
  head=$(git -C "$REPO" rev-parse HEAD)
  [ "$head" = "$SHA" ] || die "the checkout at $REPO is $head, not $SHA (its compose files and init scripts must match the images)"
  git -C "$REPO" diff --quiet -- deploy || die "uncommitted changes under deploy/ in $REPO"
fi
"${DC[@]}" config -q || die "compose files do not render"
missing=()
for img in "${IMAGES[@]}"; do
  docker manifest inspect "ghcr.io/opeshealth/medicuria-$img:$SHA" >/dev/null 2>&1 || missing+=("$img")
done
[ "${#missing[@]}" -eq 0 ] || die "images not published for $SHA: ${missing[*]} (wait for the release workflow)"
echo "images: ${#IMAGES[@]} present"
[ -d "$BACKUP_DIR" ] || die "backup dir $BACKUP_DIR does not exist (created at install, never by this script)"
free_kb() { df -Pk "$1" | awk 'NR==2{print $4}'; }
need=${MEDICURIA_DEPLOY_MIN_FREE_GB:-10}
[ "$(free_kb "$BACKUP_DIR")" -ge $((need*1024*1024)) ] || die "less than ${need} GB free at $BACKUP_DIR"
docker_root=$(docker info -f '{{.DockerRootDir}}' 2>/dev/null || true)
if [ -n "$docker_root" ] && [ -d "$docker_root" ]; then
  [ "$(free_kb "$docker_root")" -ge $((need*1024*1024)) ] || die "less than ${need} GB free for docker at $docker_root"
fi
# Previous state, for rollback: the image each running service uses now.
{
  echo "# written by deploy.sh $STAMP before deploying $SHA"
  for s in "${SWAPPABLE[@]}"; do
    id=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$s" --filter "label=com.docker.compose.oneoff=False" | head -n1)
    [ -n "$id" ] && echo "IMAGE_${s//-/_}=$(docker inspect -f '{{.Config.Image}}@{{.Image}}' "$id")"
  done
} > "$PREV_STATE"
# PREVIOUS_MODE/TAG: "images <sha>" after an image-based deploy, otherwise "local" (images built on this machine).
prev_tag=$(sed -n 's/^DEPLOYED_TAG=//p' "$STATE" 2>/dev/null || true)
if [ -n "$prev_tag" ]; then printf 'PREVIOUS_MODE=images\nPREVIOUS_TAG=%s\n' "$prev_tag" >> "$PREV_STATE"
else echo "PREVIOUS_MODE=local" >> "$PREV_STATE"; fi
echo "previous state: $PREV_STATE"

# ---------------------------------------------------------------- 2. backup
step "2/8 backup to $BACKUP_DIR"
umask 077
# With the passphrase file of the nightly backup both files are encrypted as they are written (same openssl settings as backup-nightly.sh).
# Without it they are written as before, readable for the owner only, and this says so.
SEAL_EXT=""; PASS=""; seal() { cat; }; unseal() { cat -- "$1"; }
if [ -n "${MEDICURIA_BACKUP_PASSPHRASE_FILE:-}" ]; then
  [ -r "$MEDICURIA_BACKUP_PASSPHRASE_FILE" ] || die "cannot read MEDICURIA_BACKUP_PASSPHRASE_FILE"
  command -v openssl >/dev/null || die "openssl not found (needed to encrypt the backup)"
  PASS=$(head -n 1 -- "$MEDICURIA_BACKUP_PASSPHRASE_FILE" | tr -d '\r\n')
  [ "${#PASS}" -ge 20 ] || die "the backup passphrase must be at least 20 characters"
  SEAL_EXT=.enc
  seal() { MEDICURIA_BACKUP_PASSPHRASE="$PASS" openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt -pass env:MEDICURIA_BACKUP_PASSPHRASE; }
  unseal() { MEDICURIA_BACKUP_PASSPHRASE="$PASS" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:MEDICURIA_BACKUP_PASSPHRASE <"$1"; }
else
  echo "note: MEDICURIA_BACKUP_PASSPHRASE_FILE is not set, so this backup is not encrypted"
fi
BACKUP_FILE="$BACKUP_DIR/pre-release-$STAMP-${SHA:0:12}.sql.gz$SEAL_EXT"
# db-init is a postgres:18.6 one-shot that already mounts the admin password; it reaches the current leader through "postgres".
"${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c \
  'PGPASSWORD=$(cat /run/medicuria/postgres_password) pg_dumpall -h postgres -U postgres' | gzip -c | seal > "$BACKUP_FILE"
[ -s "$BACKUP_FILE" ] && unseal "$BACKUP_FILE" | gzip -t || die "database backup is empty or corrupt"
SECRETS_FILE="$BACKUP_DIR/pre-release-$STAMP-${SHA:0:12}-secrets.tar.gz$SEAL_EXT"
docker run --rm -v "${PROJECT}_secrets:/s:ro" --entrypoint tar postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42 \
  czf - -C /s . | seal > "$SECRETS_FILE"
[ -s "$SECRETS_FILE" ] && unseal "$SECRETS_FILE" | gzip -t || die "secrets backup is empty or corrupt"
ls -l "$BACKUP_FILE" "$SECRETS_FILE"
# Every release leaves one full copy. MEDICURIA_DEPLOY_KEEP_BACKUPS=<n> keeps the newest n and removes older ones; unset or 0 keeps them all.
keep=${MEDICURIA_DEPLOY_KEEP_BACKUPS:-0}
case "$keep" in *[!0-9]*) die "MEDICURIA_DEPLOY_KEEP_BACKUPS must be a whole number" ;; esac
if [ "$keep" -gt 0 ]; then
  { ls -1 "$BACKUP_DIR" | grep -E '^pre-release-[0-9]{8}-[0-9]{6}-[0-9a-f]{12}\.sql\.gz(\.enc)?$' | sort -r | tail -n +"$((keep+1))" || true; } | while IFS= read -r old; do
    base=${old%%.sql.gz*}
    for f in "$base.sql.gz" "$base.sql.gz.enc" "$base-secrets.tar.gz" "$base-secrets.tar.gz.enc"; do rm -f -- "$BACKUP_DIR/$f"; done
    echo "removed old release backup $base"
  done
fi

# ---------------------------------------------------------------- 3. pull
step "3/8 pull images"
"${DC[@]}" --profile release pull --quiet
for img in "${IMAGES[@]}"; do docker image inspect "ghcr.io/opeshealth/medicuria-$img:$SHA" >/dev/null || die "pull missed $img"; done
# A tag can be moved after it was published; a digest cannot. The digests pulled are always printed. With MEDICURIA_IMAGE_DIGESTS=<file> (one
# "<image> sha256:<64 hex>" per line, from the release run) every image must be the one in the file, or nothing is swapped.
for img in "${IMAGES[@]}"; do
  got=$(docker image inspect -f '{{join .RepoDigests "\n"}}' "ghcr.io/opeshealth/medicuria-$img:$SHA" | sed -n "s#^ghcr.io/opeshealth/medicuria-$img@##p")
  echo "digest $img ${got:-unknown}" | tr '\n' ' '; echo
  [ -n "${MEDICURIA_IMAGE_DIGESTS:-}" ] || continue
  want=$(awk -v i="$img" '$1==i{print $2}' "$MEDICURIA_IMAGE_DIGESTS")
  [[ "$want" =~ ^sha256:[0-9a-f]{64}$ ]] || die "no digest for $img in $MEDICURIA_IMAGE_DIGESTS"
  grep -qxF "$want" <<<"$got" || die "$img is not the published image: want $want"
done

# ---------------------------------------------------------------- 4. migrations
step "4/8 migrations (ledgered, refuses out-of-order)"
MIG=("${DC[@]}" --profile release run --rm --no-deps -T)
mapfile -t DBS < <("${MIG[@]}" --entrypoint sh migrator -c "cut -d' ' -f1,2 /run/medicuria/role_passwords")
[ "${#DBS[@]}" -gt 0 ] || die "no service databases listed in the secrets volume"
for line in "${DBS[@]}"; do
  read -r db role <<<"$line"
  svc=$(dir_for "$db") || die "unknown database $db (update dir_for in deploy.sh and db-init.sh together)"
  has_ledger=$("${MIG[@]}" -e PGDATABASE="$db" --entrypoint sh migrator -c \
    "PGPASSWORD=\$(cat \$MEDICURIA_MIGRATOR_PASSWORD_FILE) psql -XAtqc \"SELECT to_regclass('medicuria_migrator.applied') IS NOT NULL\"")
  if [ "$has_ledger" != t ]; then
    [ "$BASELINE" = 1 ] || die "$db has no migration ledger (created by db-init). Run once with --baseline-ledger; see deploy/release/README.md"
    # One-time: record the files of the PREVIOUS release as applied, so only the newer ones run. Needs the previous checkout's db/ folder.
    prev=${MEDICURIA_BASELINE_SERVICES:?set MEDICURIA_BASELINE_SERVICES to the services/ folder of the release that is running now}
    echo "-- baseline ledger for $db from $prev/$svc/db"
    {
      echo "CREATE SCHEMA IF NOT EXISTS medicuria_migrator; REVOKE ALL ON SCHEMA medicuria_migrator FROM PUBLIC;"
      echo "CREATE TABLE IF NOT EXISTS medicuria_migrator.applied (file text PRIMARY KEY, sha256 char(64) NOT NULL, applied_at timestamptz NOT NULL DEFAULT clock_timestamp());"
      for f in "$prev/$svc"/db/migration/V[0-9]*.sql "$prev/$svc"/db/runtime-authority/R[0-9]*.sql; do
        [ -f "$f" ] || continue
        rel=${f#"$prev/$svc/db/"}
        printf "INSERT INTO medicuria_migrator.applied(file,sha256) VALUES ('%s','%s') ON CONFLICT DO NOTHING;\n" "$rel" "$(sha256sum "$f" | cut -d' ' -f1)"
      done
    } | "${MIG[@]}" -e PGDATABASE="$db" --entrypoint sh migrator -c \
      'PGPASSWORD=$(cat $MEDICURIA_MIGRATOR_PASSWORD_FILE) psql -Xq -v ON_ERROR_STOP=1 -1 -f -'
  fi
  echo "-- migrate $svc ($db)"
  "${MIG[@]}" -e PGDATABASE="$db" -e MEDICURIA_SERVICE_DIR="$svc" -e MEDICURIA_RUNTIME_ROLE="$role" migrator /opt/medicuria/migrate.sh
done
# The identity database has its own idempotent init (compose.identity.yaml).
"${DC[@]}" run --rm --no-deps identity-init
# The secret with which HR closes and links sign-ins (leaving, new employee). Only this step of the sign-in set-up: staff-signin-init.sh as a whole
# would also rewrite the persona buttons. Without it hr-payroll-core reports sign_in_not_configured.
HRLINK=$("${DC[@]}" run --rm --no-deps -T --entrypoint sh staff-signin-init /init/hr-signin-link.sh)
echo "$HRLINK"

# ---------------------------------------------------------------- 5. swap changed services
step "5/8 swap services whose image changed"
image_of() {
  case "$1" in m13-feed-relay) echo pharmacy-core ;; m07-nutrition-delivery) echo clinical-core ;; tls-edge) echo web ;; *) echo "$1" ;; esac
}
running=" $("${DC[@]}" ps --services --status running | tr '\n' ' ') "
CHANGED=()
for s in "${SWAPPABLE[@]}"; do
  case "$running" in *" $s "*) ;; *) continue ;; esac
  new=$(docker image inspect -f '{{.Id}}' "ghcr.io/opeshealth/medicuria-$(image_of "$s"):$SHA")
  id=$("${DC[@]}" ps -q "$s" | head -n1)
  cur=$(docker inspect -f '{{.Image}}' "$id")
  [ "$cur" = "$new" ] && echo "unchanged $s" || CHANGED+=("$s")
done
# Both read the link secret at start, so a new one swaps them even when their image did not change; the sign-in service first.
case "$HRLINK" in *"link: changed"*)
  REST=()
  for s in ${CHANGED[@]+"${CHANGED[@]}"}; do case "$s" in staff-signin|hr-payroll-core) ;; *) REST+=("$s") ;; esac; done
  CHANGED=(${REST[@]+"${REST[@]}"})
  for s in hr-payroll-core staff-signin; do case "$running" in *" $s "*) CHANGED=("$s" ${CHANGED[@]+"${CHANGED[@]}"}) ;; esac; done ;;
esac
echo "to swap: ${CHANGED[*]:-none}"
# Swap mode (MEDICURIA_SWAP_MODE): "overlap" (default) starts the new container NEXT TO the old one, waits until the new one is
# healthy, takes the old one off the network, lets in-flight requests drain, then stops it, so callers never see the service gone.
# Used only where that is safe: the service has a healthcheck, publishes no host port, and is not in NO_OVERLAP (identity keeps
# sign-in codes and sessions in one process; the workers must never run twice). Everything else, and "recreate" mode, uses the
# classic --force-recreate (a gap of a few seconds to a minute for that one service).
SWAP_MODE=${MEDICURIA_SWAP_MODE:-overlap}
DRAIN=${MEDICURIA_SWAP_DRAIN_SECONDS:-15}
NO_OVERLAP=" oidc-issuer staff-signin tls-edge m13-feed-relay m07-nutrition-delivery analytics-feed audit-relay ${MEDICURIA_SWAP_NO_OVERLAP:-} "
can_overlap() {
  local id=$1 svc=$2
  [ "$SWAP_MODE" = overlap ] || return 1
  case "$NO_OVERLAP" in *" $svc "*) return 1 ;; esac
  [ "$(docker inspect -f '{{if .Config.Healthcheck}}{{len .Config.Healthcheck.Test}}{{else}}0{{end}}' "$id")" != 0 ] || return 1
  [ "$(docker inspect -f '{{len .HostConfig.PortBindings}}' "$id")" = 0 ] || return 1
}
wait_healthy() { # <container id> <seconds>
  local id=$1 until=$((SECONDS+$2)) st
  while [ $SECONDS -lt "$until" ]; do
    st=$(docker inspect -f '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id" 2>/dev/null || echo gone/)
    case "$st" in running/healthy) return 0 ;; exited/*|dead/*|gone/*|*/unhealthy) return 1 ;; esac
    sleep 3
  done
  return 1
}
swap_overlap() { # <service> <old container id>
  local s=$1 old=$2 new net
  "${DC[@]}" up -d --no-build --no-deps --no-recreate --scale "$s=2" "$s"
  new=$("${DC[@]}" ps -q "$s" | grep -v "^${old:0:12}" | head -n1)
  [ -n "$new" ] || return 1
  if ! wait_healthy "$new" 600; then
    echo "new $s container did not become healthy; removing it, the old one keeps serving" >&2
    docker logs --tail 40 "$new" >&2 || true
    docker rm -f "$new" >/dev/null || true
    return 1
  fi
  # Off the network first (out of DNS), drain, then stop: the old container never takes a new request after this point.
  for net in $(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$old"); do
    docker network disconnect "$net" "$old" || true
  done
  sleep "$DRAIN"
  docker stop -t 30 "$old" >/dev/null && docker rm "$old" >/dev/null
}
for s in "${CHANGED[@]}"; do
  SWAPPED=$((SWAPPED+1))
  old=$("${DC[@]}" ps -q "$s" | head -n1)
  if can_overlap "$old" "$s"; then
    echo "-- swap $s (overlap: old keeps serving until the new one is healthy)"
    swap_overlap "$s" "$old" || die "$s: the new container did not become healthy (the old one is still serving)"
  else
    echo "-- swap $s (recreate)"
    "${DC[@]}" up -d --no-build --no-deps --force-recreate "$s"
  fi
  bash ./readiness.sh --wait 600 "$s" || die "$s did not become ready"
done
{
  echo "# written by deploy.sh $STAMP"
  echo "MODE=images"; echo "DEPLOYED_TAG=$SHA"; echo "DEPLOYED_AT=$STAMP"; echo "BACKUP_FILE=$BACKUP_FILE"
} > "$STATE"

# ---------------------------------------------------------------- 6. personas
step "6/8 personas"
PHASH_FILE="$BACKUP_DIR/release-personas-$TARGET.sha256"
phash=$(cat init/personas.catalog init/pilot-roles.catalog | sha256sum | cut -d' ' -f1)
if [ "$(cat "$PHASH_FILE" 2>/dev/null || true)" != "$phash" ]; then
  echo "catalogs changed: refreshing personas"
  "${DC[@]}" run --rm --no-deps --entrypoint sh secrets-init /init/refresh-personas.sh
  SWAPPED=$((SWAPPED+1))
  "${DC[@]}" up -d --no-build --no-deps --force-recreate oidc-issuer
  bash ./readiness.sh --wait 600 oidc-issuer || die "oidc-issuer did not become ready after the persona refresh"
  # clinical-core reads its rights file once, at start: without this the new rights stay refused.
  "${DC[@]}" up -d --no-build --no-deps --force-recreate clinical-core
  bash ./readiness.sh --wait 600 clinical-core || die "clinical-core did not become ready after the persona refresh"
  echo "$phash" > "$PHASH_FILE"
else
  echo "catalogs unchanged"
fi

# ---------------------------------------------------------------- 7. post-checks
step "7/8 post-checks"
code=$(curl -ks -o /dev/null -w '%{http_code}' --max-time 20 "$SIGNIN_URL" || true)
[ "$code" = 200 ] || die "staff sign-in page $SIGNIN_URL answered $code"
echo "sign-in page: 200"
# Optional end-to-end sign-in smoke (a site script that signs in with a test persona); runs when set, never with real credentials here.
if [ -n "${MEDICURIA_SIGNIN_SMOKE:-}" ]; then bash -c "$MEDICURIA_SIGNIN_SMOKE" || die "sign-in smoke failed"; fi
bash ./readiness.sh || die "readiness of the whole stack failed"
unhealthy=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter health=unhealthy | wc -l)
[ "$unhealthy" -eq 0 ] || die "$unhealthy unhealthy container(s)"

# ---------------------------------------------------------------- 8. done
# The director and the administrator receive every urgent alert. Repeatable, no accounts added; a refusal never fails the release.
bash ./set-urgent-alert-receivers.sh --apply || echo "WARNING: the urgent alert receivers were not set. Run: bash deploy/synthetic/set-urgent-alert-receivers.sh --apply"
# Links between services that are missing, in plain words. A finding, never a failure of the release.
bash ./check-links.sh || echo "WARNING: links between services are missing (see above)."
step "8/8 done: $TARGET runs $SHA (swapped: ${CHANGED[*]:-none}); backup $BACKUP_FILE"
trap - EXIT
