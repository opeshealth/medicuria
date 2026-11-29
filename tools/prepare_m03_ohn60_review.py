"""Prepare a non-executable M03 clinical review packet from the four OHN-60 source documents."""
import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path


SOURCES = {
    "master": "OHN-60_Facility_Triage_Master_Specification_v1.json",
    "bank": "OHN-60_Africa_Clinical_Workflow_Question_Bank_v1.1.json",
    "workflow": "OHN-60_Complete_Updated_Triage_Payment_First_v1.2.json",
    "audit": "OHN-60_International_Clinical_Standards_Audit_2026-11-24.json",
}


def prepare(directory):
    documents = {}
    provenance = {}
    for name, filename in SOURCES.items():
        raw = (directory / filename).read_bytes()
        documents[name] = json.loads(raw)
        provenance[name] = {"filename": filename, "sha256": hashlib.sha256(raw).hexdigest()}
    master, bank, workflow, audit = (documents[k] for k in SOURCES)
    if [master["schema_version"], bank["schema_version"], workflow["schema_version"]] != ["1.0.0", "1.1.0", "1.2.0"]:
        raise ValueError("Unsupported source versions")
    if {workflow["lineage"]["source_sha256"], audit["source_sha256"]} != {provenance["bank"]["sha256"]}:
        raise ValueError("Question bank differs from the independently supplied audit or workflow lineage")
    for field in ("department_questionnaires", "universal_safety_questions", "evidence_register"):
        if workflow[field] != bank[field]:
            raise ValueError(f"Updated {field} requires a new source audit")
    audited = {row["question_id"]: row for row in audit["question_structural_audit"]}
    if len(audited) != len(audit["question_structural_audit"]):
        raise ValueError("Duplicate question in the source audit")
    stages = Counter()
    seen = set()
    departments = []
    for department in workflow["department_questionnaires"]:
        questions = []
        for question in department["questions"]:
            key = question["id"]
            row = audited.get(key)
            if key in seen or not row or (row["department"], row["stage"], row["response_type"], row["source_ids"]) != (
                department["department_code"], question["stage"], question["response_type"], question["source_reference_ids"]
            ):
                raise ValueError(f"Question has inconsistent provenance: {key}")
            if not all(question[lang].strip() for lang in ("prompt_en", "prompt_fr")):
                raise ValueError(f"Missing bilingual prompt: {key}")
            seen.add(key)
            stages[question["stage"]] += 1
            questions.append({**question, "deskAudit": row})
        departments.append({**department, "questions": questions})
    if seen != set(audited):
        raise ValueError("Audit contains a question missing from the workflow")
    expected_counts = {row["department_code"]: row["question_count"] for row in audit["department_structural_audit"]}
    actual_counts = {d["department_code"]: len(d["questions"]) for d in departments}
    if (len(actual_counts) != len(departments) or len(expected_counts) != len(audit["department_structural_audit"])
            or actual_counts != expected_counts):
        raise ValueError("Department counts differ from the source audit")
    universal = workflow["universal_safety_questions"]
    universal_ids = {q["id"] for q in universal}
    if seen & universal_ids or len(universal_ids) != len(universal):
        raise ValueError("Question IDs must be unique across the pack")
    included = {"department_questionnaires", "universal_safety_questions", "clinical_approval_matrix",
                "content_gates", "evidence_register", "payment_first_workflow", "safety_and_finance_invariants"}
    return {
        "module": "M03", "status": "DRAFT_FOR_HUMAN_REVIEW", "runtimeActivation": False,
        "provenance": provenance, "sourceAuditVerdict": audit["overall_verdict"],
        "counts": {"departments": len(departments), "specialtyQuestions": len(seen),
                   "universalQuestions": len(universal), "byStage": dict(sorted(stages.items()))},
        "clinicalApprovalMatrix": workflow["clinical_approval_matrix"],
        "contentGates": workflow["content_gates"], "sourceReferences": workflow["evidence_register"],
        "deskAuditFindings": audit["findings"], "requiredReleaseGates": audit["required_release_gates"],
        "auditContext": {k: v for k, v in audit.items() if k not in {
            "findings", "required_release_gates", "question_structural_audit", "overall_verdict"}},
        "sourceDesignContext": {k: v for k, v in workflow.items() if k not in included},
        "universalSafetyQuestions": universal, "departments": departments,
        "proposedPaymentWorkflow": workflow["payment_first_workflow"],
        "safetyAndFinanceInvariants": workflow["safety_and_finance_invariants"],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_directory", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--check", action="store_true", help="Compare an existing review packet with the supplied sources")
    args = parser.parse_args()
    packet = prepare(args.source_directory)
    encoded = json.dumps(packet, ensure_ascii=False, indent=2) + "\n"
    if args.check:
        if args.output.read_text(encoding="utf-8") != encoded:
            parser.exit(1, "Review packet differs from source\n")
    else:
        args.output.write_text(encoded, encoding="utf-8", newline="\n")
    print(json.dumps(packet["counts"]))
