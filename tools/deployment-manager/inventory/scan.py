#!/usr/bin/env python3
"""Read-only, source-derived deployment inventory. Never read deployment secrets.

The Git tracked-file list is the trust boundary. Values from application environment
variables, local .env files, credentials, and untracked files are never collected.
Inventory describes declarations, not deployment health or release approval.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


SCHEMA = "medicuria.sedm.inventory.v1"
SCANNER_VERSION = "1.1.0"
MAX_SOURCE_BYTES = 2 * 1024 * 1024
SKIP_PARTS = {"node_modules", "target", ".next", ".git", "evidence", "demo-data"}
TEXT_SUFFIXES = {".go", ".java", ".yml", ".yaml", ".json", ".xml", ".sql", ".sh", ".mjs", ".ts", ".tsx", ".js", ".md", ".tpl"}
ENV_PATTERN = re.compile(r"\b(?:MEDICURIA_[A-Z][A-Z0-9_]*|PGHOST|PGPORT|PGDATABASE|PGUSER|PGPASSWORD|JAVA_OPTS|NODE_ENV)\b")
SECRET_PATTERN = re.compile(r"PASSWORD|SECRET|TOKEN|CREDENTIAL|PRIVATE_KEY|COOKIE_KEY|WRAP_KEY|ROUTING_KEY|AUDIT_PEPPER")
SQL_IDENTIFIER = r'"?([A-Za-z_][A-Za-z0-9_]*)"?'
GATED_MODULES = {"M07", "M08", "M09", "M10", "M11", "M12", "M13", "M14", "M15", "M17", "M18", "M19", "M20", "M36"}


class InventoryError(Exception):
    """Invalid repository or untrustworthy source."""


def git(root: Path, *args: str) -> str:
    command = subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, check=False,
        encoding="utf-8", errors="replace", timeout=30,
    )
    if command.returncode:
        raise InventoryError("git_command_failed: " + " ".join(args[:1]))
    return command.stdout.strip("\r\n")


def reference(path: str, text: str, offset: int = 0) -> dict:
    return {"path": path, "line": text.count("\n", 0, offset) + 1}


# The tracked text files to scan, and those left out with the reason, so that a gap in the inventory can be seen.
def source_files(root: Path) -> tuple[list[str], dict[str, str], list[dict]]:
    paths = sorted(path for path in git(root, "ls-files", "-z").split("\0") if path)
    texts = {}
    excluded = []
    for name in paths:
        path = root / name
        # Ignore synthetic data, binary evidence, private .env files, and build output.
        if any(part in SKIP_PARTS for part in Path(name).parts):
            continue
        if Path(name).name.startswith(".env"):
            continue
        manifest_source = Path(name).name == "go.mod" or "/META-INF/services/" in name
        if Path(name).suffix not in TEXT_SUFFIXES and not Path(name).name.startswith("Dockerfile") and not manifest_source:
            continue
        if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(root):
            excluded.append({"path": name, "reason": "not_a_regular_repository_file"})
            continue
        if path.stat().st_size > MAX_SOURCE_BYTES:
            excluded.append({"path": name, "reason": "source_exceeds_scan_limit"})
            continue
        try:
            texts[name] = path.read_bytes().decode("utf-8")
        except (UnicodeDecodeError, OSError):
            excluded.append({"path": name, "reason": "source_unreadable"})
    return paths, texts, excluded


def registry(texts: dict[str, str]) -> dict[str, dict]:
    name = "deploy/production/chart/medicuria/templates/_helpers.tpl"
    text = texts.get(name, "")
    result = {}
    # The existing Helm registry is YAML embedded in a Go template. Limit parsing
    # to its two explicit definitions instead of attempting to interpret templates.
    for definition, kind in (("medicuria.registry", "service"), ("medicuria.workerRegistry", "worker")):
        section = re.search(r'\{\{-?\s*define\s+"' + re.escape(definition) + r'"\s*-?\}\}(.*?)\{\{-?\s*end\s*-?\}\}', text, re.S)
        if not section:
            continue
        for match in re.finditer(r"^([a-z][a-z0-9-]*):\s*\{([^\n]+)\}", section.group(1), re.M):
            fields = match.group(2)
            entry = {"kind": kind, "source": reference(name, text, section.start(1) + match.start())}
            for key in ("prefix", "port", "db", "role", "configEnv", "sourcesEnv"):
                value = re.search(r"\b" + key + r":\s*([A-Za-z0-9_]+)", fields)
                if value:
                    entry[key] = int(value.group(1)) if key == "port" else value.group(1)
            gates = re.search(r"gates:\s*\[([^]]*)\]", fields)
            entry["gatedModules"] = sorted(re.findall(r"M\d{2}", gates.group(1))) if gates else []
            result[match.group(1)] = entry
    return result


def maven_dependencies(path: str, text: str) -> tuple[dict, list[dict]]:
    ns = {"m": "http://maven.apache.org/POM/4.0.0"}
    try:
        doc = ET.fromstring(text)
    except ET.ParseError as error:
        raise InventoryError("invalid_maven_manifest: " + path) from error

    def value(element, key):
        return element.findtext("m:" + key, default="", namespaces=ns)

    project = {"groupId": value(doc, "groupId"), "artifactId": value(doc, "artifactId"), "version": value(doc, "version")}
    parent = doc.find("m:parent", ns)
    if parent is not None:
        project["parent"] = {key: value(parent, key) for key in ("groupId", "artifactId", "version")}
    dependencies = []
    for item in doc.findall("m:dependencies/m:dependency", ns):
        dependency = {key: value(item, key) for key in ("groupId", "artifactId", "version", "scope")}
        dependency["scope"] = dependency["scope"] or "compile"
        dependency["versionSource"] = "explicit" if dependency["version"] else "dependency_management"
        dependency["source"] = {"path": path}
        dependencies.append(dependency)
    return project, dependencies


def go_dependencies(path: str, text: str) -> tuple[dict, list[dict]]:
    project = {"system": "go", "source": {"path": path}}
    dependencies = []
    in_require = False
    for number, original in enumerate(text.splitlines(), 1):
        line = original.split("//", 1)[0].strip()
        for directive, field in (("module", "modulePath"), ("go", "goVersion"), ("toolchain", "toolchain")):
            match = re.fullmatch(directive + r"\s+([A-Za-z0-9_./+@-]+)", line)
            if match:
                project[field] = match.group(1)
        if re.fullmatch(r"require\s*\(", line):
            in_require = True
            continue
        if in_require and line == ")":
            in_require = False
            continue
        dependency_line = line if in_require else re.sub(r"^require\s+", "", line) if line.startswith("require ") else ""
        match = re.fullmatch(r"([A-Za-z0-9_./+-]+)\s+(v[0-9][A-Za-z0-9.+-]*)", dependency_line)
        if match:
            dependencies.append({"module": match.group(1), "version": match.group(2), "scope": "indirect" if re.search(r"//\s*indirect\b", original) else "direct", "source": {"path": path, "line": number}})
    if "modulePath" not in project:
        raise InventoryError("invalid_go_module_manifest: " + path)
    return project, dependencies


def spi_contracts(component: str, texts: dict[str, str]) -> list[dict]:
    contracts = []
    for path, text in texts.items():
        if not path.startswith(component + "/") or "/src/main/resources/META-INF/services/" not in path:
            continue
        interface = Path(path).name
        if not re.fullmatch(r"[A-Za-z_$][A-Za-z0-9_.$]*", interface):
            continue
        providers = []
        for number, original in enumerate(text.splitlines(), 1):
            provider = original.split("#", 1)[0].strip()
            if re.fullmatch(r"[A-Za-z_$][A-Za-z0-9_.$]*", provider):
                providers.append({"class": provider, "source": {"path": path, "line": number}})
        contracts.append({"interface": interface, "providers": providers, "source": {"path": path}})
    return contracts


# The migrations of one component in number order. A number used twice or a name that does not fit is listed for review.
def migrations(component: str, texts: dict[str, str]) -> dict:
    prefix = component + "/db/"
    ordered = []
    review = []
    seen = {}
    duplicates = []
    for name, text in texts.items():
        if not name.startswith(prefix) or not name.endswith(".sql"):
            continue
        rel = name[len(prefix):]
        match = re.fullmatch(r"(migration/V|runtime-authority/R)(\d+)(?:__[A-Za-z0-9_.-]+)?\.sql", rel)
        restricted = "quarantine" in Path(name).name.lower() or bool(re.search(r"(?i)do not deploy without DBA review|source.only[^\n]*NOT applied", text[:2000]))
        item = {"path": name, "sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(), "checksumEncoding": "raw_file_bytes", "authorization": "restricted_review_required" if restricted else "operator_review_required", "eligibleForAutomaticExecution": False}
        if not match:
            review.append(item)
            continue
        phase = "migration" if match.group(1).startswith("migration") else "runtime_authority"
        number = int(match.group(2))
        key = (phase, number)
        if key in seen:
            duplicates.append({"phase": phase, "version": number, "paths": [seen[key], name]})
        seen[key] = name
        item.update({"phase": phase, "version": number})
        ordered.append(item)
    ordered.sort(key=lambda item: (item["phase"] != "migration", item["version"], item["path"]))
    return {"ordered": ordered, "manualReview": review, "duplicateVersions": duplicates, "orderingAuthority": "deploy/production/images/migrator/migrate.sh", "automaticExecutionAuthorized": False}


def sql_declarations(component: str, texts: dict[str, str]) -> dict:
    schemas = {}
    roles = {}
    rls = []
    ownership = []
    for path, text in texts.items():
        if not path.startswith(component + "/db/") or not path.endswith(".sql"):
            continue
        # Exclude SQL comments from declaration matching. This is source extraction,
        # not SQL execution or a proof that a declaration has reached a database.
        clean = re.sub(r"--[^\n]*", lambda match: " " * len(match.group()), text)
        for match in re.finditer(r"CREATE\s+SCHEMA\s+(?:IF\s+NOT\s+EXISTS\s+)?" + SQL_IDENTIFIER, clean, re.I):
            schemas.setdefault(match.group(1), []).append(reference(path, text, match.start()))
        for match in re.finditer(r"CREATE\s+ROLE\s+" + SQL_IDENTIFIER + r"([^;\n]*)", clean, re.I):
            roles.setdefault(match.group(1), []).append({"source": reference(path, text, match.start()), "declaredAttributes": sorted(set(re.findall(r"\b(?:NOLOGIN|LOGIN|NOINHERIT|INHERIT|NOBYPASSRLS|BYPASSRLS|NOSUPERUSER|SUPERUSER|NOCREATEROLE|NOCREATEDB|NOREPLICATION)\b", match.group(2), re.I)))})
        for match in re.finditer(r"ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?([A-Za-z0-9_.\"]+)\s+FORCE\s+ROW\s+LEVEL\s+SECURITY", clean, re.I):
            rls.append({"table": match.group(1).replace('"', ''), "source": reference(path, text, match.start())})
        for match in re.finditer(r"ALTER\s+(SCHEMA|TABLE|DATABASE)\s+([A-Za-z0-9_.\"]+)\s+OWNER\s+TO\s+" + SQL_IDENTIFIER, clean, re.I):
            ownership.append({"objectType": match.group(1).lower(), "object": match.group(2).replace('"', ''), "owner": match.group(3), "source": reference(path, text, match.start())})
    return {"schemas": [{"name": name, "sources": sources} for name, sources in sorted(schemas.items())], "roles": [{"name": name, "declarations": values} for name, values in sorted(roles.items())], "ownershipDeclarations": ownership, "forceRlsDeclarations": rls, "verification": "source_declarations_only_database_verification_required"}


def environment(component: str, texts: dict[str, str]) -> list[dict]:
    entries = {}
    for path, text in texts.items():
        if not path.startswith(component + "/") or "/src/test/" in path or "/src/it/" in path or "/tests/" in path or path.endswith("_test.go") or "/db/" in path:
            continue
        if Path(path).suffix == ".md":
            continue
        for match in ENV_PATTERN.finditer(text):
            name = match.group()
            entries.setdefault(name, {"name": name, "sensitiveName": bool(SECRET_PATTERN.search(name)), "sources": []})["sources"].append(reference(path, text, match.start()))
    return [entries[name] for name in sorted(entries)]


def image_declarations(component: str, texts: dict[str, str]) -> list[dict]:
    images = []
    for path, text in texts.items():
        if not path.startswith(component + "/") or not Path(path).name.startswith("Dockerfile"):
            continue
        for match in re.finditer(r"^FROM\s+(?:--platform=\S+\s+)?([^\s]+)", text, re.M | re.I):
            image = match.group(1)
            # Strict OCI reference syntax prevents arbitrary text/credentials from
            # being exported by a malformed Dockerfile.
            if not re.fullmatch(r"[A-Za-z0-9_./:@${}-]+", image):
                continue
            images.append({"reference": image, "digestPinned": bool(re.search(r"@sha256:[0-9a-f]{64}$", image)), "source": reference(path, text, match.start())})
    return images


# Finds the deployable services and the libraries, with their ports, dependencies and migrations, each with its source line.
def components(paths: list[str], texts: dict[str, str], chart: dict[str, dict]) -> tuple[list[dict], list[dict]]:
    roots = {"/".join(Path(path).parts[:2]) for path in paths if len(Path(path).parts) >= 3 and Path(path).parts[0] in {"services", "apps", "packages"}}
    roots.update(str(Path(path).parent).replace("\\", "/") for path in paths if path.startswith("tools/") and Path(path).name == "go.mod")
    roots.update(path.split("/src/main/resources/META-INF/services/", 1)[0] for path in paths if path.startswith("tools/") and "/src/main/resources/META-INF/services/" in path)
    roots = sorted(roots)
    deployables = []
    libraries = []
    for root in roots:
        name = root.rsplit("/", 1)[-1]
        nested_roots = [child for child in roots if child.startswith(root + "/")]
        component_sources = {path: text for path, text in texts.items() if path.startswith(root + "/") and not any(path.startswith(child + "/") for child in nested_roots)}
        dockerfiles = sorted(path for path in component_sources if Path(path).name.startswith("Dockerfile"))
        mains = sorted(path for path, text in component_sources.items() if path.startswith(root + "/src/main/") and re.search(r"\bpublic\s+static\s+void\s+main\s*\(", text))
        go_mains = sorted(path for path, text in component_sources.items() if path.endswith(".go") and not path.endswith("_test.go") and re.search(r"(?m)^package\s+main\b", text) and re.search(r"\bfunc\s+main\s*\(\s*\)", text))
        mains.extend(go_mains)
        package = {}
        if root + "/package.json" in component_sources:
            package = json.loads(component_sources[root + "/package.json"])
        project, dependencies = ({}, [])
        if root + "/pom.xml" in component_sources:
            project, dependencies = maven_dependencies(root + "/pom.xml", component_sources[root + "/pom.xml"])
        if root + "/go.mod" in component_sources:
            project, dependencies = go_dependencies(root + "/go.mod", component_sources[root + "/go.mod"])
        contracts = spi_contracts(root, component_sources)
        is_app = bool(package.get("dependencies", {}).get("next") or package.get("dependencies", {}).get("expo") or (root.startswith("apps/") and package.get("dependencies", {}).get("react") and package.get("scripts", {}).get("build")))
        deployable = bool(dockerfiles or mains or name in chart or is_app)
        if not (deployable or package or project or contracts or any(path.startswith(root + "/db/") for path in component_sources)):
            continue
        entry = {"name": name, "path": root, "dockerfiles": dockerfiles, "entryPointSources": mains, "build": project, "dependencies": dependencies}
        if contracts:
            entry["providerContracts"] = contracts
        if package:
            entry["build"] = {"packageName": package.get("name"), "version": package.get("version"), "scripts": sorted(package.get("scripts", {}))}
            entry["dependencies"] = [{"package": dependency, "version": version, "scope": scope, "source": {"path": root + "/package.json"}} for scope in ("dependencies", "devDependencies", "peerDependencies") for dependency, version in sorted(package.get(scope, {}).items())]
        if not deployable:
            if contracts:
                entry["kind"] = "java_spi_extension"
            elif root.startswith("services/") and not project:
                entry["kind"] = "database_authority"
            else:
                entry["kind"] = "shared_library"
            entry["database"] = sql_declarations(root, component_sources)
            entry["migrations"] = migrations(root, component_sources)
            if contracts:
                entry["environmentVariables"] = environment(root, component_sources)
                entry["requiredSecretReferences"] = [{"name": item["name"], "valueIncluded": False, "sources": item["sources"]} for item in entry["environmentVariables"] if item["sensitiveName"]]
            libraries.append(entry)
            continue
        if package.get("dependencies", {}).get("expo"):
            entry["kind"] = "mobile_client"
        elif is_app:
            entry["kind"] = "web"
        elif go_mains:
            entry["kind"] = "management_tool"
        else:
            entry["kind"] = chart.get(name, {}).get("kind", "service")
        entry["productionChart"] = chart.get(name)
        if name in {"clinical-core", "web"}:
            entry["productionChart"] = {"source": {"path": "deploy/production/chart/medicuria/templates/" + ("clinical-core.yaml" if name == "clinical-core" else "web.yaml")}, "port": 8480 if name == "clinical-core" else 3000}
        entry["environmentVariables"] = environment(root, component_sources)
        entry["requiredSecretReferences"] = [{"name": item["name"], "valueIncluded": False, "sources": item["sources"]} for item in entry["environmentVariables"] if item["sensitiveName"]]
        entry["images"] = image_declarations(root, component_sources)
        entry["database"] = sql_declarations(root, component_sources)
        entry["migrations"] = migrations(root, component_sources)
        ports = []
        if entry["productionChart"] and entry["productionChart"].get("port"):
            ports.append({"port": entry["productionChart"]["port"], "scope": "container", "source": entry["productionChart"]["source"]})
        for path in dockerfiles:
            for match in re.finditer(r"^EXPOSE\s+(\d+)", component_sources[path], re.M):
                ports.append({"port": int(match.group(1)), "scope": "container", "source": reference(path, component_sources[path], match.start())})
        for path in go_mains:
            text = component_sources[path]
            for match in re.finditer(r'\b\w+\.String\(\s*"listen"\s*,\s*"([^"\r\n]+):(\d{1,5})"', text):
                if 0 < int(match.group(2)) <= 65535:
                    ports.append({"port": int(match.group(2)), "scope": "management_listener_default", "source": reference(path, text, match.start())})
        entry["networkPorts"] = ports
        entry["sourceDependencies"] = [{"type": "postgresql", "evidence": root + "/db"}] if entry["migrations"]["ordered"] or entry["migrations"]["manualReview"] else []
        for dependency, pattern in (("oidc", "OIDC|JWKS"), ("kms", "KMS"), ("redis", "REDIS"), ("kafka", "KAFKA")):
            names = [item["name"] for item in entry["environmentVariables"] if re.search(pattern, item["name"])]
            if names:
                entry["sourceDependencies"].append({"type": dependency, "environmentReferences": names})
        db_name = "clinical" if name == "clinical-core" else chart.get(name, {}).get("db")
        if db_name:
            entry["database"]["chartProvisioning"] = {
                "database": "medicuria_" + db_name,
                "ownerRole": "medicuria_" + db_name + "_migrator",
                "runtimeRole": "medicuria_clinical_runtime" if name == "clinical-core" else chart[name]["role"],
                "source": {"path": "deploy/production/chart/medicuria/templates/migrations.yaml"},
                "verification": "chart_declaration_only",
            }
        deployables.append(entry)
    return deployables, libraries


# Builds the whole inventory. It says what is in the source and never that it was tested.
def scan_repository(root: Path | str) -> dict:
    root = Path(root).resolve()
    if Path(git(root, "rev-parse", "--show-toplevel")).resolve() != root:
        raise InventoryError("repository_root_required")
    paths, texts, excluded = source_files(root)
    chart = registry(texts)
    deployables, libraries = components(paths, texts, chart)
    acceptance_name = "registers/acceptance/platform.json"
    acceptance = json.loads(texts.get(acceptance_name, "{}"))
    stack_name = "registers/stack-stable-2026-11-06.json"
    stack = json.loads(texts.get(stack_name, "{}"))
    evidence = []
    for path in ("docs/authority/MEDICURIA_Platform_Architecture_v2.1.md", "docs/authority/MEDICURIA_UIUX_Master_v1.1.md", "docs/program/MEDICURIA_PROJECT_MEMORY_AND_VISION.md", "deploy/production/README.md", "deploy/production/REQUIRED_INPUTS.md", "deploy/production/KMS_PROVIDER_INTERFACE.md", "deploy/production/BACKUP_RESTORE_RUNBOOK.md"):
        if path in texts:
            evidence.append({"path": path, "sha256": hashlib.sha256((root / path).read_bytes()).hexdigest()})
    gaps = []
    for component in deployables:
        if component["kind"] not in {"mobile_client", "management_tool"} and not component["dockerfiles"]:
            gaps.append({"id": "image-build-" + component["name"], "status": "missing_source", "description": "No tracked Dockerfile found for this deployable", "path": component["path"]})
        if component["migrations"]["manualReview"]:
            gaps.append({"id": "migration-review-" + component["name"], "status": "review_required", "description": "SQL outside the production migrator V/R ordering requires explicit review", "paths": [item["path"] for item in component["migrations"]["manualReview"]]})
    for component in libraries:
        if component["kind"] == "database_authority":
            gaps.append({"id": "database-authority-" + component["name"], "status": "review_required", "description": "Database authority has no ordered deployable service contract", "path": component["path"]})
    infrastructure = []
    for path in paths:
        infrastructure_tool = path.startswith("tools/") and bool(re.search(r"m40_|migration.*gate|audit_postgres_migrations|check_duplicate_migration", Path(path).name))
        if (path.startswith("deploy/") or infrastructure_tool) and (Path(path).name.startswith("Dockerfile") or path.endswith((".yaml", ".yml", ".sh", ".json", ".md", ".py"))):
            infrastructure.append({"path": path, "profile": "synthetic_only" if path.startswith("deploy/synthetic/") else "production_source" if path.startswith("deploy/production/") else "source_unverified"})
    profile_sources = []
    for path, text in texts.items():
        if path.startswith("deploy/") and Path(path).suffix in {".yaml", ".yml", ".sh"}:
            for match in re.finditer(r"\b(?:profiles:|MEDICURIA_(?:DEPLOYMENT_)?PROFILE)", text):
                profile_sources.append(reference(path, text, match.start()))
    capabilities = []
    for name, pattern in (
        ("application_helm", r"^deploy/production/chart/[^/]+/Chart\.yaml$"),
        ("migration_orchestration", r"^deploy/production/images/migrator/.*\.sh$"),
        ("backup_recovery", r"^tools/m40_.*(?:backup|pitr|recovery|archive).*\.(?:py|sh)$"),
        ("operating_system_provisioning", r"^deploy/provisioning/.*\.(?:yml|yaml)$"),
        ("patroni", r"^deploy/.*patroni.*"),
        ("pgbackrest", r"^deploy/.*pgbackrest.*"),
        ("coordination", r"^deploy/.*etcd.*"),
        ("local_registry", r"^deploy/.*registry.*"),
        ("monitoring", r"^deploy/monitoring/.*"),
    ):
        matches = [path for path in paths if re.search(pattern, path)]
        capabilities.append({"id": name, "status": "source_present_verification_pending" if matches else "missing_dedicated_source", "sources": matches})
    return {
        "apiVersion": SCHEMA,
        "baseline": {"commit": git(root, "rev-parse", "HEAD"), "branch": git(root, "branch", "--show-current"), "trackedStatus": git(root, "status", "--porcelain=v1", "--untracked-files=no").splitlines(), "sourceAuthority": evidence},
        "collection": {"scannerVersion": SCANNER_VERSION, "trackedFilesOnly": True, "runtimeSecretValuesIncluded": False, "localEnvironmentRead": False, "sourceFileLimitBytes": MAX_SOURCE_BYTES, "excludedSources": excluded, "verification": "source_inventory_only"},
        "sourceCoverage": {"trackedPathCount": len(paths), "textSourceCount": len(texts), "binaryAndPrivateSourcesExcluded": True, "allRuntimeDependenciesVerified": False},
        "deployableServices": deployables,
        "sharedLibraries": libraries,
        "serviceDependencies": [{"service": component["name"], "buildDependencies": component["dependencies"], "runtimeDeclarations": component["sourceDependencies"]} for component in deployables],
        "productionRegistry": chart,
        "infrastructureComponents": infrastructure,
        "deploymentProfiles": {"declaredSourceReferences": profile_sources, "existingProductionChart": "deploy/production/chart/medicuria", "existingSyntheticStack": "deploy/synthetic/compose.yaml", "hardwareCapacityVerified": False},
        "missingDeploymentComponents": gaps,
        "deploymentCapabilities": capabilities,
        "productionReleaseGates": {"authority": acceptance_name, "hospitalProductionRelease": acceptance.get("hospitalProductionRelease", "UNKNOWN"), "gates": acceptance.get("gates", []), "issue71Modules": sorted(GATED_MODULES), "inventoryMayAuthorizeRelease": False},
        "securityRequirements": {"runtimeRoles": "restricted_non_owner_NOBYPASSRLS", "rls": "FORCE_RLS_actual_database_verification_required", "identity": "approved_local_OIDC_with_MFA_and_revocation", "keyCustody": "production_grade_KMS_required", "secrets": "references_only", "migrationExecution": "separate_reviewed_migrator_identity", "clinicalActivation": "independent_authorization_required"},
        "stackAuthority": {"path": stack_name, "productionJavaJdk": stack.get("productionJavaJdk"), "components": [{"component": item.get("component"), "version": item.get("version"), "status": item.get("status")} for item in stack.get("versions", [])]},
    }


def main(argv: list[str] | None = None) -> int:
    # Go and other subprocess callers consume UTF-8 JSON. Windows pipes otherwise
    # inherit a legacy code page and cannot encode source text such as EN/FR labels.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="strict")
    parser = argparse.ArgumentParser(description="Read-only Medicuria SEDM source inventory; never a deployment acceptance check")
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--output", type=Path, help="Write JSON to this path instead of standard output")
    args = parser.parse_args(argv)
    try:
        result = scan_repository(args.root)
        output = json.dumps(result, indent=2, ensure_ascii=False, sort_keys=True) + "\n"
        if args.output:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(output, encoding="utf-8")
        else:
            sys.stdout.write(output)
        return 0
    except (InventoryError, OSError, ValueError, subprocess.TimeoutExpired) as error:
        # Do not expose subprocess stderr, file contents or local environment.
        sys.stderr.write(json.dumps({"error": type(error).__name__, "code": "inventory_failed"}) + "\n")
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
