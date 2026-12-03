# MASTER IMPLEMENTATION INSTRUCTION
## MEDICURIA Enterprise Deployment Manager (SEDM)

### 1. Project mandate

Design, implement, integrate, test and document a production-grade automated installation, deployment, configuration, maintenance, upgrade, backup, recovery and infrastructure management system for MEDICURIA.

**Repository:** https://github.com/Opesware-Technologies/medicuria

MEDICURIA is an independent, standalone Integrated Health Information System (IHIS) intended for single-hospital deployments. It is NOT MEDICABRIA and is NOT a SaaS product.

It must support:

- On-premises hospital deployment.
- Privately hosted off-premises deployment.
- Customer-owned cloud infrastructure.
- Dedicated physical servers.
- Virtualized infrastructure.
- Internet-connected environments.
- Fully disconnected and air-gapped environments.
- Single-server installations.
- Multi-server high-availability installations.
- Hybrid infrastructure where explicitly configured.

The deployment manager must be called **MEDICURIA Enterprise Deployment Manager (SEDM)**.

### 2. Non-negotiable implementation rules

This is an enhancement of the existing MEDICURIA platform.

You must:

- Inspect the complete existing repository before implementing anything.
- Identify existing deployment infrastructure, modules, services, configurations, migrations and security controls.
- Reuse and extend existing components wherever possible.
- Preserve all existing functionality.
- Preserve all 40 canonical modules and 261 canonical screens.
- Preserve existing APIs, database schemas, clinical invariants, access controls and workflows.
- Never delete, overwrite or unnecessarily rewrite existing implementations.
- Never introduce duplicate competing implementations.
- Never disable clinical release restrictions to make deployment succeed.
- Never bypass authentication, encryption, RLS, authorization or other security controls.
- Never fabricate test results or production readiness claims.
- Never use real patient data in automated development or integration tests.
- Never embed credentials or encryption keys in source code.
- Never deploy to an existing production server without explicit authorization.
- Never force-push or discard existing branches.
- Never modify MEDICABRIA or unrelated repositories.

If existing architecture conflicts with a proposed implementation, preserve the authoritative MEDICURIA architecture and document the required integration decision.

### 3. Initial repository audit

Before development, inspect:

- `AGENTS.md`
- `README.md`
- `docs/authority/`
- `docs/program/`
- `deploy/production/`
- `deploy/synthetic/`
- `services/`
- `apps/`
- `packages/`
- `contracts/`
- `registers/`
- `registers/acceptance/`
- `.github/workflows/`
- Existing database migrations.
- Existing Dockerfiles.
- Existing Helm charts.
- Existing installation and deployment scripts.
- Existing infrastructure test suites.

Produce a machine-readable inventory of:

1. All deployable services.
2. Shared libraries.
3. Service dependencies.
4. Network ports.
5. Database schemas.
6. Database ownership.
7. Database migration ordering.
8. Required runtime secrets.
9. Environment variables.
10. Container images.
11. Supported deployment profiles.
12. Existing infrastructure components.
13. Missing deployment components.
14. Production release gates.
15. Security and clinical authorization requirements.

Do not hardcode historical service counts. Derive the actual inventory from the current repository.

Record the baseline Git commit SHA and repository status.

### 4. Technology architecture

Retain the existing MEDICURIA technology architecture.

Primary platform technologies:

- Java 25.
- Spring Boot, using the repository's authoritative version.
- PostgreSQL, using the repository's authoritative version.
- JDBC.
- Next.js.
- React.
- TypeScript.
- Expo and React Native.
- Docker or compatible OCI container runtime.
- Kubernetes.
- Helm.
- OpenAPI.

For SEDM, evaluate and implement:

- Go for a portable installation and infrastructure-management CLI.
- React and TypeScript for the local management interface.
- Ansible for repeatable operating-system and infrastructure provisioning.
- Helm for application installation.
- K3s as a candidate lightweight Kubernetes distribution, subject to compatibility testing.
- PostgreSQL streaming replication.
- Patroni for database high availability.
- etcd for distributed coordination.
- HAProxy or an equivalent redundant endpoint-routing solution.
- pgBackRest for database backup and recovery.
- Prometheus for metrics.
- Grafana for observability.
- OpenTelemetry for telemetry integration.
- Local OCI container registry for offline installations.
- A supported local OIDC identity provider.
- A production-grade local KMS or HSM integration.

