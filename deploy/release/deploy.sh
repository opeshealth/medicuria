#!/usr/bin/env bash
# Deploys one commit to the demo or to live from PREBUILT images (ghcr.io/opeshealth/medicuria-<image>:<sha>). Nothing is compiled.
#   deploy/release/deploy.sh <full-sha> [--target demo|live] [--baseline-ledger] [--dry-run | --rehearse [--backup <file>] [--secrets <file>]] [--images-local]
# --rehearse does the whole order twice on a throw-away copy made from a backup, then removes it; the running stack is not touched. --dry-run lists what would be applied and swapped, and changes nothing. Order: preflight -> backup, read back -> pull -> rehearsal of the migrations on
# a copy -> group by group: migrate, swap, check health and sign-in -> post-checks. A failure after the first swap runs rollback.sh by itself (images only).
# --images-local: the images were made on this machine (deploy/live/build-images.sh); no registry is asked, and each must carry the commit.
# The database is never rolled back. Never removes a volume of the stack, never runs "docker compose down", never seeds. Prints no secret.
# The repository checkout this script lives in supplies the compose files and init scripts; it should be at <sha>.
set -euo pipefail
# Out of the reach of the terminal (see shielded.sh), unless deploy-release.sh did that already.
if [ -z "${RELEASE_SHIELD:-}" ]; then
  # shellcheck source=/dev/null
  . "$(dirname "$0")/shielded.sh"; rc=0; shielded bash "$0" "$@" || rc=$?; exit "$rc"
fi
unset RELEASE_SHIELD

usage() { sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
SHA=${1:-}; [ -n "$SHA" ] || usage; shift
TARGET=demo; BASELINE=0; DRY=0; REHEARSE=0; LOCAL=0; FROM=""; FROM_SECRETS=""
while [ $# -gt 0 ]; do
  case "$1" in
    --target) TARGET=${2:?}; shift 2 ;;
    --baseline-ledger) BASELINE=1; shift ;;
    --dry-run) DRY=1; shift ;;
    --images-local) LOCAL=1; export MEDICURIA_DEPLOY_OFFLINE=1; shift ;;
    --rehearse) REHEARSE=1; BASELINE=1; shift ;;
    --backup) FROM=${2:?}; shift 2 ;;
    --secrets) FROM_SECRETS=${2:?}; shift 2 ;;
    -h|--help) usage ;;
    *) echo "unknown argument: $1" >&2; usage ;;
  esac
done
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "refused: give the full 40-character git sha" >&2; exit 2; }
[ "$REHEARSE" = 1 ] || [ -z "$FROM$FROM_SECRETS" ] || { echo "refused: --backup and --secrets belong to --rehearse" >&2; exit 2; }
[ "$REHEARSE$DRY" != 11 ] || { echo "refused: --dry-run or --rehearse, not both" >&2; exit 2; }
for f in "$FROM" "$FROM_SECRETS"; do [ -z "$f" ] || [ -r "$f" ] || { echo "refused: cannot read $f" >&2; exit 2; }; done
[ -z "$FROM" ] || FROM=$(cd "$(dirname "$FROM")" && pwd)/${FROM##*/}
[ -z "$FROM_SECRETS" ] || FROM_SECRETS=$(cd "$(dirname "$FROM_SECRETS")" && pwd)/${FROM_SECRETS##*/}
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
  export MEDICURIA_SYNTHETIC_DEMO_TITLES=1   # the demo's own sign-ins for hospital titles (init/demo-titles.catalog)
  FILES=(compose.yaml compose.e2e.yaml compose.ha.yaml compose.staff-signin.yaml compose.identity.yaml compose.tz-m02.yaml compose.images.yaml)
  # The demo reads the hospital's time zone from its own setting (compose.tz-m02.yaml, made for the demo only). Without this file the care service
  # finds half a connection among its secrets and refuses to start.
  export MEDICURIA_TZ_FROM_M02=1
  BACKUP_DIR=${MEDICURIA_BACKUP_HOST_DIR}
  SIGNIN_URL=${MEDICURIA_SIGNIN_URL:-https://medicuria.hospital:13443/staff-signin/recover}
else
  LIVE_ENV=${MEDICURIA_LIVE_ENV:-/opt/medicuria/live.env}
  [ -r "$LIVE_ENV" ] || die "cannot read $LIVE_ENV"
  set -a; # shellcheck disable=SC1090
  . "$LIVE_ENV"; set +a
  export MEDICURIA_SYNTHETIC_DEMO_TITLES=0   # demo sign-ins only, whatever the settings file says; compose.live.yaml says the same
  FILES=(compose.yaml compose.e2e.yaml compose.live.yaml compose.staff-signin.yaml compose.identity.yaml compose.images.yaml)
  BACKUP_DIR=${MEDICURIA_LIVE_BACKUP_DIR:-/opt/medicuria/backups}
  # Without it compose.yaml falls back to a folder of the demo, and nobody is told that the nightly backup failed.
  export MEDICURIA_BACKUP_HOST_DIR="${MEDICURIA_BACKUP_HOST_DIR:-$BACKUP_DIR}"
  SIGNIN_URL=${MEDICURIA_SIGNIN_URL:-https://${MEDICURIA_SYNTHETIC_WEB_HOST:-app.medicuria.com}/staff-signin/recover}
fi
# Live is one database and its own time zone setting: these two files belong to the demo.
if [ "$TARGET" = live ]; then case " ${FILES[*]} ${MEDICURIA_SYNTHETIC_EXTRA_COMPOSE:-} " in
  *compose.ha.yaml*|*compose.tz-m02.yaml*) die "compose.ha.yaml and compose.tz-m02.yaml are never used on live" ;; esac; fi
# Hospital mode (real patients, docs/spec/09-operations.md): its compose file comes after the others, and a test switch beside it stops here.
# shellcheck source=/dev/null
. "$STACK/hospital-guard.sh"
HOSPITAL=0
if medicuria_hospital_guard; then
  [ "$TARGET" = live ] || die "the demo never runs in hospital mode"
  HOSPITAL=1; FILES=("${FILES[@]/compose.images.yaml/compose.hospital.yaml}" compose.images.yaml)
fi
# Two optional files that follow from the machine itself: the named database volume once the database was moved to it (never with the failover
# set), and the second backup place when the hospital has one.
case " ${FILES[*]} " in *" compose.ha.yaml "*) ;; *)
  if docker volume inspect "${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}_pgdata" >/dev/null 2>&1; then FILES+=(compose.pgdata.yaml); fi ;;
esac
if [ -n "${MEDICURIA_BACKUP_NETWORK_DIR:-}" ]; then FILES+=(compose.backup-share.yaml); fi
if [ -n "${MEDICURIA_BACKUP_OFFSITE_DIR:-}" ]; then FILES+=(compose.backup-offsite.yaml); fi
if [ "${MEDICURIA_MEMORY_LIMITS:-0}" = 1 ]; then FILES+=(compose.limits.yaml); fi   # opt-in: the most memory each service may take
# A hospital without internet: the images were brought on a disk (deploy/synthetic/offline-release.sh load), so nothing is asked of the registry.
if [ "${MEDICURIA_DEPLOY_OFFLINE:-0}" = 1 ]; then export MEDICURIA_IMAGE_PULL=never; fi
export MEDICURIA_IMAGE_TAG=$SHA MEDICURIA_REVISION=$SHA
[ "${MEDICURIA_M19_ENABLED:-}" != false ] || die "MEDICURIA_M19_ENABLED=false in the settings: billing would be off and nobody would wait for a payment"
PROJECT=${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}
if [ "$REHEARSE" = 1 ]; then
  # The same compose files under a name of their own: Docker gives it its own network without a way out, its own volumes and no port. Only the database
  # server runs, small; the rest are the one-shot steps of the release. Nothing of the running stack is joined, and its secrets are only read.
  RUNNING=$PROJECT; PROJECT=medicuria-rehearsal-$(date +%Y%m%d-%H%M%S); WORK=$(mktemp -d)
  export MEDICURIA_PG_SHARED_BUFFERS=256MB MEDICURIA_PG_EFFECTIVE_CACHE_SIZE=512MB MEDICURIA_PG_SHM_SIZE=256m
  printf 'services:\n  postgres: { restart: "no", mem_limit: %s, cpus: 1.0 }\n' "${MEDICURIA_DEPLOY_REHEARSAL_MEMORY:-1g}" > "$WORK/small.yaml"
  FILES=(compose.yaml compose.e2e.yaml); [ "$TARGET" = demo ] || FILES+=(compose.live.yaml)
  FILES+=(compose.staff-signin.yaml compose.identity.yaml); [ "$HOSPITAL" = 0 ] || FILES+=(compose.hospital.yaml)
  FILES+=(compose.images.yaml compose.pgdata.yaml "$WORK/small.yaml")
fi
export MEDICURIA_SYNTHETIC_PROJECT=$PROJECT
PROFILES=(--profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
DC=(docker compose -p "$PROJECT")
for f in "${FILES[@]}"; do DC+=(-f "$f"); done
DC+=("${PROFILES[@]}")
cd "$STACK"

# Long-running services this script may swap, in swap order. Each group migrates its own databases first (step 5).
G_SIGNIN=(staff-signin)   # has the route the new issuer reports a sign-in to
G_MONEY=(operations-core privacy-core m33-grant-sync hr-payroll-core)                      # before clinical-core and pharmacy-core, which ask them for payment and consent
G_PORTAL=(portal-core)   # before clinical-core, which tells it of a death: an earlier portal refuses that, and after ten tries it is not told again
G_BOOKING=(scheduling-core)   # before clinical-core, which signs the proof of a person who registered the patient alone: an earlier booking service refuses it (V572)
G_CARE=(clinical-core)
# Before the issuer: the right to release a diet plan (m26:plan_release) also opened the kitchen's settings in an earlier nutrition service. The new issuer
# gives that right to the kitchen and the dietitian, so the service that keeps the two apart must already run.
# Before clinical-core too, the service and then its worker: the new clinical-core may send allergies in words (allergyWords). An earlier worker or kitchen
# service refuses that message, and the kitchen would keep the patient's previous list. The new ones also read the messages of an earlier clinical-core.
G_KITCHEN=(nutrition-core m07-nutrition-delivery)
# After clinical-core, never before: this issuer says "mfa":false in its tokens (one factor, the truth), and a clinical-core from before 23 December 2026
# refuses such a token. The two token workers use clients the issuer reads at start.
G_ISSUER=(oidc-issuer clinical-peer-tokens m37-roster-token)
G_PHARMACY=(pharmacy-core m13-feed-relay)
G_OTHER=(analytics-core clinical-content-core cell-lifecycle-core integration-management-core offline-sync-core
  programmes-core reliability-core referrals-core specialty-core insurance-core)
G_LOG=(audit-core audit-relay analytics-feed)                              # after every database it reads is migrated
G_WEB=(tls-edge web)
SWAPPABLE=("${G_SIGNIN[@]}" "${G_MONEY[@]}" "${G_PORTAL[@]}" "${G_BOOKING[@]}" "${G_KITCHEN[@]}" "${G_CARE[@]}" "${G_ISSUER[@]}" "${G_PHARMACY[@]}" "${G_OTHER[@]}" "${G_LOG[@]}" "${G_WEB[@]}")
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
case " ${FILES[*]} " in *" compose.ha.yaml "*) ;; *) mapfile -t IMAGES < <(printf '%s\n' "${IMAGES[@]}" | grep -vx pg-ha) ;; esac   # the failover database only
# shellcheck source=/dev/null
. "$HERE/image-source.sh"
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

