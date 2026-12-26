"""Render the service connections and the placement of the production chart: evidence issuers, the M37 roster, the M11 and M20 programmes relays,
the M20 ledger connection, programmes-core settings and owner reads, PodDisruptionBudgets and the distributed profile. No cluster is used."""
import argparse
from pathlib import Path
import subprocess
import sys
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]
CHART = ROOT / "deploy/production/chart/medicuria"
HELM = "helm"
F1 = "11111111-1111-4111-8111-111111111111"
F2 = "22222222-2222-4222-8222-222222222222"
A1 = "33333333-3333-4333-8333-333333333333"
A2 = "44444444-4444-4444-8444-444444444444"
TOKEN = "oidc.tokenEndpoint=https://idp.render.invalid/realms/render/token"
PROGRAMMES = "services.programmes-core.enabled=true"
RELAY = [TOKEN, PROGRAMMES, "claimProgrammesRelay.enabled=true", "claimProgrammesRelay.clientId=m20-relay", f"claimProgrammesRelay.serviceActorId={A1}",
         f"claimProgrammesRelay.facilityIds={{{F1},{F2}}}", "claimProgrammesRelay.backoffSeconds=5", "claimProgrammesRelay.maxBackoffSeconds=300",
         "claimProgrammesRelay.leaseSeconds=60", "claimProgrammesRelay.intervalSeconds=15", "claimProgrammesRelay.timeoutSeconds=10"]
LAB = [TOKEN, PROGRAMMES, "laboratoryProgrammes.enabled=true", "laboratoryProgrammes.clientId=m11-relay", f"laboratoryProgrammes.serviceActorId={A2}"]


def render(*settings):
    args = [part for s in settings for part in ("--set", s)]
    return subprocess.run([HELM, "template", "rel", str(CHART), "-f", str(CHART / "ci/render-values.yaml"), *args],
                          capture_output=True, text=True, timeout=60)


def documents(*settings):
    result = render(*settings)
    if result.returncode:
        raise AssertionError(result.stderr)
    return [d for d in yaml.safe_load_all(result.stdout) if d]


def named(docs, kind, name):
    found = [d for d in docs if d["kind"] == kind and d["metadata"]["name"] == name]
    return found[0] if found else None


def pod(docs, name):
    return named(docs, "Deployment", name)["spec"]["template"]["spec"]


def env(docs, name):
    return {e["name"]: e.get("value", e.get("valueFrom")) for e in pod(docs, name)["containers"][0]["env"]}


def mounts(docs, name):
    return {m["name"]: m["mountPath"] for m in pod(docs, name)["containers"][0]["volumeMounts"]}


def remotes(docs, name):
    return {i["remoteRef"]["key"] for i in named(docs, "ExternalSecret", name)["spec"]["data"]}