Use stable, compatible and explicitly pinned versions.

Do not introduce all technologies blindly. Reuse existing MEDICURIA infrastructure and document every new dependency.

### 5. Deployment profiles

Implement the following deployment profiles.

#### Profile A — Standalone Standard

- One physical server or virtual machine.
- Local PostgreSQL.
- All required MEDICURIA application services.
- Local authentication.
- Local encryption-key management.
- Independent backup storage.
- Local monitoring.
- Local network access.
- No mandatory internet dependency.

#### Profile B — Enterprise High Availability

- Two primary workload-capable servers.
- Independent coordination infrastructure providing quorum.
- PostgreSQL primary and standby replication.
- Safe database failover.
- Redundant application endpoints.
- Independent backup storage.
- Automatic health monitoring.
- Controlled node maintenance.
- Internet-independent hospital operations.

Explicitly document the availability and durability trade-offs of two database nodes.

#### Profile C — Mission-Critical Hospital

- At least three appropriately sized nodes.
- Distributed control-plane quorum.
- Redundant application replicas.
- PostgreSQL high availability.
- Replicated supporting infrastructure.
- Redundant networking.
- Independent backups.
- Disaster recovery.
- Rolling upgrades.
- Capacity monitoring.

#### Profile D — Private Cloud

- Customer-owned or dedicated cloud infrastructure.
- Single-hospital isolation.
- Private networking.
- Secure remote access.
- Encrypted communications.
- Dedicated database infrastructure.
- Backup and disaster recovery.

Do not introduce SaaS multi-tenancy or centralized SaaS billing.

#### Profile E — Air-Gapped Deployment

- Fully offline installation.
- Local container registry.
- Local package repositories or bundled packages.
- Local DNS and time synchronization.
- Local authentication and authorization.
- Local KMS.
- Local database.
- Local observability.
- Signed offline upgrade packages.
- No mandatory external network communication.

### 6. Hardware discovery and prerequisite validation

Build automated infrastructure discovery and validation.

Detect:

- CPU manufacturer and architecture.
- CPU cores and threads.
- Available memory.
- Disk capacity.
- Disk type.
- RAID configuration where supported.
- Filesystem type.
- Network interfaces.
- Network link speeds.
- Operating system and version.
- Virtualization environment.
- Container runtime.
- Available ports.
- DNS resolution.
- Time synchronization.
- Internet availability.
- Local registry availability.
- Backup destination accessibility.
- Hardware health where supported.

Provide support and validation for:

- HPE ProLiant Gen10, Gen10 Plus, Gen11 and newer supported generations.
- Dell PowerEdge.
- Lenovo ThinkSystem.
- Generic x86-64 enterprise servers.
- Supported virtual machines.

Where supported, integrate read-only hardware inventory and health monitoring through Redfish and vendor management interfaces such as HPE iLO.

Never change RAID configuration, format disks or alter firmware automatically without explicit administrator approval.

Produce a prerequisite report containing:

- Passed checks.
- Failed checks.
- Warnings.
- Blocking issues.
- Recommended remediation.
- Estimated available capacity.
- Supported deployment profiles.

Do not treat hardware discovery as proof of sufficient clinical workload capacity.

### 7. Graphical installation wizard

Build a secure local web-based installation wizard.

The administrator must be guided through:

1. Welcome and installation introduction.
2. Hardware discovery.
3. System prerequisite checks.
4. Deployment profile selection.
5. Hospital information.
6. Network configuration.
7. Server registration.
8. Database configuration.
9. Identity configuration.
10. Encryption-key management.
11. Storage configuration.
12. Backup configuration.
13. High-availability configuration.
14. Module selection.
15. Installation review.
16. Installation execution.
17. Service health verification.
18. Synthetic workflow verification.
19. Production acceptance status.
20. Installation summary and handover.

