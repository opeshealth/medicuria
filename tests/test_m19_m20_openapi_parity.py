#!/usr/bin/env python3
"""Parity of the M19 billing and M20 insurance controllers with their OpenAPI contracts (engineering, not certification).

Checks, in both directions: every Java route and method is in the contract and every contract operation has a Java route; the
permission each operation declares is the one its service method requires; request body fields match what the service reads
(Body.of for M19, the request record for M20); every write takes an Idempotency-Key. The web proxy side (which M19 routes a browser
may reach) is checked by tests/m19_billing_frontend.test.mjs against the same contract.
"""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
OPENAPI = ROOT / "contracts/openapi"
M19 = ROOT / "services/operations-core/src/main/java/org/medicuria/operations/billing"
M20 = ROOT / "services/insurance-core/src/main/java/org/medicuria/insurance"


def mappings(src):
    base = re.search(r'@RequestMapping\("([^"]+)"\)', src).group(1)
    found = list(re.finditer(r'@(Get|Post|Put|Delete|Patch)Mapping(?:\("([^"]+)"\))?', src))  # a bare mapping serves the base path
    out = []
    for i, m in enumerate(found):
        end = found[i + 1].start() if i + 1 < len(found) else len(src)
        path = re.sub(r'\{(\w+):[^}]+\}', r'{\1}', base + (m.group(2) or ""))
        out.append((m.group(1).lower(), path, src[m.start():end]))
    return out


def bodies(src, name):
    out = []
    for m in re.finditer(r'(?:public|private|static)[^\n(;=]*\b' + re.escape(name) + r'\(', src):
        nxt = re.search(r'\n (?:public|private|static|/\*\*|@) ', src[m.end():])
        out.append(src[m.start(): m.end() + (nxt.start() if nxt else len(src))])
    return out


def required(src, name, prefix, depth=3, seen=None):
    """The permissions a service method requires, following private helpers and overloads it delegates to."""
    seen = seen or set()
    if not name or name in seen or depth < 0:
        return []
    seen.add(name)
    bs = bodies(src, name)
    if any("requireShare(" in b for b in bs):  # an insurer's share: the insurance service, or a job of the hospital
        return [prefix + ":payer", prefix + ":payer_share"]
    found = sorted({p for b in bs for call in re.findall(r'require\(([^;]*?)\);', b) for p in re.findall(r'"(' + prefix + r':[a-z_]+)"', call)}
                   # "either permission" guards: if(!a.permissions().contains("x"))a.require("y"), or if(a.permissions().contains("x")...)return;
                   # (a contains() that only sets a display flag is not a guard and is not counted)
                   | {p for b in bs for p in re.findall(r'if\(!\w+\.permissions\(\)\.contains\("(' + prefix + r':[a-z_]+)"\)\)\w+\.require\(', b)}
                   | {p for b in bs for p in re.findall(r'if\(\w+\.permissions\(\)\.contains\("(' + prefix + r':[a-z_]+)"\)[^;{]*\)return;', b)})
    if found:
        return found
    for b in bs:
        for callee in re.findall(r'\b([a-z]\w*)\((?:a|c)\b', b[b.index("(") + 1:]):
            got = required(src, callee, prefix, depth - 1, seen)
            if got:
                return got
    return []


def declared(op):
    if "x-required-permission" in op:
        return [op["x-required-permission"]]
    return sorted(op.get("x-required-permission-any", []))


def body_fields(op):
    schema = op.get("requestBody", {}).get("content", {}).get("application/json", {}).get("schema", {})
    return sorted((schema.get("properties") or {}).keys())


def svc_key(ctl, name):
    """LedgerReportApi calls its LedgerReportService "ledger"; BillingApi's "ledger" is the M20 BillingLedgerPort."""
    if ctl == "StoresJournalImportApi" and name == "service":
        return "storesJournal"
    if ctl == "ServicePaymentsApi" and name == "service":
        return "servicePayments"
    if ctl == "CounterSaleApi" and name == "service":
        return "counterSales"
    return "ledgerReports" if ctl == "LedgerReportApi" and name == "ledger" else name


