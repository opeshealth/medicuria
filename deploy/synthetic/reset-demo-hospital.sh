#!/usr/bin/env bash
# Turns the DEMO stack of this computer into a brand-new hospital: patients, visits, bills, stock movements, staff files, rosters, wards,
# beds and departments go; the installation, its reference lists, settings, rights, keys and the one-click job accounts stay.
# What goes and what stays, table by table: init/reset-demo-hospital.catalog. The work itself: init/reset-demo-hospital.sql.
#
#   reset-demo-hospital.sh --dry-run <backup>/all.sql.gz
#       does everything in one transaction per database, prints the rows that go and stay, and takes everything back.
#       The rows are locked for some seconds, so people working on the demo may have to wait; nothing is restarted.
#   reset-demo-hospital.sh --apply <backup>/all.sql.gz --confirm erase-demo-hospital
#       stops the services, rehearses every database, and only when all rehearsals passed applies them, then starts the services again.
#
# The backup is a complete pg_dumpall of this stack, made just before (folder: an existing one under D:/MedicuriaBackups):
#   docker exec medicuria-synthetic-pg-a-1 sh -c 'PGPASSWORD=$(cat /run/medicuria/postgres_password) pg_dumpall -U postgres' | gzip > .../all.sql.gz
# This is never for the live server: it refuses there, and it refuses whenever it cannot tell.
set -euo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
PROJECT=medicuria-synthetic
CONFIRM_WORD=erase-demo-hospital
MAX_BACKUP_MINUTES=${MEDICURIA_RESET_BACKUP_MAX_MINUTES:-180}
CATALOG=init/reset-demo-hospital.catalog; ENGINE=init/reset-demo-hospital.sql
JOBS=init/job-accounts.catalog; NAMES=init/job-account-names.catalog
# The databases and their failover watcher are never stopped here.
DATABASE_SERVICES=" pg-a pg-b pg-witness postgres "
# Start order: sign-in and the internal router first, then the token helpers, the services, the web app, and last the message workers.
START_1="oidc-issuer staff-signin tls-edge"
START_2="clinical-peer-tokens m37-roster-token"
START_3="clinical-content-core scheduling-core privacy-core hr-payroll-core clinical-core operations-core pharmacy-core"
START_LAST="m13-feed-relay m07-nutrition-delivery audit-relay analytics-feed"

say() { echo "reset-demo-hospital: $*"; }
refuse() { echo "refused: $*" >&2; exit 2; }
usage() { echo "usage: $0 --dry-run <path to all.sql.gz> | --apply <path to all.sql.gz> --confirm $CONFIRM_WORD" >&2; exit 2; }

[ $# -ge 2 ] || usage
MODE=$1; BACKUP=$2; shift 2
case "$MODE" in
  --dry-run) [ $# -eq 0 ] || usage ;;
  --apply) [ $# -eq 2 ] && [ "$1" = --confirm ] && [ "$2" = "$CONFIRM_WORD" ] || refuse "--apply needs --confirm $CONFIRM_WORD. Nothing was changed." ;;
  *) usage ;;
esac
for f in "$CATALOG" "$ENGINE" "$JOBS" "$NAMES" data-guards.sh readiness.sh; do [ -s "$f" ] || refuse "$f is missing"; done

# ---- 1. Only the demo ----------------------------------------------------------------------------------------------------------
[ "${COMPOSE_PROJECT_NAME:-$PROJECT}" = "$PROJECT" ] && [ "${MEDICURIA_SYNTHETIC_PROJECT:-$PROJECT}" = "$PROJECT" ] || refuse "another compose project is selected"
[ ! -e /opt/medicuria ] || refuse "/opt/medicuria exists: this is a live server"
[ -z "${DOCKER_HOST:-}" ] || refuse "DOCKER_HOST points at another machine"
endpoint=$(docker context inspect -f '{{.Endpoints.docker.Host}}') || refuse "docker does not answer"
case "$endpoint" in npipe:*|unix:*) ;; *) refuse "docker works on another machine ($endpoint)" ;; esac
MEDICURIA_GUARD_PROJECT=$PROJECT
. ./data-guards.sh
if live=$(medicuria_stack_is_live); then refuse "this is the live hospital stack ($live)"; fi
# Asked once more without a pipe: with pipefail a pipe that ends early could hide a match.
files=$(docker ps -a --filter "label=com.docker.compose.project=$PROJECT" --format '{{.Label "com.docker.compose.project.config_files"}} {{.Label "com.docker.compose.project.working_dir"}}')
case "$files" in *compose.live*|*/opt/medicuria*) refuse "a container was started with the live files" ;; esac

container() { docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$1" --filter label=com.docker.compose.oneoff=False | head -n 1; }
web=$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT" --filter label=com.docker.compose.service=web --filter label=com.docker.compose.oneoff=False | head -n 1)
[ -n "$web" ] || refuse "the web app of $PROJECT was not found"
# Only yes or no is taken from the settings of the containers; they are never printed.
docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$web" | grep -c '^MEDICURIA_WEB_PUBLIC_ORIGIN=https://medicuria\.hospital:13443' >/dev/null \
  || refuse "the web app does not serve the demo address https://medicuria.hospital:13443"
all=$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT")
# shellcheck disable=SC2086
if docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' $all | grep -E '^MEDICURIA_LIVE=1$|app\.medicuria\.com' | grep -c . >/dev/null; then
  refuse "a container carries a live setting"
fi

# The one database that takes writes.
PRIMARY=
sql() { docker exec -i "$PRIMARY" sh -c 'PGPASSWORD="$(cat /run/medicuria/postgres_password)" PGCLIENTENCODING=UTF8 exec psql -X -q -U postgres -d "$1" -At -F "|" -v ON_ERROR_STOP=1 -v "apply=$2"' sh "$1" "${2:-0}"; }
ask() { printf '%s\n' "SET default_transaction_read_only=on; $2" | sql "$1" 0 | tr -d '\r'; }
for node in pg-a pg-b; do
  id=$(container "$node"); [ -n "$id" ] || continue
  old=$PRIMARY; PRIMARY=$id
  if [ "$(ask postgres 'SELECT pg_is_in_recovery();')" = f ]; then
    [ -z "$old" ] || refuse "both database nodes say they are the main one"
  else PRIMARY=$old; fi
done
[ -n "$PRIMARY" ] || refuse "no main database was found (pg-a, pg-b)"

# The script knows exactly these databases; one more or one less means the list must be looked at first.
have=$(ask postgres "SELECT datname FROM pg_database WHERE NOT datistemplate AND datname<>'postgres' AND datname NOT LIKE 'restore\\_%' ORDER BY datname COLLATE \"C\";")
want=$(awk -F'|' '!/^#/&&NF{print $1"_synthetic_test"}' "$CATALOG" | LC_ALL=C sort -u)
[ "$have" = "$want" ] || { diff <(echo "$want") <(echo "$have") >&2 || true; refuse "the databases differ from $CATALOG"; }
awk -F'|' '!/^#/&&NF&&NF!=5{print "line "NR": five fields expected"; bad=1} END{exit bad}' "$CATALOG" || refuse "$CATALOG is damaged"

# ---- 2. The job accounts and their names ---------------------------------------------------------------------------------------
# From the issuer's list only key, subject and scope are used. Read-only helper from the database image, no network.
image=$(docker inspect -f '{{.Image}}' "$PRIMARY")
personas=$(docker run --rm --network none --read-only --user 0:0 --cap-drop ALL --cap-add DAC_READ_SEARCH --security-opt no-new-privileges \
  -v "${PROJECT}_secrets:/vol:ro" --entrypoint cat "$image" /vol/issuer/personas.txt | awk -F'|' '$1 ~ /^job/{print $1"|"$3"|"$5"|"$6}') || refuse "the list of accounts cannot be read"
keys=$(awk -F'|' '!/^#/&&NF{print $1; print $1"2"}' "$JOBS" | LC_ALL=C sort)
[ "$(cut -d'|' -f1 <<<"$personas" | LC_ALL=C sort)" = "$keys" ] || refuse "the job accounts of the stack differ from $JOBS"
[ "$(grep -v '^#' "$NAMES" | tr -d '\r' | cut -d'|' -f1 | LC_ALL=C sort)" = "$keys" ] || refuse "$NAMES does not name every job account"
SUBJECTS=$(cut -d'|' -f2 <<<"$personas" | paste -sd, -)
[ "$(cut -d'|' -f3,4 <<<"$personas" | sort -u | wc -l | tr -d ' ')" = 1 ] || refuse "the job accounts belong to more than one facility"
FACILITY=$(head -n 1 <<<"$personas" | cut -d'|' -f3)
# subject <tab> given <tab> family
PEOPLE=$(awk -F'|' 'NR==FNR{if($0!~/^#/&&NF)n[$1]=$2"\t"$3;next}{print $2"\t"n[$1]}' <(tr -d '\r' <"$NAMES") <(echo "$personas"))

# ---- 3. A complete and recent backup -------------------------------------------------------------------------------------------
fingerprint_live() {  # rows of tables that only grow through people's work, to see that nothing was entered after the backup
  echo "patients=$(ask clinical_synthetic_test 'SELECT count(*) FROM public.patient_master_index;') staff=$(ask hr_synthetic_test 'SELECT count(*) FROM medicuria_hr.staff;') payments=$(ask operations_synthetic_test 'SELECT count(*) FROM medicuria_operations.m19_payments;')"
}
CONTINUE=${MEDICURIA_RESET_CONTINUE:-}   # 1 only after a run that stopped half way: the backup is then older than the half-cleared data
verify_backup() {
  case "$(basename -- "$BACKUP")" in *.sql.gz) ;; *) refuse "the backup must be a pg_dumpall file ending in .sql.gz" ;; esac
  [ -s "$BACKUP" ] || refuse "backup not found: $BACKUP"
  local age=$(( ( $(date +%s) - $(date -r "$BACKUP" +%s) ) / 60 )) report db
  [ "$CONTINUE" = 1 ] || [ "$age" -le "$MAX_BACKUP_MINUTES" ] || refuse "the backup is $age minutes old (at most $MAX_BACKUP_MINUTES)"
  gzip -t -- "$BACKUP" || refuse "the backup file is damaged"
  report=$(gzip -dc -- "$BACKUP" | tr -d '\r' | awk '
    /^\\connect /{print "db "$2} /^-- PostgreSQL database cluster dump complete/{print "complete"} /^CREATE ROLE /{r++}
    /^COPY public\.patient_master_index /{t="patients";n=0;next} /^COPY medicuria_hr\.staff /{t="staff";n=0;next} /^COPY medicuria_operations\.m19_payments /{t="payments";n=0;next}
    t!=""&&/^\\\.$/{c[t]+=n;t="";next} t!=""{n++}
    END{print "roles "r+0; print "patients="c["patients"]+0" staff="c["staff"]+0" payments="c["payments"]+0}')
  grep -qx complete <<<"$report" || refuse "the backup has no end mark: it was cut short"
  for db in $want; do grep -qx "db $db" <<<"$report" || refuse "the backup does not hold $db"; done
  ! grep -qx 'roles 0' <<<"$report" || refuse "the backup holds no roles; a pg_dumpall of the whole server is needed"
  # restore_* targets are empty copies and add nothing to these counts.
  [ "$CONTINUE" = 1 ] || [ "$(tail -n 1 <<<"$report")" = "$(fingerprint_live)" ] || refuse "people have worked on the demo since this backup (backup: $(tail -n 1 <<<"$report"); now: $(fingerprint_live)). Take a new one."
  say "backup verified: $BACKUP ($age minutes old, $(wc -w <<<"$want" | tr -d ' ') databases, $(tail -n 1 <<<"$report"))"
}
verify_backup

