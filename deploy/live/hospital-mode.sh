#!/usr/bin/env bash
# Switches one installation from test mode to hospital mode, for real patients (docs/spec/09-operations.md, "Hospital mode"). Runs on the server, from the
# folder of the release that runs now. Nothing in a release does this by itself.
#   bash deploy/live/hospital-mode.sh              dry run: checks, asks nothing, says what is missing and what would change; changes nothing
#   bash deploy/live/hospital-mode.sh --ask        dry run that asks for the values of the written authorisation which are not in the settings file yet
#   bash deploy/live/hospital-mode.sh --apply      checks again, asks for what is missing, asks for the word "hospital", then switches
#   bash deploy/live/hospital-mode.sh --back       to test mode again, only while no patient was registered since the switch
#   bash deploy/live/hospital-mode.sh --passwords-handed-over   empties the list of one-time passwords of the installed accounts, after each was handed over
# The reference, the day, the job and the references of the modules come from the person at the keyboard or from the settings file. This script never
# fills one in and never proposes one: they stand on the paper that the hospital signed.
# Once a real patient is registered there is no way to test mode; going back then means an earlier release of hospital mode (rollback-release.sh).
# Staff numbers and staff IDs are shown on the screen only. No password, key or patient is shown.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); STACK=$(cd "$HERE/../synthetic" && pwd)
export MSYS_NO_PATHCONV=1
DO=dry; ASK=0
case "${1:-}" in '') ;; --dry-run) ;; --ask) ASK=1 ;; --apply) DO=apply; ASK=1 ;; --back) DO=back ;; --passwords-handed-over) DO=passwords ;; *) sed -n '4,8p' "$0"; exit 2 ;; esac
LIVE_ENV=${MEDICURIA_LIVE_ENV:-/opt/medicuria/live.env}
[ -r "$LIVE_ENV" ] || { echo "cannot read $LIVE_ENV" >&2; exit 1; }
set -a; # shellcheck disable=SC1090
. "$LIVE_ENV"; set +a
# shellcheck source=/dev/null
. "$STACK/hospital-guard.sh"
PROJECT=${MEDICURIA_COMPOSE_PROJECT:-medicuria-synthetic}
BACKUP_DIR=${MEDICURIA_LIVE_BACKUP_DIR:-/opt/medicuria/backups}
export MEDICURIA_BACKUP_HOST_DIR="${MEDICURIA_BACKUP_HOST_DIR:-$BACKUP_DIR}" MEDICURIA_SYNTHETIC_PROJECT=$PROJECT MEDICURIA_SYNTHETIC_DEMO_TITLES=0 MEDICURIA_IMAGE_PULL=never
NOTE="$BACKUP_DIR/hospital-mode.env"   # when the switch was made, and how many patients there were; no names
BLOCK_A="# hospital mode: begin (deploy/live/hospital-mode.sh)"; BLOCK_B="# hospital mode: end"
die() { echo "STOPPED: $*" >&2; exit 1; }
cd "$STACK"

