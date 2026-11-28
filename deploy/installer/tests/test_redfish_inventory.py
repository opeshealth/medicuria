import importlib.util
from pathlib import Path
import unittest


SPEC = importlib.util.spec_from_file_location("redfish", Path(__file__).resolve().parents[1] / "redfish_inventory.py")
redfish = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(redfish)


class RedfishInventoryTest(unittest.TestCase):
    def test_only_explicit_https_origin_is_allowed(self):
        for value in ["http://ilo.example", "https://user:password@ilo.example", "https://ilo.example/path", "https://ilo.example?token=a"]:
            with self.subTest(value=value):
                with self.assertRaises(redfish.RedfishError):
                    redfish.origin(value)

    def test_remote_member_links_and_mutating_actions_are_rejected(self):
        client = redfish.RedfishInventory("https://ilo.example", "synthetic-token-only")
        for path in ["https://attacker.example/redfish/v1/Systems/1", "/redfish/v1/Systems/1/Actions/ComputerSystem.Reset", "/redfish/v1/Systems/../Managers", "/redfish/v1/Systems/1?token=x"]:
            with self.subTest(path=path):
                with self.assertRaisesRegex(redfish.RedfishError, "path_refused"):
                    client.get(path)

    def test_inventory_only_returns_allowlisted_fields_and_unknowns(self):
        client = redfish.RedfishInventory("https://ilo.example", "synthetic-token-only")
        responses = {
            "/redfish/v1/Systems": {"Members": [{"@odata.id": "/redfish/v1/Systems/1"}]},
            "/redfish/v1/Systems/1": {"Manufacturer": "HPE", "Model": "Synthetic ProLiant", "SerialNumber": "excluded", "Password": "excluded", "ProcessorSummary": {"Count": 2}, "MemorySummary": {"TotalSystemMemoryGiB": 64}, "Status": {"Health": "OK"}},
        }
        client.get = lambda path: responses[path]
        result = client.collect()
        self.assertNotIn("SerialNumber", str(result))
        self.assertNotIn("Password", str(result))
        self.assertIsNone(result["systems"][0]["powerState"])
        self.assertFalse(result["vendorCompatibilityQualified"])
        self.assertFalse(result["clinicalWorkloadCapacityVerified"])

    def test_redirects_are_refused_before_credentials_can_be_forwarded(self):
        with self.assertRaisesRegex(redfish.RedfishError, "redirect_refused"):
            redfish.RefuseRedirects().redirect_request(None, None, 302, "redirect", {}, "https://attacker.example")

    def test_unbounded_member_sets_are_refused(self):
        client = redfish.RedfishInventory("https://ilo.example", "synthetic-token-only")
        client.get = lambda path: {"Members": [{}] * 9}
        with self.assertRaisesRegex(redfish.RedfishError, "collection_invalid"):
            client.collect()


if __name__ == "__main__":
    unittest.main()
