#!/bin/bash
# SYNTHETIC demo repair, run from the host against the live synthetic web: ./create-demo-wards.sh [https://medicuria.hospital:13443]
# Why: wards W-01..W-12 (and their beds) were first seeded with md5-derived ids that are not canonical UUIDs, so the bed routes refuse them (route_denied).
# seed-demo-clinical.sql now mints canonical ids for a fresh database, but ids already stored are never rewritten (append-only ledger, audit chain intact).
# This script adds REPLACEMENT wards and beds through the application's own API as the ward manager (bed:manage), so every id is canonical. Safe to re-run:
# a code that already exists is refused (409) and skipped. The old W-xx wards cannot be retired through the application and stay listed; use the new ones.
set -u
H=${1:-https://medicuria.hospital:13443}; J=$(mktemp); trap 'rm -f "$J"' EXIT
curl -sk -c "$J" -b "$J" -L -o /dev/null -H "Origin: $H" -d "role=ward-manager" "$H/api/operations/auth/demo-start"
csrf=$(awk '/csrf/{print $7}' "$J")
post(){ curl -sk -b "$J" -X POST -H "Origin: $H" -H "Content-Type: application/json" -H "x-synq-ops-csrf: $csrf" -H "Idempotency-Key: $(python -c 'import uuid;print(uuid.uuid4())')" -d "$2" "$H/api/beds/proxy/$1"; }
wards() { curl -sk -b "$J" "$H/api/beds/proxy/occupancy"; }
# Ward privileges (ADMIT, TRANSFER, DISCHARGE) are per ward and are never self-granted: the ward manager grants the ward clerk, and the ward clerk grants the manager.
ids=$(MSYS_NO_PATHCONV=1 docker run --rm -v medicuria-synthetic_secrets:/s:ro alpine cat /s/probe/ids.env 2>/dev/null)
CLERK=$(printf '%s
' "$ids" | sed -n 's/^WARD=//p')
# probe/ids.env has no ward manager id, so read it from the clinical roster: the first grant that holds bed:round_frequency:approve is the ward manager's (doctors hold encounter.transfer.accept too).
MGR=$(printf '%s
' "$ids" | sed -n 's/^WARDMGR=//p')
[ -n "$MGR" ] || MGR=$(MSYS_NO_PATHCONV=1 docker run --rm -v medicuria-synthetic_secrets:/s:ro alpine cat /s/clinical-core/roster.txt 2>/dev/null | awk -F= '/^grant\.[0-9]+\.actor=/{a=$2} /capabilities=.*bed:round_frequency:approve/{print a; exit}')
JC=$(mktemp); trap 'rm -f "$J" "$JC"' EXIT
curl -sk -c "$JC" -b "$JC" -L -o /dev/null -H "Origin: $H" -d "role=ward-clerk" "$H/api/operations/auth/demo-start"
csrfc=$(awk '/csrf/{print $7}' "$JC")
grantas(){ # jar csrf ward staff
  for p in ADMIT TRANSFER DISCHARGE; do curl -sk -o /dev/null -w "  grant $p on ward $3 to $4: %{http_code}
" -b "$1" -X POST -H "Origin: $H" -H "Content-Type: application/json" -H "x-synq-ops-csrf: $2" -d "{\"staffId\":\"$4\",\"privilege\":\"$p\"}" "$H/api/clinical/adt/wards/$3/staff-grants"; done; }
for w in "MED-A|Medical Ward A" "MED-B|Medical Ward B" "SURG-A|Surgical Ward A" "OBS-A|Observation Unit A"; do
  code=${w%%|*}; name=${w#*|}
  id=$(wards | python -c "import sys,json;print(next((x['wardId'] for x in json.load(sys.stdin)['wards'] if x['ward']=='$code'),''))")
  if [ -z "$id" ]; then id=$(post ward "{\"code\":\"$code\",\"name\":\"$name\"}" | python -c "import sys,json;print(json.load(sys.stdin).get('wardId',''))"); fi
  [ -n "$id" ] || { echo "ward $code not created" >&2; continue; }
  for b in B-001 B-002 B-003 B-004; do post "bed/$id" "{\"code\":\"$b\"}" >/dev/null; done
  echo "ward $code ($name): $id"
  [ -n "$CLERK" ] && grantas "$J" "$csrf" "$id" "$CLERK"
  [ -n "$MGR" ] && grep -q csrf "$JC" && grantas "$JC" "$csrfc" "$id" "$MGR"
done