image_of() {
  case "$1" in m13-feed-relay) echo pharmacy-core ;; m07-nutrition-delivery) echo clinical-core ;;
    tls-edge|m33-grant-sync|clinical-peer-tokens|m37-roster-token) echo web ;; *) echo "$1" ;; esac
}
STAMP=$(date +%Y%m%d-%H%M%S)
STATE="$BACKUP_DIR/release-state-$TARGET.env"        # what is deployed now (read by rollback.sh)
PREV_STATE="$BACKUP_DIR/release-previous-$STAMP.env" # what ran before this deploy
FINISHED=0; RIGHTS_CHANGED=0; SWAPPED=0; CHANGED=(); APPLIED=(); NOW_MIGRATING=""; REHEARSAL=""; PLAN=""
REDO=" "   # services to swap although their image did not change (new settings or rights, read at start)

# Takes away what this rehearsal made, found by its own project name; the name is checked again before anything is removed.
clean_rehearsal() {
  local v
  [[ "$PROJECT" =~ ^medicuria-rehearsal-[0-9]{8}-[0-9]{6}$ ]] || return 0
  for v in $(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT"); do docker rm -fv "$v" >/dev/null || true; done
  for v in $(docker network ls -q --filter "label=com.docker.compose.project=$PROJECT"); do docker network rm "$v" >/dev/null || true; done
  for v in $(docker volume ls -q --filter "label=com.docker.compose.project=$PROJECT"); do
    case "$v" in "$PROJECT"_*) docker volume rm "$v" >/dev/null || true ;; esac
  done
  rm -rf -- "$WORK"
  v=$(docker volume ls -q --filter "name=$PROJECT"; docker ps -aq --filter "name=$PROJECT")
  if [ -z "$v" ]; then echo "the copy $PROJECT is removed; the running stack was not touched"; else echo "LEFT BEHIND of $PROJECT, remove by hand: $v" >&2; fi
}
# Ends as HUP, INT or TERM would, but by the way back. Bash runs it when the step at hand is finished. From here on no signal cuts the way back, and the
# programs it starts ignore them too.
# An overlap swap is several commands with two containers side by side: it is finished as a whole first (WHOLE=1).
WHOLE=0; STOP=""
stopped() { if [ "$WHOLE" = 1 ]; then STOP=${STOP:-$1}; return 0; fi; trap '' HUP INT TERM PIPE; exit "$1"; }
on_exit() {
  local rc=$? log=/dev/null
  trap '' HUP INT TERM PIPE; set +e   # nor does a terminal that is gone: what cannot be shown is in the file
  [ "$rc" -ne 0 ] && [ "$DRY$REHEARSE$FINISHED" = 000 ] && { [ -f "$PREV_STATE" ] || [ -n "${BACKUP_FILE:-}" ]; } && log="$BACKUP_DIR/release-back-$STAMP.log"
  way_back "$rc" 2>&1 | tee -a "$log" >&2
  exit "$rc"
}
way_back() {
  local rc=$1
  [ "$FINISHED" = 0 ] || return
  case "$rc" in 129|130|141|143) echo "STOPPED from outside (lost session, Ctrl-C or kill), exit code $rc" ;; esac
  if [ "$REHEARSE" = 1 ]; then
    [ -z "$PLAN" ] || rm -f -- "$PLAN"
    clean_rehearsal; [ "$rc" -eq 0 ] || echo "REHEARSAL FAILED (see above)" >&2; return
  fi
  [ -z "$REHEARSAL" ] || docker rm -fv "$REHEARSAL" >/dev/null 2>&1 || true   # the throw-away copy and its own nameless volume, nothing else
  [ -z "$PLAN" ] || rm -f -- "$PLAN"
  [ "$rc" -eq 0 ] && return
  if [ "$DRY" = 1 ]; then echo "dry run stopped; nothing was changed" >&2; return; fi
  if [ "$SWAPPED" -gt 0 ]; then
    echo "FAILED after $SWAPPED swap(s): going back to the earlier services. Backup: ${BACKUP_FILE:-none}" >&2
    bash "$HERE/rollback.sh" --target "$TARGET" --state "$PREV_STATE" || echo "GOING BACK FAILED: run deploy/release/rollback.sh by hand" >&2
  else
    if [ -f "$PREV_STATE" ] && [ -z "${FIRST:-}" ] && [ "$RIGHTS_CHANGED" = 0 ] && [ "${#APPLIED[@]}" -eq 0 ] && [ -z "$NOW_MIGRATING" ]; then sed -i 's/^ATTEMPT=open/ATTEMPT=nothing changed/' "$PREV_STATE"; fi
    echo "FAILED before any service was swapped; the running services are unchanged. Backup (if taken): ${BACKUP_FILE:-none}" >&2
    if [ "$RIGHTS_CHANGED" = 1 ] || grep -q '^PAYMENT_RULES_NEW=1' "$PREV_STATE" 2>/dev/null; then bash "$HERE/rollback.sh" --target "$TARGET" --state "$PREV_STATE" || true; fi
  fi
  if [ "${#APPLIED[@]}" -gt 0 ] || [ -n "$NOW_MIGRATING" ]; then
    echo "These migrations are in the database and stay there; no script undoes them, and nothing the hospital entered is lost by leaving them:" >&2
    [ "${#APPLIED[@]}" -eq 0 ] || printf '  %s\n' "${APPLIED[@]}" >&2
    [ -z "$NOW_MIGRATING" ] || echo "  $NOW_MIGRATING: every file before the one named in the error above" >&2
    echo "The earlier services run with them, with these limits: a controlled medicine cannot be handed over at the pharmacy (no witness PIN) and" >&2
    echo "a returned medicine is not recorded." >&2
    if ! grep -q '^KEEP_SERVICE=operations-core' "$PREV_STATE"; then
      echo "Billing: a supplier bill cannot be paid in cash. Blood, a planned operation and a vehicle go on without a payment check (NOT_RECORDED)." >&2; fi
    if ! grep -q '^KEEP_SERVICE=clinical-core' "$PREV_STATE"; then
      echo "Care: a bed is not freed with the reason Transferred, payment before a sample, a scan or a discharge is not asked, and a controlled dose on the ward is refused without a witness (V1390)." >&2; fi
    echo "Staff added on the screens keep the new rights: the log (directors, IT, audit) and HR (director) can refuse them until the next deploy." >&2
    echo "Correct the fault and deploy again: files already applied are skipped." >&2
    echo "Restoring the backup instead loses everything entered since $STAMP: only on purpose." >&2
  fi
}
trap on_exit EXIT
trap 'stopped 129' HUP; trap 'stopped 130' INT; trap 'stopped 143' TERM; trap 'stopped 141' PIPE

# One rule at the start and at the end: every service of the whole stack is ready, and no container is unhealthy.
stack_ready() {
  local said unhealthy
  said=$(bash ./readiness.sh 2>&1) || { awk '$2!="ready"' <<<"$said"; return 1; }
  unhealthy=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter health=unhealthy | wc -l)
  [ "$unhealthy" -eq 0 ] || { echo "$unhealthy unhealthy container(s)"; return 1; }
  echo "$said"
}

# One statement or file, as the database administrator, through the one-shot db-init container (it reaches the leader through "postgres").
dbadmin() { # <database> [psql arguments]; stdin is passed on
  local db=$1; shift
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c \
    'db=$1; shift; PGPASSWORD=$(cat /run/medicuria/postgres_password) exec psql -X -qAt -v ON_ERROR_STOP=1 -h postgres -U postgres -d "$db" "$@"' sh "$db" "$@"
}
dbread() { dbadmin "$@" </dev/null; }
mapped() { # the V and R files of one services folder, in the order the migrator applies them: mapped <services folder> <service>
  local f k
  for k in migration:V runtime-authority:R; do
    for f in "$1/$2/db/${k%%:*}/${k##*:}"[0-9]*.sql; do [ ! -f "$f" ] || echo "${k%%:*}/${f##*/}"; done | awk -F/ '{v=$2; sub(/^[VR]/,"",v); print v+0, $0}' | sort -k1,1n -k2,2 | cut -d' ' -f2-
  done
}
# What is waiting per database, written to $PLAN as "<database> <file>": from the ledger, or from the release that runs now when there is none yet.
make_plan() {
  local line db role svc done_files
  PLAN=$(mktemp)
  for line in "${DBS[@]}"; do
    read -r db role <<<"$line"
    svc=$(dir_for "$db") || die "unknown database $db (update dir_for in deploy.sh and db-init.sh together)"
    if [ "$(dbread "$db" -c "SELECT to_regclass('medicuria_migrator.applied') IS NOT NULL")" = t ]; then
      done_files=$(dbread "$db" -c 'SELECT file FROM medicuria_migrator.applied')
    else
      [ "$BASELINE" = 1 ] || die "$db has no migration ledger (created by db-init). Run once with --baseline-ledger; see deploy/release/README.md"
      [ -d "$PREV_SERVICES/$svc/db" ] || die "no $PREV_SERVICES/$svc/db (MEDICURIA_BASELINE_SERVICES = the services/ folder of the release that runs now)"
      prove_baseline "$db" "$svc"
      done_files=$(mapped "$PREV_SERVICES" "$svc")
    fi
    mapped "$REPO/services" "$svc" | { grep -vxF -f <(printf '%s\n' "$done_files") || true; } | sed "s/^/$db /" >> "$PLAN"
  done
}
# Every SQL file of the release must have a place: read by the migrator, by staff-signin-init.sh, by identity-init.sh or as a capture grant. One that has
# none would be forgotten without a word, so the script does not start. These are left out on purpose: another way of installing, or reference lists.
OTHER_WAY=" identity_schema_v1 identity_runtime_login_principals_v1 authority_commissioning_v1 staff_security_audit_v1 staff_session_janitor_v1
 oidc_replay_roles_rls_v1 oidc_replay_state_candidate job_roles_support_request_v1 job_roles_document_store_v1 job_roles_reception_tasks_v1 job_roles_document_kinds_v1 "