class EvidenceIssuers(unittest.TestCase):
    def test_off_by_default(self):
        docs = documents()
        for service, prefix in (("referrals-core", "REFERRAL"), ("privacy-core", "PRIVACY"), ("operations-core", "OPS")):
            self.assertFalse([k for k in env(docs, service) if "EVIDENCE" in k], service)
        provision = env(docs, "rel-db-provision") if named(docs, "Deployment", "rel-db-provision") else None
        self.assertIsNone(provision)

    def test_each_issuer_gets_its_login_key_and_provisioned_role(self):
        docs = documents("evidenceIssuers.referrals.enabled=true", "evidenceIssuers.referrals.signingKeyId=m16-2026",
                         "evidenceIssuers.privacy.enabled=true", "evidenceIssuers.privacy.signingKeyId=m32-2026",
                         "evidenceIssuers.operations.enabled=true", "evidenceIssuers.operations.signingKeyId=m27-2026")
        for service, prefix, module, db, role in (("referrals-core", "REFERRAL", "M16", "referrals", "medicuria_referral_evidence_issuer"),
                                                  ("privacy-core", "PRIVACY", "M32", "privacy", "medicuria_privacy_evidence_issuer"),
                                                  ("operations-core", "OPS", "M27", "operations", "medicuria_operations_evidence_issuer")):
            e = env(docs, service)
            self.assertIn(f"/medicuria_{db}?sslmode=verify-full", e[f"MEDICURIA_{prefix}_EVIDENCE_ISSUER_JDBC_URL"])
            self.assertEqual(role, e[f"MEDICURIA_{prefix}_EVIDENCE_ISSUER_USERNAME"])
            self.assertEqual({"secretKeyRef": {"name": f"rel-{service}", "key": "evidence-issuer-db-password"}}, e[f"MEDICURIA_{prefix}_EVIDENCE_ISSUER_PASSWORD"])
            self.assertEqual("/run/medicuria/evidence-signing/key.pem", e[f"MEDICURIA_{module}_EVIDENCE_SIGNING_KEY_FILE"])
            self.assertTrue(e[f"MEDICURIA_{module}_EVIDENCE_SIGNING_KEY_ID"].startswith(module.lower()))
            self.assertEqual("/run/medicuria/evidence-signing", mounts(docs, service)["evidence-signing"])
            self.assertLessEqual({f"render/only/{service}/evidence-issuer-db-password", f"render/only/{service}/evidence-signing-key"}, remotes(docs, f"rel-{service}"))
            job = {e["name"]: e["value"] for e in named(docs, "Job", "rel-db-provision")["spec"]["template"]["spec"]["containers"][0]["env"]}
            self.assertIn(f"medicuria_{db}|medicuria_{db}_migrator|{role}", job["MEDICURIA_PROVISION_MANIFEST"].splitlines())
            self.assertIn(role, job["MEDICURIA_HELPER_ROLES"].split())
            self.assertIn(f"render/only/{service}/evidence-issuer-db-password", remotes(docs, "rel-db-admin"))

    def test_incomplete_issuer_refuses(self):
        for settings in (("evidenceIssuers.privacy.enabled=true",), ("evidenceIssuers.privacy.enabled=true", "evidenceIssuers.privacy.signingKeyId=bad key"),
                         ("evidenceIssuers.referrals.enabled=true", "evidenceIssuers.referrals.signingKeyId=k", "services.referrals-core.enabled=false")):
            self.assertNotEqual(0, render(*settings).returncode, settings)


class M37Roster(unittest.TestCase):
    def test_roster_reads_m02_with_one_token_per_facility(self):
        docs = documents("m37Roster.enabled=true", f"m37Roster.facilityIds={{{F1},{F2}}}")
        e = env(docs, "operations-core")
        self.assertEqual("https://scheduling-core.render.invalid", e["MEDICURIA_OPS_NOTIFY_ROSTERURL"])
        self.assertEqual("/run/medicuria/m37-roster", e["MEDICURIA_OPS_NOTIFY_ROSTERTOKENDIR"])
        self.assertEqual("/run/medicuria/m37-roster", mounts(docs, "operations-core")["m37-roster"])
        for f in (F1, F2):
            self.assertEqual({f"render/only/operations-core/m37-roster/{f}/token"}, remotes(docs, f"rel-m37-roster-{f}"))
        volume = next(v for v in pod(docs, "operations-core")["volumes"] if v["name"] == "m37-roster")
        self.assertEqual([f"{F1}.jwt", f"{F2}.jwt"], [s["secret"]["items"][0]["path"] for s in volume["projected"]["sources"]])

    def test_off_by_default_and_refuses_without_m02_or_facilities(self):
        self.assertNotIn("MEDICURIA_OPS_NOTIFY_ROSTERURL", env(documents(), "operations-core"))
        self.assertNotEqual(0, render("m37Roster.enabled=true").returncode)
        self.assertNotEqual(0, render("m37Roster.enabled=true", f"m37Roster.facilityIds={{{F1}}}", "services.scheduling-core.enabled=false").returncode)


