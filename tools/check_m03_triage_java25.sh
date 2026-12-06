#!/usr/bin/env bash
# Production engineering regression for existing M03 triage sources.
# Synthetic fixtures/loopback HTTP do NOT prove live OIDC, PostgreSQL RLS,
# hospital deployment, or clinical acceptance.
set -euo pipefail
cd "$(dirname "$0")/.."
classes="$(mktemp -d -t medicuria-m03-java25-XXXXXX)"
trap 'rm -rf "$classes"' EXIT
# Use the declared application dependencies, including its PostgreSQL connection pool.
mvn -B -ntp -q -f services/clinical-core/pom.xml dependency:build-classpath \
  -Dmdep.includeScope=runtime -Dmdep.outputFile="$classes/runtime.cp"
runtime_classpath="$(cat "$classes/runtime.cp")"
mapfile -d '' sources < <(find services/clinical-core/src/main/java services/clinical-core/src/test/java -type f -name '*.java' -print0)
if (( ${#sources[@]} == 0 )); then echo "ERROR: no clinical Java sources" >&2; exit 1; fi
javac --release 25 -encoding UTF-8 -cp "$runtime_classpath" -d "$classes" "${sources[@]}"
classpath="$classes:$runtime_classpath"
if [[ "${1:-}" == "--all" ]]; then
  M03_TEST_CLASSPATH="$classpath" python tools/run_m03_triage_java25.py
  exit
fi
run() { java -ea -cp "$classpath" "org.medicuria.triage.$1" "${@:2}"; }
run TriageJourneyIntegrationTest
# Historical M03 clinical workflow state machine (60 batch scenarios).
run TriageWorkflowBatchesTest
# Deterministic security, immutable arrival audit and patient-scoped HTTP history.
run TriageAuditContinuityTest
run TriageReadHttpIntegrationTest
# Execute every actual M03 v0.56 command mutation contract independently.
for i in $(seq 303 351); do
  batch="$(printf 'P06-B%04d' "$i")"
  run TriageV56CommandHttpBatchesTest "$batch"
done
# All eight patient-scoped projections and negative authorization/privacy cases.
run TriageV56WorklistHttpTest
echo "M03 Java25 regression PASS: 60 historical scenarios; 49 command HTTP batches; audit/read HTTP; 8 worklist views."
echo "Boundary: synthetic identities and loopback stores only; live PG18.6, FORCE RLS, external OIDC and clinical acceptance unverified."
