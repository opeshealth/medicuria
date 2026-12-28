#!/usr/bin/env python3
"""Parity of the M31 document controllers, permissions, request records, response fields and conflict codes with the OpenAPI contract (engineering, not certification)."""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"
BASE = "/api/v1/operations/M31/documents"
TYPES = {"UUID": "uuid", "String": "string", "long": "integer", "Map<String,Object>": "object"}


def read(name):
    return (JAVA / (name + ".java")).read_text(encoding="utf-8")


class M31DocumentsContractTest(unittest.TestCase):
    def setUp(self):
        self.doc = json.loads((ROOT / "contracts/openapi/medicuria-operations-m31-documents-v1.json").read_text(encoding="utf-8"))
        self.schemas = self.doc["components"]["schemas"]
        self.apis = {name: read(name) for name in ("DocumentPrintApi", "DocumentSigningApi")}
        self.print = read("DocumentPrintService")
        self.signing = read("DocumentSigningService")
        self.store = read("OperationsStore")

    def operations(self):
        for path, methods in self.doc["paths"].items():
            for method, op in methods.items():
                yield path, method, op

    def test_routes_methods_and_controllers_match_exactly(self):
        java = {}
        for name, source in self.apis.items():
            self.assertIn('@RequestMapping("%s")' % BASE, source)
            for method, suffix in re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping(?:\("([^"]*)"\))?', source):
                self.assertNotIn((method.lower(), BASE + suffix), java)
                java[(method.lower(), BASE + suffix)] = name
        self.assertEqual(java, {(m, p): op["x-java-controller"] for p, m, op in self.operations()})
        self.assertEqual(11, len(java))  # round 2 added GET /prints/summary

    def test_every_operation_is_bearer_secured_gated_and_scoped(self):
        for source in self.apis.values():
            handlers = len(re.findall(r"@(?:Get|Post)Mapping", source))
            self.assertEqual(handlers, source.count("admission.requireAuthoritativeGrant(jwt)"))
            self.assertNotIn("@RequestHeader", source)
        for path, method, op in self.operations():
            with self.subTest(path=path, method=method):
                self.assertEqual([{"hospitalWorkforceBearer": []}], op["security"])
                self.assertIn("RLS", op["x-scope-policy"])
                self.assertLessEqual({"200", "400", "401", "403", "404", "409", "503"}, set(op["responses"]))

    def test_required_permissions_are_enforced_by_the_services(self):
        enforced = set(re.findall(r'(?:require|contains)\("(m31:[a-z]+)"\)', self.print + self.signing))
        declared = {op["x-required-permission"] for _, _, op in self.operations()}
        self.assertEqual(enforced, declared)
        for path, handler in (("signing-reviews", "review"), ("signatures", "sign"), ("amendments", "amend")):
            permission = self.doc["paths"][BASE + "/{itemId}/" + path]["post"]["x-required-permission"]
            self.assertRegex(self.signing, r'Map<String,Object> %s\([^{]*\{\s*actor\.require\("%s"\);' % (handler, permission))

    def test_request_schemas_match_java_records(self):
        found = {}
        for source in (self.print, self.signing):
            for name, args in re.findall(r"public record (\w+)\(([^)]*)\)\{\}", source):
                found[name] = {f.rsplit(" ", 1)[1]: TYPES[f.rsplit(" ", 1)[0].strip()] for f in re.split(r",(?![^<]*>)", args)}
        used = {op["requestBody"]["content"]["application/json"]["schema"]["$ref"].rsplit("/", 1)[1] for _, _, op in self.operations() if "requestBody" in op}
        self.assertEqual(set(found), used)
        for name, fields in found.items():
            schema = self.schemas[name]
            self.assertFalse(schema["additionalProperties"], name)
            self.assertEqual(set(fields), set(schema["required"]), name)
            self.assertEqual(fields, {k: v.get("format", v["type"]) for k, v in schema["properties"].items()}, name)
        self.assertNotIn("contentDigest", found["AmendRequest"])  # the amendment digest is never supplied by a client

    def test_response_fields_match_what_the_services_return(self):
        def put(source, start, end):
            part = source[source.index(start):]
            return set(re.findall(r'out\.put\("(\w+)"', part[:part.index(end)]))
        fields = lambda name: set(self.schemas[name]["properties"])
        self.assertEqual(put(self.print, "Map<String,Object> contentView(", "public Map<String,Object> content("), fields("DocumentContent"))
        self.assertEqual(put(self.print, "Map<String,Object> view(", "Map<String,Object> row("), fields("ArchiveRow"))
        document = put(self.print, "Map<String,Object> document(", "return out;")
        self.assertEqual({"versions", "prints", "printPurposes"}, document)  # printPurposes: the hospital's usual reasons for a print
        self.assertEqual(fields("ArchiveRow") | document, fields("ArchiveDocument"))
        self.assertEqual(put(self.print, "Map<String,Object> released(", "return out;"), fields("PrintRelease"))
        result = re.search(r"result\(OperationWorkflow\.Item item\)\{(.*?);\n", self.signing, re.S).group(1)
        self.assertEqual({"itemId", "itemVersion", "status", "contentDigest"}, set(re.findall(r'"(\w+)",item\.', result)))
        self.assertEqual({"itemId", "itemVersion", "status", "contentDigest"}, fields("SigningResult"))
        self.assertEqual(fields("SigningResult") | put(self.signing, "Map<String,Object> review(", "return out;"), fields("SigningReview"))

    def test_conflict_codes_exist_and_answer_409(self):
        errors = read("OperationsErrors")
        conflict = set(re.findall(r'"([a-z_]+)"', errors[errors.index("switch(code)"):errors.index("HttpStatus.CONFLICT")]))
        sources = self.print + self.signing + self.store
        for path, method, op in self.operations():
            for code in op.get("x-conflict-codes", []):
                with self.subTest(path=path, code=code):
                    self.assertIn(code, conflict)
                    self.assertIn('"%s"' % code, sources)

    def test_the_generic_route_cannot_replace_these_operations(self):
        api = read("OperationsApi")
        self.assertIn('"M31".equals(module)&&"PRINT".equals(request.action())', api)
        self.assertIn('Set.of("SIGN","RESIGN","AMEND").contains(request.action())', api)


if __name__ == "__main__":
    unittest.main()