Every installation step must have:

- Current status.
- Progress indicators.
- Validation results.
- Sanitized execution logs.
- Error explanations.
- Recovery instructions.
- Safe retry functionality.
- Cancellation handling.
- Resumable checkpoints.

Bind the initial setup interface to a restricted administrative interface by default.

Require secure administrator authentication and a short-lived bootstrap credential.

Disable or lock the initial installation wizard after successful commissioning.

### 8. Command-line interface

Provide a portable CLI called `medicuriactl`.

Implement commands equivalent to:

```bash
medicuriactl version
medicuriactl doctor
medicuriactl inventory
medicuriactl preflight
medicuriactl init
medicuriactl plan
medicuriactl install
medicuriactl status
medicuriactl health
medicuriactl services list
medicuriactl services inspect
medicuriactl services restart
medicuriactl nodes list
medicuriactl nodes inspect
medicuriactl nodes add
medicuriactl nodes drain
medicuriactl database status
medicuriactl database verify
medicuriactl database replication
medicuriactl database failover plan
medicuriactl database failover execute
medicuriactl backup create
medicuriactl backup list
medicuriactl backup verify
medicuriactl restore plan
medicuriactl restore execute
medicuriactl upgrade plan
medicuriactl upgrade execute
medicuriactl rollback plan
medicuriactl rollback execute
medicuriactl security audit
medicuriactl security certificates
medicuriactl security rotate
medicuriactl diagnostics
medicuriactl support bundle
medicuriactl offline bundle build
medicuriactl offline bundle verify
medicuriactl offline bundle import
medicuriactl acceptance status
medicuriactl acceptance verify
```

Implement:

- Machine-readable JSON output.
- Human-readable output.
- Dry-run support.
- Structured logging.
- Secure secret references.
- Meaningful exit codes.
- Noninteractive installation.
- Idempotent execution.
- Operation locking.
- Resumable installation state.
- Explicit authorization for destructive operations.

No destructive command may execute merely because it was included in a deployment plan.

### 9. Declarative configuration

Provide a versioned deployment specification.

Example:

```yaml
apiVersion: deployment.medicuria.io/v1
kind: HospitalDeployment

metadata:
  name: hospital-installation

spec:
  profile: enterprise-ha

  hospital:
    name: Example Hospital
    country: CM
    timezone: Africa/Douala
    defaultLanguage: en
    supportedLanguages:
      - en
      - fr

  network:
    hostname: medicuria.hospital.example
    internetRequired: false
    applicationEndpoint: 10.10.40.100
    databaseEndpoint: 10.10.40.101
    tlsEnabled: true

  nodes:
    - name: medicuria-primary
      address: 10.10.40.11
      roles:
        - application
        - database

    - name: medicuria-secondary
      address: 10.10.40.12
      roles:
        - application
        - database

    - name: medicuria-coordinator
      address: 10.10.40.13
      roles:
        - coordination

  database:
    engine: postgresql
    version: "18.6"
    replicationEnabled: true
    highAvailability: true

  security:
    oidcEnabled: true
    kmsRequired: true
    tlsRequired: true
    secretProvider: local-secret-store

  backups:
    enabled: true
    continuousWalArchiving: true
    fullBackupSchedule: "0 2 * * 0"
    incrementalBackupSchedule: "0 2 * * 1-6"
    encryptionRequired: true
    restoreVerificationRequired: true

  observability:
    metricsEnabled: true
    alertingEnabled: true
    auditEnabled: true

  release:
    channel: stable
    requireSignedArtifacts: true
    clinicalReleaseAuthorized: false
```

This is an illustrative configuration, not an instruction to override existing versions or deployment authority.

Implement:

- JSON Schema validation.
- Configuration versioning.
- Configuration migration.
- Dependency validation.
- Secure configuration defaults.
- Configuration change auditing.
- Environment-specific overrides.
- Secret references rather than embedded secrets.
- Explicit rejection of invalid combinations.

### 10. Automated operating system provisioning

Support approved Linux distributions, initially prioritizing Ubuntu Server LTS.

