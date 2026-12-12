"""MEGA-600 per-module checkpoint registers (Issue #79 and children): structure, evidence and honesty rules, with negative tests.
Run: python -m unittest tests.test_mega600_registers -v   (or: python tests/test_mega600_registers.py)"""
import copy, json, re, unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REG = ROOT / "registers" / "mega600"
STATUSES = {"verified_new", "verified_reused", "partial", "gap_confirmed", "blocked", "unverified"}
VERIFIED = {"verified_new", "verified_reused"}


def check(doc, root=ROOT):
    errs = []
    mod = doc.get("module", "")
    cps = doc.get("checkpoints", [])
    ids = [c.get("id") for c in cps]
    want = ["%s-%02d" % (mod, i) for i in range(1, 31)]
    if not re.fullmatch(r"M\d\d", mod):
        errs.append("bad module id")
    if ids != want:
        errs.append("checkpoints must be exactly %s-01..30 in order" % mod)
    for c in cps:
        cid = c.get("id")
        if c.get("status") not in STATUSES:
            errs.append("%s: unknown status %r" % (cid, c.get("status")))
        if not c.get("rationale"):
            errs.append("%s: rationale required" % cid)
        if c.get("status") in VERIFIED:
            ev = c.get("evidence") or []
            if not ev:
                errs.append("%s: verified without evidence" % cid)
            if c.get("remaining"):
                errs.append("%s: verified checkpoint must not carry a remaining gap" % cid)
            if not any(str(p).endswith((".java", ".sql", ".ts", ".tsx", ".mjs", ".py", ".yml", ".yaml")) or "/" in str(p) for p in ev):
                errs.append("%s: evidence must cite files" % cid)
        else:
            if not c.get("remaining") and c.get("status") != "unverified":
                errs.append("%s: non-verified checkpoint must state what remains" % cid)
        for p in c.get("evidence") or []:
            if not (root / p).exists():
                errs.append("%s: evidence path does not exist: %s" % (cid, p))
    cnt = Counter(c.get("status") for c in cps)
    if doc.get("summary") != dict(sorted(cnt.items())):
        errs.append("summary does not match checkpoints")
    verified = sum(cnt[s] for s in VERIFIED)
    claim = doc.get("claim", "")
    if verified != 30 and "30/30 is not claimed" not in claim:
        errs.append("claim must state that 30/30 is not claimed")
    if verified == 30 and any(c.get("remaining") for c in cps):
        errs.append("30/30 with remaining gaps")
    if re.search(r"\b(600/600|production[- ]ready|clinically accepted|certified)\b", json.dumps(doc), re.I):
        errs.append("forbidden readiness claim")
    return errs


def registers():
    return sorted(p for p in REG.glob("*.json") if p.name != "recovery-scan.json")


class Positive(unittest.TestCase):
    def test_every_register_is_valid(self):
        self.assertTrue(registers(), "at least one module register")
        modules = json.loads((ROOT / "registers/canonical-modules.json").read_text(encoding="utf-8"))["module_register"]
        filenames = {m["id"]: m["fileStem"] for m in modules}
        for p in registers():
            doc = json.loads(p.read_text(encoding="utf-8"))
            self.assertEqual(filenames[doc["module"]], p.stem)
            self.assertEqual(check(doc), [], p.name)


class Negative(unittest.TestCase):
    def doc(self):
        return copy.deepcopy(json.loads(registers()[0].read_text(encoding="utf-8")))

    def has(self, doc, needle):
        errs = check(doc)
        self.assertTrue(any(needle in e for e in errs), (needle, errs[:4]))

    def test_missing_checkpoint(self):
        d = self.doc(); d["checkpoints"].pop(7); self.has(d, "exactly")

    def test_duplicate_checkpoint(self):
        d = self.doc(); d["checkpoints"][3] = copy.deepcopy(d["checkpoints"][2]); self.has(d, "exactly")

    def test_unknown_status(self):
        d = self.doc(); d["checkpoints"][0]["status"] = "complete"; self.has(d, "unknown status")

    def test_verified_without_evidence(self):
        d = self.doc(); c = next(x for x in d["checkpoints"] if x["status"] in VERIFIED); c["evidence"] = []; self.has(d, "without evidence")

    def test_fabricated_evidence_path(self):
        d = self.doc(); c = next(x for x in d["checkpoints"] if x["status"] in VERIFIED); c["evidence"] = ["services/nowhere/Fake.java"]; self.has(d, "does not exist")

    def test_gap_without_remaining(self):
        d = self.doc(); c = next(x for x in d["checkpoints"] if x["status"] == "partial"); c.pop("remaining"); self.has(d, "what remains")

    def test_summary_mismatch(self):
        d = self.doc(); d["summary"]["verified_new"] += 1; self.has(d, "summary")

    def test_overclaim(self):
        d = self.doc(); d["claim"] = "all done"; self.has(d, "30/30")

    def test_readiness_claim(self):
        d = self.doc(); d["checkpoints"][0]["rationale"] = "production-ready and certified"; self.has(d, "forbidden")

    def test_verified_cannot_keep_a_gap(self):
        d = self.doc(); c = next(x for x in d["checkpoints"] if x["status"] in VERIFIED); c["remaining"] = "something"; self.has(d, "must not carry")


if __name__ == "__main__":
    unittest.main()
