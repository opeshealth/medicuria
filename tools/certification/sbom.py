#!/usr/bin/env python3
"""CycloneDX 1.5 JSON SBOM generator for the npm workspace and the Maven services. Offline, deterministic (no timestamps, UUIDs derived from content).

npm:   reads package-lock.json (exact resolved versions + sha512 integrity).
Maven: reads services/*/pom.xml. Third-party versions are managed by the Spring Boot parent BOM, so offline the version is NOT known;
       such components are emitted with property medicuria:version-source=managed-by-parent:<parent> and no version. To get exact versions,
       run in CI (network) `mvn -B dependency:list -DoutputFile=<dir>/<service>.txt` per service and pass --maven-resolved <dir>.
clinical-core declares its runtime dependencies (PostgreSQL driver, HikariCP, spring-boot-starter-webmvc) in its pom like the other services; JUnit is test scope
and is emitted with scope=excluded.

Usage: sbom.py --out build/sbom [--maven-resolved DIR]
This is an engineering inventory, not a signed or attested SBOM (no signature, no provenance attestation)."""
import argparse, base64, hashlib, json, sys, uuid
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[2]
NS = {"m": "http://maven.apache.org/POM/4.0.0"}


def parse_pom(path):
    """Parse a pom and force the Maven namespace on every element (a few poms in the repo omit xmlns)."""
    root = ET.parse(path).getroot()
    for el in root.iter():
        if isinstance(el.tag, str):
            el.tag = "{http://maven.apache.org/POM/4.0.0}" + el.tag.rsplit("}", 1)[-1]
    return root


def purl_npm(name, ver):
    n = name.replace("@", "%40", 1) if name.startswith("@") else name
    return f"pkg:npm/{n}@{ver}"


def serial(obj):
    return "urn:uuid:" + str(uuid.uuid5(uuid.NAMESPACE_URL, hashlib.sha256(json.dumps(obj, sort_keys=True).encode()).hexdigest()))


def npm_sbom():
    lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
    root = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    comps = []
    for path, p in sorted(lock["packages"].items()):
        if not path or p.get("link"):
            continue
        name = p.get("name") or path.split("node_modules/")[-1]
        if "node_modules/" not in path:  # workspace member itself
            continue
        ver = p.get("version")
        c = {"type": "library", "bom-ref": f"{purl_npm(name, ver)}#{path}", "name": name, "version": ver, "purl": purl_npm(name, ver)}
        if p.get("integrity", "").startswith("sha512-"):
            c["hashes"] = [{"alg": "SHA-512", "content": base64.b64decode(p["integrity"][7:]).hex()}]
        if p.get("license"):
            c["licenses"] = [{"license": {"name": str(p["license"])}}]
        if p.get("resolved"):
            c["externalReferences"] = [{"type": "distribution", "url": p["resolved"]}]
        props = []
        if p.get("dev"): props.append({"name": "medicuria:npm-dev", "value": "true"})
        if p.get("optional"): props.append({"name": "medicuria:npm-optional", "value": "true"})
        if p.get("deprecated"): props.append({"name": "medicuria:npm-deprecated", "value": str(p["deprecated"])[:200]})
        if props: c["properties"] = props
        c["scope"] = "optional" if (p.get("dev") or p.get("optional")) else "required"
        comps.append(c)
    meta = {"component": {"type": "application", "name": root["name"], "version": root.get("version", "0")},
            "properties": [{"name": "medicuria:lockfileVersion", "value": str(lock.get("lockfileVersion"))},
                           {"name": "medicuria:workspaces", "value": ",".join(root.get("workspaces", []))}]}
    doc = {"bomFormat": "CycloneDX", "specVersion": "1.5", "version": 1, "metadata": meta, "components": comps}
    doc["serialNumber"] = serial(doc)
    return doc