# ---- 4. One database -----------------------------------------------------------------------------------------------------------
session() {  # $1 short name: everything psql reads for this database
  cat <<'SQL'
BEGIN;
CREATE TEMP TABLE reset_rule(n int PRIMARY KEY, globs text NOT NULL, action text NOT NULL, cond text, why text) ON COMMIT DROP;
CREATE TEMP TABLE reset_person(subject uuid PRIMARY KEY, given text NOT NULL, family text NOT NULL) ON COMMIT DROP;
COPY reset_rule FROM STDIN;
SQL
  tr -d '\r' <"$CATALOG" | sed 's/\\/\\\\/g' | awk -F'|' -v db="$1" '$1==db{printf "%d\t%s\t%s\t%s\t%s\n",++n,$2,$3,$4,$5}'
  printf '%s\n' '\.' 'COPY reset_person FROM STDIN;' "$PEOPLE" '\.'
  printf "SELECT set_config('medicuria.reset_jobs','%s',true) \\\\g /dev/null\nSELECT set_config('medicuria.reset_facility','%s',true) \\\\g /dev/null\n" "$SUBJECTS" "$FACILITY"
  tr -d '\r' <"$ENGINE"
}
TOTAL_GONE=0
run_database() {  # $1 short name, $2 apply (0 or 1), $3 "quiet" prints the summary only
  local out
  out=$(session "$1" | sql "$1_synthetic_test" "$2") || { echo "$out" | tail -n 5 >&2; return 1; }
  grep -qx "END|$2" <<<"$out" || { say "$1: the transaction did not reach its end" >&2; return 1; }
  if [ "${3:-}" != quiet ]; then
    echo; echo "== $1"; printf '%-62s %-8s %9s %9s  %s\n' table rule goes stays reason
    awk -F'|' '$1=="ROW"{printf "%-62s %-8s %9d %9d  %s\n",$2,$3,$4,$5,$6}' <<<"$out"
  fi
  awk -F'|' '$1=="SUM"{printf "%s: %d tables, %d rows go, %d rows stay, %d tables empty all along\n",$2,$3,$4,$5,$6}' <<<"$out"
  TOTAL_GONE=$((TOTAL_GONE + $(awk -F'|' '$1=="SUM"{print $4}' <<<"$out")))
}
SHORT=$(sed 's/_synthetic_test$//' <<<"$want")