check_places() {
  local f rel svc line known=" " lost=()
  for line in "${DBS[@]}"; do known+="$(dir_for "${line%% *}" || true) "; done
  while IFS= read -r f; do
    rel=${f#"$REPO/services/"}; svc=${rel%%/*}; rel=${rel#*/db/}
    case "$svc/$rel" in
      staff-signin/migration/*.sql|cell-lifecycle-core/cell-ingress/*|clinical-content-core/reference/*) continue ;;
      operations-core/source-authority/clinical__m19_*|operations-core/source-authority/pharmacy__m19_*|operations-core/source-authority/specialty__m19_*) continue ;;
      identity/*) rel=${rel%.sql}; ! grep -qE "(^|[^a-z0-9_])$rel([^a-z0-9_]|$)" init/identity-init.sh || continue; case "$OTHER_WAY" in *[[:space:]]"$rel"[[:space:]]*) continue ;; esac ;;
      */undo/U[0-9]*) line=${rel#undo/U}; # for a person; no script runs it. It belongs to a migration, or to a permission script (runtime-authority) of the same number.
        ! compgen -G "$REPO/services/$svc/db/migration/V${line%%__*}__*.sql" >/dev/null || continue
        ! compgen -G "$REPO/services/$svc/db/runtime-authority/R${line%%__*}__*.sql" >/dev/null || continue ;;
      */migration/V[0-9]*|*/runtime-authority/R[0-9]*) case "$known" in *" $svc "*) continue ;; esac ;;
    esac
    lost+=("${f#"$REPO/"}")
  done < <(find "$REPO"/services/*/db -type f -name '*.sql' | LC_ALL=C sort)
  [ "${#lost[@]}" -eq 0 ] && return
  printf '  %s\n' "${lost[@]}" >&2
  die "nothing applies the files above: give each a place in the order (or in OTHER_WAY of deploy.sh) first"
}
# The same for everything of the services that differs from the release that runs now: its image must be one that a service in the swap order runs, or the
# change would stay behind. A migration that both releases have must be the same file: it is never edited or taken away once merged.
check_changed() {
  local old s f owner places="" lost=() seen=" "
  [ -n "$PREV_SERVICES" ] || { echo "changed files were not compared: MEDICURIA_BASELINE_SERVICES does not name the release that runs now"; return 0; }
  old=$(cd "$PREV_SERVICES/.." 2>/dev/null && pwd -P) && [ -d "$old/services" ] || die "no $PREV_SERVICES (MEDICURIA_BASELINE_SERVICES = the services/ folder of the release that runs now)"
  # "<image> <path>": the folder of its name, and the paths of the published image list.
  places=$(for s in "${SWAPPABLE[@]}" migrator; do s=$(image_of "$s"); echo "$s services/$s/"; done | sort -u; echo "oidc-issuer deploy/synthetic/oidc-issuer/"
    [ ! -f "$REG" ] || awk -F'"' '$2=="image"{i=$4; sub(/.*medicuria-/,"",i); p=0} $2=="paths"{p=1; next} /\]/{p=0} p&&$2!=""{print i, $2}' "$REG")
  files_of() { ( cd "$1" && find services deploy/synthetic/oidc-issuer -type d \( -name target -o -name node_modules \) -prune -o -type f -print0 2>/dev/null | xargs -0 sha256sum | sed 's/^\\//; s/ [ *]/ /' | LC_ALL=C sort ) || true; }
  while IFS= read -r f; do
    case "$f" in
      services/*/db/migration/*.sql|services/*/db/runtime-authority/*.sql)
        [ ! -f "$old/$f" ] || lost+=("$f (applied already; it must stay as it was)"); continue ;;
      services/*/db/*|services/identity/undo/*|*/src/test/*|*.md|*/.gitignore) continue ;;   # check_places looks at every SQL file; an undo is for a person; the rest does not run
    esac
    owner=$(awk -v f="$f" 'index(f,$2)==1{print $1; exit}' <<<"$places")
    if [ -n "$owner" ] && { [ "$owner" = migrator ] || grep -qx "$owner" <<<"$(for s in "${SWAPPABLE[@]}"; do image_of "$s"; done)"; }; then
      case "$seen" in *" $owner "*) ;; *) seen+="$owner " ;; esac
    else lost+=("$f (no service in the swap order runs it)"); fi
  done < <(LC_ALL=C comm -3 <(files_of "$old") <(files_of "$REPO") | sed -E 's/^\t?[0-9a-f]{64} //' | LC_ALL=C sort -u)
  [ "${#lost[@]}" -eq 0 ] || { printf '  %s\n' "${lost[@]}" >&2; die "changed since $old, and without a place in the order"; }
  echo "services with changes since $old:${seen% }"
}
# The settings with which laboratory, imaging and pharmacy ask billing. Read in the secrets volume; names only.
settings_check() { "${DC[@]}" run --rm --no-deps -T --entrypoint sh secrets-init -s "$1" < "$HERE/settings-check.sh" || die "without these settings nobody waits for a payment (see above)"; }
# Without a ledger the files of the release that runs now are taken as applied. Each one is proved first, read-only, by what it left in the database.
prove_baseline() { # <database> <service>
  local out sql
  sql=$(perl "$HERE/baseline-proof.pl" "$PREV_SERVICES/$2/db") || die "the files of $2 that run now cannot be read"
  out=$(dbadmin "$1" -f - <<<"$sql") || die "$1 could not be read"
  out=$(tr -d '\r' <<<"$out")
  [ "$(grep -c . <<<"$out")" = "$(mapped "$PREV_SERVICES" "$2" | grep -c .)" ] || die "$1: not every file was checked"
  echo "taken as already applied in $1 (from $PREV_SERVICES/$2):"
  awk -F'|' '$3=="ok"{print "  " $2 ": found"} $3=="unproved"{print "  " $2 ": NOT PROVABLE, it left nothing of its own (changed rows, or replaced later)"}
    $3=="MISSING"{print "  " $2 ": MISSING " substr($4,1,400); bad=1; exit} END{exit bad}' <<<"$out" \
    || die "the file above is not in $1, so nothing is taken as applied. Apply it, or name the release that really runs in MEDICURIA_BASELINE_SERVICES"
}
# Every table of every service has forced row-level security, or is on the written list of exceptions (init/force-rls-allowlist.txt).
rls_check() {
  local line db svc bad=0
  for line in "${DBS[@]}"; do
    db=${line%% *}; svc=$(dir_for "$db") || die "unknown database $db"
    "${DC[@]}" run --rm --no-deps -T -e MEDICURIA_FORCE_RLS_ENFORCE=strict --entrypoint sh db-init -c \
      'PGPASSWORD=$(cat /run/medicuria/postgres_password) PGHOST=postgres PGUSER=postgres exec sh /init/force-rls-check.sh "$1" "$2"' sh "$svc" "$db" </dev/null || bad=1
  done
  [ "$bad" = 0 ] || die "a table without forced row-level security (see above): not in hospital mode"
}
# A page that answers 200 does not prove that a signed-in person can work: the services themselves are asked, with tokens of the issuer that runs now.
token_check() {
  local net web s only="" pay=${1:-0}
  net=$(docker network ls -q --filter "label=com.docker.compose.project=$PROJECT" --filter label=com.docker.compose.network=backend | head -n1)
  web=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter label=com.docker.compose.service=web --filter label=com.docker.compose.oneoff=False | head -n1)
  [ -n "$net" ] && [ -n "$web" ] || die "the running web service and its network were not found"
  for s in clinical-core operations-core hr-payroll-core; do
    [ -z "$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$s" --filter label=com.docker.compose.oneoff=False)" ] || only+="${only:+ }$s"
  done
  docker run --rm -i --network "$net" --user 0:0 --read-only --cap-drop ALL --cap-add DAC_OVERRIDE -v "${PROJECT}_secrets:/s:ro" -e NODE_EXTRA_CA_CERTS=/s/m37-roster-token/ca.pem \
    -e TOKEN_CHECK_ONLY="$only" -e TOKEN_CHECK_PAYMENT="$pay" --entrypoint node "$(docker inspect -f '{{.Image}}' "$web")" --input-type=module - < "$HERE/token-check.mjs" || die "a service refuses the sign-in tokens (see above)"
}
# The hand-overs between the chart, the portal and the programmes. None stops the care while it is off, and going back would switch it off for good: a warning, no stop.
relay_check() {
  local n on=0
  if [ -n "$("${DC[@]}" ps -q --status running portal-core)" ]; then
    for n in $(seq 12); do   # it asks its outbox every 5 seconds over a connection it keeps open
      on=$(dbread postgres -c "SELECT count(*) FROM pg_stat_activity WHERE usename='medicuria_portal_dispatcher'")
      [ "${on:-0}" = 0 ] || break
      [ "$n" = 12 ] || sleep 5
    done
    if [ "${on:-0}" != 0 ]; then echo "portal choices: the relay is running"
    else echo "WARNING: the relay of the portal choices does not run; what patients choose waits until it does. See deploy/synthetic/check-links.sh"; fi
  fi
  if "${DC[@]}" logs --no-log-prefix clinical-core 2>/dev/null | grep -F 'MEDICURIA_M01_PORTAL_* is' >/dev/null; then
    echo "WARNING: a recorded death is not told to the patient portal: its settings are missing. See deploy/synthetic/check-links.sh"
  else echo "recorded deaths: the relay to the patient portal is switched on"; fi
  if "${DC[@]}" logs --no-log-prefix clinical-core 2>/dev/null | grep -F 'MEDICURIA_M01_PROGRAMMES_* is' >/dev/null; then
    echo "WARNING: merged patient records are not told to the programmes service: its settings are missing. See deploy/synthetic/check-links.sh"
  else echo "merged patient records: the relay is switched on"; fi
}
# The cashier's wait at discharge asks billing for the patient's stay. Billing copies the beds every 30 seconds; a patient whose stay it does not have
# cannot be released by management either (patient_not_in_a_bed). So the copy comes first. A finding, no stop: the copy goes on by itself.
stays_check() { # [seconds to wait]
  local beds copied left n
  [ "$REHEARSE" = 0 ] && [ -n "$("${DC[@]}" ps -q --status running operations-core)" ] || return 0
  for n in $(seq 0 10 "${1:-0}"); do
    [ "$n" = 0 ] || sleep 10
    beds=$(dbread clinical_synthetic_test -c "SELECT assignment_id FROM bed_assignments WHERE released_at IS NULL" | tr -d '\r')
    copied=$(dbread operations_synthetic_test -c "SELECT stay_ref FROM medicuria_operations.m19_inpatient_stays WHERE released_at IS NULL" | tr -d '\r')
    left=$(if [ -n "$beds" ]; then grep -vxF -f <(printf '%s\n' "${copied:-none}") <<<"$beds" || true; fi | grep -c . || true)
    if [ "$left" = 0 ]; then echo "beds and billing: every patient in a bed is known to billing"; return 0; fi
  done
  echo "WARNING: $left patient(s) in a bed are not known to billing: the cashier's wait at discharge cannot end for them. Look for 'm19 folio' in the log of operations-core"
}
# identity-init goes on when a part of its work is not possible and says WARNING. Here that is a failure: without the list of jobs, for example, no new
# staff can be added, and nobody would read the line in the log.
identity_step() {
  local said missing
  said=$("${DC[@]}" run --rm --no-deps -T -e MEDICURIA_IDENTITY_LATE=0 identity-init 2>&1 </dev/null) || { echo "$said" >&2; die "identity-init did not finish"; }
  echo "$said"
  missing=$(grep 'WARNING:' <<<"$said" | sed 's/.*WARNING: */  NOT-READY identity: /' || true)
  [ -z "$missing" ] || { echo "$missing" >&2; die "a feature of the identity database is missing (see above)"; }
}
# The identity file that the earlier sign-in service would word wrongly: identity_step leaves it out, and it follows the swap of that service.
identity_late() {
  local had f=$REPO/services/identity/db/access_request_notice_v1.sql
  [ -f "$f" ] || return 0   # registers/release-files.txt already proved that the release is complete
  # New with this release: going back takes these notices out again (rollback.sh), because an earlier sign-in service words them as a new account.
  had=$(dbread identity_synthetic_test -c "SELECT count(*) FROM pg_trigger WHERE tgname='access_request_waits'" | tr -d '\r')
  [ "${had:-0}" != 0 ] || echo "ACCESS_NOTICES_NEW=1" >> "$PREV_STATE"
  echo "-- identity file access_request_notice_v1.sql (after the new sign-in service)"
  dbadmin identity_synthetic_test -c "SET ROLE medicuria_identity_owner" -f - < "$f"
}
# After everything is applied: no file is waiting, each file of this release left what it says, and every job of the catalogue is there.
left_check() {
  local line db svc proof lost=0 jobs
  rm -f -- "$PLAN"; make_plan; [ ! -s "$PLAN" ] || { sed 's/^/  NOT-READY /' "$PLAN" >&2; die "these files were not applied"; }
  SIGNIN_PLAN=$(signin_waiting); [ -z "$SIGNIN_PLAN" ] || die "NOT-READY, not applied to staff sign-in: $SIGNIN_PLAN"
  for line in "${DBS[@]}" "signin_synthetic_test -"; do
    db=${line%% *}; if [ "$db" = signin_synthetic_test ]; then svc=staff-signin; else svc=$(dir_for "$db"); fi
    proof=$(perl "$HERE/baseline-proof.pl" "$REPO/services/$svc/db" | dbadmin "$db" -f - | tr -d '\r') || die "$db could not be read"
    # A missing part of an earlier release is only named: an administrator may have changed something since.
    awk -F'|' -v d="$db" 'NR==FNR{new[$0]=1; next} {f=$2; sub(/.*\//,"",f)} $3=="ok"{ok++} $3=="unproved"{un++}
      $3=="MISSING"{now=((d " " $2) in new)||((d " " f) in new); if(now) bad=1; print "  " (now ? "NOT-READY " : "CHECK BY HAND ") d " " $2 ": " substr($4,1,300)}
      END{print "  " d ": " ok+0 " files found, " un+0 " leave nothing to look for"; exit bad}' <(printf '%s\n' ${APPLIED[@]+"${APPLIED[@]}"}) - <<<"$proof" || lost=1
  done
  jobs=$(dbread identity_synthetic_test -c "SELECT DISTINCT profile_code FROM medicuria_identity.job_access" | tr -d '\r')
  jobs=$(tr -d '\r' < init/job-access.catalog | awk -F'|' '!/^#/&&$2!=""{print $2}' | sort -u | { grep -vxF -f <(printf '%s\n' "${jobs:-none}") || true; })
  [ -z "$jobs" ] || { echo "  NOT-READY identity: these jobs cannot be given to new staff: $(tr '\n' ' ' <<<"$jobs")" >&2; lost=1; }
  [ "$lost" = 0 ] || die "this release did not leave everything it should (NOT-READY above)"
}
waiting() { awk -v d="$1" '$1==d{print $2}' "$PLAN"; }
signin_waiting() { # migrations of staff sign-in: that database is made and migrated by staff-signin-init.sh, with a list of its own
  local have; have=$(dbread signin_synthetic_test -c 'SELECT name FROM signin_migrations')
  for f in "$REPO"/services/staff-signin/db/migration/*.sql; do basename "$f"; done | { grep -vxF -f <(printf '%s\n' "$have") || true; }
}

# With the passphrase file of the nightly backup both files are encrypted as they are written (same openssl settings as backup-nightly.sh).
# Without it they are written as before, readable for the owner only, and this says so.
SEAL_EXT=""; PASS=""; seal() { cat; }; unseal() { cat -- "$1"; }
sealing() {
if [ -n "${MEDICURIA_BACKUP_PASSPHRASE_FILE:-}" ]; then
  [ -r "$MEDICURIA_BACKUP_PASSPHRASE_FILE" ] || die "cannot read MEDICURIA_BACKUP_PASSPHRASE_FILE"
  command -v openssl >/dev/null || die "openssl not found (needed to encrypt the backup)"
  PASS=$(head -n 1 -- "$MEDICURIA_BACKUP_PASSPHRASE_FILE" | tr -d '\r\n')
  [ "${#PASS}" -ge 20 ] || die "the backup passphrase must be at least 20 characters"
  SEAL_EXT=.enc
  seal() { MEDICURIA_BACKUP_PASSPHRASE="$PASS" openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt -pass env:MEDICURIA_BACKUP_PASSPHRASE; }
  unseal() { MEDICURIA_BACKUP_PASSPHRASE="$PASS" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:MEDICURIA_BACKUP_PASSPHRASE <"$1"; }
elif [ "$HOSPITAL" = 1 ]; then die "MEDICURIA_BACKUP_PASSPHRASE_FILE is not set: in hospital mode no unencrypted backup is written"
else
  echo "note: MEDICURIA_BACKUP_PASSPHRASE_FILE is not set, so this backup is not encrypted"
fi
}

# ---------------------------------------------------------------- the copy of a rehearsal
# "<database> <table> <rows>" of every table, as the administrator, so no row rule hides anything.
row_counts() {
  local db
  for db in $(dbread postgres -c "SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate AND datname !~ '^restore_' ORDER BY 1"); do
    dbread "$db" -c "SELECT current_database()||' '||n.nspname||'.'||c.relname||' '||(xpath('/row/n/text()',query_to_xml(format('SELECT count(*) AS n FROM %I.%I',n.nspname,c.relname),false,true,'')))[1]::text
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname !~ '^(pg_|information_schema)' ORDER BY 1"
  done | tr -d '\r'
}
compare_counts() { # <before> <after>: prints what changed and the largest tables; a table that is gone or holds fewer rows is a failure
  awk 'NR==FNR{was[$1" "$2]=$3; next} {k=$1" "$2; now[k]=$3}
    END{for(k in was){ if(!(k in now)){print "  GONE   " k " (had " was[k] ")"; bad=1} else if(now[k]+0<was[k]+0){print "  FEWER  " k ": " was[k] " -> " now[k]; bad=1}
          else if(now[k]+0>was[k]+0) print "  more   " k ": " was[k] " -> " now[k]; else same++ }
        for(k in now) if(!(k in was)) print "  new    " k ": " now[k]
        print "  same   " same+0 " tables hold the same number of rows"; exit bad}' "$1" "$2" | LC_ALL=C sort
}
make_copy() {
  local f have bad up=0 free
  step "rehearsal copy $PROJECT, from a backup"
  free=$(awk '/^MemAvailable:/{print int($2/1024)}' /proc/meminfo 2>/dev/null || true)
  [ -z "$free" ] || [ "$free" -ge "${MEDICURIA_REHEARSAL_MIN_FREE_MB:-2500}" ] || die "only $free MB of memory is free; the running services need it more"
  [ -n "$FROM" ] || FROM=$(ls -1t "$BACKUP_DIR" | grep -E '\.sql(\.gz)?(\.enc)?$' | grep -v globals | head -n1 | sed "s#^#$BACKUP_DIR/#" || true)
  [ -n "$FROM" ] || die "no backup in $BACKUP_DIR; name one with --backup"
  case "$FROM" in *.enc) [ -n "${MEDICURIA_BACKUP_PASSPHRASE_FILE:-}" ] || die "$FROM is encrypted; set MEDICURIA_BACKUP_PASSPHRASE_FILE" ;; esac
  [ -n "$FROM_SECRETS" ] || { f=${FROM%%.sql*}; for f in "$f-secrets.tar.gz" "$f-secrets.tar.gz.enc"; do [ ! -r "$f" ] || FROM_SECRETS=$f; done; }
  sealing
  opened() { case "$1" in *.enc) unseal "$1" ;; *) cat -- "$1" ;; esac | case "$1" in *.gz|*.gz.enc) gzip -dc ;; *) cat ;; esac; }
  echo "database: $FROM ($(date -r "$FROM" '+%Y-%m-%d %H:%M'))"; echo "secrets:  ${FROM_SECRETS:-read from the volume of the running stack}"
  [ "${MEDICURIA_DEPLOY_OFFLINE:-0}" = 1 ] || "${DC[@]}" --profile release pull --quiet migrator secrets-init audit-relay-authority db-init
  docker volume create --label "com.docker.compose.project=$PROJECT" --label com.docker.compose.volume=secrets "${PROJECT}_secrets" >/dev/null
  if [ -n "$FROM_SECRETS" ]; then
    # Some archives hold the files themselves, others a folder "secrets".
    opened "$FROM_SECRETS" | docker run --rm -i --network none --user 0:0 -v "${PROJECT}_secrets:/to" --entrypoint sh "$PG_IMAGE" -ec \
      'tar --numeric-owner -C /to -xpf -; if [ ! -d /to/db ]; then d=$(dirname "$(dirname "$(find /to -path "*/db/postgres_password" | head -n1)")"); cp -a "$d/." /to/; fi; test -s /to/db/postgres_password'
  else
    docker run --rm --network none --user 0:0 -v "${RUNNING}_secrets:/from:ro" -v "${PROJECT}_secrets:/to" --entrypoint sh "$PG_IMAGE" -ec 'cp -a /from/. /to/; test -s /to/db/postgres_password'
  fi
  "${DC[@]}" up -d --no-build --no-deps postgres
  for _ in $(seq 60); do if "${DC[@]}" exec -T postgres pg_isready -q -h 127.0.0.1 -U postgres </dev/null; then up=1; break; fi; sleep 2; done
  [ "$up" = 1 ] || die "the database server of the copy did not start"
  # A copy that is thrown away needs no careful writing to disk.
  "${DC[@]}" exec -T postgres psql -XqAt -h /var/run/postgresql -U postgres -c "ALTER SYSTEM SET fsync=off" -c "SELECT pg_reload_conf()" </dev/null >/dev/null
  bad=$(opened "$FROM" | "${DC[@]}" exec -T postgres psql -X -q -h /var/run/postgresql -U postgres -d postgres 2>&1 >/dev/null | grep -E 'ERROR|FATAL' | grep -vF 'role "postgres" already exists' || true)
  [ -z "$bad" ] || { head -n 5 <<<"$bad" >&2; die "the backup cannot be restored without errors"; }
  have=$(dbread postgres -c "SELECT datname FROM pg_database")
  while read -r f _; do grep -qx "$f" <<<"$have" || die "the backup does not hold $f"; done < <("${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c "cat /run/medicuria/role_passwords" </dev/null)
  echo "the backup is restored without errors"
}
PG_IMAGE=postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42

