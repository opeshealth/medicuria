"""Exercise optional M10 roster custody and its HR HTTPS route in the real production chart."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]
CHART = ROOT / "deploy/production/chart/medicuria"
HELM = "helm"
ACTOR = "10000000-0000-4000-8000-000000000001"
FACILITIES = ["20000000-0000-4000-8000-000000000001", "20000000-0000-4000-8000-000000000002"]
ROSTER = {"enabled": True, "facilityIds": FACILITIES, "serviceActorId": ACTOR}
HR = {"enabled": True, "host": "hr.render.invalid", "oidcAudience": "render-hr", "governed": {"minRestHours": 11},
      "image": {"repository": "fixture.invalid/hr", "digest": "sha256:" + "0" * 64}}


def render(values):
    with tempfile.TemporaryDirectory() as td:
        override = Path(td) / "values.json"
        override.write_text(json.dumps(values), encoding="utf-8")
        return subprocess.run([HELM, "template", "commission", str(CHART), "-f", str(CHART / "ci/render-values.yaml"),
                               "-f", str(override)], capture_output=True, text=True, timeout=60)


def documents(values):
    result = render(values)
    if result.returncode:
        raise AssertionError(result.stderr)
    return [doc for doc in yaml.safe_load_all(result.stdout) if doc]


def resource(docs, kind, name):
    return next(doc for doc in docs if doc["kind"] == kind and doc["metadata"]["name"] == name)


class NursingRosterChart(unittest.TestCase):
    def test_default_does_not_provision_tokens_or_enable_nursing(self):
        docs = documents({})
        container = resource(docs, "Deployment", "clinical-core")["spec"]["template"]["spec"]["containers"][0]
        self.assertFalse(any(entry["name"].startswith("MEDICURIA_M10_") for entry in container["env"]))
        self.assertFalse(any("m10-roster" in doc["metadata"]["name"] for doc in docs))

    def test_live_facility_files_are_private_rotating_and_isolated(self):
        docs = documents({"nursingRoster": ROSTER, "services": {"hr-payroll-core": HR}})
        pod = resource(docs, "Deployment", "clinical-core")["spec"]["template"]["spec"]
        container = pod["containers"][0]
        env = {e["name"]: e.get("value") for e in container["env"]}
        hr = resource(docs, "Deployment", "hr-payroll-core")["spec"]["template"]["spec"]["containers"][0]
        hr_env = {e["name"]: e.get("value") for e in hr["env"]}
        self.assertEqual(env["MEDICURIA_M10_ROSTER_ORIGIN"], "https://hr.render.invalid")
        self.assertEqual(env["MEDICURIA_M10_ROSTER_AUDIENCE"], hr_env["MEDICURIA_HR_OIDC_AUDIENCE"])
        self.assertEqual(env["MEDICURIA_M10_ROSTER_ISSUER"], hr_env["MEDICURIA_HR_OIDC_ISSUER"])
        self.assertEqual(env["MEDICURIA_M10_ROSTER_SERVICE_ACTOR_ID"], ACTOR)
        self.assertNotIn("MEDICURIA_M10_ENABLED", env)
        mount = next(v for v in container["volumeMounts"] if v["name"] == "nursing-roster")
        self.assertEqual(mount, {"name": "nursing-roster", "mountPath": env["MEDICURIA_M10_ROSTER_TOKEN_DIR"], "readOnly": True})
        p = next(v for v in pod["volumes"] if v["name"] == "nursing-roster")["projected"]
        self.assertEqual(p["defaultMode"], 0o440)
        self.assertEqual(len(p["sources"]), len(FACILITIES))
        for facility, item in zip(FACILITIES, p["sources"], strict=True):
            secret = item["secret"]
            self.assertTrue(secret["optional"])
            self.assertEqual(secret["items"], [{"key": "token", "path": facility + ".jwt"}])
            external = resource(docs, "ExternalSecret", secret["name"])["spec"]
            self.assertEqual(external["secretStoreRef"]["name"], "render-only")
            self.assertEqual(external["refreshInterval"], "30s")
            self.assertEqual(external["target"]["name"], secret["name"])
            self.assertEqual(external["target"]["deletionPolicy"], "Delete")
            self.assertEqual(external["data"], [{"secretKey": "token", "remoteRef": {"key": "render/only/clinical-core/m10-roster/" + facility + "/token"}}])
        for resource_doc in docs:
            if resource_doc["kind"] != "Deployment" or resource_doc["metadata"]["name"] == "clinical-core":
                continue
            self.assertNotIn("nursing-roster", json.dumps(resource_doc["spec"]["template"]["spec"]))
        self.assertFalse(any(doc["kind"] == "Secret" for doc in docs))

    def test_hr_service_probe_and_edge_route_match_the_published_image(self):
        docs = documents({"nursingRoster": ROSTER, "services": {"hr-payroll-core": HR}})
        svc_port = resource(docs, "Service", "hr-payroll-core")["spec"]["ports"][0]
        hr = resource(docs, "Deployment", "hr-payroll-core")["spec"]["template"]["spec"]["containers"][0]
        image = (ROOT / "services/hr-payroll-core/Dockerfile").read_text(encoding="utf-8")
        self.assertIn("EXPOSE 8103", image)
        self.assertEqual(svc_port["port"], 8103)
        self.assertEqual(hr["ports"][0]["containerPort"], 8103)
        self.assertIn("/8103", hr["readinessProbe"]["exec"]["command"][-1])
        ingress = next(doc["spec"] for doc in docs if doc["kind"] == "Ingress")
        rule = next(rule for rule in ingress["rules"] if rule["host"] == HR["host"])
        self.assertEqual(rule["http"]["paths"][0]["backend"]["service"], {"name": "hr-payroll-core", "port": {"name": "http"}})
        self.assertTrue(any(HR["host"] in entry["hosts"] for entry in ingress["tls"]))
        policy = resource(docs, "NetworkPolicy", "hr-payroll-core")["spec"]["ingress"]
        self.assertEqual(policy[0]["ports"], [{"protocol": "TCP", "port": 8103}])

    def test_site_configuration_errors_refuse_the_render(self):
        cases = [{"services": {"hr-payroll-core": HR}, "nursingRoster": {**ROSTER, **change}} for change in (
            {"facilityIds": []}, {"facilityIds": ["../escape"]}, {"facilityIds": FACILITIES * 2}, {"serviceActorId": ""},
            {"refreshSeconds": 0}, {"refreshSeconds": 3600}, {"token": "inline-value"}, {"origin": "https://elsewhere.invalid"},
        )]
        cases.extend({"nursingRoster": ROSTER, "services": {"hr-payroll-core": {**HR, **change}}} for change in (
            {"enabled": False}, {"host": "https://elsewhere.invalid"}, {"host": "web.render.invalid"}, {"oidcAudience": ""},
        ))
        cases.append({"nursingRoster": ROSTER, "services": {"hr-payroll-core": HR}, "oidc": {"issuer": "http://issuer.render.invalid"}})
        cases.append({"nursingRoster": ROSTER, "services": {"hr-payroll-core": HR}, "clinicalCore": {"enabled": False}})
        for values in cases:
            with self.subTest(values=values):
                self.assertNotEqual(render(values).returncode, 0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--helm", default="helm")
    args, rest = parser.parse_known_args()
    HELM = args.helm
    unittest.main(argv=[__file__, *rest])
