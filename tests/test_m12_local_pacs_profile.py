"""The optional local PACS profile stays optional, pinned, closed and free of credentials. Text checks only; deploy/pacs/test-gateway.sh runs the gateway."""
import json
import re
import unittest
from pathlib import Path

import yaml

PACS = Path(__file__).resolve().parent.parent / "deploy/pacs"
COMPOSE = yaml.safe_load((PACS / "compose.yaml").read_text(encoding="utf-8"))
CADDY = (PACS / "Caddyfile").read_text(encoding="utf-8")


class LocalPacs(unittest.TestCase):
    def test_every_service_is_behind_the_profile_and_pinned_by_digest(self):
        self.assertEqual(set(COMPOSE["services"]), {"gateway", "orthanc", "ohif"})
        for name, service in COMPOSE["services"].items():
            self.assertEqual(service["profiles"], ["pacs"], name)
            self.assertRegex(service["image"], r"^[a-z/]+:[\w.-]+@sha256:[0-9a-f]{64}$")

    def test_only_the_gateway_and_the_dicom_port_are_published(self):
        ports = {n: [p.rsplit(":", 1)[1] for p in s.get("ports", [])] for n, s in COMPOSE["services"].items()}
        self.assertEqual(ports, {"gateway": ["8443", "9443"], "orthanc": ["4242"], "ohif": []})
        self.assertTrue(COMPOSE["networks"]["pacs"]["internal"])

    def test_orthanc_refuses_unknown_devices_and_anonymous_rest_calls(self):
        conf = json.loads((PACS / "orthanc.json").read_text(encoding="utf-8"))
        self.assertTrue(conf["AuthenticationEnabled"] and conf["DicomCheckCalledAet"] and conf["DicomCheckModalityHost"])
        self.assertFalse([k for k, v in conf.items() if k.startswith("DicomAlwaysAllow") and v])
        self.assertNotIn("RegisteredUsers", conf)

    def test_the_gateway_asks_clinical_core_and_logs_no_request(self):
        viewer = CADDY[CADDY.index("https://{$PACS_VIEWER_HOST}"):CADDY.index("https://{$PACS_API_HOST}")]
        self.assertIn("/api/v1/imaging/viewer-gate/redeem", viewer)
        self.assertLess(viewer.index("forward_auth"), viewer.index("http://orthanc:8042"))
        self.assertLess(viewer.index("forward_auth"), viewer.index("http://ohif:80"))
        self.assertIn("exclude http.log.error http.log.access", CADDY)

    def test_no_credential_is_committed(self):
        for f in PACS.iterdir():
            self.assertFalse(re.search(r"BEGIN [A-Z ]*PRIVATE KEY|Bearer [0-9a-f]{16}|Basic [A-Za-z0-9+/]{16}", f.read_text(encoding="utf-8")), f.name)


if __name__ == "__main__":
    unittest.main()
