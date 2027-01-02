#!/usr/bin/env bash
# Brings a hospital back on an EMPTY machine from one set of backup-nightly.sh: the keys and passwords, every database with its owners and
# rights, the images and attachments, then the services. It refuses a machine that already has the stack, and never deletes anything.
#   restore-server.sh /path/to/medicuria-<UTCSTAMP>.sha256 --check     checks that the set is complete and opens; changes nothing
#   restore-server.sh /path/to/medicuria-<UTCSTAMP>.sha256             restores, building the images of this release first
#   restore-server.sh /path/to/medicuria-<UTCSTAMP>.sha256 --nobuild   restores with images that are already here
#   MEDICURIA_IMAGE_TAG=<full-sha> restore-server.sh ... --nobuild     the same with the published images of that release (offline-release.sh)
# Use the release the hospital was running when the set was made. MEDICURIA_BACKUP_PASSPHRASE_FILE names the passphrase file. The settings of the
# old server come from the set itself; a setting given to this command wins, for example when the folders have other names here.
# Everything entered after the set was made is not in it: that work is on paper (docs/deployment-manager/operations/RUNBOOK.md).
# tests/full_restore_rehearsal.sh runs an installation, a backup, a loss and this restore on a throw-away machine. Rehearse it on a spare one too.
set -uo pipefail
cd "$(dirname "$0")" || exit 2
export MSYS_NO_PATHCONV=1
. ./data-guards.sh
. ./hospital-settings.sh
MEDICURIA_RESTORE_DRILL_LIB=1 . ./restore-drill.sh
say() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) restore-server $*" >&2; }
die() { say "STOPPED: $*"; exit 1; }
MANIFEST="${1:-}"; MODE="${2:-}"
[ -n "$MANIFEST" ] || { sed -n '4,7p' "$0" | sed 's/^# *//'; exit 2; }
case "$MODE" in ''|--check|--nobuild) ;; *) echo "unknown option: $MODE" >&2; exit 2 ;; esac
[ "$MODE" = --check ] || ! medicuria_stack_has_data || { echo "refused: this machine already has the hospital's stack. Nothing was changed." >&2; exit 2; }
[ "${MEDICURIA_SYNTHETIC_FAILOVER:-}" != 1 ] || { echo "refused: this restores the single-database set. Unset MEDICURIA_SYNTHETIC_FAILOVER." >&2; exit 2; }

read_set "$MANIFEST"
[ -n "$SECRETS" ] || die "the set has no secrets archive: it was written before 12 December 2026 and cannot bring a server back by itself"
if [ "$MODE" = --check ]; then
  echo "The set $STAMP is complete and opens: ${#DUMPS[@]} databases, roles, keys and passwords$([ -z "$DOCUMENTS" ] || echo ', images and attachments')$([ -z "$SETTINGS" ] || echo ', settings')."
  [ -n "$DOCUMENTS" ] || echo "NOTE: it holds no images and attachments."
  [ -n "$SETTINGS" ] || echo "NOTE: it holds no installation settings: give the MEDICURIA_* settings of the old server to this command."
  exit 0
fi

# --- settings: this command first, then a settings file already on this machine, then the ones in the set
if [ -n "$SETTINGS" ] && [ ! -f "$MEDICURIA_SETTINGS_FILE" ]; then
  mkdir -p "$(dirname "$MEDICURIA_SETTINGS_FILE")" && ( umask 077; plain "$SETTINGS" > "$MEDICURIA_SETTINGS_FILE" ) || die "cannot write $MEDICURIA_SETTINGS_FILE"
  say "settings of the old server written to $MEDICURIA_SETTINGS_FILE"
