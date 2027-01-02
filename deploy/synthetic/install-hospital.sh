#!/usr/bin/env bash
# The one installation command of a hospital: the full file set the demo and the live server run (sign-in, staff accounts, links between services,
# pharmacy, insurance, specialties), then the receivers of urgent alerts, then a check of every link. It stops with a clear list when a link is missing.
#   bash install-hospital.sh                build, start and set up
#   bash install-hospital.sh --nobuild      with images that are already here
# Extra overlays (for example compose.live.yaml) go in MEDICURIA_SYNTHETIC_EXTRA_COMPOSE, as for upgrade.sh. A machine that already has the stack keeps
# its data, but is updated with upgrade.sh or deploy/release/deploy.sh, not with this script. Settings with their defaults:
#   MEDICURIA_FACILITY_TIME_ZONE            Africa/Douala   the hospital's time zone, for every service
#   MEDICURIA_HAND_OFF_LATE_MINUTES         15              when something waiting between two services is shown as late
#   MEDICURIA_M03_BILLING_NOT_ANSWERING     CONTINUE        CONTINUE or HOLD: a routine patient while billing does not answer
#   MEDICURIA_DEMO_LOGIN_FOR                reviewers       who may open a job without a password, where the job buttons are on at all
#   MEDICURIA_SYNTHETIC_DEMO_PERSONAS       0               1 brings the job buttons (demo and rehearsal only)
# What this script asks for before it starts anything (it lists everything that is missing at once):
#   MEDICURIA_SYNTHETIC_WEB_HOST            the name staff type in the browser, e.g. emr.myhospital.org (or MEDICURIA_SYNTHETIC_ISSUER in full)
#   MEDICURIA_BACKUP_DIR                    an existing folder outside this one, best on another disk, for the nightly backup
#   MEDICURIA_BACKUP_PASSPHRASE_FILE        a file outside that folder; made here with a new passphrase when it does not exist yet
#   MEDICURIA_BACKUP_KEY_HOLDERS            the two people who each keep a copy of the passphrase away from the server: "Name One, Name Two"
#   MEDICURIA_BACKUP_NETWORK_DIR / MEDICURIA_BACKUP_OFFSITE_DIR   a mounted folder on another machine / in another building, for a second copy
#   MEDICURIA_BACKUP_SAME_DISK=1            rehearsal only: accept a second place on a disk of this server
#   MEDICURIA_BACKUP_SECOND_PLACE=none      only when the hospital decides to start without a second copy: a fire or theft then takes everything
# The choices are written to MEDICURIA_HOSPITAL_ENV (default /opt/medicuria/hospital.env); prepare that file or set them for this command.
# The whole installation step by step: docs/deployment-manager/operations/INSTALL-HOSPITAL.md
set -uo pipefail
cd "$(dirname "$0")" || exit 2
export MSYS_NO_PATHCONV=1
. ./data-guards.sh
. ./hospital-settings.sh
if medicuria_stack_has_data; then
  echo "refused: this machine already has the hospital's stack. Nothing was changed. Use upgrade.sh to update it."; exit 2
