#!/bin/sh
# Tests init/retire-grants.sh on generated-secret fixtures (no stack needed): sh deploy/synthetic/tests/retire_grants_test.sh
set -eu
HERE=$(cd "$(dirname "$0")" && pwd); INIT="$HERE/../init"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected [$2] got [$3]"; fail=1; fi; }
fixture() {
  mkdir -p "$T/s/issuer" "$T/s/clinical-core" "$T/s/seed" "$T/c"
  cat > "$T/s/issuer/personas.txt" <<P
surgeon|Surgeon|aaaaaaaa-0000-4000-8000-000000000001|t|f|c|medicuria-synthetic-operations=m14:case_read,m14:intraop,m14:anaesthesia,m14:recovery,m14:op_note;medicuria-synthetic-clinical=
wardmanager|Ward manager|aaaaaaaa-0000-4000-8000-000000000002|t|f|c|medicuria-synthetic-clinical=
billing|Accountant|aaaaaaaa-0000-4000-8000-000000000003|t|f|c|medicuria-synthetic-operations=m19:invoice_read;medicuria-synthetic-insurance=m20:claim_read,m20:auth_record
nurse|Nurse|aaaaaaaa-0000-4000-8000-000000000004|t|f|c|medicuria-synthetic-operations=m14:recovery
P
  cat > "$T/s/clinical-core/roster.txt" <<R
grant.1.actor=aaaaaaaa-0000-4000-8000-000000000002
grant.1.capabilities=encounter.read,encounter.admission.approve,bed.read
grant.1.patients=p1
R
  printf '%s\n' 'aaaaaaaa-0000-4000-8000-000000000001|m14:case_read,m14:intraop,m14:anaesthesia,m14:recovery,m14:op_note' 'aaaaaaaa-0000-4000-8000-000000000004|m14:recovery' > "$T/s/seed/ops_grants.txt"
  printf '%s\n' 'aaaaaaaa-0000-4000-8000-000000000001 m14:case_read,m14:intraop,m14:anaesthesia,m14:recovery,m14:op_note' > "$T/s/seed/ops_roster.txt"
  cat > "$T/c/retired-grants.catalog" <<C
# comment
surgeon|operations|m14:anaesthesia
surgeon|operations|m14:intraop
surgeon|operations|m14:recovery
wardmanager|clinical|encounter.admission.approve
billing|insurance|m20:auth_record
absentpersona|operations|m14:recovery
C
  printf '%s\n' 'M14|surgeon|Surgeon|existing|' > "$T/c/personas.catalog"
  printf '%s\n' 'wardmanager|clinical|aggregate|encounter.read,bed.read' > "$T/c/pilot-roles.catalog"
}
fixture
sh "$INIT/retire-grants.sh" "$T/s" "$T/c/retired-grants.catalog" > "$T/out1"
check "surgeon loses only the three theatre permissions (issuer)" "medicuria-synthetic-operations=m14:case_read,m14:op_note;medicuria-synthetic-clinical=" "$(grep '^surgeon|' "$T/s/issuer/personas.txt" | cut -d'|' -f7)"
check "surgeon keeps subject and label" "surgeon|Surgeon|aaaaaaaa-0000-4000-8000-000000000001|t|f|c" "$(grep '^surgeon|' "$T/s/issuer/personas.txt" | cut -d'|' -f1-6)"
check "surgeon operations grant file" "aaaaaaaa-0000-4000-8000-000000000001|m14:case_read,m14:op_note" "$(grep '0001|' "$T/s/seed/ops_grants.txt")"
check "surgeon operations roster file" "aaaaaaaa-0000-4000-8000-000000000001 m14:case_read,m14:op_note" "$(grep '0001 ' "$T/s/seed/ops_roster.txt")"
check "ward manager roster loses admission approval only" "grant.1.capabilities=encounter.read,bed.read" "$(grep '^grant.1.capabilities=' "$T/s/clinical-core/roster.txt")"
check "roster patients untouched" "grant.1.patients=p1" "$(grep '^grant.1.patients=' "$T/s/clinical-core/roster.txt")"
check "accountant loses the insurance permission, keeps the rest" "medicuria-synthetic-operations=m19:invoice_read;medicuria-synthetic-insurance=m20:claim_read" "$(grep '^billing|' "$T/s/issuer/personas.txt" | cut -d'|' -f7)"
check "another persona with the same permission is untouched" "medicuria-synthetic-operations=m14:recovery" "$(grep '^nurse|' "$T/s/issuer/personas.txt" | cut -d'|' -f7)"
check "another actor's operations grant is untouched" "aaaaaaaa-0000-4000-8000-000000000004|m14:recovery" "$(grep '0004|' "$T/s/seed/ops_grants.txt")"
check "persona count unchanged" "4" "$(grep -c . "$T/s/issuer/personas.txt")"
check "five withdrawals reported" "5" "$(grep -c '^retired grant withdrawn' "$T/out1")"
cp "$T/s/issuer/personas.txt" "$T/before"
sh "$INIT/retire-grants.sh" "$T/s" "$T/c/retired-grants.catalog" > "$T/out2"
check "second run changes nothing" "" "$(diff "$T/before" "$T/s/issuer/personas.txt")"
check "second run reports nothing" "0" "$(grep -c '^retired grant withdrawn' "$T/out2" || true)"
printf '%s\n' 'wardmanager|clinical|aggregate|encounter.read,encounter.admission.approve' > "$T/c/pilot-roles.catalog"
if sh "$INIT/retire-grants.sh" "$T/s" "$T/c/retired-grants.catalog" > /dev/null 2> "$T/err"; then r=accepted; else r=refused; fi
check "a catalogue that still grants a retired permission is refused" "refused" "$r"
check "the refusal names the source" "1" "$(grep -c 'pilot-roles.catalog still grants encounter.admission.approve to wardmanager' "$T/err")"
# The shipped list must not contradict the shipped catalogues.
mkdir -p "$T/e/issuer"; : > "$T/e/issuer/personas.txt"
if sh "$INIT/retire-grants.sh" "$T/e" "$INIT/retired-grants.catalog" 2> "$T/err2"; then r=consistent; else r="contradiction: $(cat "$T/err2")"; fi
check "shipped retired list agrees with the shipped catalogues" "consistent" "$r"
check "shipped retired list has the 12 reviewed grants" "12" "$(grep -v '^#' "$INIT/retired-grants.catalog" | grep -c .)"
[ "$fail" = 0 ] && echo "ALL PASSED" || { echo "FAILURES"; exit 1; }