Implement:

- Operating-system prerequisite validation.
- Package installation.
- User and group provisioning.
- SSH hardening.
- Firewall configuration.
- Time synchronization.
- Hostname configuration.
- Internal DNS integration.
- Container runtime installation.
- Storage mount preparation.
- Required kernel configuration.
- Service startup configuration.
- Security baseline verification.

Use repeatable and idempotent provisioning.

Preserve existing server configurations unless modification is authorized.

Support offline package installation.

Do not require administrators to disable operating-system security mechanisms.

### 11. Kubernetes and application orchestration

Implement:

- Cluster initialization.
- Node registration.
- Control-plane quorum validation.
- Container runtime configuration.
- Local image registry integration.
- Ingress configuration.
- TLS certificate management.
- Storage class validation.
- Persistent-volume provisioning.
- Network policies.
- Resource requests and limits.
- Startup, readiness and liveness probes.
- Pod disruption budgets where applicable.
- Controlled rolling updates.
- Scheduling restrictions.
- Node affinity.
- Service dependency verification.

Reuse the existing Helm charts in `deploy/production/`.

Do not replace them unnecessarily.

Validate every existing application service and deployment dependency.

Every workload must report meaningful health status.

### 12. PostgreSQL deployment manager

Implement automated PostgreSQL infrastructure management.

Include:

- PostgreSQL installation.
- Database initialization.
- Database creation.
- Schema provisioning.
- Migration orchestration.
- Database role creation.
- Restricted runtime roles.
- TLS configuration.
- Connection security.
- PostgreSQL configuration validation.
- Connection pooling where appropriate.
- Database integrity verification.
- Database performance monitoring.
- Storage monitoring.
- Transaction monitoring.
- Replication monitoring.
- Backup and recovery integration.
- Database upgrade planning.

Preserve all existing:

- RLS policies.
- Database ownership restrictions.
- Audit requirements.
- Clinical safety constraints.
- Transactional outbox behavior.
- Idempotency mechanisms.
- Clinical persistence invariants.

Never run application services using unrestricted PostgreSQL superuser credentials.

Do not automatically apply quarantined migrations.

Require the existing review and authorization process for restricted database migrations.

### 13. High availability and failover manager

Implement high availability for the entire MEDICURIA installation, not only PostgreSQL.

Include:

- PostgreSQL streaming replication.
- Replication lag monitoring.
- Patroni-based leader election.
- Distributed coordination.
- Quorum validation.
- Primary health detection.
- Standby health detection.
- Safe primary fencing.
- Split-brain prevention.
- Controlled failover.
- Controlled switchover.
- Application reconnection.
- Endpoint failover.
- Failed-node recovery.
- Replica rebuilding.
- Maintenance mode.
- Failback planning.

Support failure scenarios including:

- Primary server hardware failure.
- PostgreSQL process failure.
- Network partition.
- Storage failure.
- Power loss.
- Application service failure.
- Coordination node failure.
- Authentication service failure.
- KMS unavailability.
- Supporting infrastructure failure.

Define explicit synchronous and asynchronous replication policies.

Never promote a stale or unauthorized replica merely to restore availability.

Measure actual:

- Recovery Point Objective (RPO).
- Recovery Time Objective (RTO).
- Replication delay.
- Application recovery time.
- Transaction integrity.

Do not claim zero downtime or zero data loss without supporting evidence.

### 14. Backup and disaster recovery manager

Implement comprehensive backup management.

Protect:

- PostgreSQL databases.
- WAL archives.
- Clinical documents.
- Medical attachments.
- Imaging storage where applicable.
- Identity configurations.
- Audit records.
- Deployment configurations.
- Application secrets through approved secure recovery procedures.
- Encryption-key recovery material according to the applicable custody policy.

Support:

- Full backups.
- Incremental backups.
- Differential backups where supported.
- Point-in-time recovery.
- Scheduled backups.
- Manual backups.
- Encrypted backups.
- Local NAS storage.
- Independent backup servers.
- Optional S3-compatible storage.
- Offline removable-media workflows.
- Retention policies.
- Backup immutability where supported.
- Backup integrity verification.
- Restore testing.
- Disaster recovery rehearsals.

