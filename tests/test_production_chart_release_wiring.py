"""The production chart names the product version, probes the web health route and can carry the M37 notification provider.

The first group reads the chart as text and needs nothing installed. The second group renders the chart and runs only
when a helm binary (MEDICURIA_HELM or PATH) and PyYAML are present; it proves rendered manifests only, nothing deployed.
"""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
CHART = ROOT / "deploy/production/chart/medicuria"
HELM = os.environ.get("MEDICURIA_HELM") or shutil.which("helm")
try:
    import yaml
except ImportError:  # the text checks still run
    yaml = None

PROVIDER = ("m37Provider.enabled=true", "m37Provider.name=render-sms", "m37Provider.url=https://sms.render.invalid/v1/send",
            "m37Provider.allowedHosts={sms.render.invalid}", "m37Provider.cidrs={203.0.113.0/24}")


def read(relative):
    return (CHART / relative).read_text(encoding="utf-8")


class ChartText(unittest.TestCase):
    def test_app_version_is_the_product_version(self):
        product = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
        declared = re.search(r'^appVersion:\s*"?([^"\s]+)"?\s*$', read("Chart.yaml"), re.M).group(1)
        self.assertEqual(product, declared)

    def test_web_probes_ask_the_health_route_that_exists(self):
        self.assertTrue((ROOT / "apps/web/app/api/health/route.ts").is_file())
        web = read("templates/web.yaml")
        for probe in ("startupProbe", "readinessProbe"):
            block = web.split(probe + ":", 1)[1].split("Probe:", 1)[0]
            self.assertIn("httpGet: {path: /api/health, port: http}", block, probe)

    def test_notification_provider_is_off_and_empty_by_default(self):
        values = read("values.yaml")
        block = re.search(r"^m37Provider:\n((?:  .*\n|\n)+)", values, re.M).group(1)
        self.assertRegex(block, r"(?m)^  enabled: false$")
        self.assertRegex(block, r'(?m)^  url: ""$')
        self.assertRegex(block, r"(?m)^  allowedHosts: \[\]$")
        self.assertRegex(block, r"(?m)^  callbacks: \{enabled: false\}$")
        self.assertIn('"m37Provider"', read("values.schema.json"))

    def test_every_setting_the_service_reads_is_wired(self):
        config = (ROOT / "services/operations-core/src/main/java/org/medicuria/operations/NotificationConfig.java").read_text(encoding="utf-8")
        templates = read("templates/_connections.tpl")
        for key in ("provider-name", "provider-url", "allowed-hosts", "bearer", "callback-keys"):
            self.assertIn("medicuria.ops.notify." + key, config)
            self.assertIn("MEDICURIA_OPS_NOTIFY_" + key.replace("-", "").upper(), templates)

    def test_native_signing_default_is_documented(self):
        values = read("values.yaml")
        comment = values.split("\nnativeSigning:", 1)[0].rsplit("\n\n", 1)[1]
        self.assertIn("Disabled by default", comment)
        for name in ("kekId", "kekIds", "attestationKeys", "signing-kek"):
            self.assertIn(name, comment)
        self.assertRegex(values.split("\nnativeSigning:", 1)[1], r"\A\n  enabled: false\n")


@unittest.skipUnless(HELM and yaml, "needs a helm binary and PyYAML")
class ChartRendered(unittest.TestCase):
    def render(self, *settings):
        args = [part for s in settings for part in ("--set", s)]
        return subprocess.run([HELM, "template", "rel", str(CHART), "-f", str(CHART / "ci/render-values.yaml"), *args],
                              capture_output=True, text=True, timeout=120)

    def operations(self, *settings):
        result = self.render(*settings)
        self.assertEqual(0, result.returncode, result.stderr)
        docs = {(d["kind"], d["metadata"]["name"]): d for d in yaml.safe_load_all(result.stdout) if d}
        container = docs[("Deployment", "operations-core")]["spec"]["template"]["spec"]["containers"][0]
        env = {e["name"]: e for e in container["env"]}
        self.assertEqual(len(env), len(container["env"]), "duplicate variable")
        secret = next(d for (kind, name), d in docs.items() if kind == "ExternalSecret" and name.endswith("-operations-core"))
        remotes = {i["secretKey"]: i["remoteRef"]["key"] for i in secret["spec"]["data"]}
        cidrs = [peer["ipBlock"]["cidr"] for rule in docs[("NetworkPolicy", "operations-core")]["spec"]["egress"]
                 for peer in rule.get("to", []) if "ipBlock" in peer]
        return env, remotes, cidrs, docs

    def test_default_render_carries_no_provider(self):
        env, remotes, cidrs, docs = self.operations()
        self.assertFalse([n for n in env if n.startswith("MEDICURIA_OPS_NOTIFY_") and "ROSTER" not in n])
        self.assertFalse([k for k in remotes if k.startswith("m37-provider")])
        self.assertFalse([n for n in env if n.startswith("MEDICURIA_OPS_SIGNING_")])
        probe = docs[("Deployment", "web")]["spec"]["template"]["spec"]["containers"][0]["readinessProbe"]
        self.assertEqual("/api/health", probe["httpGet"]["path"])

    def test_enabled_provider_takes_its_credentials_from_the_secret_store(self):
        env, remotes, cidrs, _ = self.operations(*PROVIDER)
        self.assertEqual("render-sms", env["MEDICURIA_OPS_NOTIFY_PROVIDERNAME"]["value"])
        self.assertEqual("https://sms.render.invalid/v1/send", env["MEDICURIA_OPS_NOTIFY_PROVIDERURL"]["value"])
        self.assertEqual("sms.render.invalid", env["MEDICURIA_OPS_NOTIFY_ALLOWEDHOSTS"]["value"])
        self.assertNotIn("value", env["MEDICURIA_OPS_NOTIFY_BEARER"])
        self.assertEqual("m37-provider-bearer", env["MEDICURIA_OPS_NOTIFY_BEARER"]["valueFrom"]["secretKeyRef"]["key"])
        self.assertTrue(remotes["m37-provider-bearer"].endswith("operations-core/m37-provider/bearer"))
        self.assertIn("203.0.113.0/24", cidrs)
        self.assertNotIn("MEDICURIA_OPS_NOTIFY_CALLBACKKEYS", env)

    def test_callback_keys_are_a_separate_switch_and_never_inline(self):
        env, remotes, _, _ = self.operations(*PROVIDER, "m37Provider.callbacks.enabled=true")
        self.assertNotIn("value", env["MEDICURIA_OPS_NOTIFY_CALLBACKKEYS"])
        self.assertTrue(remotes["m37-provider-callback-keys"].endswith("operations-core/m37-provider/callback-keys"))

    def test_incomplete_or_unsafe_provider_refuses_to_render(self):
        cases = {
            "plain http": [s.replace("https://", "http://") for s in PROVIDER],
            "host not allowed": [s.replace("{sms.render.invalid}", "{other.render.invalid}") for s in PROVIDER],
            "no allowed hosts": [s for s in PROVIDER if "allowedHosts" not in s],
            "no egress": [s for s in PROVIDER if "cidrs" not in s],
            "no name": [s for s in PROVIDER if "name=" not in s],
            "callbacks alone": ["m37Provider.callbacks.enabled=true"],
        }
        for label, settings in cases.items():
            self.assertNotEqual(0, self.render(*settings).returncode, label)


if __name__ == "__main__":
    unittest.main(verbosity=2)
