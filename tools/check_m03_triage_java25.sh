#!/usr/bin/env bash
# Production engineering regression for existing M03 triage sources.
# Synthetic fixtures/loopback HTTP do NOT prove live OIDC, PostgreSQL RLS,
# hospital deployment, or clinical acceptance.
set -euo pipefail
cd "$(dirname "$0")/.."
classes="$(mktemp -d -t medicuria-m03-java25-XXXXXX)"
trap 'rm -rf "$classes"' EXIT
mapfile -d '' sources < <(find services/clinical-core/src/main/java services/clinical-core/src/test/java -type f -name '*.java' -print0)
if (( ${#sources[@]} == 0 )); then echo "ERROR: no clinical Java sources" >&2; exit 1; fi
javac --release 25 -d "$classes" "${sources[@]}"
run() { java -ea -cp "$classes" "org.medicuria.triage.$1" "${@:2}"; }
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
