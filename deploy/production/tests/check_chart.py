#!/usr/bin/env python3
"""Policy checks over `helm template` output. Usage: check_chart.py RENDERED.yaml

Asserts what kubeconform cannot: the posture the chart promises. It proves properties of rendered manifests only; nothing here was deployed.
"""
import re
import sys

import yaml

FORBIDDEN_ENV = re.compile(r"MEDICURIA_(ALLOW_|TEST_|SYNTHETIC|NONPROD)|^SPRING_PROFILES_ACTIVE$")
# Rule package identifiers that end in _KEY. They are not credentials.
NOT_SECRET = {"MEDICURIA_M08_CONTENT_PACKAGE_KEY", "MEDICURIA_M06_CONTENT_PACKAGE_KEY"}
GATE_ENV = re.compile(r"^MEDICURIA_M\d\d_(ENABLED|AUTHORIZATION_REF)$")
KINDS_WITH_PODS = {"Deployment", "Job"}


def fail(errors, doc, message):
    errors.append(f"{doc['kind']}/{doc['metadata']['name']}: {message}")


def check_container(errors, doc, spec, container):
    sc = container.get("securityContext") or {}
    if sc.get("readOnlyRootFilesystem") is not True:
        fail(errors, doc, "root filesystem is writable")
    if sc.get("allowPrivilegeEscalation") is not False:
        fail(errors, doc, "privilege escalation not denied")
    if (sc.get("capabilities") or {}).get("drop") != ["ALL"]:
        fail(errors, doc, "capabilities not dropped")
    resources = container.get("resources") or {}
    limits = resources.get("limits") or {}
    if not {"cpu", "memory"} <= set(limits) or not resources.get("requests"):
        fail(errors, doc, "resource requests or limits missing")
    if "@sha256:" not in container.get("image", ""):
        fail(errors, doc, "image is not digest-pinned")
    if doc["kind"] == "Deployment" and doc["metadata"]["name"] not in ("analytics-feed", "audit-relay", "m33-grant-sync"):
        if not container.get("readinessProbe") or not container.get("livenessProbe"):
            fail(errors, doc, "health probes missing")
    for env in container.get("env") or []:
        name = env["name"]
        if FORBIDDEN_ENV.search(name):
            fail(errors, doc, f"forbidden variable {name}")
        if GATE_ENV.match(name):
            fail(errors, doc, f"gated module enabled by default: {name}")
        if re.search(r"(PASSWORD|SECRET|PEPPER|_KEY|_DSN)$", name) and "KEY_ID" not in name and name not in NOT_SECRET and "value" in env:
            fail(errors, doc, f"secret {name} has an inline value")
    # The trust-store password reaches Java through the mounted argument file, never through a readable process command line.
    commands = [container.get("command"), container.get("args")]
    commands += [((container.get(p) or {}).get("exec") or {}).get("command") for p in ("startupProbe", "readinessProbe", "livenessProbe")]
    if any("trustStorePassword" in str(part) or "MEDICURIA_TRUSTSTORE_PASSWORD" in str(part) for c in commands for part in c or []):
        fail(errors, doc, "trust-store password on a process command line")


def check_worker(errors, doc, secrets):
    name = doc["metadata"]["name"]
    container = doc["spec"]["template"]["spec"]["containers"][0]
    command = container.get("command", []) + container.get("args", [])
    probe = container.get("livenessProbe", {}).get("exec", {}).get("command", [])
    if command[:2] != ["sh", "-ec"] or command[-1:] != ["run"] or probe != command[:-1] + ["status"]:
        fail(errors, doc, "worker process and status must invoke the Java image through the same launcher")
    if len(command) != 4 or "/app/app.jar" not in command[2] or "service.env" in command[2]:
        fail(errors, doc, "worker launcher does not use the production environment")
    pod = doc["spec"]["template"]["spec"]
    mounts = {item["name"]: item for item in container["volumeMounts"]}
    config = next((v for v in pod.get("volumes", []) if v["name"] == "config"), {})
    secret = secrets.get(config.get("secret", {}).get("secretName"), {})
    if mounts.get("config", {}).get("mountPath") != "/run/medicuria/worker" or not mounts["config"].get("readOnly"):
        fail(errors, doc, "worker credential volume missing or writable")
    entries = {item["secretKey"]: item["remoteRef"]["key"] for item in secret.get("data", [])}
    readers = {k for k in entries if k.startswith("source-") and k.endswith("-password")}
    if not readers:
        fail(errors, doc, "worker has no scoped source reader")
    required = {"config.json": "config-json", "db-password": "db-password", "oidc-client-secret": "oidc-client-secret"}
    if name == "audit-relay":
        required["signing-private-key"] = "signing-private-key"
    required.update({key: "source-readers/" + key[len("source-"):-len("-password")] for key in readers})
    if set(entries) != set(required) or any(not entries.get(k, "").endswith("/" + name + "/" + v) for k, v in required.items()):
        fail(errors, doc, "worker mounts unexpected, shared or missing credentials")


def main(path):
    with open(path, encoding="utf-8") as handle:
        docs = [d for d in yaml.safe_load_all(handle) if d]
    secrets = {d["spec"]["target"]["name"]: d["spec"] for d in docs if d["kind"] == "ExternalSecret"}
    errors = []
    workloads = set()
    policies = set()
    for doc in docs:
        kind = doc["kind"]
        if kind == "Secret":
            fail(errors, doc, "the chart must not create Secrets; only ExternalSecret")
        if kind == "NetworkPolicy":
            policies.add(doc["metadata"]["name"])
        if kind in KINDS_WITH_PODS:
            pod = doc["spec"]["template"]["spec"]
            psc = pod.get("securityContext") or {}
            if psc.get("runAsNonRoot") is not True or not psc.get("runAsUser"):
                fail(errors, doc, "pod may run as root")
            if (psc.get("seccompProfile") or {}).get("type") != "RuntimeDefault":
                fail(errors, doc, "no RuntimeDefault seccomp")
            if pod.get("automountServiceAccountToken") is not False:
                fail(errors, doc, "service account token mounted")
            for container in pod["containers"]:
                check_container(errors, doc, pod, container)
            if kind == "Deployment" and doc["metadata"]["name"] in ("analytics-feed", "audit-relay"):
                check_worker(errors, doc, secrets)
            if kind == "Deployment" and doc["metadata"]["name"] == "m33-grant-sync" and not pod["containers"][0].get("livenessProbe"):
                fail(errors, doc, "health probes missing")
            if kind == "Deployment":
                workloads.add(doc["metadata"]["name"])
    for name in workloads - policies:
        errors.append(f"Deployment/{name}: no NetworkPolicy")
    if not any(n.endswith("-default-deny") for n in policies):
        errors.append("no default-deny NetworkPolicy")
    if "clinical-core" not in workloads or "web" not in workloads:
        errors.append("clinical-core and web must render")
    for line in errors:
        print("CHART POLICY ERROR:", line, file=sys.stderr)
    if errors:
        return 1
    print(f"chart policy passed: {len(docs)} manifests, {len(workloads)} deployments, {len(policies)} network policies")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: check_chart.py RENDERED.yaml")
    sys.exit(main(sys.argv[1]))