# The compose call for one mode, with the images that run now.
TAG=$(sed -n 's/^DEPLOYED_TAG=//p' "$BACKUP_DIR/release-state-live.env" 2>/dev/null | tail -n1 || true)
compose() { # <hospital|test>
  DC=(docker compose -p "$PROJECT" -f compose.yaml -f compose.e2e.yaml -f compose.live.yaml -f compose.staff-signin.yaml -f compose.identity.yaml)
  [ "$1" = test ] || DC+=(-f compose.hospital.yaml)
  if [ -n "$TAG" ]; then export MEDICURIA_IMAGE_TAG=$TAG; DC+=(-f compose.images.yaml); fi
  if docker volume inspect "${PROJECT}_pgdata" >/dev/null 2>&1; then DC+=(-f compose.pgdata.yaml); fi
  if [ -n "${MEDICURIA_BACKUP_NETWORK_DIR:-}" ]; then DC+=(-f compose.backup-share.yaml); fi
  if [ -n "${MEDICURIA_BACKUP_OFFSITE_DIR:-}" ]; then DC+=(-f compose.backup-offsite.yaml); fi
  if [ "${MEDICURIA_MEMORY_LIMITS:-0}" = 1 ]; then DC+=(-f compose.limits.yaml); fi
  DC+=(--profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
}
keys() { "${DC[@]}" run --rm --no-deps -T --entrypoint bash secrets-init /init/hospital-mode.sh "$1" </dev/null; }
secret_sh() { "${DC[@]}" run --rm --no-deps -T --entrypoint sh secrets-init -c "$1" </dev/null | tr -d '\r'; }
sql() { # <database> <query>; a query that fails stops the script
  "${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c \
    'PGPASSWORD=$(cat /run/medicuria/postgres_password) exec psql -X -qAt -v ON_ERROR_STOP=1 -h postgres -U postgres -d "$1" -c "$2"' sh "$1" "$2" </dev/null | tr -d '\r'
}
number() { [[ "$1" =~ ^[0-9]+$ ]] || die "$2 could not be read from the database"; }
PATIENTS="SELECT count(*) FROM patient_master_index"
# These run with settings or keys that the mode changes: first the sign-in service and the clinical service, which must agree on the key, then the others.
ORDER="oidc-issuer clinical-core"
restart_all() {
  local s run rest
  run=$("${DC[@]}" ps --services --status running)
  rest=$(grep -vxE 'postgres|pg-a|pg-b|pg-ha|etcd|haproxy|oidc-issuer|clinical-core|web|tls-edge' <<<"$run" || true)
  # shellcheck disable=SC2086
  for s in $ORDER $rest tls-edge web; do
    grep -qx "$s" <<<"$run" || continue
    "${DC[@]}" up -d --no-build --no-deps --force-recreate --pull never "$s" </dev/null || return 1
    bash ./readiness.sh --wait 600 "$s" </dev/null || return 1
  done
}
without_block() { awk -v a="$BLOCK_A" -v b="$BLOCK_B" '$0==a{skip=1} !skip{print} $0==b{skip=0}' "$1"; }
SAVED="$BACKUP_DIR/live-env-before-hospital-mode.env"
settings_back() { ( umask 077; without_block "$LIVE_ENV" > "$LIVE_ENV.new" ) && mv -f -- "$LIVE_ENV.new" "$LIVE_ENV"; }
go_back() { # the keys, the settings, then the services
  local n
  # After the settings are taken away this process must forget them too, or the compose files would still get them.
  keys back || return 1
  settings_back || return 1
  for n in $(compgen -e | grep -E '^MEDICURIA_(PROFILE|HOSPITAL_.*|M[0-9]{2}_(ENABLED|AUTHORIZATION_REF))$' || true); do unset "$n"; done
  set -a; # shellcheck disable=SC1090
  . "$LIVE_ENV"; set +a
  compose test
  restart_all
}
lock() {
  if command -v flock >/dev/null 2>&1; then exec 9>"$BACKUP_DIR/.release-live.lock" && flock -n 9 || die "a release is running on this machine; nothing was changed"; fi
}

# ---------------------------------------------------------------- back to test mode
if [ "$DO" = back ]; then
  compose hospital
  medicuria_hospital_mode || die "this installation is not in hospital mode"
  [ -r "$NOTE" ] || die "$NOTE is missing, so nobody knows when the switch was made. There is no way back to test mode"
  since=$(sed -n 's/^SWITCHED_AT=//p' "$NOTE"); before=$(sed -n 's/^PATIENTS_BEFORE=//p' "$NOTE")
  [[ "$since" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}Z$ ]] && [[ "$before" =~ ^[0-9]+$ ]] || die "$NOTE cannot be read; there is no way back to test mode"
  lock
  now=$(sql clinical_synthetic_test "$PATIENTS"); number "$now" "the number of patients"
  new=$(sql clinical_synthetic_test "SELECT count(*) FROM patient_registration_audit WHERE recorded_at>='$since'"); number "$new" "the registrations since the switch"
  [ "$new" = 0 ] && [ "$now" = "$before" ] || die "patients were registered since the switch ($since). Real records are never held in test mode. Use an earlier release of hospital mode: deploy/live/rollback-release.sh"
  go_back || die "going back did not finish: see above, repair it and run this again"
  mv -f -- "$NOTE" "$NOTE.ended"
  echo "This installation is in test mode again. Everybody signs in again. No real patient may be entered."
  exit 0