fi
medicuria_load_settings
# The set says in which mode the hospital worked: its signing key has the name of that mode. The settings must say the same.
. ./hospital-guard.sh
medicuria_hospital_guard || true
kid="$(plain "$SECRETS" | tar -xzOf - secrets/issuer/jwk_kid 2>/dev/null)"
case "$kid" in hospital-issuer-*) kid=hospital ;; *) kid=test ;; esac
medicuria_mode_agrees "$kid" || die "give the settings of the old server to this command"
export MEDICURIA_SYNTHETIC_PGDATA=1 MEDICURIA_E2E_BFF_BACKENDS=1
PROJECT="$MEDICURIA_GUARD_PROJECT"
EXTRAS="${MEDICURIA_SYNTHETIC_EXTRA_COMPOSE:-compose.staff-signin.yaml,compose.identity.yaml}"
for need in compose.staff-signin.yaml compose.identity.yaml; do case ",${EXTRAS// /,}," in *",$need,"*) ;; *) EXTRAS="$EXTRAS,$need" ;; esac; done
DC=(docker compose -p "$PROJECT" -f compose.yaml -f compose.e2e.yaml)
for f in ${EXTRAS//,/ }; do [ -f "$f" ] || die "$f is not here"; DC+=(-f "$f"); done
! medicuria_hospital_mode || DC+=(-f compose.hospital.yaml)
[ -z "${MEDICURIA_IMAGE_TAG:-}" ] || DC+=(-f compose.images.yaml)
DC+=(-f compose.pgdata.yaml --profile workers --profile needs-governed-config --profile m13-pharmacy --profile m17-specialty --profile m20-insurance)
DOCS="${MEDICURIA_DOCUMENT_STORE_HOST_DIR:-}"
if [ -n "$DOCUMENTS" ]; then
  [ -n "$DOCS" ] || die "set MEDICURIA_DOCUMENT_STORE_HOST_DIR to the folder for images and attachments"
  mkdir -p "$DOCS" || die "cannot make $DOCS"
  [ -z "$(ls -A "$DOCS")" ] || die "$DOCS is not empty; nothing was changed"
fi
# The backup folders carry the names of the old server. Docker starts no service on a folder that is not there, so this is asked before anything is made.
for name in MEDICURIA_BACKUP_NETWORK_DIR MEDICURIA_BACKUP_OFFSITE_DIR; do
  [ -z "${!name:-}" ] || [ -d "${!name}" ] || die "$name: ${!name} is not here. Mount it, or name another folder in $MEDICURIA_SETTINGS_FILE. Nothing was changed"
done
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) ;; *)
  export MEDICURIA_BACKUP_HOST_DIR="${MEDICURIA_BACKUP_HOST_DIR:-${MEDICURIA_BACKUP_DIR:-$(dirname "$MEDICURIA_SETTINGS_FILE")/backup-copies}}"
  mkdir -p "$MEDICURIA_BACKUP_HOST_DIR" && chown 10001:10001 "$MEDICURIA_BACKUP_HOST_DIR" || die "cannot prepare $MEDICURIA_BACKUP_HOST_DIR (run as an administrator)" ;;
esac
"${DC[@]}" config -q || die "the compose files do not fit together. Nothing was started."

# --- 1. keys and passwords, into a new volume. It carries the marker .done, so secrets.sh makes nothing new.
say "1/5 keys and passwords"
for v in secrets pgdata backup-archive; do
  docker volume create --label "com.docker.compose.project=$PROJECT" --label "com.docker.compose.volume=$v" "${PROJECT}_$v" >/dev/null || die "cannot make the volume $v"
done
helper() { docker run --rm -i --network none --user 0:0 --entrypoint "$1" -v "${PROJECT}_secrets:/vol/secrets$2" "$IMAGE" "${@:3}"; }
plain "$SECRETS" | helper tar "" --numeric-owner -C /vol -xzpf - || die "the keys and passwords could not be unpacked"
# secrets.sh gives this volume to the backup service on a new stack; it does not run here, and without it no automatic backup could be written again.
docker run --rm --network none --user 0:0 --entrypoint sh -v "${PROJECT}_backup-archive:/vol" "$IMAGE" -c 'chown 10001:10001 /vol && chmod 700 /vol' </dev/null \
  || die "the volume for the automatic backups could not be prepared"

# --- 2. the database server, the roles, then the passwords of the roles (the set keeps them apart)
say "2/5 database server and roles"
"${DC[@]}" up -d --no-build --no-deps postgres || die "the database server did not start"
db() { "${DC[@]}" exec -T -u postgres postgres "$@"; }
ready=0; for _ in $(seq 1 60); do db pg_isready -q -h /var/run/postgresql </dev/null && { ready=1; break; }; sleep 2; done
[ "$ready" = 1 ] || die "the database server is not ready"
bad="$(plain "$GLOBALS" | db psql -X -q -d postgres 2>&1 >/dev/null | grep 'ERROR' | grep -v 'already exists')"
[ -z "$bad" ] || die "the roles were not restored: $(head -n 3 <<<"$bad")"
# The login of the portal relay is left to its own step below: a set may hold its password and not yet the login.
# The passwords go from the volume to the database through a pipe: never on a command line, never on the screen.
helper sh ":ro" -ec '
  q="\047"; cd /vol/secrets
  { sed "/^medicuria_portal_dispatcher /d" db/helper_roles; cut -d" " -f2,3 db/role_passwords; [ ! -f db/backup_roles ] || cat db/backup_roles; } |
    while read -r role pw; do [ -z "$pw" ] || printf "ALTER ROLE \"%s\" PASSWORD $q%s$q;\n" "$role" "$pw"; done
  if [ -f staff-signin/service.env ]; then . ./staff-signin/service.env; printf "ALTER ROLE medicuria_signin_runtime PASSWORD $q%s$q;\n" "$MEDICURIA_SIGNIN_DB_PASSWORD"; fi
  if ! grep -q "^medicuria_m19_capture_reader " db/helper_roles && grep -q MEDICURIA_M19_CAPTURE_DB_PASSWORD operations-core/service.env; then
    . ./operations-core/service.env; printf "ALTER ROLE medicuria_m19_capture_reader PASSWORD $q%s$q;\n" "$MEDICURIA_M19_CAPTURE_DB_PASSWORD"; fi
