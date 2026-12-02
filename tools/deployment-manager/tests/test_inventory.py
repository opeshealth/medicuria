"""Executable source inventory regressions, using real temporary Git repositories."""

import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


MODULE_PATH = Path(__file__).resolve().parents[1] / "inventory" / "scan.py"
SPEC = importlib.util.spec_from_file_location("sedm_inventory", MODULE_PATH)
inventory = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(inventory)


class InventoryTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="medicuria-inventory-")
        self.root = Path(self.temp.name)
        self.git("init", "--quiet")
        self.write("README.md", "Synthetic deployment inventory fixture\n")
        self.write("services/example-core/Dockerfile", "FROM example.invalid/runtime@sha256:" + "a" * 64 + "\nEXPOSE 8989\n")
        self.write("services/example-core/pom.xml", '<project xmlns="http://maven.apache.org/POM/4.0.0"><groupId>org.medicuria</groupId><artifactId>example-core</artifactId><version>1.0</version><dependencies><dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId></dependency></dependencies></project>')
        self.write("services/example-core/src/main/resources/application.yml", "password: ${MEDICURIA_EXAMPLE_DB_PASSWORD}\nissuer: ${MEDICURIA_EXAMPLE_OIDC_ISSUER}\n")
        self.write("services/example-core/db/migration/V010__later.sql", "CREATE SCHEMA IF NOT EXISTS medicuria_example;\nCREATE ROLE medicuria_example_runtime NOLOGIN NOBYPASSRLS;\nALTER TABLE medicuria_example.records FORCE ROW LEVEL SECURITY;\nALTER SCHEMA medicuria_example OWNER TO medicuria_example_migrator;\n")
        self.write("services/example-core/db/migration/V002__earlier.sql", "SELECT 2;\r\n")
        self.write("services/example-core/db/runtime-authority/R001__access.sql", "SELECT 3;\n")
        self.write("services/identity/db/manual.sql", "-- Do not deploy without DBA review\nCREATE SCHEMA medicuria_identity;\n")
        self.write("packages/shared/package.json", '{"name":"@medicuria/shared","version":"1.0.0"}')
        self.write("registers/acceptance/platform.json", '{"hospitalProductionRelease":"DENIED","gates":[{"id":"clinical"}]}')
        self.commit()

    def tearDown(self):
        self.temp.cleanup()

    def git(self, *args):
        return subprocess.run(["git", "-C", str(self.root), *args], check=True, capture_output=True, text=True).stdout.strip()

    def write(self, path, text):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(text.encode("utf-8"))

    def commit(self):
        self.git("add", "--all")
        self.git("-c", "user.name=Synthetic test", "-c", "user.email=test@example.invalid", "commit", "--quiet", "-m", "Synthetic inventory fixture")

    def service(self, result):
        return next(item for item in result["deployableServices"] if item["name"] == "example-core")

    def test_inventory_uses_current_commit_and_discovers_services_and_libraries(self):
        result = inventory.scan_repository(self.root)
        self.assertEqual(self.git("rev-parse", "HEAD"), result["baseline"]["commit"])
        self.assertEqual(["example-core"], [item["name"] for item in result["deployableServices"]])
        self.assertEqual({"identity", "shared"}, {item["name"] for item in result["sharedLibraries"]})
        self.assertEqual(8989, self.service(result)["networkPorts"][0]["port"])
        self.assertTrue(self.service(result)["images"][0]["digestPinned"])

    def test_secret_values_and_untracked_content_are_never_collected(self):
        secret = "SYNTHETIC-NOT-A-CREDENTIAL-DO-NOT-COLLECT"
        self.write(".env", "MEDICURIA_DB_PASSWORD=" + secret)
        self.write("services/example-core/untracked.java", "MEDICURIA_UNTRACKED_PASSWORD=" + secret)
        self.write("services/example-core/.env.production", "MEDICURIA_TRACKED_PASSWORD=" + secret)
        self.commit()
        # An untracked source file is excluded even when under a deployable root.
        self.write("services/example-core/untracked2.java", "MEDICURIA_UNTRACKED_2_PASSWORD=" + secret)
        result = inventory.scan_repository(self.root)
        output = json.dumps(result)
        self.assertNotIn(secret, output)
        self.assertNotIn("MEDICURIA_TRACKED_PASSWORD", output)
        self.assertNotIn("MEDICURIA_UNTRACKED_2_PASSWORD", output)
        refs = self.service(result)["requiredSecretReferences"]
        self.assertIn("MEDICURIA_EXAMPLE_DB_PASSWORD", [item["name"] for item in refs])
        self.assertFalse(result["collection"]["runtimeSecretValuesIncluded"])

    def test_migrations_order_numerically_then_runtime_authority_and_hash_raw_bytes(self):
        service = self.service(inventory.scan_repository(self.root))
        ordered = service["migrations"]["ordered"]
        self.assertEqual(["V002__earlier.sql", "V010__later.sql", "R001__access.sql"], [Path(item["path"]).name for item in ordered])
        self.assertEqual(hashlib.sha256((self.root / ordered[0]["path"]).read_bytes()).hexdigest(), ordered[0]["sha256"])
        self.assertFalse(service["migrations"]["automaticExecutionAuthorized"])

    def test_quarantined_migration_requires_restricted_review(self):
        self.write("services/example-core/db/migration/V011__clinical_quarantine.sql", "-- Source-only, NOT applied\nSELECT 4;\n")
        self.commit()
        service = self.service(inventory.scan_repository(self.root))
        restricted = next(item for item in service["migrations"]["ordered"] if item["version"] == 11)
        self.assertEqual("restricted_review_required", restricted["authorization"])
        self.assertFalse(restricted["eligibleForAutomaticExecution"])

    def test_duplicate_migration_versions_are_reported(self):
        self.write("services/example-core/db/migration/V002__collision.sql", "SELECT 5;\n")
        self.commit()
        duplicate = self.service(inventory.scan_repository(self.root))["migrations"]["duplicateVersions"]
        self.assertEqual(2, duplicate[0]["version"])
        self.assertEqual(2, len(duplicate[0]["paths"]))

    def test_sql_ownership_and_force_rls_are_declarations_not_runtime_assertions(self):
        result = inventory.scan_repository(self.root)
        database = self.service(result)["database"]
        self.assertEqual("medicuria_example", database["schemas"][0]["name"])
        self.assertEqual("medicuria_example_migrator", database["ownershipDeclarations"][0]["owner"])
        self.assertEqual("medicuria_example.records", database["forceRlsDeclarations"][0]["table"])
        self.assertEqual("source_declarations_only_database_verification_required", database["verification"])
        self.assertEqual("DENIED", result["productionReleaseGates"]["hospitalProductionRelease"])
        self.assertFalse(result["productionReleaseGates"]["inventoryMayAuthorizeRelease"])

    def test_existing_helm_registry_controls_service_runtime_database_and_gates(self):
        self.write("deploy/production/chart/medicuria/templates/_helpers.tpl", '{{- define "medicuria.registry" -}}\nexample-core: {prefix: EXAMPLE, port: 8989, db: example, role: medicuria_example_runtime, gates: [M13]}\n{{- end -}}\n')
        self.commit()
        service = self.service(inventory.scan_repository(self.root))
        self.assertEqual(["M13"], service["productionChart"]["gatedModules"])
        self.assertEqual("medicuria_example_migrator", service["database"]["chartProvisioning"]["ownerRole"])
        self.assertEqual("medicuria_example_runtime", service["database"]["chartProvisioning"]["runtimeRole"])

    def test_non_repository_fails_without_exposing_local_content(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(inventory.InventoryError):
                inventory.scan_repository(Path(directory))

    def test_nested_directory_cannot_silently_change_inventory_scope(self):
        with self.assertRaises(inventory.InventoryError):
            inventory.scan_repository(self.root / "services")

    def test_cli_pipe_always_emits_utf8_even_with_ascii_parent_encoding(self):
        self.write("registers/acceptance/platform.json", json.dumps({"hospitalProductionRelease": "DENIED", "gates": [{"id": "fr", "description": "Français → vérification"}]}, ensure_ascii=False))
        self.commit()
        environment = dict(os.environ, PYTHONIOENCODING="ascii")
        process = subprocess.run([sys.executable, str(MODULE_PATH), "--root", str(self.root)], capture_output=True, env=environment, timeout=30)
        self.assertEqual(0, process.returncode, process.stderr.decode("utf-8", errors="replace"))
        result = json.loads(process.stdout.decode("utf-8"))
        self.assertEqual("Français → vérification", result["productionReleaseGates"]["gates"][0]["description"])

    def test_go_management_module_and_listener_are_derived_from_source(self):
        self.write("tools/sample-manager/go.mod", "module example.invalid/hospital/manager\n\ngo 1.27.0\n\nrequire (\n example.invalid/schema v1.2.3\n example.invalid/encoding v2.0.1 // indirect\n)\nrequire example.invalid/other v3.1.0\n")
        self.write("tools/sample-manager/cmd/manager/main.go", 'package main\nfunc main() { flags.String("listen", "127.0.0.1:9876", "local administration"); _ = os.Getenv("MEDICURIA_MANAGER_RESOURCE_ROOT") }\n')
        self.write("tools/sample-manager/internal/runtime_test.go", 'package manager\nfunc TestFixture() { os.Getenv("MEDICURIA_TEST_ONLY_PASSWORD") }\n')
        self.commit()
        result = inventory.scan_repository(self.root)
        manager = next(item for item in result["deployableServices"] if item["path"] == "tools/sample-manager")
        self.assertEqual("management_tool", manager["kind"])
        self.assertEqual("example.invalid/hospital/manager", manager["build"]["modulePath"])
        self.assertEqual("1.27.0", manager["build"]["goVersion"])
        self.assertEqual({"example.invalid/schema", "example.invalid/encoding", "example.invalid/other"}, {item["module"] for item in manager["dependencies"]})
        self.assertEqual("indirect", next(item["scope"] for item in manager["dependencies"] if item["module"] == "example.invalid/encoding"))
        self.assertEqual(9876, manager["networkPorts"][0]["port"])
        self.assertIn("MEDICURIA_MANAGER_RESOURCE_ROOT", [item["name"] for item in manager["environmentVariables"]])
        self.assertNotIn("MEDICURIA_TEST_ONLY_PASSWORD", json.dumps(manager))
        self.assertNotIn("image-build-sample-manager", [item["id"] for item in result["missingDeploymentComponents"]])

    def test_go_library_is_not_counted_as_a_deployable_service(self):
        self.write("tools/shared-helper/go.mod", "module example.invalid/shared/helper\ngo 1.27.0\n")
        self.write("tools/shared-helper/helper.go", "package helper\nfunc Help() {}\n")
        self.commit()
        result = inventory.scan_repository(self.root)
        helper = next(item for item in result["sharedLibraries"] if item["path"] == "tools/shared-helper")
        self.assertEqual("shared_library", helper["kind"])
        self.assertFalse(any(item["path"] == "tools/shared-helper" for item in result["deployableServices"]))

    def test_java_spi_extension_is_a_library_with_its_actual_contract(self):
        module = "tools/sample-manager"
        self.write(module + "/go.mod", "module example.invalid/hospital/manager\ngo 1.27.0\n")
        self.write(module + "/cmd/manager/main.go", "package main\nfunc main() {}\n")
        extension = module + "/kms-adapter"
        self.write(extension + "/src/main/resources/META-INF/services/org.medicuria.production.ClinicalKmsProvider$Factory", "# Synthetic provider fixture\norg.medicuria.fixture.LocalProviderFactory\n")
        self.write(extension + "/src/main/java/org/medicuria/fixture/LocalProviderFactory.java", 'class LocalProviderFactory { String reference = System.getenv("MEDICURIA_KMS_CREDENTIAL_FILE"); }')
        self.commit()
        result = inventory.scan_repository(self.root)
        adapter = next(item for item in result["sharedLibraries"] if item["path"] == extension)
        self.assertEqual("java_spi_extension", adapter["kind"])
        contract = adapter["providerContracts"][0]
        self.assertEqual("org.medicuria.production.ClinicalKmsProvider$Factory", contract["interface"])
        self.assertEqual("org.medicuria.fixture.LocalProviderFactory", contract["providers"][0]["class"])
        self.assertEqual("MEDICURIA_KMS_CREDENTIAL_FILE", adapter["requiredSecretReferences"][0]["name"])
        manager = next(item for item in result["deployableServices"] if item["path"] == module)
        self.assertNotIn("MEDICURIA_KMS_CREDENTIAL_FILE", json.dumps(manager))

    def test_react_management_assets_are_discovered_without_a_next_server(self):
        self.write("apps/management-ui/package.json", json.dumps({"name": "@medicuria/management-ui", "scripts": {"build": "node build.cjs"}, "dependencies": {"react": "19.3.1", "react-dom": "19.3.1"}}))
        self.commit()
        result = inventory.scan_repository(self.root)
        app = next(item for item in result["deployableServices"] if item["path"] == "apps/management-ui")
        self.assertEqual("web", app["kind"])
        self.assertFalse(any(item["path"] == "apps/management-ui" for item in result["sharedLibraries"]))


if __name__ == "__main__":
    unittest.main()
