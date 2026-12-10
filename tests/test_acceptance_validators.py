"""Self-tests for the acceptance validators: counts derived from the canonical registers, and the gate holes
closed on 2026-12-10 (evidence on unverified items, coverageReview, PR accounting, platform errors on refresh).

Every test runs against a throw-away copy of the registers, so nothing in the repository is changed and
nothing here is evidence about any module. Run: python tests/test_acceptance_validators.py

MEDICURIA_TOOLS_DIR may point at another copy of tools/ (used once to show these tests failing on the old tools).
"""
import contextlib
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOLS = Path(os.environ.get("MEDICURIA_TOOLS_DIR", ROOT / "tools"))
TOOL_FILES = ("verify_module_acceptance.py", "verify_spec_extraction.py", "verify_status_matrix.py",
              "refresh_acceptance_status.py", "check_acceptance_pr_updates.py", "verify_acceptance_crosswalk.py")
REGISTERS = ("canonical-modules.json", "canonical-screens.json", "screen-routes.json", "screen-status-matrix.json", "module-status-matrix.json")
SHA = "0123456789abcdef0123456789abcdef01234567"


@contextlib.contextmanager
def sandbox():
    """A temporary tree with the tools, the registers they read and the authority documents."""
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "tools").mkdir()
        for name in TOOL_FILES:
            shutil.copy(TOOLS / name, root / "tools" / name)
        (root / "registers").mkdir()
        for name in REGISTERS:
            shutil.copy(ROOT / "registers" / name, root / "registers" / name)
        shutil.copytree(ROOT / "registers/acceptance", root / "registers/acceptance")
        shutil.copytree(ROOT / "docs/authority", root / "docs/authority")
        yield root