class ProgrammesRelays(unittest.TestCase):
    def test_m20_claim_relay(self):
        docs = documents(*RELAY)
        e = env(docs, "insurance-core")
        self.assertEqual("https://programmes-core.render.invalid", e["MEDICURIA_INSURANCE_PROGRAMMES_BASE_URL"])
        self.assertEqual("render-programmes-core", e["MEDICURIA_INSURANCE_PROGRAMMES_AUDIENCE"])
        self.assertEqual("false", e["MEDICURIA_INSURANCE_PROGRAMMES_SYNTHETIC"])
        cell = "00000000-0000-4000-8000-000000000000"
        self.assertEqual(f"{cell}:{F1},{cell}:{F2}", e["MEDICURIA_INSURANCE_PROGRAMMES_SCOPES"])
        self.assertEqual(("5", "300", "60", "15", "10", "10", "25"), tuple(e[f"MEDICURIA_INSURANCE_PROGRAMMES_{k}"] for k in (
            "BACKOFF_SECONDS", "MAX_BACKOFF_SECONDS", "LEASE_SECONDS", "INTERVAL_SECONDS", "TIMEOUT_SECONDS", "MAX_ATTEMPTS", "BATCH")))
        self.assertEqual("/run/medicuria/m20-relay/m20-programmes-client-secret", e["MEDICURIA_INSURANCE_PROGRAMMES_CLIENT_SECRET_FILE"])
        self.assertIn("render/only/insurance-core/m20-programmes/client-secret", remotes(docs, "rel-insurance-core"))

    def test_m20_relay_refuses_when_incomplete(self):
        for drop in ("claimProgrammesRelay.timeoutSeconds=null", "claimProgrammesRelay.clientId=", "claimProgrammesRelay.maxBackoffSeconds=1",
                     "services.programmes-core.enabled=false", "oidc.tokenEndpoint=https://other.invalid/token", "claimProgrammesRelay.facilityIds=null"):
            self.assertNotEqual(0, render(*RELAY, drop).returncode, drop)

    def test_m11_lab_relay_uses_three_connections(self):
        docs = documents(*LAB)
        e = env(docs, "clinical-core")
        self.assertEqual("false", e["MEDICURIA_M11_PROGRAMMES_SYNTHETIC"])
        self.assertEqual("https://programmes-core.render.invalid", e["MEDICURIA_M11_PROGRAMMES_ORIGIN"])
        self.assertEqual("https://programmes-core.render.invalid", e["MEDICURIA_M11_PROGRAMMES_CODES_ORIGIN"])
        self.assertEqual("https://clinical.render.invalid", e["MEDICURIA_M11_PROGRAMMES_READ_ORIGIN"])
        self.assertEqual("render-clinical", e["MEDICURIA_M11_PROGRAMMES_READ_AUDIENCE"])
        for p in ("", "READ_", "CODES_"):
            self.assertEqual(A2, e[f"MEDICURIA_M11_PROGRAMMES_{p}SERVICE_ACTOR_ID"])
            self.assertEqual("/run/medicuria/m11-programmes/client-secret", e[f"MEDICURIA_M11_PROGRAMMES_{p}CLIENT_SECRET_FILE"])
        self.assertIn("render/only/clinical-core/m11-programmes/client-secret", remotes(docs, "rel-clinical-core"))

    def test_m11_relay_refuses_without_outbox_programmes_or_own_actor(self):
        for extra in ("bedProjection.enabled=false", "services.programmes-core.enabled=false", "laboratoryProgrammes.clientId="):
            self.assertNotEqual(0, render(*LAB, extra).returncode, extra)
        self.assertNotEqual(0, render(*LAB, *RELAY, f"claimProgrammesRelay.serviceActorId={A2}").returncode)
        self.assertEqual(0, render(*LAB, *RELAY).returncode)

    def test_m20_ledger(self):
        docs = documents(TOKEN, "insuranceBillingLedger.enabled=true", "insuranceBillingLedger.clientId=m20-ledger")
        e = env(docs, "insurance-core")
        self.assertEqual("https://operations-core.render.invalid", e["MEDICURIA_INSURANCE_BILLING_LEDGER_BASE_URL"])
        self.assertEqual("render-operations-core", e["MEDICURIA_INSURANCE_BILLING_LEDGER_AUDIENCE"])
        passthrough = env(documents("insuranceBillingLedger.enabled=true"), "insurance-core")
        self.assertIn("MEDICURIA_INSURANCE_BILLING_LEDGER_BASE_URL", passthrough)
        self.assertNotIn("MEDICURIA_INSURANCE_BILLING_LEDGER_CLIENT_ID", passthrough)
        self.assertNotIn("MEDICURIA_INSURANCE_BILLING_LEDGER_BASE_URL", env(documents(), "insurance-core"))