class M19BillingContractTest(unittest.TestCase):
    def setUp(self):
        self.doc = json.loads((OPENAPI / "medicuria-operations-m19-billing-v1.json").read_text(encoding="utf-8"))
        self.ctl = {n: (M19 / (n + ".java")).read_text(encoding="utf-8") for n in ("BillingApi", "PrintApi", "ExpenseApi", "LedgerReportApi", "InvoiceAdjustmentApi", "DepositApi", "StoresJournalImportApi", "RelayApi", "CorrectionRequestApi", "ServicePaymentsApi", "CounterSaleApi")}
        self.svc = {k: (M19 / f).read_text(encoding="utf-8") for k, f in {
            "config": "BillingConfigService.java", "prices": "PriceListService.java", "billing": "BillingService.java", "cashier": "CashierService.java", "print": "BillingPrintService.java",
            "clearance": "PaymentClearance.java", "dischargeClearance": "DischargeClearance.java", "worklists": "ChargeCaptureService.java", "ledger": "BillingLedgerPort.java",
            "consultationFees": "ConsultationFeeService.java", "folios": "FolioService.java",
            "expenses": "ExpenseService.java", "adjustments": "InvoiceAdjustmentService.java", "ledgerReports": "LedgerReportService.java",
            "deposits": "DepositService.java", "storesJournal": "StoresJournalImportService.java", "relay": "RelayService.java",
            "feeSetup": "ConsultationFeeSetup.java", "requests": "CorrectionRequestService.java", "cancelledServices": "CancelledServices.java",
            "servicePayments": "ServicePayments.java", "gaps": "BillingGaps.java", "shares": "AgreedShare.java", "counterSales": "CounterSaleService.java"}.items()}
        self.ops = {(m, p): o for p, ms in self.doc["paths"].items() for m, o in ms.items()}

    def java(self):
        return {(m, p): (ctl, seg) for ctl, src in self.ctl.items() for m, p, seg in mappings(src)}

    def test_routes_and_methods_match_both_ways(self):
        self.assertEqual(set(self.java()), set(self.ops))

    def test_declared_permissions_are_the_ones_the_services_require(self):
        for (m, p), (ctl, seg) in self.java().items():
            with self.subTest(route=f"{m.upper()} {p}"):
                op = self.ops[(m, p)]
                self.assertEqual(ctl, op["x-java-controller"])
                call = re.search(r'\b(config|prices|billing|cashier|print|dischargeClearance|clearance|worklists|ledger|consultationFees|feeSetup|folios|expenses|adjustments|deposits|requests|cancelledServices|gaps|shares|servicePayments|relay|service)\.(\w+)\(', seg)
                if call is None:
                    self.assertNotIn("x-java-service-method", op)
                    self.assertEqual([], declared(op), "an operation with no service call declares no permission")
                    self.assertIn("requireAuthoritativeGrant", self.ctl[ctl])
                    continue
                self.assertEqual(f"{call.group(1)}.{call.group(2)}", op["x-java-service-method"])
                if "x-required-job-setting" in op:  # allowed by the person's job, which the hospital chooses, not by a permission
                    self.assertIn("releaseJob(a)", "".join(bodies(self.svc[call.group(1)], call.group(2))))
                    self.assertEqual("discharge_release_jobs", op["x-required-job-setting"])
                    continue
                if ctl == "ServicePaymentsApi":  # the narrow right depends on the kind asked for (a table), so every right the class names is one of the "any"
                    self.assertEqual(sorted(set(re.findall(r'"(m19:[a-z_]+)"', self.svc["servicePayments"]))), declared(op))
                    continue
                self.assertEqual(required(self.svc[svc_key(ctl, call.group(1))], call.group(2), "m19"), declared(op))
                self.assertTrue(declared(op), "every service-backed operation is permission-gated")

    def test_request_bodies_match_the_fields_the_service_reads(self):
        for (m, p), (ctl, seg) in self.java().items():
            if m != "post":
                continue
            with self.subTest(route=p):
                op = self.ops[(m, p)]
                call = re.search(r'\b(config|prices|billing|cashier|print|dischargeClearance|clearance|worklists|ledger|consultationFees|feeSetup|folios|expenses|adjustments|deposits|requests|cancelledServices|gaps|shares|servicePayments|relay|service)\.(\w+)\(', seg)
                src = "".join(bodies(self.svc[svc_key(ctl, call.group(1))], call.group(2))) + seg if call else seg
                fields = sorted({f.strip().strip('"') for g in re.findall(r'Body\.of\((?:raw==null\?Map\.of\(\):raw|raw|body),([^)]*)\)', src) for f in g.split(",") if f.strip().startswith('"')})
                self.assertEqual(fields, body_fields(op))
                if fields:
                    schema = op["requestBody"]["content"]["application/json"]["schema"]
                    self.assertIs(False, schema["additionalProperties"], "Body.of refuses unknown fields; so does the contract")
                self.assertTrue(any(x["name"] == "Idempotency-Key" and x["in"] == "header" and x["required"] for x in op["parameters"]))

    def test_every_operation_is_bearer_secured_and_scoped(self):
        for (m, p), op in self.ops.items():
            with self.subTest(route=f"{m.upper()} {p}"):
                self.assertEqual([{"hospitalWorkforceBearer": []}], op["security"])
                self.assertIn("RLS", op["x-scope-policy"])
                for code in ("401", "403", "409", "422"):
                    self.assertIn(code, op["responses"])
                server_only = any(x in p for x in ("/billing/ledger/invoices", "/billing/ledger/accounts", "/billing/ledger/encounters", "/billing/ledger/claims", "/billing/ledger/allocations", "/clearance/visits/", "/clearance/encounters/"))
                self.assertIsInstance(op["x-browser-reachable"], bool)
                if server_only:
                    self.assertFalse(op["x-browser-reachable"], "M20-only and clinical clearance routes are service-to-service")

    def test_maker_checker_steps_are_separate_permissions(self):
        pairs = [("/charges/{id}/discount", "/charges/{id}/discount/decision"), ("/config/{kind}", "/config/{kind}/{key}/approve"),
                 ("/payments/{id}/refunds", "/refunds/{id}/decision"), ("/deposits/{id}/refunds", "/deposit-refunds/{id}/decision"), ("/shifts/{id}/submit", "/shifts/{id}/close"), ("/print/templates", "/print/templates/{id}/approve")]
        base = "/api/v1/operations/M19/billing"
        for maker, checker in pairs:
            with self.subTest(maker=maker):
                self.assertNotEqual(declared(self.ops[("post", base + maker)]), declared(self.ops[("post", base + checker)]))


