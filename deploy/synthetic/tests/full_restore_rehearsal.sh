#!/usr/bin/env bash
# Rehearses the loss of a whole server, on a THROW-AWAY machine: installs a hospital with install-hospital.sh (which takes a backup and copies it to
# a second place), writes down what is in it, DELETES the installation, brings it back with restore-server.sh from the copy in the second place
# only, and compares. Run by .github/workflows/server-restore-rehearsal.yml; a person may run it on a spare server.
#   MEDICURIA_RESTORE_REHEARSAL=this-machine-may-be-emptied MEDICURIA_BACKUP_NETWORK_DIR=/mnt/other-disk bash full_restore_rehearsal.sh
# It refuses a machine that already has the stack, so it can only ever delete what it installed itself. Fictional data only.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 2
export MSYS_NO_PATHCONV=1
. ./data-guards.sh
[ "${MEDICURIA_RESTORE_REHEARSAL:-}" = this-machine-may-be-emptied ] || { echo "refused: this deletes an installation. Only on a spare machine: MEDICURIA_RESTORE_REHEARSAL=this-machine-may-be-emptied" >&2; exit 2; }
! medicuria_stack_has_data || { echo "refused: this machine already has the stack. Nothing was changed." >&2; exit 2; }
[ -d "${MEDICURIA_BACKUP_NETWORK_DIR:-}" ] || { echo "refused: MEDICURIA_BACKUP_NETWORK_DIR must name a folder on another disk" >&2; exit 2; }
P="$MEDICURIA_GUARD_PROJECT"
SITE="$(mktemp -d)"; mkdir -p "$SITE/sets" "$SITE/facts"
export MEDICURIA_HOSPITAL_ENV="$SITE/data/hospital.env" MEDICURIA_BACKUP_DIR="$SITE/sets" MEDICURIA_BACKUP_PASSPHRASE_FILE="$SITE/passphrase"
export MEDICURIA_BACKUP_KEY_HOLDERS="Rehearsal One, Rehearsal Two" MEDICURIA_SYNTHETIC_WEB_HOST="${MEDICURIA_SYNTHETIC_WEB_HOST:-web-synthetic.test}"
die() { echo "FAIL: $*" >&2; exit 1; }
pg() { docker ps -q --filter "label=com.docker.compose.project=$P" --filter label=com.docker.compose.service=postgres | head -n 1; }
ask() { docker exec -i -u postgres "$(pg)" psql -X -At -v ON_ERROR_STOP=1 -d "$1" -c "$2" </dev/null; }
COUNTS="SELECT schemaname||'.'||tablename||' '||(xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1"
# Rows of every table, the login roles that have a password, and a fingerprint of the keys: the three things a restore can lose silently.
facts() {
  local db dbs; dbs="$(ask postgres "SELECT datname FROM pg_database WHERE NOT datistemplate AND datname<>'postgres' AND datname NOT LIKE 'restore\_%' ORDER BY 1")" || return 1
  for db in $dbs; do echo "== $db"; ask "$db" "$COUNTS" || return 1; done > "$1/rows"
  ask postgres "SELECT rolname FROM pg_authid WHERE rolcanlogin AND rolpassword IS NOT NULL ORDER BY 1" > "$1/logins" || return 1
  docker run --rm --network none --user 0:0 --entrypoint sh -v "${P}_secrets:/s:ro" "$(docker inspect -f '{{.Image}}' "$(pg)")" -c 'sha256sum /s/clinical-core/service.env /s/db/role_passwords' > "$1/keys" || return 1
}
# Services write while they run (tokens, watch marks), so they are stopped while the rows are counted and the set is made from exactly those rows.
stop_services() { docker ps -q --filter "label=com.docker.compose.project=$P" | grep -v "^$(pg)" | xargs -r docker stop >/dev/null; }