fi

if [ "$DO" = passwords ]; then
  if medicuria_hospital_mode; then compose hospital; else compose test; fi
  IFS= read -r -p "The list cannot be read again afterwards; an administrator can still give a person a new one-time password. Type the word handed-over: " word || word=""
  [ "$word" = handed-over ] || die "not confirmed; nothing was changed"
  secret_sh ': > /secrets/staff-signin/demo_accounts.txt' || die "the list was not emptied"
  echo "The list of one-time passwords is empty."; exit 0
fi

# ---------------------------------------------------------------- checks; each one is done, so that one run shows everything
compose test
if medicuria_hospital_mode; then echo "This installation is in hospital mode already."; exit 0; fi
MISSING=(); missing() { MISSING+=("$1"); echo "  MISSING  $1"; }; ok() { echo "  ok       $1"; }
echo "== 1. the written authorisation of the hospital"
declare -A GIVEN
answer() { # <setting> <question>: from the settings, or from the person. Never a proposal.
  local v=${!1:-}
  if [ -z "$v" ] && [ "$ASK" = 1 ]; then
    IFS= read -r -p "  $2: " v || die "no answer; nothing was changed"
  fi
  if [ -n "$v" ]; then export "$1=$v"; GIVEN[$1]=$v; fi
}
answer MEDICURIA_HOSPITAL_AUTHORIZATION_REF "Reference on the signed authorisation"
answer MEDICURIA_HOSPITAL_AUTHORIZATION_DATE "Day it was signed (YYYY-MM-DD)"
answer MEDICURIA_HOSPITAL_AUTHORIZATION_JOB "Job of the person who signed"
for m in $MEDICURIA_GATED_MODULES; do
  v=MEDICURIA_${m}_ENABLED
  if [ -z "${!v:-}" ] && [ "$ASK" = 1 ]; then
    IFS= read -r -p "  Is module $m in the authorisation? yes or no: " a || die "no answer; nothing was changed"
    case "$a" in yes) export "$v=true" ;; no) export "$v=false" ;; esac
  fi
  [ -z "${!v:-}" ] || GIVEN[$v]=${!v}
  [ "${!v:-}" != true ] || answer "MEDICURIA_${m}_AUTHORIZATION_REF" "Reference for module $m"
done
why=$(medicuria_hospital_refusals)
if [ -z "$why" ]; then ok "reference, day, job, and an answer for each module"; else while IFS= read -r l; do missing "$l"; done <<<"$why"; fi