# ---------------------------------------------------------------- 1. preflight
step "1/8 preflight: $TARGET, release $SHA"
command -v docker >/dev/null || die "docker not found"
command -v perl >/dev/null || die "perl not found (needed to prove what each migration left)"
if command -v git >/dev/null && git -C "$REPO" rev-parse HEAD >/dev/null 2>&1; then
  head=$(git -C "$REPO" rev-parse HEAD)
  [ "$head" = "$SHA" ] || die "the checkout at $REPO is $head, not $SHA (its compose files and init scripts must match the images)"
  [ "$DRY" = 1 ] || git -C "$REPO" diff --quiet -- deploy services || die "uncommitted changes under deploy/ or services/ in $REPO"
fi
"${DC[@]}" config -q || die "compose files do not render"
# The rendered text holds secrets: it goes to the check only, which prints names.
"${DC[@]}" config operations-core web | sh "$HERE/settings-check.sh" links || die "without these addresses the insurer's share of a bill is checked by nobody (see above)"
bash "$HERE/release-files.sh" check "$REPO" || die "the release is not complete (see above)"
# The check at the end takes the release back for the same finding, so it stops here, before anything is changed.
[ "$REHEARSE" = 1 ] || stack_ready || die "the running stack is not ready (see above). Repair it first; nothing was changed"
# The page that is asked after every swap must answer now: with a wrong address the first swap would take a good release back.
[ "$REHEARSE" = 1 ] || [ "$(curl -ks -o /dev/null -w '%{http_code}' --max-time 20 "$SIGNIN_URL" || true)" = 200 ] || die "the sign-in page $SIGNIN_URL does not answer 200 now. Set MEDICURIA_SIGNIN_URL to the right address; nothing was changed"
missing=()
for img in "${IMAGES[@]}"; do
  if [ "${MEDICURIA_DEPLOY_OFFLINE:-0}" = 1 ]; then look=(docker image inspect); else look=(docker manifest inspect); fi
  "${look[@]}" "ghcr.io/opeshealth/medicuria-$img:$SHA" >/dev/null 2>&1 || missing+=("$img")