echo "== 1/5 install"
bash ./install-hospital.sh "$@" || die "the installation did not finish"
echo "== 2/5 an attachment, a backup, and what is in it"
DOCS="$(sed -n 's/^MEDICURIA_DOCUMENT_STORE_HOST_DIR=//p' "$MEDICURIA_HOSPITAL_ENV")"
[ -d "$DOCS" ] || die "the folder for attachments is not in the settings"
mkdir -p "$DOCS/rehearsal" && echo "rehearsal attachment" > "$DOCS/rehearsal/page.txt"
stop_services
mkdir -p "$SITE/facts/before" "$SITE/facts/after"
facts "$SITE/facts/before" || die "the rows could not be counted"
[ "$(wc -l < "$SITE/facts/before/rows")" -gt 100 ] || die "too few tables were counted to prove anything"
sleep 1 # a set is named by the second
bash ./backup-nightly.sh || die "the backup failed"
SET="$(ls -1 "$MEDICURIA_BACKUP_NETWORK_DIR"/medicuria-*.sha256 | sort | tail -n 1)"
[ -n "$SET" ] || die "no complete set reached the second place"
# The service user is given the status folder only, while the folder around it is closed to it, as on a server where it belongs to the administrator.
docker run --rm --network none --user 10001:10001 --entrypoint cat -v "$SITE/sets/status:/status:ro" "$(docker inspect -f '{{.Image}}' "$(docker ps -aq --filter "label=com.docker.compose.project=$P" --filter label=com.docker.compose.service=postgres | head -n 1)")" \
  /status/medicuria-server.status | grep -x 'last-result=OK' >/dev/null || die "the platform cannot read how the nightly backup ended"

echo "== 3/5 the server is lost: containers, volumes, settings, attachments and its own backups"
docker ps -aq --filter "label=com.docker.compose.project=$P" | xargs -r docker rm -f -v >/dev/null || die "the containers were not removed"
docker volume ls -q --filter "label=com.docker.compose.project=$P" | xargs -r docker volume rm >/dev/null || die "the volumes were not removed"
docker network ls -q --filter "label=com.docker.compose.project=$P" | xargs -r docker network rm >/dev/null
rm -rf -- "$SITE/data" "$SITE/sets"
! medicuria_stack_has_data || die "something of the old server is still here"
mkdir -p "$SITE/sets"

echo "== 4/5 restore from the second place"
START=$SECONDS
bash ./restore-server.sh "$SET" --check || die "the set does not open"
bash ./restore-server.sh "$SET" --nobuild || die "the restore did not finish"
echo "restored in $(((SECONDS-START)/60)) minutes"

echo "== 5/5 compare"
[ "$(cat "$DOCS/rehearsal/page.txt" 2>/dev/null)" = "rehearsal attachment" ] || die "the attachment did not come back"
docker volume inspect "${P}_pgdata" >/dev/null || die "the database is not in the named volume"
bash ./check-links.sh || die "links between the services are missing after the restore"
# The sign-in service answers through the address staff open, with the certificate that came back: keys, address and database fit together.
port="${MEDICURIA_SYNTHETIC_WEB_PORT:-13443}"; ca="$SITE/ca.pem"
docker run --rm --network none --user 0:0 --entrypoint cat -v "${P}_secrets:/s:ro" "$(docker inspect -f '{{.Image}}' "$(pg)")" /s/web/ca.pem > "$ca" || die "no authority certificate"
curl -fsS --max-time 20 --cacert "$ca" --resolve "$MEDICURIA_SYNTHETIC_WEB_HOST:$port:127.0.0.1" "https://$MEDICURIA_SYNTHETIC_WEB_HOST:$port/oidc/.well-known/openid-configuration" | grep -q '"issuer"' || die "sign-in does not answer"
stop_services
facts "$SITE/facts/after" || die "the rows could not be counted after the restore"
cmp "$SITE/facts/before/keys" "$SITE/facts/after/keys" || die "the keys are not the same"
# identity-init and staff-signin-init may add a login; none may be lost.
[ -z "$(comm -23 <(sort "$SITE/facts/before/logins") <(sort "$SITE/facts/after/logins"))" ] || die "database logins lost their password"
# The services ran for a few minutes and may have added rows (audit, tokens). A table that is missing or has fewer rows was not restored.
lost="$(awk 'FNR==1{f++} /^== /{db=$2;next} f==1{was[db" "$1]=$2;next} {now[db" "$1]=$2} END{for(t in was)if(!(t in now)||now[t]+0<was[t]+0)print t,was[t],"->",(t in now)?now[t]:"missing"}' "$SITE/facts/before/rows" "$SITE/facts/after/rows" | sort)"
if [ -n "$lost" ]; then echo "$lost" | head -n 40; die "tables have fewer rows than before (a table that a service empties by itself must be named here with its reason)"; fi
echo "RESULT: PASS. $(grep -c ' ' "$SITE/facts/before/rows") tables of $(grep -c '^== ' "$SITE/facts/before/rows") databases, keys, logins and the attachment came back from the second place."