def maven_sbom(svc, resolved_dir=None):
    pom = ROOT / "services" / svc / "pom.xml"
    t = parse_pom(pom)
    q = lambda e, tag: (e.find(f"m:{tag}", NS).text.strip() if e is not None and e.find(f"m:{tag}", NS) is not None and e.find(f"m:{tag}", NS).text else None)
    parent = t.find("m:parent", NS)
    pv = f"{q(parent,'groupId')}:{q(parent,'artifactId')}:{q(parent,'version')}" if parent is not None else None
    own = (q(t, "groupId") or q(parent, "groupId"), q(t, "artifactId"), q(t, "version") or q(parent, "version"))
    resolved = {}
    if resolved_dir and (Path(resolved_dir) / f"{svc}.txt").exists():
        for line in (Path(resolved_dir) / f"{svc}.txt").read_text(encoding="utf-8").splitlines():
            parts = line.strip().split(":")
            if len(parts) >= 5 and parts[0] and " " not in parts[0]:
                resolved[(parts[0], parts[1])] = (parts[3] if len(parts) == 5 else parts[4], parts[-1])
    comps = []
    if parent is not None:
        comps.append({"type": "framework", "bom-ref": f"pkg:maven/{q(parent,'groupId')}/{q(parent,'artifactId')}@{q(parent,'version')}",
                      "group": q(parent, "groupId"), "name": q(parent, "artifactId"), "version": q(parent, "version"),
                      "purl": f"pkg:maven/{q(parent,'groupId')}/{q(parent,'artifactId')}@{q(parent,'version')}?type=pom", "scope": "required",
                      "properties": [{"name": "medicuria:role", "value": "parent-bom (manages third-party versions)"}]})
    for d in t.findall("m:dependencies/m:dependency", NS):
        g, a, v, sc = q(d, "groupId"), q(d, "artifactId"), q(d, "version"), q(d, "scope") or "compile"
        rv = resolved.get((g, a))
        ver = v or (rv[0] if rv else None)
        c = {"type": "library", "bom-ref": f"pkg:maven/{g}/{a}" + (f"@{ver}" if ver else ""), "group": g, "name": a,
             "scope": "excluded" if sc == "test" else "required", "purl": f"pkg:maven/{g}/{a}" + (f"@{ver}" if ver else "")}
        if ver: c["version"] = ver
        props = [{"name": "medicuria:maven-scope", "value": sc}]
        if not ver:
            props.append({"name": "medicuria:version-source", "value": f"managed-by-parent:{pv}; exact version unknown offline"})
        elif not v:
            props.append({"name": "medicuria:version-source", "value": "mvn dependency:list (CI)"})
        c["properties"] = props
        comps.append(c)
    comps.sort(key=lambda c: (c.get("group") or "", c["name"]))
    meta = {"component": {"type": "application", "group": own[0], "name": own[1], "version": own[2]},
            "properties": [{"name": "medicuria:transitive-closure", "value": "included" if resolved else "NOT included (declared direct dependencies only)"}]}
    doc = {"bomFormat": "CycloneDX", "specVersion": "1.5", "version": 1, "metadata": meta, "components": comps}
    doc["serialNumber"] = serial(doc)
    return doc


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="build/sbom")
    ap.add_argument("--maven-resolved")
    a = ap.parse_args(argv)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    n = npm_sbom()
    (out / "sbom-npm-workspace.cdx.json").write_text(json.dumps(n, indent=1, sort_keys=True), encoding="utf-8", newline="\n")
    svcs = sorted(p.parent.name for p in (ROOT / "services").glob("*/pom.xml"))
    total = len(n["components"])
    for s in svcs:
        d = maven_sbom(s, a.maven_resolved)
        (out / f"sbom-maven-{s}.cdx.json").write_text(json.dumps(d, indent=1, sort_keys=True), encoding="utf-8", newline="\n")
        total += len(d["components"])
    print(f"SBOM written to {out}: npm {len(n['components'])} components, {len(svcs)} Maven services, {total} components total "
          f"(maven transitive closure {'included' if a.maven_resolved else 'NOT included'})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