done
[ "${#missing[@]}" -eq 0 ] || [ "$DRY" = 1 ] || die "images not published for $SHA: ${missing[*]} ($([ "$LOCAL" = 1 ] && echo "run deploy/live/build-images.sh $SHA" || echo "wait for the release workflow"))"
if [ "$LOCAL" = 1 ]; then
  wrong=()
  for img in "${IMAGES[@]}"; do
    case " ${missing[*]} " in *" $img "*) continue ;; esac
    made_here "$img" "$IMAGE_PREFIX$img:$SHA" || wrong+=("$img ($(revision_of "$IMAGE_PREFIX$img:$SHA"))")
  done
  [ "${#wrong[@]}" -eq 0 ] || die "these images on this machine were not made from $SHA: ${wrong[*]}. Run deploy/live/build-images.sh $SHA"
fi
echo "images: $(( ${#IMAGES[@]} - ${#missing[@]} )) of ${#IMAGES[@]} $([ "$LOCAL" = 1 ] && echo "on this machine, made from this release" || echo published)${missing[*]:+; missing: ${missing[*]}}"
[ -d "$BACKUP_DIR" ] || die "backup dir $BACKUP_DIR does not exist (created at install, never by this script)"
if [ "$TARGET" = live ]; then
  nightly=$(sed -n 's/^last-result=//p' "$MEDICURIA_BACKUP_HOST_DIR/status/medicuria-server.status" 2>/dev/null || true)
  case "$nightly" in OK) ;; FAILED) echo "WARNING: the last nightly backup of this server FAILED; see medicuria-backup.log in the backup folder" ;;
    *) echo "WARNING: no nightly backup of this server has reported yet: it is not scheduled (deploy/synthetic/backup-schedule.sh) or did not run since this release" ;; esac; fi
free_kb() { df -Pk "$1" | awk 'NR==2{print $4}'; }
need=${MEDICURIA_DEPLOY_MIN_FREE_GB:-10}
[ "$(free_kb "$BACKUP_DIR")" -ge $((need*1024*1024)) ] || die "less than ${need} GB free at $BACKUP_DIR"
docker_root=$(docker info -f '{{.DockerRootDir}}' 2>/dev/null || true)
if [ -n "$docker_root" ] && [ -d "$docker_root" ]; then
  [ "$(free_kb "$docker_root")" -ge $((need*1024*1024)) ] || die "less than ${need} GB free for docker at $docker_root"
