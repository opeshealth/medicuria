#!/bin/sh
# Applies init/job-accounts.catalog to generated secrets: job-accounts.sh <secrets root> <catalog>. Safe to run again; SYNTHETIC stack only.
# Each job account is rebuilt from its members every time: issuer entitlements per service, the clinical roster grant (patient scope when
# any member has one) and the operations workforce grant. A job account is a new person (own subject), never a member's subject.
# Run it after pilot-roles.sh and retire-grants.sh, so it sees the members as they finally are. Restart oidc-issuer and clinical-core afterwards.
set -eu
OUT=$1; CAT=$2
ROSTER="$OUT/clinical-core/roster.txt"; PERSONAS="$OUT/issuer/personas.txt"; OPS="$OUT/seed/ops_grants.txt"
uuid() { cat /proc/sys/kernel/random/uuid 2>/dev/null || od -An -N16 -tx1 /dev/urandom | tr -d ' \n' | sed 's/^\(.\{8\}\)\(.\{4\}\).\(.\{3\}\).\(.\{3\}\)\(.\{12\}\)$/\1-\2-4\3-8\4-\5/'; }
base=$(grep '^clinician|' "$PERSONAS")
TENANT=$(printf '%s' "$base" | cut -d'|' -f4); FACILITY=$(printf '%s' "$base" | cut -d'|' -f5); CELL=$(printf '%s' "$base" | cut -d'|' -f6)
care=$(printf '%s' "$base" | cut -d'|' -f3)
care_n=$(grep "^grant\.[0-9]*\.actor=$care\$" "$ROSTER" | cut -d. -f2)
care_patients=$(grep "^grant\.$care_n\.patients=" "$ROSTER" | cut -d= -f2)
# One account: key, label, comma list of members.
account() {
  key=$1; label=$2; members=$3
  for m in $(printf '%s' "$members" | tr ',' ' '); do
    grep -q "^$m|" "$PERSONAS" || { echo "job accounts: $key names an unknown member $m" >&2; exit 1; }
  done
  line=$(grep "^$key|" "$PERSONAS" || true)
  if [ -n "$line" ]; then sub=$(printf '%s' "$line" | cut -d'|' -f3); else sub=$(uuid); fi
  # Entitlements: the members' services, each with every permission any member holds there.
  ents=$(awk -F'|' -v want=",$members," 'index(want,","$1","){n=split($7,a,";");for(i=1;i<=n;i++){split(a[i],b,"=");if(b[1]=="")continue;if(!(b[1] in seen)){seen[b[1]]=1;order[++k]=b[1]}m=split(b[2],p,",");for(j=1;j<=m;j++)if(p[j]!=""&&!((b[1] SUBSEP p[j]) in has)){has[b[1] SUBSEP p[j]]=1;list[b[1]]=list[b[1]]==""?p[j]:list[b[1]] "," p[j]}}}
    END{for(i=1;i<=k;i++)printf "%s%s=%s",(i>1?";":""),order[i],list[order[i]]}' "$PERSONAS")
  # Clinical roster: every capability a member's grant holds; patients when any member is scoped to patients.
  caps=""; patients=""
  for m in $(printf '%s' "$members" | tr ',' ' '); do
    actor=$(grep "^$m|" "$PERSONAS" | cut -d'|' -f3)
    n=$(grep "^grant\.[0-9]*\.actor=$actor\$" "$ROSTER" | cut -d. -f2 || true)
    [ -n "$n" ] || continue
    caps="$caps,$(grep "^grant\.$n\.capabilities=" "$ROSTER" | cut -d= -f2)"
    [ -z "$(grep "^grant\.$n\.patients=" "$ROSTER" | cut -d= -f2)" ] || patients=$care_patients
  done
  caps=$(printf '%s' "$caps" | tr ',' '\n' | awk 'NF && !seen[$0]++' | paste -sd, - || true)
  if [ -n "$caps" ]; then
    n=$(grep "^grant\.[0-9]*\.actor=$sub\$" "$ROSTER" | cut -d. -f2 || true)
    if [ -z "$n" ]; then
      n=$(( $(grep -o '^grant\.[0-9]*\.' "$ROSTER" | cut -d. -f2 | sort -n | tail -1) + 1 ))
      [ "$n" -le 999 ] || { echo "job accounts: roster numbering is full" >&2; exit 1; }
      printf 'grant.%s.actor=%s\ngrant.%s.tenant=%s\ngrant.%s.facility=%s\ngrant.%s.capabilities=\ngrant.%s.patients=\ngrant.%s.facilityActive=true\ngrant.%s.shiftActive=true\ngrant.%s.revoked=false\n' \
        "$n" "$sub" "$n" "$TENANT" "$n" "$FACILITY" "$n" "$n" "$n" "$n" "$n" >> "$ROSTER"
    fi
    sed -i "s|^grant\.$n\.capabilities=.*|grant.$n.capabilities=$caps|; s|^grant\.$n\.patients=.*|grant.$n.patients=$patients|" "$ROSTER"
    printf '%s' "$ents" | tr ';' '\n' | grep -q '^medicuria-synthetic-clinical=' || ents="$ents;medicuria-synthetic-clinical="
  fi
  grep -v "^$key|" "$PERSONAS" > "$PERSONAS.tmp" || true
  printf '%s|%s|%s|%s|%s|%s|%s\n' "$key" "$label" "$sub" "$TENANT" "$FACILITY" "$CELL" "$ents" >> "$PERSONAS.tmp"
  cat "$PERSONAS.tmp" > "$PERSONAS"; rm -f "$PERSONAS.tmp"
  ops=$(printf '%s' "$ents" | tr ';' '\n' | grep '^medicuria-synthetic-operations=' | cut -d= -f2 || true)
  grep -v "^$sub|" "$OPS" > "$OPS.tmp" || true
  [ -z "$ops" ] || printf '%s|%s\n' "$sub" "$ops" >> "$OPS.tmp"
  cat "$OPS.tmp" > "$OPS"; rm -f "$OPS.tmp"
  echo "job account applied: $key"
}
grep -v '^#' "$CAT" | while IFS='|' read -r key label members; do
  [ -n "$key" ] || continue
  own=${members%%;*}; head=${members#*;}
  account "$key" "$label" "$own"
  if [ -n "$head" ]; then account "${key}2" "$label, department head" "$own,$head"; else account "${key}2" "$label, colleague" "$own"; fi
done
# The hospital administrator who reviews the platform (owner decision, 22 December 2026): one account of its own, not a job staff can be given. The web
# offers it "Switch account", which opens the job accounts while demo sign-in is on. Who it is (login name) is set on the installation, never here.
account hospitalreviewer "Hospital administrator" orgeditor
# The hospital director who looks at everything: the rights of the director job, and the same "Switch account".
account hospitalreviewer2 "Hospital director" jobhospitaldirector
# Three technical reviewers of the platform (owner decision, 22 December 2026): the same access as the first reviewer. Not hospital staff.
account hospitalreviewer3 "Technical reviewer 1" orgeditor
account hospitalreviewer4 "Technical reviewer 2" orgeditor
account hospitalreviewer5 "Technical reviewer 3" orgeditor
# A job taken out of the catalog ends here: its two demo accounts lose their place in the issuer, the clinical roster and the operations grants.
# The sign-in itself is locked by staff-signin-init.sh. Nobody else is touched: only keys that start with "job" are looked at.
jobs=$(grep '^job' "$PERSONAS" | cut -d'|' -f1,3)   # read whole first: the file is rewritten below
printf '%s\n' "$jobs" | while IFS='|' read -r key sub; do
  grep -q "^${key%2}|" "$CAT" && continue
  n=$(grep "^grant\.[0-9]*\.actor=$sub\$" "$ROSTER" | cut -d. -f2 || true)
  [ -z "$n" ] || sed -i "s|^grant\.$n\.revoked=.*|grant.$n.revoked=true|; s|^grant\.$n\.capabilities=.*|grant.$n.capabilities=|; s|^grant\.$n\.patients=.*|grant.$n.patients=|" "$ROSTER"
  grep -v "^$sub|" "$OPS" > "$OPS.tmp" || true; cat "$OPS.tmp" > "$OPS"; rm -f "$OPS.tmp"
  grep -v "^$key|" "$PERSONAS" > "$PERSONAS.tmp"; cat "$PERSONAS.tmp" > "$PERSONAS"; rm -f "$PERSONAS.tmp"
  echo "job account retired: $key"
done
# Which job each job account stands for (job-access.catalog beside the list of job accounts): key|JOB_CODE, read by the issuer for the claim
# medicuria_jobs. The head and the colleague hold the same job. The reviewers and the accounts outside a job are not in it.
if [ -f "$(dirname "$CAT")/job-access.catalog" ]; then
  awk -F'|' 'NR==FNR{if($0!~/^#/&&$2!="")code[$1]=$2;next}{k=$1;if(!(k in code))sub(/2$/,"",k);if(k in code)print $1"|"code[k]}' \
    "$(dirname "$CAT")/job-access.catalog" "$PERSONAS" > "$OUT/issuer/persona_jobs.txt"
  chmod 644 "$OUT/issuer/persona_jobs.txt"
fi
# One grant is one account. The clinical service refuses a longer list when it starts (SyntheticRoster.parse); tests/job_accounts.test.mjs keeps the two equal.
CLINICAL_GRANTS_MAX=400
[ "$(grep -c '^grant\.[0-9]*\.actor=' "$ROSTER")" -le "$CLINICAL_GRANTS_MAX" ] || { echo "job accounts: the clinical roster holds more than $CLINICAL_GRANTS_MAX grants" >&2; exit 1; }