fi
case "${1:-}" in ''|--nobuild) ;; *) echo "unknown option: $1" >&2; exit 2;; esac
medicuria_load_settings
# A hospital's staff sign in with staff ID or email and a password or PIN. Opening a job without a password belongs to the demo: here the job buttons
# are off, on the server too (kept on the secrets volume, so a later update does not bring them back). A hospital that wants them for a rehearsal says so.
export MEDICURIA_DEMO_LOGIN_FOR="${MEDICURIA_DEMO_LOGIN_FOR:-reviewers}" MEDICURIA_SYNTHETIC_DEMO_PERSONAS="${MEDICURIA_SYNTHETIC_DEMO_PERSONAS:-0}"
# The hospital's jobs (without them there is no installed administrator to start from), patients registered after the start may be opened by care staff,
# and the installed accounts are not put in the register of real practitioners. The same choices as the online installation.
export MEDICURIA_SYNTHETIC_PILOT_ROLES="${MEDICURIA_SYNTHETIC_PILOT_ROLES:-1}" MEDICURIA_SYNTHETIC_PATIENT_SCOPE="${MEDICURIA_SYNTHETIC_PATIENT_SCOPE:-facility-registered}"
export MEDICURIA_SYNTHETIC_JOB_CLINICIANS="${MEDICURIA_SYNTHETIC_JOB_CLINICIANS:-0}"
SITE="compose.staff-signin.yaml,compose.identity.yaml,compose.limits.yaml"
[ -z "${MEDICURIA_BACKUP_NETWORK_DIR:-}" ] || SITE+=",compose.backup-share.yaml"
[ -z "${MEDICURIA_BACKUP_OFFSITE_DIR:-}" ] || SITE+=",compose.backup-offsite.yaml"
extras="${MEDICURIA_SYNTHETIC_EXTRA_COMPOSE:-}"
for f in ${SITE//,/ }; do case ",${extras// /,}," in *",$f,"*) ;; *) extras="${extras:+$extras,}$f" ;; esac; done
export MEDICURIA_SYNTHETIC_EXTRA_COMPOSE="$extras"
export MEDICURIA_E2E_BFF_BACKENDS=1 MEDICURIA_FACILITY_TIME_ZONE="${MEDICURIA_FACILITY_TIME_ZONE:-Africa/Douala}"

# --- everything the hospital has to decide, checked before anything starts
missing=(); need() { missing+=("$1"); }
windows=0; case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) windows=1 ;; esac
# A wrong clock gives doses, results and signatures a wrong time, and can refuse every sign-in. Only a warning: a server without internet may take the time
# from a clock in the hospital that this command does not know.
if [ "$windows" = 0 ] && command -v timedatectl >/dev/null 2>&1 && [ "$(timedatectl show -p NTPSynchronized --value 2>/dev/null)" != yes ]; then
  echo "WARNING: the clock of this server is not kept right by a time server. Switch it on (timedatectl set-ntp true) or name the hospital's own, then compare the clock." >&2
fi
data="$(dirname "$MEDICURIA_SETTINGS_FILE")"
mkdir -p "$data" 2>/dev/null; [ -w "$data" ] || need "the folder $data for the settings cannot be written: run as an administrator, or name another file in MEDICURIA_HOSPITAL_ENV"
if [ -z "${MEDICURIA_SYNTHETIC_ISSUER:-}" ]; then
  if [ -z "${MEDICURIA_SYNTHETIC_WEB_HOST:-}" ]; then need "MEDICURIA_SYNTHETIC_WEB_HOST: the name staff type in the browser"
  else port="${MEDICURIA_SYNTHETIC_WEB_PORT:-13443}"; [ "$port" = 443 ] && port="" || port=":$port"
    export MEDICURIA_SYNTHETIC_ISSUER="https://$MEDICURIA_SYNTHETIC_WEB_HOST$port/oidc"; fi
fi
# The database in a volume with a name, so that taking the containers away never leaves it behind. The failover set names its own volumes.
[ "${MEDICURIA_SYNTHETIC_FAILOVER:-}" = 1 ] || export MEDICURIA_SYNTHETIC_PGDATA=1
export MEDICURIA_DOCUMENT_STORE_HOST_DIR="${MEDICURIA_DOCUMENT_STORE_HOST_DIR:-$data/documents}" MEDICURIA_BACKUP_HOST_DIR="${MEDICURIA_BACKUP_HOST_DIR:-${MEDICURIA_BACKUP_DIR:-$data/backup-copies}}"
# The fictional patients of the demo never go into a hospital's own records.
export MEDICURIA_SYNTHETIC_DEMO_RECORDS="${MEDICURIA_SYNTHETIC_DEMO_RECORDS:-0}"
export MEDICURIA_DEPLOY_KEEP_BACKUPS="${MEDICURIA_DEPLOY_KEEP_BACKUPS:-5}"
if [ -z "${MEDICURIA_BACKUP_DIR:-}" ] || [ ! -d "$MEDICURIA_BACKUP_DIR" ]; then need "MEDICURIA_BACKUP_DIR: an existing folder for the nightly backup"; fi
[ -n "${MEDICURIA_BACKUP_PASSPHRASE_FILE:-}" ] || need "MEDICURIA_BACKUP_PASSPHRASE_FILE: where the backup passphrase is kept on this server"
IFS=, read -r holder1 holder2 _ <<<"${MEDICURIA_BACKUP_KEY_HOLDERS:-}"; holder1="$(sed 's/^ *//; s/ *$//' <<<"${holder1:-}")"; holder2="$(sed 's/^ *//; s/ *$//' <<<"${holder2:-}")"
if [ -z "$holder1" ] || [ -z "$holder2" ] || [ "$holder1" = "$holder2" ]; then need "MEDICURIA_BACKUP_KEY_HOLDERS: the names of two people who each keep a copy of the passphrase"; fi
if [ -z "${MEDICURIA_BACKUP_NETWORK_DIR:-}${MEDICURIA_BACKUP_OFFSITE_DIR:-}" ] && [ "${MEDICURIA_BACKUP_SECOND_PLACE:-}" != none ]; then
  need "MEDICURIA_BACKUP_NETWORK_DIR or MEDICURIA_BACKUP_OFFSITE_DIR: a second place for the backups (or MEDICURIA_BACKUP_SECOND_PLACE=none)"; fi
