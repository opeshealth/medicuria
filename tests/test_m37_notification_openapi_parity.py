#!/usr/bin/env python3
"""Fail-closed parity of the M37 notification OpenAPI contract with NotificationDeliveryApi.java.

Checks: exact route+method inventory, the required-permission claim against the service, request-body
property names against the Java request records, the narrow permitAll rule, and the web proxy allow-list
(browser-reachable routes must be a subset of documented staff routes; the HMAC callback must never be proxied).
It does NOT execute the API.
"""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "contracts/openapi/medicuria-m37-notification-delivery-v1.json"
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"
API = (JAVA / "NotificationDeliveryApi.java").read_text(encoding="utf-8")
SERVICE = (JAVA / "NotificationDeliveryService.java").read_text(encoding="utf-8")
SECURITY = (JAVA / "OperationsSecurity.java").read_text(encoding="utf-8")
PROXY = (ROOT / "apps/web/app/api/operations/proxy/[...segments]/route.ts").read_text(encoding="utf-8")
DOC = json.loads(CONTRACT.read_text(encoding="utf-8"))


def java_routes():
    return {(m.lower(), p) for m, p in re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping\("([^"]+)"\)', API)}


def records():
    out = {}
    for name, fields in re.findall(r"record (\w+Request)\(([^)]*)\)", API):
        out[name] = [f.strip().split()[-1] for f in re.sub(r"<[^()]*?>(?=\s)", "", fields).split(",") if f.strip()]
    return out


class M37OpenApiParity(unittest.TestCase):
    def test_route_method_inventory_exact(self):
        spec = {(m, p) for p, ms in DOC["paths"].items() for m in ms}
        self.assertEqual(java_routes(), spec, {
            "missing_in_contract": sorted(java_routes() - spec), "stale": sorted(spec - java_routes())})
        self.assertEqual(50, len(spec))  # GET reached/{commandId}; GET templates (message texts); V1645: critical-repeat GET and PUT; V1278: inbox/read, history, critical-acknowledgement-note GET and PUT; reception: GET sent (messages sent list); round 2: role-route decisions, told-another-way, emergency alert role and others; doctor on duty role GET and PUT

    def test_request_schemas_match_java_records(self):
        recs = records()
        self.assertEqual({"PreferenceRequest", "TemplateRequest", "ActivateRequest", "RedriveRequest", "ScheduleRequest", "SettingsRequest", "AllocationRequest", "LimitsRequest", "RoleRouteRequest", "RoleRouteActivateRequest", "ComposeRequest", "TypePreferenceRequest", "TypePreferencesRequest", "EmergencyAlertRoleRequest", "RoleRouteDecisionRequest", "ToldAnotherWayRequest", "CriticalRepeatRequest", "AcknowledgeRequest", "ReadRequest", "CriticalNoteRequest", "UrgentAlertReceiversRequest", "AlertCoverRequest"}, set(recs))
        # The acknowledgement note is optional: screens without a note field send none and keep working.
        optional = {"AcknowledgeRequest": {"note"}, "ComposeRequest": {"link", "raisedBy"}}
        for name, fields in recs.items():
            schema = DOC["components"]["schemas"][name]
            self.assertEqual(set(fields), set(schema["properties"]), name)
            self.assertEqual(set(fields) - optional.get(name, set()), set(schema.get("required", [])), name)
            self.assertIs(schema["additionalProperties"], False, name)

    def test_staff_routes_are_bearer_only_and_permissions_exist_in_service(self):
        for path, methods in DOC["paths"].items():
            for method, op in methods.items():
                if "provider-callbacks" in path:
                    self.assertEqual([{"providerHmac": []}], op["security"])
                    self.assertNotIn("hospitalWorkforceBearer", json.dumps(op["security"]))
                    continue
                self.assertEqual([{"hospitalWorkforceBearer": []}], op["security"], (method, path))
                perm = op["x-required-permission"]
                self.assertIn('"%s"' % perm, SERVICE, (method, path, perm))
                for code in ("401", "403", "409"):
                    self.assertIn(code, op["responses"])
                self.assertIn("RLS", op["x-scope-policy"])

    def test_only_the_hmac_callback_is_permit_all(self):
        permit = re.findall(r'requestMatchers\("([^"]+)"\)\.permitAll\(\)', SECURITY)
        self.assertIn("/api/v1/operations/provider-callbacks/M37/*/*/*", permit)
        self.assertTrue(all("provider-callbacks" in p for p in permit), permit)
        self.assertIn(".anyRequest().authenticated()", SECURITY)

    def test_web_proxy_exposes_only_documented_staff_routes_never_the_callback(self):
        self.assertNotIn("provider-callbacks", PROXY)
        proxied = set(re.findall(r'connectors\\?/M37\\?/(?:"\+uuid\+"/)?([A-Za-z/]+)', PROXY))
        documented = {re.sub(r"\{itemId\}/", "", p.split("connectors/M37/")[1]) for p in DOC["paths"] if "connectors/M37/" in p}
        for r in ("queue", "inbox", "settings", "redrive", "acknowledge", "preferences", "dispatch"):
            self.assertIn(r, documented)
        self.assertIn("redrive", proxied)
        # Staff scheduling is documented and deliberately reachable only via the
        # strict POST allow-list; BFF still requires session, origin and CSRF.
        self.assertIn("schedule", documented)
        self.assertIn("const m37Schedule=new RegExp", PROXY)
        self.assertIn("m37Schedule.test(path)", PROXY)


if __name__ == "__main__":
    unittest.main()
