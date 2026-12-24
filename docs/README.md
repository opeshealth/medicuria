# Documentation

Start here. If two pages disagree, [AGENTS.md](../AGENTS.md) wins, then `docs/spec/`.

| I am | Read |
|---|---|
| New to the project | [What Medicuria is](spec/00-product.md), then [the code in two weeks](handover/LEARN-THE-CODE.md) |
| A developer | [Specification](spec/README.md), [architecture](spec/01-architecture.md), [how to change something](spec/10-how-to-change.md) |
| Lost in the code | [The platform as it runs](architecture/PLATFORM.md), then [where each module is](architecture/MODULE-MAP.md) |
| The hospital's IT person | [Installation, release and backup](spec/09-operations.md), then the [runbook](deployment-manager/operations/RUNBOOK.md) |
| Hospital staff or a trainer | [Workflows](workflows/README.md), one page for each kind of work |
| Testing | [Testing guide](handover/TESTING-GUIDE-2026-12-26.md), [bug sheet](handover/BUG-SHEET.md) |
| Connecting another system | [API](api/README.md) |

## Folders

| Folder | Holds | State |
|---|---|---|
| `spec/` | The current specification | Current |
| `workflows/` | How people work, step by step | Current |
| `specs/` | Approved features: jobs, emergency access, log, sign-in | Current, part of the specification |
| `operations/`, `deployment-manager/operations/`, `deployment/` | Release, installation, daily running, phone apps | Current |
| `api/` | API pages, partly generated | Current |
| `architecture/decisions/` | Decision records | Current |
| `drawings/` | The approved screens | Current |
| `handover/` | State from day to day | The newest handover is current, the others are history |
| `quality/`, `certification/`, `runbooks/`, `statistics/` | Policies, evidence, special runbooks | Read by checks |
| `authority/`, `specifications/` | Older source documents | Reference only |
| `engineering/`, `program/`, `status/`, `recovery/`, `archive/`, `ui/` | Plans, audits, earlier states | History |

---

*Medicuria is developed by Opes Health Systems. Lead developer: Jude Nshome, CEO. © 2026 Opes Health Systems.*