for name in MEDICURIA_BACKUP_NETWORK_DIR MEDICURIA_BACKUP_OFFSITE_DIR; do [ -z "${!name:-}" ] || [ -d "${!name}" ] || need "$name: ${!name} is not an existing folder"; done
# The same rule as backup-nightly.sh: a folder on the disk of the backups or the system is lost together with them.
for place in "${MEDICURIA_BACKUP_NETWORK_DIR:-}" "${MEDICURIA_BACKUP_OFFSITE_DIR:-}"; do
  [ -d "$place" ] && [ "${MEDICURIA_BACKUP_SAME_DISK:-}" != 1 ] || continue
  for own in / "${MEDICURIA_BACKUP_DIR:-/}"; do
    if [ "$(stat -c %d -- "$place" 2>/dev/null)" = "$(stat -c %d -- "$own" 2>/dev/null)" ]; then need "a second place on another machine or disk: $place is on a disk of this server's own (is it mounted?)"; break; fi
  done
done
if [ "$windows" = 1 ] && [ "${MEDICURIA_BACKUP_SCHEDULED_ELSEWHERE:-}" != 1 ]; then
  need "MEDICURIA_BACKUP_SCHEDULED_ELSEWHERE=1: Windows has no crontab. Make a daily task in Task Scheduler that runs backup-nightly.sh with these settings, then say so with this setting"; fi
if [ "${#missing[@]}" -gt 0 ]; then
  echo "refused: nothing was started. The installation needs:"; printf '  - %s\n' "${missing[@]}"; exit 2
fi
mkdir -p "$MEDICURIA_DOCUMENT_STORE_HOST_DIR" "$MEDICURIA_BACKUP_HOST_DIR" || { echo "refused: cannot make the folders for images and backup copies"; exit 2; }
# The services write there as user 10001. The backup folder is among them: the backup screen looks there for last night's set and warns when it is missing.
[ "$windows" = 1 ] || chown 10001:10001 "$MEDICURIA_DOCUMENT_STORE_HOST_DIR" "$MEDICURIA_BACKUP_HOST_DIR" 2>/dev/null \
  || echo "WARNING: run as an administrator: chown 10001:10001 $MEDICURIA_DOCUMENT_STORE_HOST_DIR $MEDICURIA_BACKUP_HOST_DIR   (or attachments cannot be saved)"
# The one folder the platform reads about the nightly backup. Made before the services start, or Docker makes it as the administrator of the machine.
mkdir -p "$MEDICURIA_BACKUP_HOST_DIR/status" && chmod 755 "$MEDICURIA_BACKUP_HOST_DIR/status"
new_passphrase=0
if [ ! -e "$MEDICURIA_BACKUP_PASSPHRASE_FILE" ]; then
  mkdir -p "$(dirname "$MEDICURIA_BACKUP_PASSPHRASE_FILE")" && ( umask 077; od -An -N24 -tx1 /dev/urandom | tr -d ' \n' | sed 's/.\{8\}/&-/g; s/-$//' > "$MEDICURIA_BACKUP_PASSPHRASE_FILE" ) \
    || { echo "refused: cannot write $MEDICURIA_BACKUP_PASSPHRASE_FILE"; exit 2; }
  new_passphrase=1