Never classify an untested backup as recoverable.

Restore into an isolated environment before replacing an operational database.

Require explicit confirmation and recovery planning for production restoration.

### 15. Offline installation and upgrades

Implement an offline distribution package.

The package must contain all approved required components:

- SEDM installer.
- Operating-system dependency packages.
- Kubernetes binaries and images.
- Container runtime dependencies.
- MEDICURIA container images.
- PostgreSQL components.
- Database extensions.
- Database migrations.
- Helm charts.
- Local registry components.
- Identity components.
- KMS integration.
- Monitoring components.
- Backup utilities.
- Configuration schemas.
- Installation documentation.
- Software bill of materials.
- Cryptographic checksums.
- Digital signatures.
- License notices.
- Release manifest.

Support transfer through encrypted removable storage.

The manager must verify package integrity and signature authenticity before installation.

Implement offline upgrades with:

- Compatibility checking.
- Release verification.
- Backup verification.
- Migration planning.
- Maintenance-window management.
- Controlled installation.
- Post-upgrade validation.
- Rollback eligibility assessment.

Do not require a permanent internet connection, external license server, remote DNS or cloud authentication for normal hospital operations.

### 16. Hospital onboarding and configuration

Integrate with the existing hospital configuration module.

Support:

- Hospital name and identification.
- Country and location.
- Time zone.
- Default language.
- English and French.
- Departments.
- Wards.
- Consultation rooms.
- Laboratories.
- Pharmacies.
- Operating theatres.
- Bed configuration.
- Emergency departments.
- Administrative departments.
- User roles.
- Workforce privileges.
- Facility-specific clinical governance.
- Currency.
- Authorized financial and payroll configuration.

Do not invent clinical rules, statutory payroll rates or regulatory configurations.

Capture approved local values from authorized administrators.

### 17. Enterprise deployment dashboard

Build a professional local infrastructure management dashboard.

Required navigation:

- Overview.
- Installation.
- Infrastructure.
- Servers and nodes.
- Application services.
- Database.
- Replication.
- High availability.
- Storage.
- Backups.
- Disaster recovery.
- Network.
- Security.
- Certificates.
- Identity.
- Encryption keys.
- Updates.
- Audit logs.
- Alerts.
- Acceptance.
- Diagnostics.
- Settings.

The overview must prioritize actionable operational tasks before secondary statistics.

Display:

- Overall system health.
- Active deployment profile.
- Active application version.
- Current release status.
- Server availability.
- CPU utilization.
- Memory utilization.
- Storage utilization.
- Database status.
- Replication status.
- Replication lag.
- Backup status.
- Last verified restoration.
- Failed services.
- Certificate expiration.
- Security alerts.
- Pending updates.
- Clinical release restrictions.
- Network connectivity.
- Offline readiness.

Use the existing MEDICURIA visual design authority.

Requirements:

- Clean enterprise UI.
- Lucide icons.
- Responsive design.
- No glow.
- No color collisions.
- No unnecessary animations.
- Clear information hierarchy.
- Accessible contrast.
- English and French.
- Keyboard accessibility.
- Meaningful empty and error states.

Never expose patient records or sensitive clinical information in infrastructure dashboards.

### 18. Security and access control

Implement dedicated deployment-management permissions.

Suggested roles:

- Infrastructure administrator.
- Deployment operator.
- Database administrator.
- Security administrator.
- Backup operator.
- Maintenance operator.
- Read-only auditor.
- Hospital IT manager.
- Release approver.

Implement:

- RBAC.
- Least privilege.
- Strong authentication.
- MFA through the approved identity infrastructure.
- Secure session management.
- TLS.
- Secret rotation.
- Certificate rotation.
- Administrative action auditing.
- Maker-checker approval for critical operations.
- Secure bootstrap procedures.
- Network restrictions.
- Protection against command injection.
- Protection against path traversal.
- Protection against unauthorized remote execution.
- Protection against insecure file uploads.
- CSRF protection.
- API authorization.
- Rate limiting where appropriate.
- Sensitive log redaction.

