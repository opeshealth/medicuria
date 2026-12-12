# Medicuria

*Africa medical intelligence synchronized.*

[Medicuria](https://medicuria.com) is a hospital information system for on-premises use in Africa. It brings patient registration, triage, clinical records, nursing, pharmacy, laboratory, billing and hospital operations into role-based workspaces. The repository includes the bilingual web application, staff and patient mobile source, backend services, and tools for installing and operating a hospital cell.

This release targets fresh installations. Use the Medicuria database, identity, application and deployment settings supplied with this release. [Historical evidence and original records](evidence/ARCHIVE.md)

**What we are building, what must be delivered and how to work:** [read this first](docs/WHAT-WE-ARE-BUILDING.md).

## What can I run?

| As of 29 November 2026 | Available use |
| --- | --- |
| Desktop Docker demo | Demonstrate the installed English and French workspaces with synthetic records. The local login responded over HTTPS. The installed web bundle predates the latest triage changes. |
| Enterprise Deployment Manager | Build and run the local administration service in a lab to inventory a site, save an installation plan and verify signed offline packages. [Manager build and run guide](docs/deployment-manager/README.md) |
| Hospital production | **Release denied.** Independent engineering acceptance stands at **0 of 40 modules**. Site identity, installation and recovery, clinical workflows and institutional approvals remain open. [Platform release record](registers/acceptance/platform.json) |

For a walkthrough, start with the [deployment guide](deploy/README.md). For the exact source and demo builds, tested workflows and outstanding release gates, see [current engineering and deployment status](docs/program/STATUS.md).

## Repository guide

| Path | Purpose |
| --- | --- |
| [apps/](apps/) | Web, staff mobile, patient mobile and deployment-manager applications |
| [services/](services/) | Existing service implementations and database migrations |
| [packages/](packages/) | Shared UI and device/runtime packages |
| [contracts/](contracts/) | API and integration contracts |
| [registers/](registers/) | Canonical module/screen inventory and acceptance records |
| [docs/authority/](docs/authority/) | Architecture and UI/UX authority |
| [docs/program/](docs/program/) | Coordination, status and handoffs |
| [deploy/](deploy/README.md) | Separate production and synthetic deployment procedures |
| [tests/](tests/) and [tools/](tools/) | Verification suites and existing engineering tools |
| [evidence/](evidence/) | Recorded engineering evidence |
| [preview/](preview/), [demo-data/](demo-data/) and [wiring-guide/](wiring-guide/) | Referenced browser specimens, synthetic datasets and wiring checks |

The [archived repository notes](docs/archive/REPOSITORY_CHECKPOINTS_v0.25-v0.62.md) preserve the earlier v0.25–v0.62 checkpoints.