fi
export MEDICURIA_HOSPITAL_ENV="$MEDICURIA_SETTINGS_FILE"
medicuria_save_settings || { echo "refused: cannot write $MEDICURIA_SETTINGS_FILE"; exit 2; }
# The schedule is checked now (paths, passphrase file, crontab) and installed once the services run.
[ "$windows" = 1 ] || bash ./backup-schedule.sh >/dev/null || { echo "refused: the nightly backup cannot be scheduled (see above). Nothing was started."; exit 2; }

DC=(docker compose -f compose.yaml -f compose.e2e.yaml)
[ "${MEDICURIA_SYNTHETIC_FAILOVER:-}" = 1 ] && DC+=(-f compose.ha.yaml)
for f in ${MEDICURIA_SYNTHETIC_EXTRA_COMPOSE//,/ }; do [ -f "$f" ] || { echo "refused: $f is not here"; exit 2; }; DC+=(-f "$f"); done
"${DC[@]}" config -q || { echo "refused: the compose files do not fit together. Nothing was started."; exit 2; }

echo "== 1/6 services"
bash ./e2e/up-e2e.sh "$@" || { echo "STOPPED: a service did not start (see above)."; exit 1; }
echo "== 2/6 staff sign-in and staff accounts"
# Every compose call names the database volume once it exists, or an empty database would start beside the real one.
if medicuria_uses_pgdata; then DC+=(-f compose.pgdata.yaml); fi
BUILD=(--build); [ "${1:-}" = --nobuild ] && BUILD=(--no-build)
"${DC[@]}" up -d "${BUILD[@]}" staff-signin m33-grant-sync || { echo "STOPPED: the staff sign-in did not start."; exit 1; }
bash ./readiness.sh --wait "${MEDICURIA_SYNTHETIC_TIMEOUT:-420}" staff-signin m33-grant-sync || { echo "STOPPED: the staff sign-in is not ready."; exit 1; }
# One-time passwords for the installed accounts; safe to run again. They are read with the command printed at the end, never shown here.
"${DC[@]}" run --rm --no-deps -T staff-signin-seed </dev/null >/dev/null || { echo "STOPPED: the installed accounts have no password, so nobody could sign in."; exit 1; }
echo "== 3/6 the nightly backup, and the restart of a service that hangs"
if [ "$windows" = 1 ]; then echo "Windows: the backup runs from your own daily task."
else
  bash ./backup-schedule.sh --install || { echo "STOPPED: the nightly backup is not scheduled."; exit 1; }
  bash ./restart-unhealthy.sh --install || echo "WARNING: a service that hangs is not restarted by itself. Run: bash restart-unhealthy.sh --install"
  bash ./error-watch.sh --install || echo "WARNING: failures of the services are not shown to the administrator. Run: bash error-watch.sh --install"
fi
echo "== 4/6 who receives urgent alerts, and the texts of the messages"
bash ./set-urgent-alert-receivers.sh --apply || { echo "STOPPED: urgent alerts have no receivers. Repair the reason above and run: bash set-urgent-alert-receivers.sh --apply && bash check-links.sh"; exit 1; }
echo "== 5/6 links between the services"
bash ./check-links.sh || { echo "STOPPED: the hospital is installed, but the links listed above are missing. Do not open it to staff before they are repaired."; exit 3; }
echo "== 6/6 the first backup"
bash ./backup-nightly.sh || { echo "STOPPED: the hospital is installed, but the first backup failed (see above). Do not open it to staff before a backup succeeds."; exit 4; }
echo "INSTALLED"
echo "Staff sign in with a staff ID or email and a password or PIN. Next, in this order (docs/deployment-manager/operations/INSTALL-HOSPITAL.md):"
echo "  1. $holder1 and $holder2 each copy the first line of $MEDICURIA_BACKUP_PASSPHRASE_FILE and keep it away from this server.$([ "$new_passphrase" = 0 ] || echo ' It was made just now.') Without it no backup can be opened."
echo "  2. Read the one-time passwords of the installed accounts:  ${DC[*]} run --rm staff-signin-handout"
echo "  3. Add two administrators by name, have them approved, then lock the installed accounts."
[ "${MEDICURIA_BACKUP_SECOND_PLACE:-}" != none ] || [ -n "${MEDICURIA_BACKUP_NETWORK_DIR:-}${MEDICURIA_BACKUP_OFFSITE_DIR:-}" ] || echo "WARNING: no backup leaves this server. A fire, a theft or a broken disk takes the records and the backups together."
