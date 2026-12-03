"""Parity of the native signing and operative summary controllers and request records with the OpenAPI contract (engineering, not certification)."""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"
SPEC = json.loads((ROOT / "contracts/openapi/medicuria-operations-native-signing-v1.json").read_text(encoding="utf-8"))


def read(name):
    return (JAVA / (name + ".java")).read_text(encoding="utf-8")


def records(source):
    return {n: [f.split()[-1] for f in fields.split(",")] for n, fields in re.findall(r"public record (\w+)\(([^)]*)\)", source)}


class NativeSigningContractTest(unittest.TestCase):
    def test_routes_match_the_controllers(self):
        java = {}
        for name in ("NativeSigningApi", "M14OperativeSummaryApi"):
            source = read(name)
            base = re.search(r'@RequestMapping\("([^"]+)"\)', source).group(1)
            found = re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping(?:\("([^"]*)"\))?', source)
            self.assertEqual(len(found), source.count("admission.requireAuthoritativeGrant(jwt)"))
            self.assertEqual(len(found), source.count("return noStore("))
            java.update({(m.lower(), base + p): name for m, p in found})
        self.assertEqual(java, {(m, p): o["x-java-controller"] for p, ops in SPEC["paths"].items() for m, o in ops.items()})
        self.assertEqual(17, len(java))

    def test_request_fields_match_the_records(self):
        schemas = {n: set(s["properties"]) for n, s in SPEC["components"]["schemas"].items()}
        native, summary = records(read("NativeSigningService")), records(read("M14OperativeSummaryService"))
        for name in ("CommandRequest", "DecisionRequest", "RevokeRequest", "SignRequest", "SettingsRequest", "SettingsDecisionRequest", "PrintSettingsRequest"):
            self.assertEqual(set(native[name]), schemas[name])
        self.assertEqual(set(summary["PrepareRequest"]), schemas["SummaryPrepareRequest"])
        self.assertEqual(set(summary["SignRequest"]), schemas["SummarySignRequest"])
        self.assertEqual(set(re.findall(r'v\.put\("(\w+)"', read("NativeSigningService"))), schemas["Signature"])

    def test_every_operation_is_secured_and_fails_closed(self):
        for ops in SPEC["paths"].values():
            for op in ops.values():
                self.assertEqual(op["security"], [{"hospitalWorkforceBearer": []}])
                self.assertTrue({"401", "403", "404", "409", "503"} <= set(op["responses"]))


if __name__ == "__main__":
    unittest.main()
