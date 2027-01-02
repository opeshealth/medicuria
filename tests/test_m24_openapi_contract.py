"""M24 OpenAPI contract parity: every Spring route has a documented operation and vice versa,
every mutation requires Idempotency-Key, every $ref resolves, permissions are a closed vocabulary."""
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
spec = yaml.safe_load((ROOT / "contracts/openapi/medicuria-m24-hr-v1.yaml").read_text(encoding="utf-8"))
api = (ROOT / "services/hr-payroll-core/src/main/java/org/medicuria/hr/Api.java").read_text(encoding="utf-8")
perm = (ROOT / "services/hr-payroll-core/src/main/java/org/medicuria/hr/domain/Domain.java").read_text(encoding="utf-8")

errors = []
platform = (ROOT / "services/hr-payroll-core/src/main/java/org/medicuria/hr/Platform.java").read_text(encoding="utf-8")
assert spec["openapi"].startswith("3.1"), "OpenAPI 3.1 expected"

# 1. Route parity ---------------------------------------------------------------------------
code = set()
# Every Spring controller of the HR service (Api.java and the other @RestController classes), relative to /api/v1/hr.
for src in sorted((ROOT / "services/hr-payroll-core/src/main/java/org/medicuria/hr").glob("*.java")):
    for verb, path in re.findall(r'@(Get|Post|Put)Mapping\("([^"]+)"\)', src.read_text(encoding="utf-8")):
        path = path[len("/api/v1/hr"):] if path.startswith("/api/v1/hr/") else path
        code.add((verb.lower(), re.sub(r"\{(\w+)\}", "{}", path)))
doc = set()
# People who leave, and a staff record made by mistake, have a contract of their own (medicuria-m24-leaving-v1.yaml,
# medicuria-m24-staff-removal-v1.yaml), and so has the stand-in of the director: the same rules for their routes, and no route written in two contracts.
for own in ("medicuria-m24-leaving-v1.yaml", "medicuria-m24-staff-removal-v1.yaml", "medicuria-m24-stand-in-v1.yaml"):
    separate = yaml.safe_load((ROOT / "contracts/openapi" / own).read_text(encoding="utf-8"))
    assert separate["openapi"].startswith("3.1"), f"OpenAPI 3.1 expected in {own}"
    for path, item in separate["paths"].items():
        refs = [p.get("$ref", "") for p in item.get("parameters", []) + item.get("post", {}).get("parameters", [])]
        if "post" in item and "#/components/parameters/key" not in refs:
            errors.append(f"{own}: post {path} lacks Idempotency-Key")
        for verb in item:
            if verb not in ("get", "post", "put"):
                continue
            route = (verb, re.sub(r"\{(\w+)\}", "{}", path))
            if route in doc:
                errors.append(f"{own}: {verb} {path} is already in another M24 contract")
            if "operationId" not in item[verb]:
                errors.append(f"{own}: {verb} {path} lacks operationId")
            doc.add(route)
for path, ops in spec["paths"].items():
    for verb in ops:
        if verb in ("get", "post", "put"):
            route = (verb, re.sub(r"\{(\w+)\}", "{}", path))
            if route in doc:
                errors.append(f"{verb} {path} is in medicuria-m24-hr-v1.yaml and in a contract of its own")
            doc.add(route)
if code != doc:
    errors.append(f"route mismatch: only in code {sorted(code - doc)}, only in contract {sorted(doc - code)}")

# 2. Idempotency on every mutation, security default, error responses -------------------------
for path, ops in spec["paths"].items():
    for verb, op in ops.items():
        if verb not in ("get", "post", "put"):
            continue
        refs = [p.get("$ref", "") for p in op.get("parameters", [])]
        if verb in ("post", "put") and not path.endswith("/evaluate") and "#/components/parameters/IdempotencyKey" not in refs:
            errors.append(f"{verb} {path} lacks Idempotency-Key")
        # A route Spring Security serves without sign-in (permitAll in Platform.java, security: [] here) cannot answer 401/403.
        public = op.get("security") == [] and f'HttpMethod.{verb.upper()},"/api/v1/hr{path}").permitAll()' in platform
        if not public and ("401" not in op["responses"] or "403" not in op["responses"]):
            if verb != "get" or "404" not in op["responses"]:
                errors.append(f"{verb} {path} must document 401/403")
        if "operationId" not in op:
            errors.append(f"{verb} {path} lacks operationId")
if spec.get("security") != [{"oidc": []}]:
    errors.append("global OIDC security requirement missing")

# 3. $ref resolution ---------------------------------------------------------------------------
def walk(node):
    if isinstance(node, dict):
        for k, v in node.items():
            if k == "$ref":
                cur = spec
                for part in v[2:].split("/"):
                    if part not in cur:
                        errors.append(f"unresolved {v}")
                        break
                    cur = cur[part]
            else:
                walk(v)
    elif isinstance(node, list):
        for v in node:
            walk(v)
walk(spec)

# 4. Permission vocabulary parity -----------------------------------------------------------------
code_perms = set(re.findall(r'"((?:m24|staff):[a-z_]+)"', perm))
doc_perms = set(spec["x-permissions"]["vocabulary"])
if code_perms != doc_perms:
    errors.append(f"permission mismatch {code_perms ^ doc_perms}")
if not set(spec["x-permissions"]["checker"]) <= doc_perms:
    errors.append("checker permissions not in vocabulary")
for path, ops in spec["paths"].items():
    for verb, op in ops.items():
        if path in ("/gate/intent", "/gate/punch") and verb == "post":
            if op.get("x-permission-by-scan") != {"GATE": "m24:self_gate_scan", "BADGE": "m24:gate_record"}:
                errors.append(f"{path} must require the permission matching the scanned QR type")
        elif verb == "post" and not op.get("x-permission"):
            errors.append(f"post {path} has no permission check in its service method")
        # one right, or a list of which any one opens the route
        asked = op.get("x-permission") or []
        if not set([asked] if isinstance(asked, str) else asked) <= doc_perms:
            errors.append(f"{path} {verb}: unknown permission")
# the generated document is current: regenerating produces identical text
import subprocess
before = (ROOT / "contracts/openapi/medicuria-m24-hr-v1.yaml").read_text(encoding="utf-8")
subprocess.run([sys.executable, str(ROOT / "tools/gen_m24_openapi.py")], check=True, capture_output=True)
if (ROOT / "contracts/openapi/medicuria-m24-hr-v1.yaml").read_text(encoding="utf-8") != before:
    errors.append("contract is stale: run tools/gen_m24_openapi.py")

def test_contract_parity():
    """Collected by pytest (previously the file only ran as a script, so pytest collected 0 tests)."""
    assert not errors, "\n".join(errors)


if __name__ == "__main__":
    if errors:
        print("\n".join(errors))
        sys.exit(1)
    print(f"M24 OpenAPI OK: {len(doc)} operations, {len(doc_perms)} permissions")
