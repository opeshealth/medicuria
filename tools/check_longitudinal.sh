#!/usr/bin/env bash
# Compiles the clinical service and runs the checks of the longitudinal record.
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
# clinical-core now depends on Spring Boot, HikariCP and JUnit: resolve the declared (test-scope) dependencies with Maven so the
# plain javac/java harness sees the same libraries as the Maven build. Output path is converted for Windows Maven when needed.
deps_file="$classes/deps.classpath"; deps_out="$deps_file"
if command -v cygpath >/dev/null; then deps_out="$(cygpath -am "$deps_file")"; fi
mvn -B -q -f services/clinical-core/pom.xml dependency:build-classpath -Dmdep.includeScope=test -Dmdep.outputFile="$deps_out" >&2
sep=':'; classes_cp="$classes"
if command -v cygpath >/dev/null; then sep=';'; classes_cp="$(cygpath -am "$classes")"; fi
deps="$(cat "$deps_file")"
javac --release 25 -encoding UTF-8 -proc:none -cp "$deps" -d "$classes" "@$source_list"
run_cp="${classes_cp}${sep}${deps}"
# Full-project compilation is mandatory after HTTP/security adapters depend on sibling packages.
# Re-run the historical 60 domain scenarios without overwriting their original v600 evidence.
for i in $(seq 1 60); do
  batch="$(printf 'P07-B%04d' "$i")"
  result="$(java -ea -cp "$run_cp" org.medicuria.longitudinal.ClinicalVerticalBatchTest "$batch")"
  [[ "$result" == "PASS $batch "* ]] || { echo "FAIL: $batch regression" >&2; exit 1; }
done
echo "PASS 60 historical P07 domain operations (regression only, no new batches)"
java -ea -cp "$run_cp" org.medicuria.longitudinal.ClinicalBoundaryAdversarialTest
# M04 gap: the loopback HTTP boundary tests of LongitudinalHttpHandler (8 batches) and the durability suite were never run by this CI job.
for i in $(seq 61 68); do
  batch="$(printf 'P07-B%04d' "$i")"
  result="$(java -ea -cp "$run_cp" org.medicuria.longitudinal.LongitudinalHttpBoundaryTest "$batch")"
  [[ "$result" == "PASS $batch"* ]] || { echo "FAIL: $batch HTTP boundary regression" >&2; exit 1; }
done
echo "PASS 8 LongitudinalHttpHandler loopback boundary batches (synthetic OIDC/store; no production wiring implied)"
# M05: note lifecycle / amendment / role / forged-scope / IDOR / replay-race at the HTTP boundary (synthetic OIDC, in-memory store)
java -ea -cp "$run_cp" org.medicuria.longitudinal.LongitudinalNoteHttpTest all
java -ea -cp "$run_cp" org.medicuria.longitudinal.LongitudinalDurabilityTest all
python3 tests/test_baseline.py
python3 tests/test_navigation_contract.py
python3 tests/test_v240_checkpoint.py
python3 tools/verify_status_matrix.py