class ProgrammesCore(unittest.TestCase):
    def test_database_role_secrets_and_closed_real_data(self):
        docs = documents(PROGRAMMES)
        e = env(docs, "programmes-core")
        self.assertIn("/medicuria_programmes?", e["MEDICURIA_PROGRAMMES_JDBC_URL"])
        self.assertEqual("medicuria_programmes_runtime", e["MEDICURIA_PROGRAMMES_DB_USERNAME"])
        self.assertEqual("", e["MEDICURIA_PROGRAMMES_REAL_DATA_AUTHORIZATION"])
        self.assertEqual("true", e["MEDICURIA_PROGRAMMES_WORKER_ENABLED"])
        self.assertIsNotNone(named(docs, "Job", "rel-migrate-programmes-core"))
        job = {e["name"]: e["value"] for e in named(docs, "Job", "rel-db-provision")["spec"]["template"]["spec"]["containers"][0]["env"]}
        self.assertIn("medicuria_programmes|medicuria_programmes_migrator|medicuria_programmes_runtime", job["MEDICURIA_PROVISION_MANIFEST"].splitlines())
        egress = named(docs, "NetworkPolicy", "programmes-core")["spec"]["egress"]
        self.assertIn({"to": [{"ipBlock": {"cidr": "192.0.2.0/24"}}], "ports": [{"protocol": "TCP", "port": 443}]}, egress)

    def test_off_by_default(self):
        self.assertIsNone(named(documents("services.programmes-core.enabled=false"), "Deployment", "programmes-core"))
        self.assertNotEqual(0, render(PROGRAMMES, "services.programmes-core.realDataAuthorization=x").returncode)

    def test_owner_reads(self):
        docs = documents(PROGRAMMES, "services.programmes-core.ownerReads.enabled=true", f"services.programmes-core.ownerReads.facilityIds={{{F1}}}")
        e = env(docs, "programmes-core")
        self.assertEqual("/run/medicuria/programmes-owners", e["MEDICURIA_PROGRAMMES_OWNER_TOKEN_DIR"])
        self.assertEqual("https://clinical.render.invalid", e["MEDICURIA_PROGRAMMES_OWNER_M11_ORIGIN"])
        self.assertEqual("https://referrals-core.render.invalid", e["MEDICURIA_PROGRAMMES_OWNER_M16_ORIGIN"])
        self.assertNotIn("MEDICURIA_PROGRAMMES_OWNER_M13_ORIGIN", e)
        # Remittance matching asks the insurance module whether a claim exists.
        self.assertEqual("https://insurance-core.render.invalid", e["MEDICURIA_PROGRAMMES_OWNER_M20_ORIGIN"])
        self.assertIn(f"render/only/programmes-core/owner-reads/{F1}/m20", remotes(docs, f"rel-programmes-owners-{F1}"))
        self.assertIn(f"render/only/programmes-core/owner-reads/{F1}/m11", remotes(docs, f"rel-programmes-owners-{F1}"))
        volume = next(v for v in pod(docs, "programmes-core")["volumes"] if v["name"] == "programmes-owners")
        self.assertIn(f"{F1}.M11.jwt", [i["path"] for i in volume["projected"]["sources"][0]["secret"]["items"]])
        self.assertNotEqual(0, render(PROGRAMMES, "services.programmes-core.ownerReads.enabled=true").returncode)


