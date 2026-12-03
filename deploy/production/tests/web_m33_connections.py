"""Render the M33 database connections of the web pod from the real production chart. No cluster is used."""
import argparse
from pathlib import Path
import subprocess
import sys
import unittest

import yaml

CHART = Path(__file__).resolve().parents[1] / "chart/medicuria"
HELM = "helm"
CLIENT = "web.opsOidc.clientId=render-client"
DSNS = {"MEDICURIA_IDENTITY_ADMIN_DATABASE": "identity-admin-dsn", "MEDICURIA_IDENTITY_M33_SCREENS_DATABASE": "identity-m33-screens-dsn"}


def render(*settings):
    args = [part for s in settings for part in ("--set", s)]
    return subprocess.run([HELM, "template", "web", str(CHART), "-f", str(CHART / "ci/render-values.yaml"), *args],
                          capture_output=True, text=True, timeout=60)


def web(*settings):
    result = render(*settings)
    if result.returncode:
        raise AssertionError(result.stderr)
    docs = [d for d in yaml.safe_load_all(result.stdout) if d]
    named = {(d["kind"], d["metadata"]["name"]): d for d in docs}
    deployment = next(d for (kind, name), d in named.items() if kind == "Deployment" and name == "web")
    env = deployment["spec"]["template"]["spec"]["containers"][0]["env"]
    names = [e["name"] for e in env]
    assert len(names) == len(set(names)), "duplicate variable"
    secret = next((d for (kind, name), d in named.items() if kind == "ExternalSecret" and name.endswith("-web")), {"spec": {"data": []}})
    remotes = {i["secretKey"]: i["remoteRef"]["key"] for i in secret["spec"]["data"]}
    ports = [p["port"] for rule in named[("NetworkPolicy", "web")]["spec"]["egress"] for p in rule.get("ports", [])]
    return {e["name"]: e for e in env}, remotes, ports


class WebM33Connections(unittest.TestCase):
    def test_both_connections_come_from_the_secret_store_with_the_database_ca(self):
        env, remotes, ports = web(CLIENT)
        for prefix, key in DSNS.items():
            self.assertNotIn("value", env[prefix + "_URL"])
            self.assertEqual(key, env[prefix + "_URL"]["valueFrom"]["secretKeyRef"]["key"])
            self.assertEqual("render/only/web/" + key, remotes[key])
            self.assertEqual("render/only/shared/db-ca-pem", remotes[env[prefix + "_CA"]["valueFrom"]["secretKeyRef"]["key"]])
        self.assertIn(5432, ports)
        self.assertIn("MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS", env)

    def test_off_or_without_the_staff_client_no_database_access_is_rendered(self):
        for settings in ((), (CLIENT, "web.m33.enabled=false")):
            env, remotes, ports = web(*settings)
            self.assertFalse([n for n in env if n.startswith("MEDICURIA_IDENTITY_")], settings)
            self.assertNotIn("identity-admin-dsn", remotes)
            self.assertNotIn(5432, ports)

    def test_with_staff_sign_in_nothing_is_duplicated(self):
        fields = ("trustedCellOrigin", "authorizationEndpoint", "tokenEndpoint", "introspectionEndpoint", "clientId", "apiAudience", "redirectUri")
        env, remotes, ports = web(CLIENT, "web.identity.enabled=true", *(f"web.identity.{f}=https://render.invalid" for f in fields))
        self.assertIn("MEDICURIA_IDENTITY_SESSION_DSN", env)
        self.assertIn("MEDICURIA_IDENTITY_ADMIN_DATABASE_URL", env)
        self.assertEqual(1, ports.count(5432))

    def test_a_connection_string_in_the_values_is_refused(self):
        self.assertNotEqual(0, render(CLIENT, "web.m33.adminUrl=postgres://x").returncode)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--helm", required=True)
    HELM = parser.parse_args().helm
    unittest.main(argv=sys.argv[:1])