echo "== 2. an encrypted backup of today"
# The day in the hospital's time zone; the name of a set holds its time in UTC.
zone=${MEDICURIA_FACILITY_TIME_ZONE:-Africa/Douala}; found=""
sets=${MEDICURIA_BACKUP_DIR:-$MEDICURIA_BACKUP_HOST_DIR}
newest=$(ls -1 "$sets" 2>/dev/null | grep -E '^medicuria-[0-9]{8}T[0-9]{6}Z\.sha256$' | sort | tail -n1 || true)
if [ -n "$newest" ]; then
  s=${newest#medicuria-}; made=$(TZ=$zone date -d "${s:0:4}-${s:4:2}-${s:6:2}T${s:9:2}:${s:11:2}:${s:13:2}Z" +%Y-%m-%d)
  [ "$made" != "$(TZ=$zone date +%Y-%m-%d)" ] || found=$newest
fi
if [ -z "$found" ]; then missing "a backup made today in $sets (newest: ${newest:-none}). Run deploy/synthetic/backup-nightly.sh"
elif awk '{print $2}' "$sets/$found" | sed 's/^\*//' | grep -vE '(\.enc|-databases\.txt)$' | grep -q .; then missing "an encrypted backup: $found holds a file that is not encrypted"
elif ! grep -q -- '-secrets\.tar\.gz\.enc$' "$sets/$found"; then missing "a backup with the keys: $found has none"
elif ! (cd "$sets" && sha256sum --strict -c -- "$found" >/dev/null 2>&1); then missing "a whole backup: the files of $found do not match their checksums"
else ok "$found, encrypted and whole"; fi
[ -n "${MEDICURIA_BACKUP_PASSPHRASE_FILE:-}" ] && [ -r "$MEDICURIA_BACKUP_PASSPHRASE_FILE" ] && ok "the passphrase file of the release backups" || missing "MEDICURIA_BACKUP_PASSPHRASE_FILE in the settings: hospital mode writes no unencrypted backup"

echo "== 3. people"
# Accounts that came with the installation (jobs, not people), and the accounts of the clinical service's old list, without the service logins.
installed=$(secret_sh "grep -v '^#' /secrets/issuer/personas.txt | cut -d'|' -f3" | grep -E '^[0-9a-f-]{36}$' | sort -u || true)
listed=$(secret_sh "cut -d'|' -f7 /secrets/issuer/service_clients; echo --; sed -n 's/^grant\.[0-9]*\.actor=//p' /secrets/clinical-core/roster.txt" |
  awk '/^--$/{l=1;next} !l{svc[$0]=1;next} !($0 in svc)' | grep -E '^[0-9a-f-]{36}$' | sort -u || true)
[ -n "$installed" ] || die "the list of installed accounts could not be read"
working=$(sql identity_synthetic_test "SELECT DISTINCT actor_id||' '||profile_code FROM medicuria_identity.staff_assignments WHERE status='ACTIVE' AND starts_at<=now() AND ends_at>now()") || die "the jobs of staff could not be read"
signin=$(sql signin_synthetic_test "SELECT user_ref||' '||staff_id||' '||must_set_password FROM medicuria_signin.credentials WHERE NOT admin_locked") || die "the sign-in accounts could not be read"
admins=0
for a in $(awk '$2=="JOB_IT_ADMINISTRATOR"{print $1}' <<<"$working"); do
  ! grep -qx "$a" <<<"$installed" || continue
  ! grep -qE "^$a [^ ]+ (f|false)\$" <<<"$signin" || admins=$((admins+1))
done
[ "$admins" -gt 0 ] && ok "$admins administrator(s) with a named account of their own and their own password" \
  || missing "an IT administrator with a named account: added on the screen, approved, and signed in once with a password of their own"
only_list=$(awk 'FILENAME==ARGV[1]{l[$1]=1;next} FILENAME==ARGV[2]{j[$1]=1;next} ($1 in l)&&!($1 in j){print $2}' <(printf '%s\n' "$listed") <(printf '%s\n' "$working") <(printf '%s\n' "$signin") | sort -u)
n=$(grep -c . <<<"$only_list" || true)
if [ "$n" = 0 ]; then ok "nobody gets clinical rights from the old list alone"
else echo "  NOTE     $n open account(s) have clinical rights from the old list only. In hospital mode they cannot open a patient until the person has a named"
  echo "           account with a job. Staff IDs: $(tr '\n' ' ' <<<"$only_list")"; fi
left=$(secret_sh 'if [ -s /secrets/staff-signin/demo_accounts.txt ]; then echo yes; else echo no; fi')
[ "$left" = no ] && ok "no list of one-time passwords is kept" \
  || missing "the list of one-time passwords handed over and emptied: bash deploy/live/hospital-mode.sh --passwords-handed-over"

echo "== 4. the installation"
[ "$(keys mode | tr -d '\r\n ')" = test ] && ok "the keys are in test mode" || missing "keys in test mode: an earlier switch was cut short. Run --back or ask for help"
# The names of the classes stand readable in the program file.
id=$("${DC[@]}" ps -q clinical-core | head -n1)
[ -n "$id" ] && docker exec "$id" grep -qF org/medicuria/hospital/HospitalClinicalCoreApplication /app/app.jar </dev/null && ok "the clinical service that runs knows hospital mode" \
  || missing "a clinical service that knows hospital mode: deploy this release first"
DBS=$("${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init -c "cut -d' ' -f1 /run/medicuria/role_passwords" </dev/null | tr -d '\r' | sort -u); [ -n "$DBS" ] || die "the list of databases could not be read"
bad=0; while read -r db svc; do
  "${DC[@]}" run --rm --no-deps -T -e MEDICURIA_FORCE_RLS_ENFORCE=strict --entrypoint sh db-init -c \
    'PGPASSWORD=$(cat /run/medicuria/postgres_password) PGHOST=postgres PGUSER=postgres exec sh /init/force-rls-check.sh "$1" "$2"' sh "$svc" "$db" </dev/null >/dev/null || bad=1
done < <(awk 'NR==FNR{dir[$1]=$2;next} ($1 in dir){print $1,dir[$1]}' \
  <(sed -n '/^dir_for()/,/^}/p' "$HERE/../release/deploy.sh" | grep -oE '[a-z_]+_synthetic_test\) echo [a-z-]+' | sed 's/) echo / /') <(printf '%s\n' "$DBS"))
[ "$bad" = 0 ] && ok "every table has forced row-level security, or is on the written list of exceptions" || missing "forced row-level security on every table (the tables are named above)"
patients=$(sql clinical_synthetic_test "$PATIENTS"); number "$patients" "the number of patients"

echo "== what the switch changes"
cat <<TEXT
  - A new signing key, readable by the sign-in service alone. Everybody signs in again.
  - The key of the patient data goes to a file of its own. Its bytes do not change, so every record stays readable.
  - No sign-in by job without a password, no test accounts, no test data, no probes. Staff ID and password or PIN stay.
  - Modules in use: $(for m in $MEDICURIA_GATED_MODULES; do v=MEDICURIA_${m}_ENABLED; [ "${!v:-}" != true ] || printf '%s ' "$m"; done)
  - The services start again one after another: plan about 20 minutes in which staff cannot work.
  - $patients patient(s) are in the system now. They stay, and from then on count as real. Invented patients must be marked by an administrator before.
  - Going back to test mode is possible until the first patient is registered.
TEXT
if [ "${#MISSING[@]}" -gt 0 ]; then echo "NOT READY: ${#MISSING[@]} thing(s) missing (above). Nothing was changed."; exit 1; fi
if [ "$DO" = dry ]; then echo "READY. Nothing was changed. To switch: bash deploy/live/hospital-mode.sh --apply"; exit 0; fi

# ---------------------------------------------------------------- the switch
IFS= read -r -p "Type the word hospital to switch now: " word || word=""
[ "$word" = hospital ] || die "not confirmed; nothing was changed"
lock
( umask 077; cp -- "$LIVE_ENV" "$SAVED" )
at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
( umask 077; printf 'SWITCHED_AT=%s\nPATIENTS_BEFORE=%s\n' "$at" "$patients" > "$NOTE" )
# The settings first: with them, and with the earlier keys, every service refuses to start. So a switch that is cut short leaves nothing open.
( umask 077
  without_block "$LIVE_ENV" > "$LIVE_ENV.new"
  { echo "$BLOCK_A"; echo "MEDICURIA_PROFILE=hospital"
    for k in $(printf '%s\n' "${!GIVEN[@]}" | sort); do printf '%s=%q\n' "$k" "${GIVEN[$k]}"; done
    echo "$BLOCK_B"; } >> "$LIVE_ENV.new" )
mv -f -- "$LIVE_ENV.new" "$LIVE_ENV"
export MEDICURIA_PROFILE=hospital
compose hospital
if "${DC[@]}" config -q && keys to && restart_all && bash "$HERE/hospital-mode-check.sh" "$PROJECT"; then
  echo "This installation is in hospital mode since $at. Everybody signs in again. Make a new backup now: bash deploy/synthetic/backup-nightly.sh"
  exit 0
fi
now=$(sql clinical_synthetic_test "$PATIENTS" || true)
[ "$now" = "$patients" ] || die "the switch did not work (see above), and patients were registered meanwhile or cannot be counted. It stays in hospital mode: repair what is named above, then run deploy/live/hospital-mode-check.sh"
echo "The switch did not work (see above): going back to test mode." >&2
go_back && mv -f -- "$NOTE" "$NOTE.ended" && die "the installation is in test mode again, as before"
die "GOING BACK FAILED. The settings before the switch are in $SAVED. Run: bash deploy/live/hospital-mode.sh --back"
