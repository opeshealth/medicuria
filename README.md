# Medicuria

*Africa medical intelligence synchronized.*

[Medicuria](https://medicuria.com) is a hospital information system for on-premises use in Africa. It brings patient registration, triage, clinical records, nursing, pharmacy, laboratory, billing and hospital operations into role-based workspaces. The repository includes the bilingual web application, staff and patient mobile source, backend services, and tools for installing and operating a hospital cell.

This release targets fresh installations. Use the Medicuria database, identity, application and deployment settings supplied with this release. [Historical evidence and original records](evidence/ARCHIVE.md)

**Start here:** [all documents, by reader](docs/README.md).

- State today, open work, how to release and go back: [current handover](docs/handover/HANDOVER-2026-12-13.md)
- How people work with it: [workflows](docs/workflows/README.md)
- What it is and how it is built: [specification](docs/spec/README.md)
- Installing and operating: [deployment guide](deploy/README.md)

No module has independent acceptance yet, and the [platform release record](registers/acceptance/platform.json) still says hospital production release denied. Nothing in this repository is a clinical, legal or production approval.

## Repository guide

| Path | Purpose |
| --- | --- |
| [apps/](apps/) | Web, staff mobile, patient mobile and deployment-manager applications |
| [services/](services/) | Existing service implementations and database migrations |
| [packages/](packages/) | Shared UI and device/runtime packages |
| [contracts/](contracts/) | API and integration contracts |
| [registers/](registers/) | Canonical module/screen inventory and acceptance records |
| [docs/](docs/README.md) | Specification, workflows, operations, handover and older documents |
| [deploy/](deploy/README.md) | Separate production and synthetic deployment procedures |
| [tests/](tests/) and [tools/](tools/) | Verification suites and existing engineering tools |
| [evidence/](evidence/) | Recorded engineering evidence |
| [preview/](preview/), [demo-data/](demo-data/) and [wiring-guide/](wiring-guide/) | Referenced browser specimens, synthetic datasets and wiring checks |

The [archived repository notes](docs/archive/REPOSITORY_CHECKPOINTS_v0.25-v0.62.md) preserve the earlier v0.25–v0.62 checkpoints.

---

*Medicuria is developed by Opes Health Systems. Lead developer: Jude Nshome, CEO. © 2026 Opes Health Systems.*