Privileged host operations must run through a narrowly scoped execution agent with an explicit operation allow-list.

Do not expose an arbitrary shell-execution API.

Separate infrastructure permissions from clinical permissions.

Infrastructure administrators must not automatically receive access to patient medical records.

### 19. Production key management

Resolve the existing production KMS integration requirement.

Implement and test a production-grade provider compatible with the existing MEDICURIA key-management interface.

Support:

- Local key custody.
- Offline operation.
- Key generation.
- Key identifiers.
- Key rotation.
- Key versioning.
- Key access auditing.
- Encryption and decryption authorization.
- Key recovery procedures.
- Optional HSM integration.
- Secure key backup.
- Controlled recovery access.

Never substitute hardcoded development keys or synthetic providers for production key management.

The application must fail securely when required cryptographic services are unavailable.

### 20. Updates and release management

Implement:

- Installed-version discovery.
- Signed release manifests.
- Component compatibility matrices.
- Upgrade dependency validation.
- Database migration previews.
- Backup prerequisites.
- Rolling upgrades where safe.
- Maintenance-mode orchestration.
- Health verification.
- Upgrade audit trails.
- Failed-upgrade recovery.
- Release history.

Support rollback only when database schema and data compatibility permit it.

For irreversible migrations, require an approved forward-recovery or restoration plan.

Never perform unattended major upgrades on a live hospital installation.

### 21. Observability and infrastructure monitoring

Integrate with existing telemetry infrastructure.

Monitor:

- Application uptime.
- HTTP availability.
- API error rates.
- Response times.
- Database connections.
- Database transaction latency.
- Replication lag.
- Storage consumption.
- CPU.
- RAM.
- Network interfaces.
- Container health.
- Queue backlogs.
- Event processing.
- Backup success and failure.
- Certificate expiration.
- Identity service availability.
- KMS availability.
- Hardware health.
- Power and temperature information where supported.

Provide local alerts that remain available without internet access.

Optional email or SMS notifications may be configured but must not become mandatory dependencies.

Do not include patient identifiers or clinical content in telemetry.

### 22. Medical device and hospital peripheral readiness

Provide infrastructure validation for authorized integrations with:

- Laboratory analyzers.
- Radiology systems.
- DICOM/PACS infrastructure.
- Barcode scanners.
- Label printers.
- Receipt printers.
- Document scanners.
- Biometric attendance devices.
- Bedside devices.
- Other approved hospital peripherals.

Only activate integrations that already exist or are separately implemented and validated.

Do not claim universal medical device compatibility.

Provide network connectivity diagnostics, driver compatibility checks and integration status.

### 23. Support and diagnostics

Implement a diagnostic and support system.

Provide:

- Sanitized service logs.
- Infrastructure inventory.
- Configuration validation.
- Dependency reports.
- Network diagnostics.
- Database diagnostics.
- Backup diagnostics.
- Replication diagnostics.
- Container diagnostics.
- Installation failure reports.
- Upgrade failure reports.
- Acceptance status reports.

Generate an encrypted or appropriately sanitized support bundle.

Exclude:

- Patient medical records.
- Passwords.
- Access tokens.
- Private keys.
- Unredacted environment secrets.
- Sensitive employee information.

Remote support must be explicitly authorized, time-limited, audited and disabled by default.

### 24. Installation state and execution engine

Implement a durable operation state machine.

Required operation states:

- PLANNED
- VALIDATING
- AWAITING_APPROVAL
- RUNNING
- PAUSED
- FAILED
- RETRYING
- RECOVERING
- ROLLING_BACK
- COMPLETED
- CANCELLED
- REQUIRES_INTERVENTION

Every operation must have:

- Unique operation identifier.
- Authorized initiating actor.
- Configuration fingerprint.
- Execution plan.
- Dependency graph.
- Checkpoint history.
- Start and completion timestamps.
- Sanitized logs.
- Error information.
- Retry policy.
- Recovery policy.
- Approval records.
- Audit records.