def tool(root, name):
    spec = importlib.util.spec_from_file_location(f"{name}_{abs(hash(str(root)))}", root / "tools" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    saved = list(sys.path)
    sys.modules.pop("verify_module_acceptance", None)
    try:
        spec.loader.exec_module(module)
    finally:
        sys.path[:] = saved
        sys.modules.pop("verify_module_acceptance", None)
    return module


def edit(root, path, change):
    file = root / path
    document = json.loads(file.read_text(encoding="utf-8"))
    change(document)
    file.write_text(json.dumps(document, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def run(root, name):
    return subprocess.run([sys.executable, str(root / "tools" / name)], capture_output=True, text=True, encoding="utf-8", errors="replace")


def evidence(rid, **over):
    return {"requirementId": rid, "commitSha": SHA, "command": "mvn test", "result": "passed",
            "artifactUrl": "https://example.invalid/run/1", "reviewer": "Independent Reviewer", "environment": "CI", **over}


def item_errors(vma, item):
    errors = []
    counted = vma.validate_item(item, set(), errors, "T")
    return counted, errors


# ---- evidence rules apply whatever the state of the requirement -------------------------------------------

def test_evidence_on_an_unverified_item_must_be_well_formed():
    with sandbox() as root:
        vma = tool(root, "verify_module_acceptance")
        for bad in (evidence("OTHER"), evidence("X", commitSha="abc123"), evidence("X", artifactUrl="http://plain"),
                    evidence("X", command=" "), {"requirementId": "X"}):
            counted, errors = item_errors(vma, {"id": "X", "status": "unverified", "evidence": [bad]})
            assert errors and not counted, bad
        for state, extra in (("blocked", {"blocker": "b", "owner": "o", "nextAction": "n"}), ("not_applicable", {"reviewer": "r", "rationale": "why"})):
            _, errors = item_errors(vma, {"id": "X", "status": state, "evidence": [evidence("OTHER")], **extra})
            assert errors, state


def test_evidence_entry_that_is_not_an_object_is_an_error_not_a_crash():
    with sandbox() as root:
        vma = tool(root, "verify_module_acceptance")
        _, errors = item_errors(vma, {"id": "X", "status": "unverified", "evidence": ["passed"]})
        assert errors


def test_honest_author_run_evidence_on_an_unverified_item_is_still_allowed():
    with sandbox() as root:
        vma = tool(root, "verify_module_acceptance")
        counted, errors = item_errors(vma, {"id": "X", "status": "unverified", "evidence": [
            evidence("X", result="34 tests, 0 failures", reviewer="none: author-run, not independently reviewed")]})
        assert errors == [] and not counted


def test_verified_needs_a_pass_and_a_named_reviewer():
    with sandbox() as root:
        vma = tool(root, "verify_module_acceptance")
        assert item_errors(vma, {"id": "X", "status": "verified", "evidence": [evidence("X")]}) == (True, [])
        for bad in (evidence("X", result="34 tests, 0 failures"), evidence("X", reviewer="none: author-run, not independently reviewed")):
            counted, errors = item_errors(vma, {"id": "X", "status": "verified", "evidence": [bad]})
            assert errors and not counted, bad
        counted, errors = item_errors(vma, {"id": "X", "status": "verified", "evidence": []})
        assert errors and not counted


# ---- coverageReview ---------------------------------------------------------------------------------------

REVIEW = {"reviewer": "Independent Reviewer", "independent": True, "reviewedAt": "2026-12-10", "commitSha": SHA,
          "artifactUrl": "https://example.invalid/review/1"}
LEDGER = "registers/acceptance/modules/patient-registration.json"


def coverage_errors(review, **more):
    with sandbox() as root:
        def change(d):
            d.update({"coverageComplete": True, "coverageReview": review, "missingFullSpecExtraction": False, **more})
        edit(root, LEDGER, change)
        errors, _ = tool(root, "verify_module_acceptance").audit()
        return [e for e in errors if e.startswith("M01:") and "overage" in e]


def test_any_truthy_coverage_review_is_not_a_review():
    for review in ("yes", True, 1, ["reviewed"], {"note": "looked fine"}, {**REVIEW, "independent": False},
                   {**REVIEW, "reviewer": "none"}, {**REVIEW, "commitSha": "main"}, {**REVIEW, "artifactUrl": "n/a"},
                   {**REVIEW, "reviewedAt": "last week"}):
        assert coverage_errors(review), review


def test_owner_cannot_review_their_own_coverage():
    assert coverage_errors({**REVIEW, "reviewer": "claude_original"}, owner="claude_original")


def test_a_complete_independent_review_record_is_accepted_by_the_form_check():
    assert coverage_errors(dict(REVIEW)) == []
    assert coverage_errors(dict(REVIEW), missingFullSpecExtraction=True)


def test_malformed_review_is_reported_even_when_coverage_is_not_claimed():
    with sandbox() as root:
        edit(root, LEDGER, lambda d: d.update({"coverageReview": "yes"}))
        errors, _ = tool(root, "verify_module_acceptance").audit()
        assert any(e.startswith("M01:") and "coverageReview" in e for e in errors)


# ---- refresh must fail on platform and shared-screen errors -------------------------------------------------

def test_refresh_raises_on_a_bad_platform_or_shared_requirement():
    for path in ("registers/acceptance/platform.json", "registers/acceptance/shared-screens.json"):
        with sandbox() as root:
            edit(root, path, lambda d: d["requirements"][0].update({"status": "verified", "evidence": []}))
            refresh = tool(root, "refresh_acceptance_status")
            try:
                refresh.build()
            except ValueError as error:
                assert "verified without evidence" in str(error)
            else:
                raise AssertionError(f"refresh accepted a bad requirement in {path}")


def test_refresh_never_counts_a_malformed_platform_item_as_verified():
    with sandbox() as root:
        edit(root, "registers/acceptance/platform.json", lambda d: d["requirements"][0].update(
            {"status": "verified", "evidence": [evidence(d["requirements"][0]["id"], reviewer="none: author-run")]}))
        try:
            tool(root, "refresh_acceptance_status").build()
        except ValueError:
            return
        raise AssertionError("refresh accepted verified evidence without a reviewer")


# ---- a source change must update the matrix of the module it touches ---------------------------------------

def pr_errors(paths, **kw):
    with sandbox() as root:
        return tool(root, "check_acceptance_pr_updates").check(paths, **kw)


M01 = "registers/acceptance/modules/patient-registration.json"
M19 = "registers/acceptance/modules/billing-and-cashier.json"


def test_pr_check_still_passes_the_honest_cases():
    assert pr_errors(["docs/readme.md"]) == []
    assert pr_errors(["services/operations-core/src/main/java/org/medicuria/ops/m19/Billing.java", M19]) == []
    assert pr_errors(["apps/web/lib/shared/format.ts", M01]) == []


def test_pr_check_rejects_a_source_change_with_no_matrix():
    assert pr_errors(["services/clinical-core/src/main/java/A.java"])


def test_pr_check_rejects_a_json_file_that_is_not_a_module_matrix():
    assert pr_errors(["apps/web/lib/shared/format.ts", "registers/acceptance/modules/scratch.json"])
    assert pr_errors(["apps/web/lib/shared/format.ts", "registers/acceptance/modules/archive/patient-registration.json"])


def test_pr_check_rejects_the_wrong_module_matrix():
    errors = pr_errors(["services/operations-core/src/main/java/org/medicuria/ops/m19/Billing.java",
                        "contracts/openapi/medicuria-m20-insurance-v1.json", M01])
    assert any("M19" in e for e in errors) and any("M20" in e for e in errors), errors
    assert pr_errors(["tests/m19_billing.test.mjs", "apps/web/app/workforce/billing/m19-page.tsx", M01])


def test_pr_check_rejects_a_matrix_whose_content_did_not_change():
    assert pr_errors(["apps/web/lib/shared/format.ts", M01], unchanged=[M01])
    assert pr_errors(["services/x/m19/A.java", M19, M01], unchanged=[M19])


# ---- counts follow the canonical registers -----------------------------------------------------------------

def test_validators_pass_on_the_registers_as_they_stand():
    with sandbox() as root:
        for name in ("verify_module_acceptance.py", "verify_spec_extraction.py", "verify_status_matrix.py", "verify_acceptance_crosswalk.py"):
            result = run(root, name)
            assert result.returncode == 0, name + "\n" + (result.stdout + result.stderr)[-1500:]
        refresh = subprocess.run([sys.executable, str(root / "tools/refresh_acceptance_status.py"), "--check"], capture_output=True, text=True)
        assert refresh.returncode == 0, refresh.stdout + refresh.stderr


def add_screen(d):
    new = {**d["screen_register"][-1], "id": "M40-S99", "slug": "reliability/test-only", "path": "/workforce/reliability/test-only"}
    d["screen_register"].append(new)
    d["total_screens"] = len(d["screen_register"])


def test_a_screen_added_to_the_canonical_register_fails_every_validator_until_the_rest_follows():
    with sandbox() as root:
        edit(root, "registers/canonical-screens.json", add_screen)
        for name in ("verify_module_acceptance.py", "verify_spec_extraction.py", "verify_status_matrix.py"):
            result = run(root, name)
            assert result.returncode != 0, name
        acceptance = run(root, "verify_module_acceptance.py").stdout
        assert "M40-S99" in acceptance and "canonicalScreenCount" in acceptance
        assert "M40-S99" in run(root, "verify_spec_extraction.py").stdout


def test_recorded_counts_must_equal_the_registers():
    with sandbox() as root:
        edit(root, "registers/acceptance/platform.json", lambda d: d.update({"canonicalScreenCount": d["canonicalScreenCount"] - 11}))
        assert run(root, "verify_module_acceptance.py").returncode != 0
    with sandbox() as root:
        edit(root, "registers/acceptance/specifications/status.json", lambda d: d.update({"totalCanonicalScreens": 261}))
        assert run(root, "verify_spec_extraction.py").returncode != 0


SPEC = "registers/acceptance/specifications/billing-and-cashier.json"


def spec_errors(change):
    with sandbox() as root:
        edit(root, SPEC, change)
        errors, _ = tool(root, "verify_spec_extraction").audit()
        return [e for e in errors if e.startswith("M19:")]


def find(d, rid):
    return next(r for r in d["requirements"] if r["id"] == rid)


def test_pending_marker_cannot_replace_a_screen_the_authority_documents_describe():
    def change(d):
        find(d, "M19-S07-FIELDS").update({"source": {"path": "registers/canonical-screens.json", "line": None, "verbatim": None},
                                         "extraction": "pending_not_in_authority_documents", "description": "x: NOT YET EXTRACTED"})
    assert any("M19-S07" in e for e in spec_errors(change))


def test_pending_item_cannot_be_verified_quoted_or_reused_for_other_kinds():
    assert spec_errors(lambda d: find(d, "M19-S08-FIELDS").update({"status": "verified"}))
    assert spec_errors(lambda d: find(d, "M19-S08-FIELDS").update({"evidence": [evidence("M19-S08-FIELDS")]}))
    assert spec_errors(lambda d: find(d, "M19-S08-FIELDS")["source"].update({"line": 3, "verbatim": "made up"}))
    assert spec_errors(lambda d: find(d, "M19-S08-FIELDS").update({"description": "Prices and billing setup: currencies"}))
    assert spec_errors(lambda d: find(d, "M19-S08-FIELDS").pop("extraction"))
    assert spec_errors(lambda d: find(d, "M19-UX01").update({"source": {"path": "registers/canonical-screens.json", "line": None, "verbatim": None},
                                                             "extraction": "pending_not_in_authority_documents"}))
    assert spec_errors(lambda d: d.update({"screensPendingExtraction": []}))


def test_a_fabricated_quote_is_still_rejected():
    assert spec_errors(lambda d: find(d, "M19-S07-FIELDS")["source"].update({"verbatim": "| M19-S07 | something else |"}))


def test_new_screens_are_recorded_as_unverified_and_pending_only():
    status = json.loads((ROOT / "registers/acceptance/specifications/status.json").read_text(encoding="utf-8"))
    assert status["fullSpecHumanAcceptedModules"] == 0 and status["productionAcceptedModules"] == 0
    modules = json.loads((ROOT / "registers/canonical-modules.json").read_text(encoding="utf-8"))["module_register"]
    seen = []
    for m in modules:
        ledger = json.loads((ROOT / f"registers/acceptance/modules/{m['fileStem']}.json").read_text(encoding="utf-8"))
        for r in ledger["requirements"]:
            if r.get("screenId") in status["screensPendingExtraction"]:
                assert r["status"] == "unverified" and r["evidence"] == [], r["id"]
                seen.append(r["id"])
        assert ledger["coverageComplete"] is False and ledger["engineeringAccepted"] is False and ledger["productionAuthorized"] is False
    assert len(seen) == 3 * len(status["screensPendingExtraction"]), len(seen)


def test_status_matrix_refuses_an_acceptance_flag_or_a_relabelled_screen():
    with sandbox() as root:
        edit(root, "registers/screen-status-matrix.json", lambda d: d["items"][30].update({"accepted": True}))
        assert run(root, "verify_status_matrix.py").returncode != 0
    with sandbox() as root:
        edit(root, "registers/screen-status-matrix.json", lambda d: next(x for x in d["items"] if x["id"] == "M19-S08").update({"specified": "baseline"}))
        assert run(root, "verify_status_matrix.py").returncode != 0
    with sandbox() as root:
        edit(root, "registers/screen-status-matrix.json", lambda d: d["items"][30].update({"specified": "supplement"}))
        assert run(root, "verify_status_matrix.py").returncode != 0


if __name__ == "__main__":
    failed = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                with contextlib.redirect_stdout(io.StringIO()):
                    fn()
                print("PASS", name)
            except Exception as e:  # a crash in the tool under test is a failure of that test
                failed += 1
                print("FAIL", name, type(e).__name__, str(e)[:300].replace("\n", " "))
    raise SystemExit(1 if failed else 0)