fi
if [ "$REHEARSE" = 1 ]; then make_copy; fi
mapfile -t DBS < <("${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c "cut -d' ' -f1,2 /run/medicuria/role_passwords" </dev/null)
[ "${#DBS[@]}" -gt 0 ] || die "no service databases listed in the secrets volume"
PREV_SERVICES=${MEDICURIA_BASELINE_SERVICES:-}
if [ -z "$PREV_SERVICES" ] && [ "$TARGET" = live ]; then PREV_SERVICES=${MEDICURIA_LIVE_ROOT:-/opt/medicuria}/current/services; fi
# A release keeps the mode the installation is in. In a rehearsal the keys are those of the backup, which may be older than the switch.
if [ "$TARGET" = live ]; then medicuria_mode_agrees "$("${DC[@]}" run --rm --no-deps -T --entrypoint bash secrets-init /init/hospital-mode.sh mode </dev/null)" || die "the mode of the settings and of the keys differ"; fi
check_places
check_changed
settings_check before
[ "$HOSPITAL" = 0 ] || rls_check
make_plan
SIGNIN_PLAN=$(signin_waiting)
echo "to apply, each file once:"
{ cat "$PLAN"; [ -z "$SIGNIN_PLAN" ] || printf '%s\n' "$SIGNIN_PLAN" | sed 's/^/signin_synthetic_test /'; } | sed 's/^/  /'
[ -s "$PLAN" ] || echo "  no migration of a service database"
if [ "$REHEARSE" = 0 ]; then echo "sign-in tokens on the services that run now:"; token_check; fi
echo "to run again, safe to repeat:"
for f in "$REPO"/services/operations-core/db/source-authority/*__m19_*.sql; do echo "  capture grants ${f##*/}"; done
echo "  identity files of init/identity-init.sh, sources of the audit log, rights of the job accounts, urgent alert receivers"
CATALOGS=$(cat init/*.catalog init/refresh-personas.sh init/round3-links.sh init/pilot-roles.sh init/job-accounts.sh init/demo-titles.sh init/mobile-gateway.sh init/staff-self-profile.sh | sha256sum | cut -d' ' -f1)
PHASH_FILE="$BACKUP_DIR/release-personas-$TARGET.sha256"
ROLES_CHANGED=1; [ "$REHEARSE" = 1 ] || [ "$(cat "$PHASH_FILE" 2>/dev/null || true)" != "$CATALOGS" ] || ROLES_CHANGED=0
echo "roles catalogue: $([ "$ROLES_CHANGED" = 1 ] && echo 'changed; staff sign in again afterwards' || echo unchanged)"
if [ "$DRY" = 1 ]; then
  echo "services in swap order (only those whose image changed):"; printf '  %s\n' "${SWAPPABLE[@]}"
  step "dry run done: nothing was changed. Backups would go to $BACKUP_DIR"; exit 0
fi
prev_stack=""
if [ "$REHEARSE" = 0 ]; then   # up to the end of step 3
# Two releases at once would migrate and swap through each other. The lock ends with this process, whatever way it ends.
if command -v flock >/dev/null 2>&1; then
  exec 9>"$BACKUP_DIR/.release-$TARGET.lock" && flock -n 9 || die "another release is running on this machine; nothing was changed"
fi
# The one folder the platform reads about the nightly backup (backup-nightly.sh writes it). Made here so that it belongs to the user of these scripts.
if [ -d "$MEDICURIA_BACKUP_HOST_DIR" ]; then
  { mkdir -p "$MEDICURIA_BACKUP_HOST_DIR/status" && chmod 755 "$MEDICURIA_BACKUP_HOST_DIR/status"; } 2>/dev/null || echo "WARNING: $MEDICURIA_BACKUP_HOST_DIR/status could not be prepared"; fi
# Previous state, for rollback: the image each running service uses now.
# After an attempt that changed something and did not finish, this is the state before THAT attempt, with the services it kept: what runs now is a mix.
FIRST=$(ls -1t "$BACKUP_DIR"/release-previous-*.env 2>/dev/null | head -n1 || true)
if [ -n "$FIRST" ] && grep -qx 'ATTEMPT=open' "$FIRST"; then echo "an earlier attempt did not finish; going back means the state before it: $FIRST"; else FIRST=""; fi
{
  echo "# written by deploy.sh $STAMP before deploying $SHA"
  [ -z "$FIRST" ] || grep -vE '^(#|ATTEMPT=)' "$FIRST"
  for s in "${SWAPPABLE[@]}"; do
    [ -z "$FIRST" ] || ! grep -q "^IMAGE_${s//-/_}=" "$FIRST" || continue
    id=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$s" --filter "label=com.docker.compose.oneoff=False" | head -n1)
    [ -z "$id" ] || echo "IMAGE_${s//-/_}=$(docker inspect -f '{{.Config.Image}}@{{.Image}}' "$id")"
  done
} > "$PREV_STATE"
if [ -z "$FIRST" ]; then   # up to the folder; an unfinished attempt has written these
# PREVIOUS_MODE/TAG: "images <sha>" after an image-based deploy, otherwise "local" (images built on this machine).
prev_tag=$(sed -n 's/^DEPLOYED_TAG=//p' "$STATE" 2>/dev/null || true)
if [ -n "$prev_tag" ]; then printf 'PREVIOUS_MODE=images\nPREVIOUS_TAG=%s\n' "$prev_tag" >> "$PREV_STATE"
else echo "PREVIOUS_MODE=local" >> "$PREV_STATE"; fi
# The folder the running services were started from: going back uses its compose files, not the new ones.
prev_stack=$(docker ps --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=web" --format '{{.Label "com.docker.compose.project.working_dir"}}' | head -n1)
prev_stack=$(cd "$prev_stack" 2>/dev/null && [ -f compose.yaml ] && pwd -P || true)   # the real folder: the "current" link moves later
if [ -n "$prev_stack" ]; then echo "PREVIOUS_STACK=$prev_stack" >> "$PREV_STATE"; fi
[ "$HOSPITAL" = 0 ] || echo "PREVIOUS_PROFILE=hospital" >> "$PREV_STATE"   # rollback.sh never leaves hospital mode
else prev_stack=$(sed -n 's/^PREVIOUS_STACK=//p' "$FIRST" | tail -n1); fi
echo "ATTEMPT=open" >> "$PREV_STATE"
echo "previous state: $PREV_STATE"

# ---------------------------------------------------------------- 2. backup
step "2/8 backup to $BACKUP_DIR"
umask 077
sealing
BACKUP_FILE="$BACKUP_DIR/pre-release-$STAMP-${SHA:0:12}.sql.gz$SEAL_EXT"
# db-init is a postgres:18.6 one-shot that already mounts the admin password; it reaches the current leader through "postgres".
"${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c \
  'PGPASSWORD=$(cat /run/medicuria/postgres_password) pg_dumpall -h postgres -U postgres' | gzip -c | seal > "$BACKUP_FILE"
[ -s "$BACKUP_FILE" ] && unseal "$BACKUP_FILE" | gzip -t || die "database backup is empty or corrupt"
# Read back in full: it must reach its last line and hold every database of the server.
held=$(unseal "$BACKUP_FILE" | gzip -dc | LC_ALL=C grep -aE '^(\\connect |-- PostgreSQL database cluster dump complete)' | tr -d '"' || true)
grep -q 'cluster dump complete' <<<"$held" || die "the database backup stops before its end"
for db in $(dbread postgres -c "SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate"); do
  grep -qE "^.connect (-reuse-previous=on dbname=)?'?$db'?( |$)" <<<"$held" || die "the database backup does not hold $db"
done
SECRETS_FILE="$BACKUP_DIR/pre-release-$STAMP-${SHA:0:12}-secrets.tar.gz$SEAL_EXT"
docker run --rm -v "${PROJECT}_secrets:/s:ro" --entrypoint tar postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42 \
  czf - -C /s . | seal > "$SECRETS_FILE"
[ -s "$SECRETS_FILE" ] && unseal "$SECRETS_FILE" | gzip -t || die "secrets backup is empty or corrupt"
in_secrets=$(unseal "$SECRETS_FILE" | tar -tzf -)
for f in db/postgres_password db/role_passwords issuer/personas.txt clinical-core/roster.txt staff-signin/service.env audit-relay/relay.json; do
  grep -qxF "./$f" <<<"$in_secrets" || die "the secrets backup does not hold $f"
done
[ "$(unseal "$SECRETS_FILE" | tar -xzOf - ./audit-relay/relay.json | wc -c)" -gt 100 ] || die "relay.json in the secrets backup is empty"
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
if [ "${MEDICURIA_DEPLOY_OFFLINE:-0}" = 1 ]; then echo "no registry is asked: the images on this server are used"
else "${DC[@]}" --profile release pull --quiet; fi
for img in "${IMAGES[@]}"; do docker image inspect "ghcr.io/opeshealth/medicuria-$img:$SHA" >/dev/null || die "pull missed $img"; done
# A tag can be moved after it was published; a digest cannot. The digests pulled are always printed. With MEDICURIA_IMAGE_DIGESTS=<file> (one
# "<image> sha256:<64 hex>" per line, from the release run) every image must be the one in the file, or nothing is swapped.
for img in "${IMAGES[@]}"; do
  [ "$LOCAL" = 0 ] || { echo "image $img $(docker image inspect -f '{{.Id}}' "$IMAGE_PREFIX$img:$SHA")"; continue; }
  got=$(docker image inspect -f '{{join .RepoDigests "\n"}}' "ghcr.io/opeshealth/medicuria-$img:$SHA" | sed -n "s#^ghcr.io/opeshealth/medicuria-$img@##p")
  echo "digest $img ${got:-unknown}" | tr '\n' ' '; echo
  [ -n "${MEDICURIA_IMAGE_DIGESTS:-}" ] || continue
  want=$(awk -v i="$img" '$1==i{print $2}' "$MEDICURIA_IMAGE_DIGESTS")
  [[ "$want" =~ ^sha256:[0-9a-f]{64}$ ]] || die "no digest for $img in $MEDICURIA_IMAGE_DIGESTS"
  grep -qxF "$want" <<<"$got" || die "$img is not the published image: want $want"
done

else PREV_STATE="$WORK/previous.env"; : > "$PREV_STATE"; fi

# ---------------------------------------------------------------- 4. rehearsal
MIG=("${DC[@]}" --profile release run --rm --no-deps -T)
migrate_db() { # <database> [host]: the ledger of a database that has none yet, then the published migrator (each file once, stops on the first error)
  local want=$1 host=${2:-postgres} line db role svc f rel
  for line in "${DBS[@]}"; do
    read -r db role <<<"$line"
    [ "$db" = "$want" ] || continue
    svc=$(dir_for "$db")
    if [ "$("${MIG[@]}" -e PGHOST="$host" -e PGDATABASE="$db" --entrypoint sh migrator -c \
      "PGPASSWORD=\$(cat \$MEDICURIA_MIGRATOR_PASSWORD_FILE) psql -XAtqc \"SELECT to_regclass('medicuria_migrator.applied') IS NOT NULL\"" </dev/null)" != t ]; then
      # One time (make_plan refused without --baseline-ledger): the files of the release that runs now are recorded as applied, so only newer ones run.
      echo "-- baseline ledger for $db from $PREV_SERVICES/$svc/db"
      {
        echo "CREATE SCHEMA IF NOT EXISTS medicuria_migrator; REVOKE ALL ON SCHEMA medicuria_migrator FROM PUBLIC;"
        echo "CREATE TABLE IF NOT EXISTS medicuria_migrator.applied (file text PRIMARY KEY, sha256 char(64) NOT NULL, applied_at timestamptz NOT NULL DEFAULT clock_timestamp());"
        for f in "$PREV_SERVICES/$svc"/db/migration/V[0-9]*.sql "$PREV_SERVICES/$svc"/db/runtime-authority/R[0-9]*.sql; do
          [ -f "$f" ] || continue
          rel=${f#"$PREV_SERVICES/$svc/db/"}
          printf "INSERT INTO medicuria_migrator.applied(file,sha256) VALUES ('%s','%s') ON CONFLICT DO NOTHING;\n" "$rel" "$(sha256sum "$f" | cut -d' ' -f1)"
        done
      } | "${MIG[@]}" -e PGHOST="$host" -e PGDATABASE="$db" --entrypoint sh migrator -c \
        'PGPASSWORD=$(cat $MEDICURIA_MIGRATOR_PASSWORD_FILE) psql -Xq -v ON_ERROR_STOP=1 -1 -f -'
    fi
    echo "-- migrate $svc ($db)"
    # MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER: emergency only, the exact files the migrator may apply below a higher number (empty: none).
    "${MIG[@]}" -e PGHOST="$host" -e PGDATABASE="$db" -e MEDICURIA_SERVICE_DIR="$svc" -e MEDICURIA_RUNTIME_ROLE="$role" -e MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER="${MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER:-}" migrator /opt/medicuria/migrate.sh </dev/null
    return
  done
  die "$want is not a database of this stack"
}
migrate() { # <database> on the running stack; remembers what can no longer be undone
  local db=$1 files
  files=$(waiting "$db")
  NOW_MIGRATING=$db
  migrate_db "$db"
  if [ -n "$files" ]; then while IFS= read -r f; do APPLIED+=("$db $f"); done <<<"$files"; fi
  NOW_MIGRATING=""
}
# The grants of the kitchen feed name columns of clinical V1320, and the second file adds the diets already written; both as in db-init.sh.
FEED=("$REPO/deploy/production/commissioning/m04_nutrition_context_delivery.sql" "$REPO/deploy/production/commissioning/m04_nutrition_context_backfill.sql")
capture_grants() { # <clinical|pharmacy>: what the billing login may read there, as db-init.sh gives it. Needs the migrations of that database.
  local db=$1_synthetic_test f
  if [ "$(dbread postgres -c "SELECT count(*) FROM pg_roles WHERE rolname='medicuria_m19_capture_reader'")" != 1 ]; then
    echo "WARNING: no billing reader login on this stack: services done in $1 do not reach the cashier by themselves" >&2; return 0
  fi
  for f in "$REPO/services/operations-core/db/source-authority/$1__m19_"*.sql; do
    echo "-- capture grants ${f##*/}"
    dbadmin "$db" -c "GRANT CONNECT ON DATABASE $db TO medicuria_m19_capture_reader" -f - < "$f"
  done
}
# The order of the databases: billing first (operations V1325 before clinical V1231), HR, then care, pharmacy, the rest, and the log engine last.
order=(operations_synthetic_test privacy_synthetic_test hr_synthetic_test clinical_synthetic_test pharmacy_synthetic_test); late=(); rest=()
for line in "${DBS[@]}"; do
  db=${line%% *}
  case "$db" in operations_*|privacy_*|hr_*|clinical_*|pharmacy_*) ;; audit_*|analytics_feed_*) late+=("$db") ;; *) rest+=("$db") ;; esac
done
order+=("${rest[@]}" "${late[@]}")