Ensure installation remains recoverable after interruption, reboot or process failure.

Do not repeatedly perform completed destructive steps during resumed execution.

### 25. Packaging and deliverables

Provide the following release artifacts:

```text
medicuria-deployment-manager-linux-amd64
medicuria-deployment-manager-checksums.txt
medicuria-deployment-manager-signature
medicuria-offline-bundle.tar.zst
medicuria-offline-bundle-signature
medicuria-deployment-manifest.json
medicuria-hospital-values.example.yaml
medicuria-deployment-schema.json
medicuria-software-bill-of-materials.json
```

Suggested repository structure:

```text
tools/deployment-manager/
  cmd/
  internal/
    discovery/
    preflight/
    planner/
    executor/
    state/
    security/
    inventory/
    provisioning/
    kubernetes/
    database/
    replication/
    failover/
    backup/
    recovery/
    networking/
    registry/
    offline/
    release/
    upgrade/
    diagnostics/
    audit/
    acceptance/
  api/
  schemas/
  tests/

apps/deployment-manager/
  components/
  pages/
  lib/
  tests/

deploy/
  production/
  synthetic/
  installer/
  profiles/
  provisioning/
  offline/
  ha/
  monitoring/
  recovery/

docs/deployment-manager/
  architecture/
  installation/
  operations/
  security/
  troubleshooting/
  disaster-recovery/
  acceptance/
```

This structure is proposed. Adapt it to existing repository conventions without creating unnecessary duplication.

### 26. Automated testing requirements

Implement and execute:

- Unit tests.
- API contract tests.
- Configuration validation tests.
- Installation engine tests.
- Idempotency tests.
- Operating-system provisioning tests.
- PostgreSQL integration tests.
- Database migration tests.
- RLS verification tests.
- Container build tests.
- Helm lint and rendering tests.
- Kubernetes integration tests.
- Identity integration tests.
- KMS integration tests.
- Backup integrity tests.
- Restore tests.
- Failover tests.
- Network partition tests.
- Interrupted-installation recovery tests.
- Offline installation tests.
- Offline upgrade tests.
- Rollback tests.
- Permission tests.
- Security tests.
- UI browser tests.
- Accessibility tests.
- Load tests.
- End-to-end synthetic hospital workflow tests.

Test an installation with all internet egress blocked.

Verify that normal approved local workflows remain functional.

Never count mocks as live infrastructure verification.

Record actual test commands, results, exit codes, environments and immutable commit references.

### 27. Production acceptance and commissioning

The deployment manager must distinguish:

- Software installed.
- Infrastructure healthy.
- Services started.
- Engineering tests passed.
- Functional acceptance completed.
- Security acceptance completed.
- Clinical acceptance completed.
- Operational acceptance completed.
- Production release authorized.

A successful installation does not imply hospital production authorization.

Integrate with existing MEDICURIA release and acceptance registers.

Do not override Issue #71 or any authoritative release restriction.

Production activation must remain blocked until all required independent approvals and operational evidence exist.

Provide a commissioning report containing:

- Hardware inventory.
- Deployment topology.
- Installed component versions.
- Security configuration.
- Database status.
- Backup and restoration results.
- Failover results.
- Offline readiness.
- Outstanding blockers.
- Acceptance status.
- Authorized release scope.
- Administrator handover details.

### 28. Documentation

Produce complete technical and operational documentation, including:

- Deployment architecture.
- Hardware requirements.
- Network architecture.
- Server-room requirements.
- Single-server installation.
- High-availability installation.
- Private-cloud installation.
- Air-gapped installation.
- Installation wizard guide.
- CLI reference.
- Configuration reference.
- Database administration.
- Security hardening.
- Backup management.
- Disaster recovery.
- Upgrade procedures.
- Rollback procedures.
- Troubleshooting.
- Hospital IT handover.
- Acceptance procedures.

Include architecture diagrams, network diagrams, sequence diagrams and actual application screenshots.

Screenshots must be captured from the real running application using synthetic data.

Do not create AI-generated mockups and present them as implemented functionality.