class NativeSigning(unittest.TestCase):
    def test_signing_uses_the_names_operations_core_reads(self):
        e = env(documents("nativeSigning.enabled=true", "nativeSigning.kekId=k1", "nativeSigning.kekIds={k1}",
                               "nativeSigning.attestationKeys[0].keyId=a1", "nativeSigning.attestationKeys[0].pem=-----BEGIN PUBLIC KEY-----x"), "operations-core")
        self.assertEqual("/run/medicuria/signing-keks", e["MEDICURIA_OPS_SIGNING_KEK_DIRECTORY"])
        self.assertEqual("k1", e["MEDICURIA_OPS_SIGNING_KEK_ID"])
        self.assertEqual("/run/medicuria/signing-attestors", e["MEDICURIA_OPS_SIGNING_ATTESTATION_DIRECTORY"])
        yml = (ROOT / "services/operations-core/src/main/resources/application.yml").read_text(encoding="utf-8")
        for name in ("MEDICURIA_OPS_SIGNING_KEK_DIRECTORY", "MEDICURIA_OPS_SIGNING_KEK_ID", "MEDICURIA_OPS_SIGNING_ATTESTATION_DIRECTORY"):
            self.assertIn("${" + name + ":", yml)


class Placement(unittest.TestCase):
    def deployments(self, docs):
        return [d for d in docs if d["kind"] == "Deployment" and int(d["spec"]["replicas"]) >= 2]

    def test_standalone_prefers_spread_and_every_replicated_service_has_a_budget(self):
        docs = documents()
        budgets = {d["metadata"]["name"]: d for d in docs if d["kind"] == "PodDisruptionBudget"}
        for d in self.deployments(docs):
            name = d["metadata"]["name"]
            self.assertIn(name, budgets)
            self.assertEqual(1, budgets[name]["spec"]["maxUnavailable"])
            self.assertEqual(d["spec"]["selector"]["matchLabels"], budgets[name]["spec"]["selector"]["matchLabels"])
            spec = d["spec"]["template"]["spec"]
            self.assertIn("preferredDuringSchedulingIgnoredDuringExecution", spec["affinity"]["podAntiAffinity"], name)
            self.assertEqual("topology.kubernetes.io/zone", spec["topologySpreadConstraints"][0]["topologyKey"])
        self.assertGreaterEqual(len(budgets), 10)

    def test_distributed_requires_node_anti_affinity_and_two_replicas(self):
        docs = documents("deploymentProfile=distributed")
        for d in self.deployments(docs):
            term = d["spec"]["template"]["spec"]["affinity"]["podAntiAffinity"]["requiredDuringSchedulingIgnoredDuringExecution"][0]
            self.assertEqual("kubernetes.io/hostname", term["topologyKey"])
            self.assertEqual(d["spec"]["selector"]["matchLabels"], term["labelSelector"]["matchLabels"])
        self.assertNotEqual(0, render("deploymentProfile=distributed", "services.audit-core.replicas=1").returncode)
        self.assertNotEqual(0, render("deploymentProfile=distributed", "web.replicas=1").returncode)
        self.assertEqual(0, render("services.audit-core.replicas=1").returncode)

    def test_budgets_can_be_turned_off(self):
        self.assertFalse([d for d in documents("placement.podDisruptionBudget.enabled=false") if d["kind"] == "PodDisruptionBudget"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--helm", required=True)
    HELM = parser.parse_args().helm
    unittest.main(argv=sys.argv[:1])