# The backup is restored into a throw-away server and every migration runs there first: this proves the backup and finds a migration that this
# hospital's own data refuses, before anything is touched. MEDICURIA_DEPLOY_REHEARSAL=0 leaves it out (then a refusal shows on the running stack).
if [ "$REHEARSE" = 0 ] && [ "${MEDICURIA_DEPLOY_REHEARSAL:-1}" = 1 ] && [ -s "$PLAN" ]; then
  step "4/8 rehearsal on a copy made from the backup"
  net=$(docker network ls -q --filter "label=com.docker.compose.project=$PROJECT" --filter label=com.docker.compose.network=backend | head -n1)
  [ -n "$net" ] || die "the backend network of $PROJECT was not found"
  name=medicuria-rehearsal-$STAMP
  REHEARSAL=$name
  docker run -d --name "$name" --network "$net" --memory "${MEDICURIA_DEPLOY_REHEARSAL_MEMORY:-1g}" -e POSTGRES_PASSWORD_FILE=/run/medicuria/postgres_password \
    --mount "type=volume,source=${PROJECT}_secrets,target=/run/medicuria,readonly,volume-subpath=db" --user postgres \
    postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42 postgres -c fsync=off -c shared_buffers=256MB \
    -c log_parameter_max_length=0 -c log_parameter_max_length_on_error=0 -c log_error_verbosity=terse >/dev/null
  up=0; for _ in $(seq 60); do if docker exec "$name" pg_isready -q -h 127.0.0.1 -U postgres </dev/null; then up=1; break; fi; sleep 2; done
  [ "$up" = 1 ] || die "the rehearsal server did not start"
  # The dump also makes the login "postgres", which the new server already has: the one error that is expected.
  bad=$(unseal "$BACKUP_FILE" | gzip -dc | docker exec -i "$name" psql -X -q -h /var/run/postgresql -U postgres -d postgres 2>&1 >/dev/null \
    | grep -E 'ERROR|FATAL' | grep -vF 'role "postgres" already exists' || true)
  [ -z "$bad" ] || { head -n 5 <<<"$bad" >&2; die "the backup cannot be restored without errors"; }
  for db in "${order[@]}"; do migrate_db "$db" "$name"; done
  reader=$(docker exec "$name" psql -XAt -h /var/run/postgresql -U postgres -c "SELECT count(*) FROM pg_roles WHERE rolname='medicuria_m19_capture_reader'" </dev/null)
  for f in "$REPO"/services/operations-core/db/source-authority/*__m19_*.sql; do
    [ "$reader" = 1 ] || break
    case "$f" in */clinical__*) db=clinical_synthetic_test ;; *) db=pharmacy_synthetic_test ;; esac
    docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d "$db" -f - < "$f"
  done
  docker rm -fv "$name" >/dev/null; REHEARSAL=""
  echo "rehearsal passed: the backup restores and every migration runs on this hospital's data"
fi

# ---------------------------------------------------------------- 5. migrate and swap, group by group
# Swap mode (MEDICURIA_SWAP_MODE): "overlap" (default) starts the new container NEXT TO the old one, waits until the new one is
# healthy, takes the old one off the network, lets in-flight requests drain, then stops it, so callers never see the service gone.
# Used only where that is safe: the service has a healthcheck, publishes no host port, and is not in NO_OVERLAP (identity keeps
# sign-in codes and sessions in one process; the workers must never run twice). Everything else, and "recreate" mode, uses the
# classic --force-recreate (a gap of a few seconds to a minute for that one service).
SWAP_MODE=${MEDICURIA_SWAP_MODE:-overlap}
DRAIN=${MEDICURIA_SWAP_DRAIN_SECONDS:-15}
NO_OVERLAP=" oidc-issuer staff-signin tls-edge m13-feed-relay m07-nutrition-delivery analytics-feed audit-relay m33-grant-sync clinical-peer-tokens m37-roster-token ${MEDICURIA_SWAP_NO_OVERLAP:-} "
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
  "${DC[@]}" up -d --no-build --no-deps --no-recreate --scale "$s=2" "$s" || return 1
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
swap() { # <services>: those that run now and whose image, settings or rights changed, one at a time
  local s old new
  for s in "$@"; do
    old=$("${DC[@]}" ps -q --status running "$s" | head -n1)
    [ -n "$old" ] || { echo "not running, left alone: $s"; continue; }
    new=$(docker image inspect -f '{{.Id}}' "ghcr.io/opeshealth/medicuria-$(image_of "$s"):$SHA")
    if [ "$(docker inspect -f '{{.Image}}' "$old")" = "$new" ]; then case "$REDO" in *" $s "*) ;; *) echo "unchanged $s"; continue ;; esac; fi
    SWAPPED=$((SWAPPED+1)); CHANGED+=("$s")
    if can_overlap "$old" "$s"; then
      echo "-- swap $s (overlap: old keeps serving until the new one is healthy)"
      WHOLE=1; swap_overlap "$s" "$old" || die "$s: the new container did not become healthy (the old one is still serving)"
      WHOLE=0; [ -z "$STOP" ] || stopped "$STOP"
    else
      echo "-- swap $s (recreate)"
      "${DC[@]}" up -d --no-build --no-deps --force-recreate "$s"
    fi
    bash ./readiness.sh --wait 600 "$s" || die "$s did not become ready"
  done
}
# Settings are read at start. A service whose settings file has another value than the process that runs (an earlier attempt wrote it and stopped) is
# swapped too, although neither its image nor its rights changed in this run. Compared inside the container; nothing is printed.
settings_read() { # <service> <setting>...
  local id s=$1 v; shift
  id=$("${DC[@]}" ps -q --status running "$s" | head -n1); [ -n "$id" ] || return 0
  for v in "$@"; do
    docker exec "$id" sh -c '. /run/medicuria/service.env; eval "now=\${$1:-}"; [ -z "$now" ] || tr "\0" "\n" </proc/1/environ | grep -qxF -- "$1=$now"' sh "$v" </dev/null >/dev/null 2>&1 ||
      { echo "$s started before its setting $v was written: it is started again"; REDO+="$s "; return 0; }
  done
}
signin_check() { # the page staff sign in on, from outside; a swap may need a moment
  local code n
  for n in $(seq 12); do
    code=$(curl -ks -o /dev/null -w '%{http_code}' --max-time 20 "$SIGNIN_URL" || true)
    [ "$code" != 200 ] || break
    [ "$n" = 12 ] || sleep 5
  done
  [ "$code" = 200 ] || die "staff sign-in page $SIGNIN_URL answered $code"
  echo "sign-in page: 200"
  # Optional end-to-end sign-in smoke (a site script that signs in with a test persona); runs when set, never with real credentials here.
  if [ -n "${MEDICURIA_SIGNIN_SMOKE:-}" ]; then bash -c "$MEDICURIA_SIGNIN_SMOKE" || die "sign-in smoke failed"; fi
}

# On the copy no service runs: the databases, rights and settings files go through the same steps, the services are only named.
if [ "$REHEARSE" = 1 ]; then swap() { echo "-- here the running stack swaps: $*"; }; signin_check() { :; }; token_check() { :; }; fi

apply_all() {   # steps 5 and 6: everything that changes the installation, in order
step "5/8 sign-in"
# Files on the secrets volume; the services read them when they start. New service clients must be there before the issuer and their users start.
if [ "$ROLES_CHANGED" = 1 ]; then
  if [ "$REHEARSE" = 1 ] || ! grep -q '^RIGHTS_BEFORE=' "$PREV_STATE"; then   # an unfinished attempt has kept them already
    "${DC[@]}" run --rm --no-deps -T --entrypoint sh secrets-init -s save "$STAMP" < "$HERE/rights-before.sh"
    echo "RIGHTS_BEFORE=$STAMP" >> "$PREV_STATE"
  fi
  RIGHTS_CHANGED=1
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh secrets-init /init/refresh-personas.sh </dev/null
  settings_check after
  # The issuer that runs now keeps the rights it read when it started; the new one is started after the clinical service. Before the issuer hands out the new rights: the operations service refuses a sign-in with a right that its own rows lack, and accepts the opposite.
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh seed /init/refresh-ops-grants.sh </dev/null
  # Staff sign-in has its own copy (who may witness with a PIN). Rows of retired jobs stay in it: staff-signin-init.sh finds them there and locks them.
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh staff-signin-init -ec 'cd /secrets; new=$(cat issuer/personas.txt; awk -F"|" "NR==FNR{k[\$1];next} /^job/&&!(\$1 in k)" issuer/personas.txt staff-signin/personas.txt)
    printf "%s\n" "$new" > staff-signin/personas.txt' </dev/null
  REDO+="staff-signin oidc-issuer clinical-peer-tokens operations-core clinical-core pharmacy-core hr-payroll-core scheduling-core insurance-core referrals-core portal-core specialty-core audit-relay "
fi
# The consent the registration desk records is the one the services ask for, and the client of the emergency desk. The policy files are read at start.
CONSENT=$("${DC[@]}" run --rm --no-deps -T --entrypoint sh secrets-init /init/care-consent-link.sh </dev/null)
echo "$CONSENT"
case "$CONSENT" in *"link: changed"*) REDO+="oidc-issuer clinical-core m07-nutrition-delivery " ;; esac
# staff-signin-init.sh as a whole also rewrites the persona buttons and staff IDs, so it runs only for a new migration, with the buttons as they are.
if [ -n "$SIGNIN_PLAN" ]; then
  buttons=$("${DC[@]}" run --rm --no-deps -T --entrypoint cat staff-signin-init /secrets/issuer/demo_personas </dev/null)
  "${DC[@]}" run --rm --no-deps -T -e MEDICURIA_SYNTHETIC_DEMO_PERSONAS="$buttons" staff-signin-init </dev/null
  while IFS= read -r f; do APPLIED+=("signin_synthetic_test $f"); done <<<"$SIGNIN_PLAN"
fi
# The secret with which HR closes and links sign-ins (leaving, new employee), and the keys that check a witness's PIN.
HRLINK=$("${DC[@]}" run --rm --no-deps -T --entrypoint sh staff-signin-init /init/hr-signin-link.sh </dev/null)
echo "$HRLINK"
case "$HRLINK" in *"link: changed"*) REDO+="staff-signin hr-payroll-core " ;; esac
settings_read staff-signin MEDICURIA_SIGNIN_LEAVING_SECRET
settings_read hr-payroll-core MEDICURIA_HR_SIGNIN_LEAVING_SECRET
settings_read operations-core MEDICURIA_M22_PHARMACY_CLIENT_SECRET
# The read-only secret with which the patient portal asks whether its module is switched off.
PORTALLINK=$("${DC[@]}" run --rm --no-deps -T --entrypoint sh staff-signin-init /init/portal-signin-link.sh </dev/null)
echo "$PORTALLINK"
case "$PORTALLINK" in *"link: changed"*) REDO+="staff-signin portal-core " ;; esac
# The secret with which the audit service asks who holds the jobs that review the audit record.
AUDITLINK=$("${DC[@]}" run --rm --no-deps -T --entrypoint sh staff-signin-init /init/audit-signin-link.sh </dev/null)
echo "$AUDITLINK"
case "$AUDITLINK" in *"link: changed"*) REDO+="staff-signin audit-core " ;; esac
# The secret with which the health programmes, clinical content and offline work ask whether a job picked for the second person is held.
JOBSLINK=$("${DC[@]}" run --rm --no-deps -T --entrypoint sh staff-signin-init /init/second-jobs-link.sh </dev/null)
echo "$JOBSLINK"
case "$JOBSLINK" in *"link: changed"*) REDO+="staff-signin programmes-core clinical-content-core offline-sync-core " ;; esac
if [ "$HOSPITAL" = 1 ]; then   # the service logins this release added, for the clinical service
  "${DC[@]}" run --rm --no-deps -T --entrypoint bash secrets-init /init/hospital-mode.sh refresh </dev/null || die "the list of service logins was not written"; fi