### 29. Parallel implementation strategy

Organize implementation into independent, coordinated workstreams:

| Workstream | Responsibility |
|---|---|
| W01 | Repository audit and deployment inventory |
| W02 | Installation CLI and execution engine |
| W03 | Hardware discovery and prerequisite validation |
| W04 | Operating-system provisioning |
| W05 | Kubernetes and Helm integration |
| W06 | PostgreSQL deployment and migrations |
| W07 | High availability and failover |
| W08 | Backup and disaster recovery |
| W09 | Offline packaging and local registry |
| W10 | Security, identity and KMS |
| W11 | Deployment manager UI and installation wizard |
| W12 | Monitoring and alerting |
| W13 | Updates, release management and rollback |
| W14 | Hospital onboarding |
| W15 | Diagnostics and support |
| W16 | Integration testing and independent quality review |

Use isolated branches or Git worktrees where available.

Define exclusive file ownership before parallel implementation.

Prevent agents from overwriting one another's work.

Use an integration lead to review changes and reconcile shared interfaces.

### 30. Implementation phases

Execute in the following order:

Phase 0: Repository audit and baseline preservation.

Phase 1: Architecture, threat model and interface contracts.

Phase 2: CLI, configuration schemas and durable execution engine.

Phase 3: Hardware discovery and operating-system provisioning.

Phase 4: Kubernetes, PostgreSQL and application deployment.

Phase 5: Identity, encryption and security integration.

Phase 6: Backup, recovery and high availability.

Phase 7: Offline installation and release packaging.

Phase 8: Graphical installation wizard and management dashboard.

Phase 9: Monitoring, upgrades and operational tooling.

Phase 10: End-to-end deployment integration.

Phase 11: Independent testing, documentation and evidence.

Phase 12: Release-candidate packaging and acceptance review.

Implement in verifiable batches.

For every batch:

1. Inspect existing implementation.
2. Define acceptance criteria.
3. Implement actual functionality.
4. Execute applicable tests.
5. Review security implications.
6. Record evidence.
7. Update documentation.
8. Commit changes.
9. Prepare reviewed integration.
10. Update the implementation status register.

### 31. Definition of done

The automated deployment manager is not complete until:

- A clean supported server can be provisioned reproducibly.
- MEDICURIA can be installed using validated configuration.
- An installation can resume safely after interruption.
- All required services can be discovered and managed.
- PostgreSQL can be provisioned securely.
- Backup and restoration are demonstrated.
- High availability is demonstrated in a suitable environment.
- Offline installation is demonstrated without external connectivity.
- Offline upgrades are demonstrated.
- The management dashboard is functional.
- Administrative access is secured.
- Existing MEDICURIA functionality remains intact.
- Required tests have actual evidence.
- Critical deployment failures are recoverable.
- Installation artifacts are signed and reproducible.
- Outstanding release restrictions remain enforced.
- Documentation is complete.
- A hospital IT administrator can follow the installation procedure.

### 32. Final execution instruction

Begin immediately with the actual repository audit.

Create an implementation plan derived from the current repository rather than assuming the proposed components already exist.

After completing the initial audit, proceed to implementation without stopping at a specification-only delivery.

Use parallel development agents where available and appropriate.

Do not unnecessarily wait for approval between non-destructive development batches.

Do not perform destructive infrastructure actions or live hospital deployment without explicit approval.

Produce actual working source code, executable installation tools, configuration schemas, graphical management interfaces, automated tests, documentation and verified release artifacts.

Maintain a consolidated implementation status file identifying:

- Completed functionality.
- Partially implemented functionality.
- Missing functionality.
- Test evidence.
- Integration status.
- Security findings.
- Known limitations.
- Infrastructure prerequisites.
- Outstanding production blockers.

Push reviewed implementation changes to the authorized GitHub repository using non-destructive Git practices.

Do not declare the project production-ready until the actual acceptance requirements have been satisfied.

**The final objective is a secure, reproducible, maintainable, internet-independent enterprise deployment system capable of installing and managing standalone MEDICURIA hospital installations without compromising clinical safety or existing functionality.**