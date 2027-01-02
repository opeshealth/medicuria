# Medicuria

*Africa medical intelligence synchronized.*

[Medicuria](https://medicuria.com) is a hospital information system. It runs on the hospital's own server, in English and French, and follows the patient from reception to discharge: cashier, triage, doctor, laboratory, imaging, pharmacy, ward. Around that work are money, stock, staff, statistics and the settings of the hospital. One installation serves one hospital.

## Start here

| Question | Page |
|---|---|
| What is the goal, and what comes first? | [The goal](docs/GOAL.md) |
| How far is each feature? | [The tracker](docs/spec/TRACKER.md) |
| What must the product do, and for whom? | [Product requirements](docs/PRD.md) |
| How is it made, and what does each module do? | [Specification](docs/spec/README.md), [modules](docs/spec/05-modules/README.md) |
| How do people work with it? | [Workflows](docs/workflows/README.md) |
| How is it installed, updated and saved? | [Operations](docs/spec/09-operations.md), [deployment](deploy/README.md) |
| Which rules hold for everyone who works here? | [AGENTS.md](AGENTS.md) |

The [platform release record](registers/acceptance/platform.json) says that release for hospitals is denied until people have confirmed it. Nothing in this repository is a clinical, legal or production approval.

## Folders

| Folder | What is in it |
| --- | --- |
| [apps/](apps/) | The web workstation, the phone apps and the installer |
| [services/](services/) | The Java services, each with its database steps |
| [packages/](packages/) | Code shared by the apps |
| [contracts/](contracts/) | What the services offer each other and other systems |
| [registers/](registers/) | The settings of a hospital, the owners of modules, the pages, the state of each feature |
| [docs/](docs/README.md) | Goal, product, specification, workflows, drawings |
| [deploy/](deploy/README.md) | Starting, updating, saving and restoring the system |
| [tests/](tests/) and [tools/](tools/) | Checks and helper programs |
| [demo-data/](demo-data/) | Invented data for the demo |

---

*Medicuria is developed by Opes Health Systems. Lead developer: Jude Nshome, CEO. © 2026 Opes Health Systems.*