class M20InsuranceContractTest(unittest.TestCase):
    def setUp(self):
        self.doc = json.loads((OPENAPI / "medicuria-m20-insurance-v1.json").read_text(encoding="utf-8"))
        self.api = (M20 / "InsuranceApi.java").read_text(encoding="utf-8")
        self.store = (M20 / "InsuranceStore.java").read_text(encoding="utf-8")
        self.ops = {(m, p): o for p, ms in self.doc["paths"].items() for m, o in ms.items()}
        self.records = {m.group(1): [x.strip().split()[-1] for x in re.sub(r'<[^>]*>', '', m.group(2)).split(",") if x.strip()]
                        for m in re.finditer(r'public record (\w+)\(([^)]*)\)', self.api)}

    def test_routes_and_methods_match_both_ways(self):
        self.assertEqual({(m, p) for m, p, _ in mappings(self.api)}, set(self.ops))

    def test_permissions_and_request_records_match_the_service(self):
        for m, p, seg in mappings(self.api):
            with self.subTest(route=f"{m.upper()} {p}"):
                op = self.ops[(m, p)]
                call = re.search(r'store\.(\w+)\(', seg)
                self.assertIsNotNone(call)
                self.assertEqual("store." + call.group(1), op["x-java-service-method"])
                self.assertEqual(required(self.store, call.group(1), "m20"), declared(op))
                self.assertTrue(declared(op))
                rb = re.search(r'@RequestBody (\w+)', seg)
                if rb:
                    self.assertEqual(rb.group(1), op["x-request-dto"])
                    self.assertEqual(sorted(self.records[rb.group(1)]), body_fields(op))
                if m == "post":
                    self.assertTrue(any(x["name"] == "Idempotency-Key" and x["required"] for x in op["parameters"]))
                self.assertEqual([{"hospitalWorkforceBearer": []}], op["security"])

    def test_payer_decision_is_recorded_by_someone_outside_the_request(self):
        decide = "".join(bodies(self.store, "recordAuthorizationDecision"))
        # Neither the author nor the sender of the request, unless the hospital lets one person do both (setting insurer_agreement_second_person).
        self.assertIn('alone(a,AGREEMENT,au.get("submitted_by"),au.get("created_by"))', decide)
        self.assertIn('if(!onePerson(a,setting))throw new Problem("independent_checker_required")', self.store)
        self.assertNotEqual(declared(self.ops[("post", "/api/v1/insurance/authorizations")]), declared(self.ops[("post", "/api/v1/insurance/authorizations/{id}/decision")]))


if __name__ == "__main__":
    unittest.main()