WITNESS=$("${DC[@]}" run --rm --no-deps -T --entrypoint sh staff-signin-init /init/witness-keys.sh </dev/null)
echo "$WITNESS"
case "$WITNESS" in *"keys: changed"*) REDO+="clinical-core pharmacy-core " ;; esac
# The new sign-in service wants the person's own token with every staff administration page, which an earlier web app does not send. So it comes after the
# web app, when the sign-in service that runs has the route the new issuer reports to; an older one is replaced here, first.
SIGNIN_LAST=0
if grep -qs '"/internal/session-start"' "$PREV_SERVICES/staff-signin/src/main/java/org/medicuria/signin/SessionController.java"; then SIGNIN_LAST=1; else swap "${G_SIGNIN[@]}"; fi
signin_check

step "5/8 billing and rights"
migrate operations_synthetic_test
swap operations-core
signin_check
# Once it runs well it stays when the others go back: an earlier one would charge a medicine again that the new one put on the bill when it was prescribed
# (V1335), and cannot pay a supplier in cash (V1326).
echo "KEEP_SERVICE=operations-core" >> "$PREV_STATE"
migrate privacy_synthetic_test
swap privacy-core
# Only now, after the operations service that knows them: rights that limit a person to some kinds of file. identity-init applies the identity files and
# installs the jobs from the refreshed accounts; the grant sync and each person's next request then rebuild the grants. job_roles_document_kinds_v1.sql
# is for a hospital commissioned with identity_db_apply.sh: here the same rights come from pilot-roles.catalog, and it must not be applied by hand.
identity_step
# It wrote with which login the pharmacy asks who holds a job.
settings_read pharmacy-core MEDICURIA_M13_STAFF_IDENTITY_DB_PASSWORD MEDICURIA_M13_STAFF_IDENTITY_DB_URL
REDO+="m33-grant-sync "
swap m33-grant-sync
# Before the clinical service, which reads there who may not work, and before the issuer, whose tokens carry a right the earlier HR service does not know.
migrate hr_synthetic_test
swap hr-payroll-core
signin_check
# It stays: after V1592 an earlier one cannot run Cameroon pay, taxes an untaxed allowance and forgets one that repeats.
echo "KEEP_SERVICE=hr-payroll-core" >> "$PREV_STATE"

step "5/8 patient portal"
# The new portal cannot answer a patient without V562. The login with which it hands a patient's choices on to the chart and the message service: after the
# portal's migrations, before its new service. It reads the portal's outbox and changes delivery state only; an earlier portal does not use it.
case " ${rest[*]} " in *" portal_synthetic_test "*) migrate portal_synthetic_test
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init /init/portal-dispatcher.sh </dev/null ;; esac
swap "${G_PORTAL[@]}"
# It stays when the others go back: an earlier one refuses the deaths the new clinical service tells it, and opens the access of a patient who died.
echo "KEEP_SERVICE=portal-core" >> "$PREV_STATE"
signin_check

step "5/8 bookings"
case " ${rest[*]} " in *" scheduling_synthetic_test "*) migrate scheduling_synthetic_test ;; esac
swap "${G_BOOKING[@]}"
# It stays when the others go back, because the new clinical service stays: an earlier one refuses its proofs.
echo "KEEP_SERVICE=scheduling-core" >> "$PREV_STATE"
signin_check

step "5/8 care"
# From these files on, the database refuses a sample, a scan and the freeing of a bed that an older clinical service writes: rollback.sh must know.
# New here when such a file is still waiting, or when the release that runs now does not have it (a second attempt after a failed one).
GUARD='CREATE.*(bed_release_payment_checked|lab_payment_before_collection_guard)'
has_guard() { grep -qE "$GUARD" "$@" 2>/dev/null; }
new_guard=0
while IFS= read -r f; do if [ -n "$f" ] && has_guard "$REPO/services/clinical-core/db/$f"; then new_guard=1; fi; done <<<"$(waiting clinical_synthetic_test)"
if [ -d "$prev_stack/../../services/clinical-core/db/migration" ] && ! has_guard -r "$prev_stack/../../services/clinical-core/db/migration"; then new_guard=1; fi
[ "$new_guard" = 0 ] || echo "PAYMENT_RULES_NEW=1" >> "$PREV_STATE"
stays_check 120   # with the new billing service, and before the database asks for the payment
migrate clinical_synthetic_test
capture_grants clinical
if [ "$(dbread postgres -c "SELECT count(*) FROM pg_roles WHERE rolname='medicuria_nutrition_delivery'")" = 1 ]; then
  for f in "${FEED[@]}"; do dbadmin clinical_synthetic_test -f - < "$f"; done
fi
case " ${rest[*]} " in *" nutrition_synthetic_test "*) migrate nutrition_synthetic_test ;; esac
swap "${G_KITCHEN[@]}"
# Both stay: the kitchen worker and its database row name the same consent from clinical V1355 on (an earlier worker would send the kitchen no allergy),
# and an earlier kitchen service refuses allergies in words, which clinical-core keeps sending after a rollback.
echo "KEEP_SERVICE=nutrition-core" >> "$PREV_STATE"
echo "KEEP_SERVICE=m07-nutrition-delivery" >> "$PREV_STATE"
swap "${G_CARE[@]}"
# After an earlier attempt that went back: the payment rules it switched off are switched on again, unless an administrator decided otherwise since.
RULES=$(dbadmin clinical_synthetic_test -v mode=on -f - < "$HERE/payment-rules.sql" 2>&1) || die "payment rules: $RULES"
echo "$RULES"
signin_check
token_check   # the new clinical service with the tokens of the earlier issuer
# It stays too: an earlier one refuses the tokens of the new issuer, sends the alert of a critical laboratory value a second time (V1386)
# and cannot write the payment checks. rollback.sh takes the issuer back first.
echo "KEEP_SERVICE=clinical-core" >> "$PREV_STATE"
swap "${G_ISSUER[@]}"
signin_check
token_check 1

step "5/8 pharmacy"
migrate pharmacy_synthetic_test
capture_grants pharmacy
swap "${G_PHARMACY[@]}"
signin_check
# Both stay when the others go back: an earlier pharmacy does not know the new quantity of a changed medicine (V1580) and would give the old number of
# tablets of the new strength; an earlier feed reads a stop that was lifted as another stop.
echo "KEEP_SERVICE=pharmacy-core" >> "$PREV_STATE"
echo "KEEP_SERVICE=m13-feed-relay" >> "$PREV_STATE"

step "5/8 the other services"
for db in "${rest[@]}"; do case "$db" in portal_synthetic_test|scheduling_synthetic_test|nutrition_synthetic_test) ;; *) migrate "$db" ;; esac; done
swap "${G_OTHER[@]}"
signin_check

step "6/8 log engine"
# The read-only grants and the list of sources, printed by the new relay image: after identity-init and every migration, before the log service. A failure
# is shown here and on the technical health page of the log; it does not stop the release.
"${DC[@]}" --profile workers run --rm --no-deps -T audit-relay-authority </dev/null || echo "WARNING: the audit relay grants were not printed"
AUDITLINKS=$("${DC[@]}" --profile workers run --rm --no-deps -T audit-links-init </dev/null) || echo "WARNING: not every source of the audit log is connected (see above)"
echo "$AUDITLINKS"
case "$AUDITLINKS" in *"recreate audit-relay"*) REDO+="audit-relay " ;; esac
for db in ${late[@]+"${late[@]}"}; do migrate "$db"; done
swap "${G_LOG[@]}"
signin_check

step "6/8 screens"
swap "${G_WEB[@]}"
[ "$SIGNIN_LAST" = 0 ] || swap "${G_SIGNIN[@]}"
identity_late
}
if [ "$REHEARSE" = 1 ]; then
  step "rows before"; row_counts > "$WORK/before"; echo "$(grep -c . "$WORK/before") tables"
  apply_all
  step "the first time is done: is every file applied, and did it leave what it says?"
  left_check
  row_counts > "$WORK/after"; ok=1
  step "rows after the first time"; compare_counts "$WORK/before" "$WORK/after" || ok=0
  echo "  the largest tables:"; sort -k3,3nr "$WORK/after" | awk 'NR<=30{print "    " $0}' # not head: it closes the pipe early, sort is stopped, and the rehearsal ends as if interrupted
  step "the same again, as a repeated release does it"
  STAMP=$(date +%Y%m%d-%H%M%S); apply_all
  row_counts > "$WORK/again"
  step "rows after the second time, compared with the first"; compare_counts "$WORK/after" "$WORK/again" || ok=0
  [ "$ok" = 1 ] || die "a table lost rows (GONE or FEWER above)"
  step "REHEARSAL PASSED for $SHA: restored, applied, repeated; no table lost a row. Read the lines with WARNING, FAIL or CHECK BY HAND above, if any"
  exit 0
fi
apply_all

# ---------------------------------------------------------------- 7. post-checks
step "7/8 post-checks"
signin_check
token_check 1
relay_check
stays_check 60
# What the services said when they started: does billing answer the question "is it paid?". A wrong answer stops no patient, so it stops no release.
for s in operations-core clinical-core pharmacy-core; do
  said=$("${DC[@]}" logs --no-log-prefix --tail 5000 "$s" 2>/dev/null | grep -o 'payment question:.*' | tail -n1 || true)
  case "$said" in *answered*|*"address found"*) echo "$s: $said" ;; *) echo "WARNING: $s: ${said:-payment question: nothing in the log}. Unpaid services may not be held" ;; esac
done
# Medicines received by departments, and who holds a job: both must answer, or the release goes back.
bash ./check-links.sh must || die "a link this release needs does not answer (see above)"
left_check
[ "$HOSPITAL" = 0 ] || rls_check
stack_ready || die "the whole stack is not ready (see above)"

# ---------------------------------------------------------------- 8. done
FINISHED=1; trap '' HUP INT TERM PIPE; set +e   # the release is good: from here nothing takes it back
{
  echo "# written by deploy.sh $STAMP"
  echo "MODE=images"; echo "DEPLOYED_TAG=$SHA"; echo "DEPLOYED_AT=$STAMP"; echo "BACKUP_FILE=$BACKUP_FILE"; echo "PREVIOUS_STATE=$PREV_STATE"
} > "$STATE" || echo "WARNING: $STATE was not written" >&2
sed -i 's/^ATTEMPT=open/ATTEMPT=done/' "$PREV_STATE"
echo "$CATALOGS" > "$PHASH_FILE"
# The director and the administrator receive every urgent alert. Repeatable, no accounts added; a refusal never fails the release.
bash ./set-urgent-alert-receivers.sh --apply || echo "WARNING: the urgent alert receivers were not set. Run: bash deploy/synthetic/set-urgent-alert-receivers.sh --apply"
# Links between services that are missing, in plain words. A finding, never a failure of the release.
bash ./check-links.sh || echo "WARNING: links between services are missing (see above)."
step "8/8 done: $TARGET runs $SHA (swapped: ${CHANGED[*]:-none}); backup $BACKUP_FILE"
exit 0