if [ "$MODE" = --dry-run ]; then
  failed=0
  for db in $SHORT; do run_database "$db" 0 || { say "$db: FAILED, see above"; failed=1; }; done
  echo; [ $failed = 0 ] || { say "DRY RUN FAILED. Nothing was changed."; exit 1; }
  say "DRY RUN PASSED: $TOTAL_GONE rows would go. Everything was taken back; nothing was changed."
  exit 0
fi

# ---- 5. Apply ------------------------------------------------------------------------------------------------------------------
[ "$(ask postgres "SELECT count(*) FROM pg_stat_replication WHERE state='streaming';")" -ge 1 ] || refuse "the second database node is not following; a commit would wait for it. Nothing was changed."
# After a half-way stop the services are not running, so every service counts except the one-off set-up jobs.
listing=(docker ps); [ "$CONTINUE" != 1 ] || listing=(docker ps -a)
RUNNING=$("${listing[@]}" --filter "label=com.docker.compose.project=$PROJECT" --filter label=com.docker.compose.oneoff=False --format '{{.Label "com.docker.compose.service"}}' | sort -u)
APPS=; for s in $RUNNING; do case "$DATABASE_SERVICES" in *" $s "*) ;; *) case "$s" in *-init|*-seed|*-authority) ;; *) APPS="$APPS $s" ;; esac ;; esac; done
start_group() {  # starts those of the named services that ran before, and waits for them
  local s list=
  for s in "$@"; do case " $APPS " in *" $s "*) list="$list $s"; docker start "$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$s" --filter label=com.docker.compose.oneoff=False | head -n 1)" >/dev/null || return 1 ;; esac; done
  # shellcheck disable=SC2086
  [ -z "$list" ] || bash ./readiness.sh --wait 600 $list
}
start_all() {
  local s rest= named=" $START_1 $START_2 $START_3 web $START_LAST "
  for s in $APPS; do case "$named" in *" $s "*) ;; *) rest="$rest $s" ;; esac; done
  # shellcheck disable=SC2086
  start_group $START_1 && start_group $START_2 && start_group $START_3 && start_group $rest && start_group web && start_group $START_LAST
}
STAGE=before
finish() {
  local code=$?
  [ $code -ne 0 ] || return 0
  case "$STAGE" in
    before) say "STOPPED before any change." ;;
    stopped) say "STOPPED before any change; starting the services again."; start_all || say "some services did not start; run readiness.sh" ;;
    writing) say "STOPPED HALF WAY: some databases are cleared (listed above) and others are not. The services stay stopped."
             say "Either run this script again with the same backup and MEDICURIA_RESET_CONTINUE=1, or put $BACKUP back (deploy/recovery)." ;;
    done) say "The data is cleared, but the services are not all ready. Look at readiness.sh and docker logs; the backup is $BACKUP" ;;
  esac
}
trap finish EXIT
say "stopping:$APPS"
STAGE=stopped
for s in $APPS; do id=$(container "$s"); [ -z "$id" ] || docker stop -t 30 "$id" >/dev/null; done
verify_backup   # again, now that nobody can write any more
say "rehearsal of every database"
for db in $SHORT; do run_database "$db" 0 quiet; done
say "rehearsal passed; clearing"
STAGE=writing; TOTAL_GONE=0
for db in $SHORT; do run_database "$db" 1; done
STAGE=done
say "$TOTAL_GONE rows removed; starting the services"
start_all
say "patients: $(ask clinical_synthetic_test 'SELECT count(*) FROM public.patient_master_index;'), wards: $(ask clinical_synthetic_test 'SELECT count(*) FROM public.ward_units;'), beds: $(ask clinical_synthetic_test 'SELECT count(*) FROM public.ward_beds;'), staff records: $(ask hr_synthetic_test 'SELECT count(*) FROM medicuria_hr.staff;') (job accounts only)"
say "DONE. Now sign in with two different job accounts at https://medicuria.hospital:13443 and run --dry-run with a new backup: it must report 0 rows to go."
