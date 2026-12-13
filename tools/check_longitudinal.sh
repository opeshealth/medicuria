#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
classes="$(mktemp -d -t medicuria-m040506-XXXXXX)"
trap 'rm -rf "$classes"' EXIT
# Java 25 matches the clinical-core production compiler. Test implementation, not clinical qualification.
mapfile -d '' sources < <(find services/clinical-core/src/main/java services/clinical-core/src/test/java -type f -name '*.java' -print0)
# A source list avoids the Windows command-line length limit in the same regression harness.
source_list="$classes/sources.args"
printf '"%s"\n' "${sources[@]}" > "$source_list"
if command -v cygpath >/dev/null; then source_list="$(cygpath -am "$source_list")"; fi
javac --release 25 -encoding UTF-8 -d "$classes" "@$source_list"
# Full-project compilation is mandatory after HTTP/security adapters depend on sibling packages.
# Re-run the historical 60 domain scenarios without overwriting their original v600 evidence.
for i in $(seq 1 60); do
  batch="$(printf 'P07-B%04d' "$i")"
  result="$(java -ea -cp "$classes" org.medicuria.longitudinal.ClinicalVerticalBatchTest "$batch")"
  [[ "$result" == "PASS $batch "* ]] || { echo "FAIL: $batch regression" >&2; exit 1; }
done
echo "PASS 60 historical P07 domain operations (regression only, no new batches)"
java -ea -cp "$classes" org.medicuria.longitudinal.ClinicalBoundaryAdversarialTest
# M04 gap: the loopback HTTP boundary tests of LongitudinalHttpHandler (8 batches) and the durability suite were never run by this CI job.
for i in $(seq 61 68); do
  batch="$(printf 'P07-B%04d' "$i")"
  result="$(java -ea -cp "$classes" org.medicuria.longitudinal.LongitudinalHttpBoundaryTest "$batch")"
  [[ "$result" == "PASS $batch"* ]] || { echo "FAIL: $batch HTTP boundary regression" >&2; exit 1; }
done
echo "PASS 8 LongitudinalHttpHandler loopback boundary batches (synthetic OIDC/store; no production wiring implied)"
# M05: note lifecycle / amendment / role / forged-scope / IDOR / replay-race at the HTTP boundary (synthetic OIDC, in-memory store)
java -ea -cp "$classes" org.medicuria.longitudinal.LongitudinalNoteHttpTest all
java -ea -cp "$classes" org.medicuria.longitudinal.LongitudinalDurabilityTest all
# M05: facility rule notes.signing_requires_second_review (V509): the author signs a draft alone when it is off (default), never when on.
java -ea -cp "$classes" org.medicuria.longitudinal.NoteSingleAuthorSigningTest
python3 tests/test_baseline.py
python3 tests/test_navigation_contract.py
python3 tests/test_v240_checkpoint.py
python3 tools/verify_status_matrix.py
