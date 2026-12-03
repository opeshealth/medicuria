"""Exercise the optional M12 appointment reader and PACS settings in the real production chart."""
from __future__ import annotations

import argparse
import json
import unittest

import sedm_nursing_roster as chart

ACTOR, FACILITIES = chart.ACTOR, chart.FACILITIES
M02 = {"scheduling-core": {"enabled": True, "host": "scheduling.render.invalid", "oidcAudience": "render-scheduling"}}
PACS = {"enabled": True, "viewerUrl": "https://pacs.render.invalid:8443/IHEInvokeImageDisplay", "dicomwebUrl": "https://pacs.render.invalid:8443/dicom-web",
        "launchAudience": "render-pacs", "cidrs": ["192.0.2.0/28"], "port": 8443}
IMAGING = {"facilityIds": FACILITIES, "scheduling": {"enabled": True, "serviceActorId": ACTOR}, "pacs": PACS}


def env(docs, name):
    return {e["name"]: e.get("value") for e in chart.resource(docs, "Deployment", name)["spec"]["template"]["spec"]["containers"][0]["env"]}


class ImagingConnections(unittest.TestCase):
    def test_default_leaves_imaging_unconnected(self):
        docs = chart.documents({})
        for name in ("clinical-core", "web"):
            self.assertFalse([k for k in env(docs, name) if k.startswith(("MEDICURIA_M12_SCHEDULING_", "MEDICURIA_M12_PACS_", "MEDICURIA_M12_WORKLIST_"))])
        self.assertFalse([d for d in docs if "m12-" in d["metadata"]["name"]])

    def test_both_connections_are_private_rotating_and_per_facility(self):
        docs = chart.documents({"services": M02, "imaging": IMAGING})
        clinical = env(docs, "clinical-core")
        self.assertEqual(clinical["MEDICURIA_M12_SCHEDULING_ORIGIN"], "https://scheduling.render.invalid")
        self.assertEqual(clinical["MEDICURIA_M12_SCHEDULING_AUDIENCE"], env(docs, "scheduling-core")["MEDICURIA_SCHEDULING_OIDC_AUDIENCE"])
        self.assertEqual(clinical["MEDICURIA_M12_SCHEDULING_ISSUER"], env(docs, "scheduling-core")["MEDICURIA_SCHEDULING_OIDC_ISSUER"])
        self.assertEqual(clinical["MEDICURIA_M12_SCHEDULING_SERVICE_ACTOR_ID"], ACTOR)
        self.assertEqual(clinical["MEDICURIA_M12_PACS_VIEWER_URL"], PACS["viewerUrl"])
        self.assertEqual(clinical["MEDICURIA_M12_PACS_DICOMWEB_URL"], PACS["dicomwebUrl"])
        self.assertEqual(clinical["MEDICURIA_M12_PACS_LAUNCH_SECONDS"], "120")
        self.assertEqual(env(docs, "web")["MEDICURIA_M12_PACS_VIEWER_ORIGIN"], "https://pacs.render.invalid:8443")
        self.assertNotIn("MEDICURIA_M12_ENABLED", clinical)
        pod = chart.resource(docs, "Deployment", "clinical-core")["spec"]["template"]["spec"]
        for volume, setting, files in (("m12-scheduling", "MEDICURIA_M12_SCHEDULING_TOKEN_DIR", {"token": "jwt"}),
                                       ("m12-pacs", "MEDICURIA_M12_PACS_CREDENTIAL_DIR", {"token": "token", "launch-key": "pem"})):
            mount = next(m for m in pod["containers"][0]["volumeMounts"] if m["name"] == volume)
            self.assertEqual(mount, {"name": volume, "mountPath": clinical[setting], "readOnly": True})
            projected = next(v for v in pod["volumes"] if v["name"] == volume)["projected"]
            self.assertEqual(projected["defaultMode"], 0o440)
            for facility, source in zip(FACILITIES, projected["sources"], strict=True):
                self.assertTrue(source["secret"]["optional"])
                self.assertEqual(source["secret"]["items"], [{"key": k, "path": facility + "." + ext} for k, ext in files.items()])
                external = chart.resource(docs, "ExternalSecret", source["secret"]["name"])["spec"]
                self.assertEqual(external["target"]["deletionPolicy"], "Delete")
                self.assertEqual([d["remoteRef"]["key"] for d in external["data"]], [f"render/only/clinical-core/{volume}/{facility}/{k}" for k in files])
        for doc in docs:
            if doc["kind"] == "Deployment" and doc["metadata"]["name"] != "clinical-core":
                self.assertNotIn("m12-", json.dumps(doc["spec"]["template"]["spec"]))
        egress = chart.resource(docs, "NetworkPolicy", "clinical-core")["spec"]["egress"]
        self.assertIn({"to": [{"ipBlock": {"cidr": "192.0.2.0/28"}}], "ports": [{"protocol": "TCP", "port": 8443}]}, egress)
        self.assertFalse([d for d in docs if d["kind"] == "Secret"])

    def test_worklist_and_patient_number_issuer_are_optional_and_complete(self):
        self.assertFalse([k for k in env(chart.documents({"services": M02, "imaging": IMAGING}), "clinical-core") if "WORKLIST" in k or "PATIENT_ID_ISSUER" in k])
        pacs = {**PACS, "worklistUrl": "https://pacs.render.invalid:9443", "worklistZone": "Africa/Douala", "patientIdIssuer": "RENDER-PACS"}
        docs = chart.documents({"services": M02, "imaging": {**IMAGING, "pacs": pacs}})
        clinical = env(docs, "clinical-core")
        self.assertEqual((clinical["MEDICURIA_M12_WORKLIST_URL"], clinical["MEDICURIA_M12_WORKLIST_ZONE"], clinical["MEDICURIA_M12_PACS_PATIENT_ID_ISSUER"]), (pacs["worklistUrl"], "Africa/Douala", "RENDER-PACS"))
        self.assertEqual(clinical["MEDICURIA_M12_WORKLIST_CREDENTIAL_DIR"], clinical["MEDICURIA_M12_PACS_CREDENTIAL_DIR"])
        self.assertEqual(clinical["MEDICURIA_M12_PACS_SESSION_SECONDS"], "900")
        self.assertIn("worklist-token", json.dumps(chart.resource(docs, "Deployment", "clinical-core")["spec"]["template"]["spec"]["volumes"]))

    def test_each_connection_can_be_used_alone(self):
        only_m02 = chart.documents({"services": M02, "imaging": {**IMAGING, "pacs": {"enabled": False}}})
        self.assertNotIn("MEDICURIA_M12_PACS_VIEWER_URL", env(only_m02, "clinical-core"))
        self.assertNotIn("MEDICURIA_M12_PACS_VIEWER_ORIGIN", env(only_m02, "web"))
        only_pacs = chart.documents({"services": M02, "imaging": {**IMAGING, "scheduling": {"enabled": False}}})
        self.assertNotIn("MEDICURIA_M12_SCHEDULING_ORIGIN", env(only_pacs, "clinical-core"))

    def test_site_configuration_errors_refuse_the_render(self):
        cases = [{"services": M02, "imaging": {**IMAGING, **change}} for change in (
            {"facilityIds": []}, {"facilityIds": ["../escape"]}, {"token": "inline-value"}, {"scheduling": {"enabled": True, "serviceActorId": ""}})]
        cases.extend({"services": M02, "imaging": {**IMAGING, "pacs": {**PACS, **change}}} for change in (
            {"viewerUrl": "http://pacs.render.invalid"}, {"viewerUrl": "https://user@pacs.render.invalid"}, {"viewerUrl": "https://pacs.render.invalid/?a=b"},
            {"dicomwebUrl": ""}, {"launchAudience": ""}, {"launchSeconds": 3600}, {"cidrs": []}, {"port": 0}, {"password": "inline-value"}))
        cases.append({"services": {"scheduling-core": {"enabled": False}}, "imaging": IMAGING})
        cases.append({"services": M02, "imaging": IMAGING, "clinicalCore": {"enabled": False}})
        for values in cases:
            with self.subTest(values=values):
                self.assertNotEqual(chart.render(values).returncode, 0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--helm", default="helm")
    args, rest = parser.parse_known_args()
    chart.HELM = args.helm
    unittest.main(argv=[__file__, *rest])
