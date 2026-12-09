"""Exercise the optional M04 bed projection login, the M06/M08/M09 peer connections and the M11 alert relay in the real production chart."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]
CHART = ROOT / "deploy/production/chart/medicuria"
HELM = "helm"
ACTOR = "10000000-0000-4000-8000-000000000001"
FACILITIES = ["20000000-0000-4000-8000-000000000001", "20000000-0000-4000-8000-000000000002"]
CONTENT = {"enabled": True, "serviceActorId": "10000000-0000-4000-8000-000000000011", "facilityIds": FACILITIES, "packageKey": "RENDER-ONLY"}
DEVICES = {"enabled": True, "serviceActorId": "10000000-0000-4000-8000-000000000012", "facilityIds": FACILITIES[:1], "productObservationCode": "RENDER-ONLY", "maxScanAgeSeconds": 120}
BOTH = {"medicationContent": CONTENT, "bedsideDevices": DEVICES}
ALERTS = {"enabled": True, "serviceActorId": "10000000-0000-4000-8000-000000000013", "facilityIds": FACILITIES[:1]}
RELAY = {"bedProjection": {"enabled": True}, "laboratoryAlerts": ALERTS}
PEER = {"enabled": True, "serviceActorId": ACTOR, "facilityIds": FACILITIES}
M06 = {"observationContent": {**PEER, "packageKey": "RENDER-ONLY"}, "observationDevices": {**PEER, "serviceActorId": "10000000-0000-4000-8000-000000000014"},
       "observationAlerts": {**PEER, "serviceActorId": "10000000-0000-4000-8000-000000000015"}, "paymentClearance": {**PEER, "serviceActorId": "10000000-0000-4000-8000-000000000016"}}
HR_SERVICE = {"enabled": True, "host": "hr.render.invalid", "oidcAudience": "render-hr", "governed": {"minRestHours": 11},
              "image": {"repository": "fixture.invalid/hr", "digest": "sha256:" + "0" * 64}}
M02_SERVICE = {"enabled": True, "host": "scheduling.render.invalid", "oidcAudience": "render-scheduling"}
OUTBOX = {"MEDICURIA_OUTBOX_DB_URL", "MEDICURIA_OUTBOX_DB_USER", "MEDICURIA_OUTBOX_DB_PASSWORD"}
OPTIONAL = ("MEDICURIA_M08_CONTENT_", "MEDICURIA_M09_DEVICES_", "MEDICURIA_M06_", "MEDICURIA_M11_ALERTS_", "MEDICURIA_M03_CLEARANCE_")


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


def clinical(docs):
    pod = resource(docs, "Deployment", "clinical-core")["spec"]["template"]["spec"]
    return pod, pod["containers"][0], {entry["name"]: entry for entry in pod["containers"][0]["env"]}


class OptionalClinicalConnections(unittest.TestCase):
    def test_roster_and_appointment_readers_with_their_own_ids_render(self):
        hr = {"hr-payroll-core": HR_SERVICE, "scheduling-core": M02_SERVICE}
        docs = documents({**M06, "services": hr, "nursingRoster": {"enabled": True, "facilityIds": FACILITIES, "serviceActorId": "10000000-0000-4000-8000-000000000021"},
                          "imaging": {"facilityIds": FACILITIES, "scheduling": {"enabled": True, "serviceActorId": "10000000-0000-4000-8000-000000000022"}}})
        _, _, env = clinical(docs)
        self.assertEqual(env["MEDICURIA_M10_ROSTER_SERVICE_ACTOR_ID"]["value"], "10000000-0000-4000-8000-000000000021")
        self.assertEqual(env["MEDICURIA_M12_SCHEDULING_SERVICE_ACTOR_ID"]["value"], "10000000-0000-4000-8000-000000000022")

    def test_nothing_is_rendered_by_default(self):
        docs = documents({})
        _, _, env = clinical(docs)
        self.assertEqual([name for name in env if name.startswith(OPTIONAL)], [])
        text = json.dumps(docs)
        for trace in ("m08-content", "m09-devices", "m06-", "m11-alerts", "m03-clearance"):
            self.assertNotIn(trace, text)
        off = {"medicationContent": {**CONTENT, "enabled": False},
               "bedsideDevices": {**DEVICES, "enabled": False}, "laboratoryAlerts": {**ALERTS, "enabled": False},
               **{key: {**value, "enabled": False} for key, value in M06.items()}}
        self.assertEqual(documents(off), docs, "a filled in but disabled connection changes nothing")

    def test_bed_projection_login_is_provisioned_by_default_and_its_password_stays_in_the_store(self):
        docs = documents({})
        _, _, env = clinical(docs)
        self.assertEqual({name for name in env if name.startswith("MEDICURIA_OUTBOX_DB_")}, OUTBOX)
        push = resource(docs, "PushSecret", "commission-outbox-db-password")
        self.assertEqual((push["spec"]["updatePolicy"], push["spec"]["deletionPolicy"]), ("IfNotExists", "None"), "an existing password is never replaced")
        self.assertEqual(push["spec"]["data"], [{"match": {"secretKey": "password", "remoteRef": {"remoteKey": "render/only/clinical-core/outbox-db-password"}}}])
        self.assertEqual(push["spec"]["selector"]["generatorRef"]["name"], resource(docs, "Password", "commission-outbox-db-password")["metadata"]["name"])
        weight = lambda kind, name: int(resource(docs, kind, name)["metadata"]["annotations"]["helm.sh/hook-weight"])
        self.assertLess(weight("PushSecret", "commission-outbox-db-password"), weight("ExternalSecret", "commission-db-admin"))
        stored = documents({"bedProjection": {"generatePassword": False}})
        self.assertFalse([d for d in stored if d["kind"] in ("PushSecret", "Password")])
        self.assertEqual({name for name in clinical(stored)[2] if name.startswith("MEDICURIA_OUTBOX_DB_")}, OUTBOX)
        off = documents({"bedProjection": {"enabled": False}})
        self.assertNotIn("outbox", json.dumps(off).replace("medicuria_outbox_dispatcher ", "").lower())
        self.assertEqual(env["MEDICURIA_OUTBOX_DB_URL"]["value"], env["MEDICURIA_CLINICAL_DB_URL"]["value"])
        self.assertIn("sslmode=verify-full", env["MEDICURIA_OUTBOX_DB_URL"]["value"])
        self.assertEqual(env["MEDICURIA_OUTBOX_DB_USER"]["value"], "medicuria_outbox_dispatcher")
        self.assertEqual(env["MEDICURIA_OUTBOX_DB_PASSWORD"],
                         {"name": "MEDICURIA_OUTBOX_DB_PASSWORD",
                          "valueFrom": {"secretKeyRef": {"name": "commission-clinical-core", "key": "outbox-db-password"}}})
        remote = {"key": "render/only/clinical-core/outbox-db-password"}
        self.assertIn({"secretKey": "outbox-db-password", "remoteRef": remote},
                      resource(docs, "ExternalSecret", "commission-clinical-core")["spec"]["data"])
        self.assertIn({"secretKey": "medicuria_outbox_dispatcher", "remoteRef": remote},
                      resource(docs, "ExternalSecret", "commission-db-admin")["spec"]["data"])
        job = resource(docs, "Job", "commission-db-provision")["spec"]["template"]["spec"]["containers"][0]
        manifest = next(entry["value"] for entry in job["env"] if entry["name"] == "MEDICURIA_PROVISION_MANIFEST")
        self.assertEqual(manifest.splitlines().count("medicuria_clinical|medicuria_clinical_migrator|medicuria_outbox_dispatcher"), 1)
        self.assertEqual(manifest.splitlines().count("medicuria_clinical|medicuria_clinical_migrator|medicuria_clinical_runtime"), 1)

    def test_peer_settings_follow_the_peer_and_tokens_are_private_files(self):
        docs = documents({**BOTH, **M06, **RELAY})
        pod, container, env = clinical(docs)
        peers = {"MEDICURIA_M08_CONTENT_": ("clinical-content-core", "CONTENT", "m08-content", FACILITIES, {"PACKAGE_KEY": "RENDER-ONLY"}),
                 "MEDICURIA_M09_DEVICES_": ("operations-core", "OPS", "m09-devices", FACILITIES[:1],
                                           {"PRODUCT_OBSERVATION_CODE": "RENDER-ONLY", "MAX_SCAN_AGE_SECONDS": "120"}),
                 "MEDICURIA_M06_CONTENT_": ("clinical-content-core", "CONTENT", "m06-content", FACILITIES, {"PACKAGE_KEY": "RENDER-ONLY"}),
                 "MEDICURIA_M06_DEVICES_": ("operations-core", "OPS", "m06-devices", FACILITIES, {}),
                 "MEDICURIA_M06_ALERTS_": ("operations-core", "OPS", "m06-alerts", FACILITIES, {}),
                 "MEDICURIA_M11_ALERTS_": ("operations-core", "OPS", "m11-alerts", FACILITIES[:1], {}),
                 "MEDICURIA_M03_CLEARANCE_": ("operations-core", "OPS", "m03-clearance", FACILITIES, {})}
        actors = {"MEDICURIA_M08_CONTENT_": CONTENT, "MEDICURIA_M09_DEVICES_": DEVICES, "MEDICURIA_M06_CONTENT_": M06["observationContent"],
                  "MEDICURIA_M06_DEVICES_": M06["observationDevices"], "MEDICURIA_M06_ALERTS_": M06["observationAlerts"], "MEDICURIA_M11_ALERTS_": ALERTS,
                  "MEDICURIA_M03_CLEARANCE_": M06["paymentClearance"]}
        self.assertEqual(len({v["serviceActorId"] for v in actors.values()}), len(actors))
        for prefix, (service, peer_prefix, slug, facilities, extra) in peers.items():
            peer = resource(docs, "Deployment", service)["spec"]["template"]["spec"]["containers"][0]
            peer_env = {entry["name"]: entry.get("value") for entry in peer["env"]}
            settings = {name[len(prefix):]: entry["value"] for name, entry in env.items() if name.startswith(prefix)}
            self.assertEqual(settings, {"ORIGIN": f"https://{service}.render.invalid", "ISSUER": peer_env[f"MEDICURIA_{peer_prefix}_OIDC_ISSUER"],
                                        "AUDIENCE": peer_env[f"MEDICURIA_{peer_prefix}_OIDC_AUDIENCE"], "SERVICE_ACTOR_ID": actors[prefix]["serviceActorId"],
                                        "TOKEN_DIR": f"/run/medicuria/{slug}", **extra})
            mount = next(item for item in container["volumeMounts"] if item["name"] == slug)
            self.assertEqual(mount, {"name": slug, "mountPath": settings["TOKEN_DIR"], "readOnly": True})
            volume = next(item for item in pod["volumes"] if item["name"] == slug)["projected"]
            self.assertEqual(volume["defaultMode"], 0o440)
            self.assertEqual(len(volume["sources"]), len(facilities))
            for facility, source in zip(facilities, volume["sources"], strict=True):
                self.assertTrue(source["secret"]["optional"])
                self.assertEqual(source["secret"]["items"], [{"key": "token", "path": facility + ".jwt"}])
                external = resource(docs, "ExternalSecret", source["secret"]["name"])["spec"]
                self.assertEqual((external["refreshInterval"], external["target"]["deletionPolicy"]), ("30s", "Delete"))
                self.assertEqual(external["data"], [{"secretKey": "token", "remoteRef": {"key": f"render/only/clinical-core/{slug}/{facility}/token"}}])
            for doc in docs:
                if doc["kind"] in ("Deployment", "Job") and doc["metadata"]["name"] != "clinical-core":
                    self.assertNotIn(slug, json.dumps(doc))
        for module in ("M08", "M09", "M11", "M36"):
            self.assertNotIn(f"MEDICURIA_{module}_ENABLED", env)
        self.assertFalse(any(doc["kind"] == "Secret" for doc in docs))

    def test_the_alert_relay_can_ask_the_issuer_for_its_own_token(self):
        issuer = {"oidc": {"tokenEndpoint": "https://idp.render.invalid/realms/render/token"}}
        docs = documents({**RELAY, **issuer, "laboratoryAlerts": {**ALERTS, "clientId": "m11-alerts"}})
        pod, _, env = clinical(docs)
        settings = {name[len("MEDICURIA_M11_ALERTS_"):]: entry["value"] for name, entry in env.items() if name.startswith("MEDICURIA_M11_ALERTS_")}
        self.assertNotIn("TOKEN_DIR", settings)
        self.assertEqual((settings["TOKEN_ENDPOINT"], settings["CLIENT_ID"], settings["CLIENT_SECRET_FILE"]),
                         (issuer["oidc"]["tokenEndpoint"], "m11-alerts", "/run/medicuria/m11-alerts/client-secret"))
        self.assertEqual(next(v for v in pod["volumes"] if v["name"] == "m11-alerts")["secret"], {"secretName": "commission-m11-alerts-client", "defaultMode": 0o440})
        self.assertEqual(resource(docs, "ExternalSecret", "commission-m11-alerts-client")["spec"]["data"],
                         [{"secretKey": "client-secret", "remoteRef": {"key": "render/only/clinical-core/m11-alerts/client-secret"}}])
        for endpoint in ("", "https://elsewhere.invalid/token", "http://idp.render.invalid/token"):
            result = render({**RELAY, "laboratoryAlerts": {**ALERTS, "clientId": "m11-alerts"}, "oidc": {"tokenEndpoint": endpoint}})
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("oidc.tokenEndpoint on the issuer host", result.stderr)

    def test_nutrition_delivery_renews_its_writer_token_itself(self):
        values = {"nutritionDelivery": {"enabled": True, "writerClientId": "m07-writer", "configMap": "relay", "policyConfigMap": "relay-policy"},
                  "gatedModules": {"M07": {"enabled": True, "authorizationRef": "RENDER-ONLY-REF"}},
                  "services": {"nutrition-core": {"enabled": True, "host": "nutrition-core.render.invalid", "oidcAudience": "render-nutrition-core",
                                                  "governed": {"allergyMaxAgeHours": "24", "mealWindowMinutes": "60"},
                                                  "image": {"repository": "render.invalid/nutrition-core", "digest": "sha256:" + "0" * 64}}},
                  "oidc": {"tokenEndpoint": "https://idp.render.invalid/realms/render/token"}}
        docs = documents(values)
        spec = resource(docs, "CronJob", "m07-nutrition-delivery")["spec"]["jobTemplate"]["spec"]["template"]["spec"]
        env = {entry["name"]: entry["value"] for entry in spec["containers"][0]["env"]}
        self.assertEqual(env["MEDICURIA_NUTRITION_RELAY_WRITER_CLIENT_ID"], "m07-writer")
        self.assertNotIn("MEDICURIA_NUTRITION_RELAY_WRITER_TOKEN_FILE", env)
        self.assertNotIn("writer-token", json.dumps(docs))
        refused = render({**values, "nutritionDelivery": {**values["nutritionDelivery"], "writerClientId": ""}})
        self.assertIn("writerClientId", refused.stderr)

    def test_the_cell_fleet_needs_the_distributed_profile(self):
        docs = documents({})
        self.assertNotIn("cell-lifecycle", json.dumps(docs))
        self.assertNotIn("MEDICURIA_CELL_PLACEMENTS", json.dumps(docs))
        for values in ({"services": {"cell-lifecycle-core": {"enabled": True}}}, {"clinicalCore": {"cellPlacements": "route-a=1"}}):
            refused = render(values)
            self.assertNotEqual(refused.returncode, 0)
            self.assertIn("requires deploymentProfile: distributed", refused.stderr)
            self.assertEqual(render({**values, "deploymentProfile": "distributed"}).returncode, 0)
        self.assertNotEqual(render({"deploymentProfile": "fleet"}).returncode, 0)
        self.assertFalse([d for d in documents({"deploymentProfile": "distributed"}) if d["metadata"]["name"] == "cell-lifecycle-core"], "the profile alone starts nothing")

    def test_pod_security_and_network_policies_do_not_change(self):
        before, after = documents({}), documents({**BOTH, **M06, **RELAY})
        self.assertEqual([d for d in before if d["kind"] == "NetworkPolicy"], [d for d in after if d["kind"] == "NetworkPolicy"],
                         "the database and the edge on 443 are already the only peers needed")
        (old_pod, old, _), (new_pod, new, _) = clinical(before), clinical(after)
        self.assertEqual(old_pod["securityContext"], new_pod["securityContext"])
        self.assertEqual(old["securityContext"], new["securityContext"])
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "rendered.yaml"
            path.write_text(yaml.safe_dump_all(after), encoding="utf-8")
            policy = subprocess.run([sys.executable, str(Path(__file__).with_name("check_chart.py")), str(path)], capture_output=True, text=True, timeout=60)
        self.assertEqual(policy.returncode, 0, policy.stderr)

    def test_medication_content_can_be_commissioned_before_the_devices(self):
        _, _, env = clinical(documents({"medicationContent": CONTENT}))
        self.assertIn("MEDICURIA_M08_CONTENT_ORIGIN", env)
        self.assertFalse(any(name.startswith("MEDICURIA_M09_DEVICES_") for name in env))

    def test_each_observation_connection_is_independent(self):
        prefixes = {"observationContent": "MEDICURIA_M06_CONTENT_", "observationDevices": "MEDICURIA_M06_DEVICES_", "observationAlerts": "MEDICURIA_M06_ALERTS_"}
        for key, prefix in prefixes.items():
            with self.subTest(key=key):
                docs = documents({key: M06[key], "bedProjection": {"enabled": key == "observationAlerts"}})   # the alerts are read from the outbox
                _, _, env = clinical(docs)
                names = [name for name in env if name.startswith(OPTIONAL) and not name.startswith("MEDICURIA_OUTBOX_DB_")]
                self.assertEqual(len(names), 6 if key == "observationContent" else 5)
                self.assertTrue(all(name.startswith(prefix) for name in names))
                tokens = [d["metadata"]["name"] for d in docs if d["kind"] == "ExternalSecret" and any(f in d["metadata"]["name"] for f in FACILITIES)]
                self.assertEqual(len(tokens), len(FACILITIES))

    def test_half_configurations_refuse_to_render(self):
        cases = [({"bedsideDevices": DEVICES}, "requires medicationContent"),
                 ({"medicationContent": {**CONTENT, "facilityIds": FACILITIES[1:]}, "bedsideDevices": DEVICES}, "missing from medicationContent.facilityIds"),
                 ({"medicationContent": CONTENT, "clinicalCore": {"enabled": False}}, "requires clinicalCore"),
                 ({"bedProjection": {"enabled": True}, "clinicalCore": {"enabled": False}}, "bedProjection requires clinicalCore"),
                 ({"bedProjection": {"enabled": True, "password": "inline-value"}}, "bedProjection"),
                 ({"laboratoryAlerts": ALERTS, "bedProjection": {"enabled": False}}, "laboratoryAlerts requires bedProjection"),
                 ({"observationAlerts": PEER, "bedProjection": {"enabled": False}}, "observationAlerts requires bedProjection"),
                 ({**RELAY, "services": {"operations-core": {"enabled": False}}}, "laboratoryAlerts requires clinicalCore and operations-core"),
                 ({**BOTH, "oidc": {"issuer": "http://issuer.render.invalid"}}, "HTTPS issuer")]
        cases += [({**BOTH, "medicationContent": {**CONTENT, **change}}, next(iter(change))) for change in (
            {"serviceActorId": ""}, {"serviceActorId": "not-a-uuid"}, {"facilityIds": []}, {"facilityIds": ["../escape"]}, {"facilityIds": FACILITIES * 2},
            {"packageKey": ""}, {"packageKey": "two words"}, {"refreshSeconds": 3600}, {"token": "inline-value"}, {"origin": "https://elsewhere.invalid"})]
        cases += [({**BOTH, "bedsideDevices": {**DEVICES, **change}}, next(iter(change))) for change in (
            {"serviceActorId": ""}, {"facilityIds": []}, {"productObservationCode": ""}, {"maxScanAgeSeconds": None}, {"maxScanAgeSeconds": 0},
            {"maxScanAgeSeconds": 901}, {"maxScanAgeSeconds": "120"})]
        cases += [({**RELAY, "laboratoryAlerts": {**ALERTS, **change}}, next(iter(change))) for change in (
            {"serviceActorId": ""}, {"facilityIds": []}, {"refreshSeconds": 3600}, {"token": "inline-value"}, {"origin": "https://elsewhere.invalid"})]
        cases += [({**BOTH, "services": {service: change}}, message) for service in ("clinical-content-core", "operations-core") for change, message in (
            ({"enabled": False}, f"{service} to be enabled"), ({"host": "https://elsewhere.invalid"}, "ingress DNS hostname"),
            ({"host": "web.render.invalid"}, "dedicated"), ({"host": "portal-core.render.invalid"}, "dedicated"), ({"oidcAudience": ""}, "oidcAudience"))]
        for key, value in M06.items():
            cases += [({key: {**value, **change}}, next(iter(change))) for change in (
                {"serviceActorId": ""}, {"facilityIds": []}, {"facilityIds": ["../escape"]}, {"refreshSeconds": 0}, {"token": "inline-value"})]
            service = "clinical-content-core" if key == "observationContent" else "operations-core"
            cases += [({key: value, "services": {service: {"enabled": False}}}, f"{key} requires clinicalCore and {service}"),
                      ({key: value, "services": {service: {"host": "web.render.invalid"}}}, f"{key} requires a dedicated"),
                      ({key: value, "clinicalCore": {"enabled": False}}, f"{key} requires clinicalCore")]
        # A shared service actor id refuses to render, in any combination of connections and in any letter case.
        cases += [({**M06, "observationAlerts": {**M06["observationAlerts"], "serviceActorId": ACTOR}}, "share serviceActorId"),
                  ({"observationContent": M06["observationContent"], "observationDevices": {**PEER, "serviceActorId": ACTOR.upper()}}, "share serviceActorId"),
                  ({**BOTH, **RELAY, "laboratoryAlerts": {**ALERTS, "serviceActorId": CONTENT["serviceActorId"]}}, "share serviceActorId")]
        # The M10 nursing roster reader and the M12 appointment reader are service principals too: neither may reuse another connection's id.
        hr = {"hr-payroll-core": HR_SERVICE, "scheduling-core": M02_SERVICE}
        roster = {"enabled": True, "facilityIds": FACILITIES, "refreshSeconds": 30}
        imaging = {"facilityIds": FACILITIES, "scheduling": {"enabled": True}}
        cases += [({**M06, "services": hr, "nursingRoster": {**roster, "serviceActorId": M06["observationAlerts"]["serviceActorId"].upper()}}, "observationAlerts and nursingRoster share serviceActorId"),
                  ({**BOTH, "services": hr, "imaging": {**imaging, "scheduling": {"enabled": True, "serviceActorId": DEVICES["serviceActorId"]}}}, "bedsideDevices and imaging.scheduling share serviceActorId"),
                  ({"services": hr, "nursingRoster": {**roster, "serviceActorId": ACTOR}, "imaging": {**imaging, "scheduling": {"enabled": True, "serviceActorId": ACTOR}}},
                   "nursingRoster and imaging.scheduling share serviceActorId")]
        cases += [({"observationContent": {**M06["observationContent"], "packageKey": ""}}, "packageKey"),
                  ({"observationContent": PEER}, "packageKey"), ({"observationAlerts": {**PEER, "packageKey": "NOT-USED"}}, "packageKey")]
        for values, message in cases:
            with self.subTest(values=values):
                result = render(values)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(message, result.stderr)


    def test_an_enabled_laboratory_requires_the_scheduled_critical_result_sweep(self):
        # Independent review 2026-12-09 report 07: with M11 on, overdue critical results must escalate on a schedule. The chart refuses to render
        # without the hospital's settings, and clinical-core refuses to start without them.
        m11 = {"gatedModules": {"M11": {"enabled": True, "authorizationRef": "RENDER-ONLY-REF"}}}
        sweep = {"serviceActorId": "10000000-0000-4000-8000-000000000021", "facilityIds": FACILITIES, "intervalSeconds": 120}
        _, _, env = clinical(documents({**m11, "laboratoryCriticalSweep": sweep}))
        self.assertEqual(env["MEDICURIA_M11_CRITICAL_SWEEP_ACTOR_ID"]["value"], sweep["serviceActorId"])
        self.assertEqual(env["MEDICURIA_M11_CRITICAL_SWEEP_FACILITIES"]["value"], ",".join(FACILITIES))
        self.assertEqual(env["MEDICURIA_M11_CRITICAL_SWEEP_SECONDS"]["value"], "120")
        for broken in ({}, {**sweep, "serviceActorId": ""}, {**sweep, "facilityIds": []}, {**sweep, "intervalSeconds": None},
                       {**sweep, "intervalSeconds": 29}, {**sweep, "intervalSeconds": 901}):
            with self.subTest(sweep=broken):
                result = render({**m11, "laboratoryCriticalSweep": broken})
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("laboratoryCriticalSweep", result.stderr)
        _, _, off = clinical(documents({}))
        self.assertFalse(any(name.startswith("MEDICURIA_M11_CRITICAL_SWEEP_") for name in off))

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--helm", default="helm")
    args, rest = parser.parse_known_args()
    HELM = args.helm
    unittest.main(argv=[__file__, *rest])
