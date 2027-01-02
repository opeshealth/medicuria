#!/usr/bin/env python3
"""Parity of M22 stores controller routes, methods, permissions and request DTO fields with the OpenAPI contract."""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "contracts/openapi/medicuria-operations-m22-stores-v1.json"
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"


def java_routes(source):
    base = re.search(r'@RequestMapping\("([^"]+)"\)', source).group(1)
    # a bare @GetMapping / @PostMapping serves the class base path itself
    return {(m.lower(), base + s) for m, s in re.findall(r'@(Get|Post|Put)Mapping(?:\("([^"]+)")?', source)}


class M22StoresContractTest(unittest.TestCase):
    def setUp(self):
        self.doc = json.loads(CONTRACT.read_text(encoding="utf-8"))
        self.apis = [(JAVA / n).read_text(encoding="utf-8") for n in ("StockControlApi.java", "StockOfficeApi.java", "StockOfficeCommandsApi.java", "StockOfficeFormsApi.java", "StockLinkedRecordsApi.java", "StockOfficeReadsApi.java", "StockLifecycleApi.java", "OpeningStockApi.java")]
        self.api = "\n".join(self.apis)
        self.svc = "\n".join((JAVA / n).read_text(encoding="utf-8") for n in ("StockControlService.java", "StockOfficeService.java", "StockOfficeCommandsService.java", "StockOfficeFormsService.java", "StockLinkedRecordsService.java", "StockOfficeReadsService.java", "StockLifecycleService.java", "OpeningStockService.java"))

    def test_routes_and_methods_match_controller(self):
        contract = {(m, p) for p, ms in self.doc["paths"].items() for m in ms}
        self.assertEqual(set().union(*(java_routes(a) for a in self.apis)), contract)
        self.assertEqual(124, len(contract))  # StockOfficeReadsApi (drawn office figures and the invoice with lines) and StockControlApi + StockOfficeApi + StockLinkedRecordsApi incl. the V524 drawn-completion office section, StockOfficeCommandsApi and StockOfficeFormsApi (round 2); kept equal to the controller route count

    def test_every_operation_is_bearer_secured_and_gated_in_java(self):
        self.assertIn("requireAuthoritativeGrant", self.api)
        self.assertNotIn("X-", self.api)  # no scope headers: scope comes from the verified identity only
        for path, methods in self.doc["paths"].items():
            for method, op in methods.items():
                with self.subTest(path=path, method=method):
                    self.assertEqual([{"hospitalWorkforceBearer": []}], op["security"])
                    self.assertIn("RLS", op["x-scope-policy"])
                    for code in ("401", "403", "409", "422"):
                        self.assertIn(code, op["responses"])

    def test_required_permissions_are_enforced_by_the_service(self):
        granted = set(re.findall(r'\b(?:actor|a)\.require\("(m22:[a-z]+)"\)', self.svc))
        granted.update(re.findall(r'new Kind\("(m22:[a-z]+)"', self.svc))  # office forms: permission per form kind
        for args in re.findall(r'requireAny\(([^;]*?)\)', self.svc):
            granted.update(re.findall(r"(m22:[a-z]+)", args))
        for pair in re.findall(r'actor\.require\([^;]*?\?"(m22:[a-z]+)":"(m22:[a-z]+)"\)', self.svc):
            granted.update(pair)  # recordCustody picks issue/return by movement kind
        declared = set()
        for ms in self.doc["paths"].values():
            for op in ms.values():
                declared.update(re.findall(r"m22:[a-z]+", op.get("x-required-permission", "")))
                declared.update(re.findall(r"m22:[a-z]+", " ".join(op.get("x-required-permission-any", []))))
        self.assertEqual(declared, granted)

    def test_request_dtos_match_java_records(self):
        records = {
            "LotRequest": ("lot", "expiryDate", "supplierRef"),
            "ReorderRequest": ("reorderPoint", "reorderQuantity", "maxLevel", "expectedVersion"),
            "AdjustmentRequest": ("lot", "bin", "direction", "quantity", "reasonCode", "narrative", "commandId"),
            "CountAdjustmentRequest": ("reasonCode", "narrative", "commandId"),
            "Decision": ("accept", "note"),
            "TransferRequest": ("lot", "fromBin", "toBin", "quantity", "referenceCode", "commandId", "twoStep"),
            "CustodyRequest": ("unitRef", "conditionCode", "note", "commandId", "costCentre", "coolBoxRef", "minutesOut"),
            "DispositionRequest": ("outcome", "referenceCode", "narrative", "commandId"),
            "TemperatureRequest": ("unitCode", "temperatureCelsius", "freezer", "commandId"),
            "ParRequest": ("unitCode", "itemId", "parQuantity", "topupDay", "commandId"),
            "CupboardRequest": ("quantity", "commandId"),
            "KitLineInput": ("itemId", "quantityPerKit"),
            "KitRequest": ("nameEn", "nameFr", "lines", "commandId"),
            "DonationRequest": ("donor", "programme", "itemId", "itemTitle", "quantity", "unit", "valueMinor", "currency", "restriction", "expiryDate", "commandId", "lot", "bin"),
            "LoanRequest": ("kind", "counterparty", "itemId", "itemTitle", "quantity", "unit", "dueDate", "commandId", "lot", "bin", "expiryDate"),
            "ComplaintRequest": ("itemId", "itemTitle", "lot", "description", "commandId"),
            "InspectionRequest": ("storeCode", "kind", "result", "note", "commandId"),
            "DisposalRequest": ("itemId", "lot", "bin", "quantity", "reason", "method", "commandId"),
            "RecallRequest": ("lot", "reason", "commandId"),
            "RecallAnswerRequest": ("unitCode", "quantityFound", "commandId"),
            "PeriodRequest": ("month", "commandId"),
            "ItemProfileRequest": ("titleFr", "purchaseUnit", "issueUnit", "packFactor", "lotTracked", "expiryTracked", "sterile", "hazardous", "assetFlag", "freezeSensitive", "venClass", "abcClass", "barcode", "storageCondition", "defaultStore", "defaultZone", "defaultRack", "defaultShelf", "defaultBin", "preferredSupplierRef", "leadTimeDays", "safetyStock", "minimumLevel", "commandId"),
            "FreezeRequest": ("reason", "commandId"),
            "ExcursionRequest": ("lot", "reason", "commandId"),
            "ExcursionDecisionRequest": ("decision", "commandId"),
            "IntakeDecisionRequest": ("decisionNote", "commandId"),
            "UseFirstRequest": ("commandId",),
            "ReceiveTransferRequest": ("commandId", "note"),
            "PostJournalRequest": ("month", "commandId"),
            "VarianceReasonRequest": ("kind", "subjectRef", "month", "reasonCode", "narrative", "commandId"),
            "BelowParRequest": ("unitCode", "neededBy", "priority", "reason", "submit", "commandId"),
            "ItemCostCentreRequest": ("costCentre", "commandId"),
            "ItemIdentityRequest": ("title", "stockClass", "expectedVersion", "confirmSimilarName", "commandId"),
            "ReorderRequisitionsRequest": ("commandId",),
            "SignRequest": ("accept", "note", "commandId"),
            "RetireRequest": ("reason", "confirmOpenWork", "commandId"),
            "RestoreRequest": ("reason", "commandId"),
            "InvoiceLine": ("lineNo", "quantity", "unitPriceMinor"),
            "InvoiceWithLinesRequest": ("invoiceRef", "currency", "lines", "commandId"),
            "FileRequest": ("fileName", "contentBase64"),
            "SendRequest": ("fileName", "contentBase64", "commandId"),
            "DecisionRequest": ("accept", "note", "commandId"),
        }
        for name, fields in records.items():
            m = re.search(r"public record %s\(([^)]*)\)" % name, self.svc)
            self.assertIsNotNone(m, name)
            java_fields = tuple(p.strip().split()[-1] for p in m.group(1).split(","))
            self.assertEqual(fields, java_fields, name)
        schemas = [op["requestBody"]["content"]["application/json"]["schema"]["properties"].keys()
                   for ms in self.doc["paths"].values() for op in ms.values() if "requestBody" in op]
        self.assertEqual({tuple(s) for s in schemas}, {
            records["LotRequest"], records["ReorderRequest"], records["AdjustmentRequest"][:6] + ("commandId",),
            records["CountAdjustmentRequest"], records["Decision"], records["TransferRequest"], records["CustodyRequest"],
            records["DispositionRequest"],
            records["TemperatureRequest"], records["ParRequest"], records["CupboardRequest"], records["KitRequest"],
            records["DonationRequest"], records["LoanRequest"], records["ComplaintRequest"], records["InspectionRequest"],
            records["DisposalRequest"], records["RecallRequest"], records["RecallAnswerRequest"], records["PeriodRequest"],
            ("commandId",), ("accept", "commandId"),
            ("commandId", "note"), ("decision", "commandId"), ("itemId", "lot", "commandId"),
            ("reason", "commandId"), ("lot", "reason", "commandId"),
            ("reasonCode", "reason", "commandId"),  # signature of a count
            ("release", "decisionNote", "commandId"),
            records["VarianceReasonRequest"], records["BelowParRequest"], records["ItemCostCentreRequest"], records["ItemIdentityRequest"], records["SignRequest"], records["InvoiceWithLinesRequest"],
            records["RetireRequest"],
            records["FileRequest"], records["SendRequest"],  # opening stock from Excel; its decision is (accept, note, commandId) as SignRequest
            ("sku", "title", "unit", "stockClass", "reorderPoint", "maximum", "reorderQuantity", "confirmSimilarName", "profile", "commandId", "coldChain", "controlled", "standardCostMinor", "currency"),  # new item (profile is nested)
            ("kind", "page", "subjectRef", "subjectId", "witnessId", "fields", "commandId"),  # FormRequest (fields is a Map)
            ("titleFr", "purchaseUnit", "issueUnit", "packFactor", "lotTracked", "expiryTracked", "sterile", "hazardous", "assetFlag", "freezeSensitive", "venClass", "abcClass", "barcode", "storageCondition", "defaultStore", "defaultZone", "defaultRack", "defaultShelf", "defaultBin", "preferredSupplierRef", "leadTimeDays", "safetyStock", "minimumLevel", "commandId")})


if __name__ == "__main__":
    unittest.main()
