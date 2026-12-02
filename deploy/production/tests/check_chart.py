#!/usr/bin/env python3
"""Policy checks over `helm template` output. Usage: check_chart.py RENDERED.yaml

Asserts what kubeconform cannot: the posture the chart promises. It proves properties of rendered manifests only; nothing here was deployed.
"""
import re
import sys

import yaml

FORBIDDEN_ENV = re.compile(r"MEDICURIA_(ALLOW_|TEST_|SYNTHETIC|NONPROD)|^SPRING_PROFILES_ACTIVE$")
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
    if doc["kind"] == "Deployment" and doc["metadata"]["name"] not in ("analytics-feed", "audit-relay"):
        if not container.get("readinessProbe") or not container.get("livenessProbe"):
            fail(errors, doc, "health probes missing")
    for env in container.get("env") or []:
        name = env["name"]
        if FORBIDDEN_ENV.search(name):
            fail(errors, doc, f"forbidden variable {name}")
        if GATE_ENV.match(name):
            fail(errors, doc, f"gated module enabled by default: {name}")
        if re.search(r"(PASSWORD|SECRET|PEPPER|_KEY|_DSN)$", name) and "KEY_ID" not in name and "value" in env:
            fail(errors, doc, f"secret {name} has an inline value")


def main(path):
    with open(path, encoding="utf-8") as handle:
        docs = [d for d in yaml.safe_load_all(handle) if d]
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
