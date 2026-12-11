#!/bin/sh
# Lists the tables of one service database that lack ENABLE + FORCE row level security, in every medicuria* schema and in public
# (clinical-core keeps its tables in public). Called by db-init.sh after the migrations: sh force-rls-check.sh <service> <database>
# Read-only: one catalogue query, nothing is changed.
#
# A table passes when it is forced, or when force-rls-allowlist.txt (beside this script) names it for this service.
# MEDICURIA_FORCE_RLS_ENFORCE decides what an unlisted table does:
#   strict  (also when unset)  exit 1, so db-init fails
#   report                     print the same list and a warning, exit 0. compose.yaml sets this for the synthetic stack until the
#                              owner has decided the unlisted tables (gap register C36; see the allow-list file).
# Any other value is refused. A failed query is a failure in both modes.
set -eu
svc=${1:?service directory}; db=${2:?database}
mode=${MEDICURIA_FORCE_RLS_ENFORCE:-strict}
case "$mode" in strict|report) ;; *) echo "REFUSED: MEDICURIA_FORCE_RLS_ENFORCE must be strict or report" >&2; exit 2 ;; esac
allow=${MEDICURIA_FORCE_RLS_ALLOWLIST:-$(dirname "$0")/force-rls-allowlist.txt}
[ -f "$allow" ] || { echo "REFUSED: allow-list file missing: $allow" >&2; exit 2; }

found=$(psql -X -d "$db" -v ON_ERROR_STOP=1 -Atc "SELECT n.nspname || '.' || c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p') AND (n.nspname LIKE 'medicuria%' OR n.nspname = 'public') AND NOT (c.relrowsecurity AND c.relforcerowsecurity) ORDER BY 1") \
  || { echo "REFUSED: could not read row security of $db" >&2; exit 2; }

unlisted=0; listed=0
for t in $found; do
  if awk -v s="$svc" -v t="$t" '{ sub(/\r$/, "") } /^[[:space:]]*(#|$)/ { next } $1 == s && $2 == t { hit=1 } END { exit !hit }' "$allow"; then
    listed=$((listed+1))
  else
    unlisted=$((unlisted+1)); echo "NO FORCE RLS $svc $t" >&2
  fi
done
echo "tables_without_force_rls=$unlisted allow_listed=$listed mode=$mode"
[ "$unlisted" = 0 ] && exit 0
if [ "$mode" = report ]; then echo "WARNING $svc: $unlisted table(s) without FORCE row security were only reported (MEDICURIA_FORCE_RLS_ENFORCE=report)" >&2; exit 0; fi
echo "FAIL $svc: $unlisted table(s) without FORCE row security and not in $(basename "$allow")" >&2
exit 1
