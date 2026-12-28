# SEDM source inventory

Run from the repository root with Python 3.12 or later and Git available.

```sh
python tools/deployment-manager/inventory/scan.py --root . --output inventory.json
python -m unittest discover -s tools/deployment-manager/tests -p test_inventory.py -v
```

The command reads Git-tracked source and writes a versioned JSON inventory. It makes no network connection, invokes no application service, and performs no database or infrastructure mutation. `baseline.json` is the inventory of the first reviewed commit. The package builder uses it only when no current inventory is given. Regenerate inventory for each deployment release because this snapshot does not follow later source changes.

The scanner uses the existing production Helm registry in `deploy/production/chart/medicuria/templates/_helpers.tpl`, the existing per-service Dockerfiles and build manifests, SQL declarations and migration paths. It includes Expo clients separately from server workloads. A product module is distinct from a deployable service. Service counts and library counts are derived from the current tracked source.

Scanner version 1.1.0 also discovers tracked Go modules under `tools/`. Modules with a real `package main` entry point are management deployables. Other Go modules remain shared libraries. Module paths, Go versions and direct/indirect dependency versions come from `go.mod`. Literal default `listen` flags provide source-referenced administration ports. Go test files are excluded from runtime environment references.

Tracked `META-INF/services` manifests identify Java SPI extensions, including provider interfaces and concrete provider class declarations. An SPI adapter remains a library loaded by its existing application contract. Nested extension sources are inventoried independently so their environment references do not become requirements of the enclosing management CLI. React applications under `apps/` with their own build entry are inventoried even when their output is static assets served by the management CLI.

`baseline.json` intentionally preserves the initial `215ba422aeb5a4d447d33738c3e06004d33f5bfd` audit. It is not regenerated to include the new manager. Run the scanner on the final committed checkout to discover its Go CLI, React assets and Java SPI adapters from tracked source.

| Required inventory item | JSON evidence |
|---|---|
| Deployable services | `deployableServices`, build manifests, entry points and Dockerfile paths |
| Shared libraries | `sharedLibraries`, including separate database-authority source |
| Service dependencies | `serviceDependencies`, declared build dependencies and PostgreSQL/OIDC/KMS references |
| Network ports | Per-component `networkPorts`, sourced from the production registry and Dockerfile EXPOSE |
| Database schemas | Per-component `database.schemas`, with source line references |
| Database ownership | `database.ownershipDeclarations` and `database.chartProvisioning` |
| Migration ordering | Per-component `migrations.ordered`, numerical version then runtime-authority phase |
| Required runtime secret references | `requiredSecretReferences`, names and source locations, with no values |
| Environment variables | `environmentVariables`, names and source locations |
| Container images | `images`, source locations and immutable-digest status |
| Deployment profiles | `deploymentProfiles`, existing production and synthetic sources |
| Infrastructure components | `infrastructureComponents`, including reusable M40 recovery and migration-gate tooling |
| Missing components | `missingDeploymentComponents` and `deploymentCapabilities` |
| Release gates | `productionReleaseGates`, copied from the existing acceptance register |
| Security and clinical authorization | `securityRequirements`, Issue #71 module references and independent release authority |

The collection includes source-authority SHA-256 values, exact baseline commit, branch, tracked working-tree status and explicit source exclusions. The schema is `medicuria.sedm.inventory.v1`. JSON serialization is stable for the same tracked files, file bytes, commit and tracked status. Raw migration-file SHA-256 digests include their original byte encoding and line endings.

## Interpretation and limits

An inventory records declarations. It cannot establish that a schema exists in a hospital database, a container is running, a key is recoverable, a backup can be restored, a permission is approved, or hardware capacity is sufficient. `FORCE ROW LEVEL SECURITY` statements are recorded as source declarations and require real restricted-role database verification. SQL using unqualified names can depend on runtime `search_path`; the scanner does not assume those names belong to a particular schema.

`migrations.ordered` describes source ordering only. Every item is marked ineligible for automatic execution. Files with quarantine names or source-only/DBA-review headers require restricted review. SQL outside the existing V/R naming convention is recorded under `manualReview`. Duplicate numerical versions are reported independently within migration and runtime-authority phases. The existing production migrator iterates V/R files, so deployment orchestration must check these inventory restrictions before invoking it.

Build dependencies are not a complete runtime dependency graph. Environment-name references identify declared PostgreSQL, OIDC and KMS requirements, with `allRuntimeDependenciesVerified` explicitly false. Runtime reachability, TLS, database ownership, image provenance and application readiness must be verified by their respective deployment checks. A missing dedicated source path for a capability does not establish that the capability is absent from a customer-managed infrastructure provider.

Only Git-tracked text source up to 2 MiB per file is read. Binary evidence, synthetic datasets, build output, all `.env*` files, symlinks and paths resolving outside the repository are excluded. Local environment variables and deployment secret stores are never queried. Required-secret detection is a name-based source inventory and does not prove that every runtime secret has been provisioned. Embedded source secrets require the repository's independent secret scanner and review.

The source inventory preserves the current clinical release denial and Issue #71 gates. It has no method to grant acceptance or enable a restricted module. New SEDM UI and CLI files do not add canonical clinical screens or domain modules.