' </dev/null | db psql -X -q -v ON_ERROR_STOP=1 -d postgres >/dev/null || die "the passwords of the database roles were not set"

# --- 3. every database with its owner, rights and rules
say "3/5 databases"
for f in "${DUMPS[@]}"; do
  name="$(dump_database "$f" "$STAMP")"
  [[ "$name" =~ ^[a-z0-9_]+$ ]] || die "unexpected database name: $name"
  expect="$(plain "$f" 2>/dev/null | db pg_restore -l 2>/dev/null | archive_table_count)"
  plain "$f" | db pg_restore --create --exit-on-error -d postgres >/dev/null || die "the database $name was not restored completely"
  got="$(db psql -X -At -d "$name" -c "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')" </dev/null | tr -d '\r')"
  [ "$got" = "$expect" ] || die "the database $name has $got tables instead of $expect"
  say "  $name: $got tables"
done
# The empty databases in which the backup screen proves a restore are not in a set; db-init.sh makes them on a new stack.
for name in $(sed -n 's#^ *restore-jdbc-url: *jdbc:postgresql://postgres:5432/\([a-z0-9_]*\) *$#\1#p' backup/targets.yml); do
  [ "$name" != restore_identity_synthetic_test ] || continue   # identity-init makes this one
  db psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "CREATE DATABASE $name OWNER medicuria_backup_restore" -c "REVOKE ALL ON DATABASE $name FROM PUBLIC" </dev/null || die "cannot make $name"
done
db psql -X -q -d postgres -c 'CREATE EXTENSION IF NOT EXISTS pg_stat_statements' </dev/null || say "note: query statistics are off"

# --- 4. images and attachments
if [ -n "$DOCUMENTS" ]; then
  say "4/5 images and attachments"
  plain "$DOCUMENTS" | docker run --rm -i --network none --user 0:0 --entrypoint tar -v "$DOCS:/vol/documents" "$IMAGE" --numeric-owner -C /vol/documents -xzpf - \
    || die "the images and attachments could not be unpacked"
else say "4/5 images and attachments: none in this set"; fi

# --- 5. services. db-init and the seeds are left out: they are for a new hospital and would fail on, or add to, a restored one.
say "5/5 services"
for s in staff-signin-init identity-init; do "${DC[@]}" run --rm --no-deps -T "$s" </dev/null || die "$s did not finish"; done
# The login with which the portal hands a patient's choices on; an older set lacks it. The portal runs without it and catches up later.
"${DC[@]}" run --rm --no-deps -T --entrypoint sh db-init /init/portal-dispatcher.sh </dev/null || say "WARNING: the portal relay login was not made; patients' choices wait until it is (see check-links.sh)"
open="$(db psql -X -At -d postgres -c "SELECT rolname FROM pg_authid WHERE rolcanlogin AND rolpassword IS NULL AND rolname<>'postgres'" </dev/null | tr -d '\r')"
[ -z "$open" ] || say "WARNING: these database logins have no password, and the service that uses them will not start: $(echo $open)"
SERVICES=(); for s in $("${DC[@]}" config --services); do
  case "$s" in postgres|db-init|seed|*-init|*-seed|*-authority|*-probe|*-handout) ;; *) SERVICES+=("$s") ;; esac
done
if [ "$MODE" != --nobuild ]; then "${DC[@]}" build "${SERVICES[@]}" || die "an image was not built"; fi
"${DC[@]}" up -d --no-build --no-deps "${SERVICES[@]}" || die "a service did not start"
# Only what was started: the whole list also holds the steps of a new installation, which are left out here and would count as missing.
bash ./readiness.sh --wait "${MEDICURIA_SYNTHETIC_TIMEOUT:-600}" "${SERVICES[@]}" || die "a service is not ready (see above)"
bash ./check-links.sh || say "WARNING: links between services are missing (see above)"
echo "RESTORED from the set $STAMP (UTC). Before staff use it:"
echo "  1. sign in as the administrator, open a patient, a result and an attachment;"
echo "  2. bash renew-certificates.sh        shows when the certificates of the old server end"
echo "  3. bash backup-schedule.sh --install and bash restart-unhealthy.sh --install and bash error-watch.sh --install   (the schedules stay on the old server)"
echo "  4. enter from paper what was done after the set was made."
