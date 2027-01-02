# Medicuria specification

**New here? Read [START-HERE.md](START-HERE.md): one page that leads to all the others in order.**

**Version 2.0, 28 December 2026, corrected on 2 January 2027.**

The specification says what the system is. What comes first, and when, is in [the goal](../GOAL.md). How far each feature is, and what is left of it, is in [the tracker](TRACKER.md).

This folder is the only specification of Medicuria: what we build, how it is built, and what each module must do. All earlier specifications were rejected by the owner and removed on 28 December 2026. They are not a source for anything.

It approves nothing clinically, legally or for production. Issue #71 and the hospital release gates stay in force.

## Which document wins

1. **The owner's own words.**
2. **`AGENTS.md`**: the working rules for every agent and developer.
3. **This folder (`docs/spec/`)**: product and technical decisions.

When two documents disagree, the higher one wins. What a screen shows is decided by its approved drawing in `docs/drawings`. When all are silent, use the industry standard, make it a setting where hospitals may differ, and write the choice in the module's page. The health programmes follow the national specification kept in [docs/spec/health-programmes](health-programmes/README.md).

## Files

| File | What it covers |
|---|---|
| [START-HERE.md](START-HERE.md) | The way in, in reading order |
| [PRD.md](../PRD.md) | What Medicuria is, for whom, decisions of the owner, scope |
| [01-architecture.md](01-architecture.md) | Services, databases, web app, phones, hand-offs, with diagrams |
| [PLATFORM.md](../architecture/PLATFORM.md), [MODULE-MAP.md](../architecture/MODULE-MAP.md) | Beside this folder: which programs run and call each other, and where the code of each module is |
| [HOW-MODULES-TALK.md](../architecture/HOW-MODULES-TALK.md) | Beside this folder: what each department sends to the next, how fast, and what happens when it fails |
| [02-api.md](02-api.md) | Contract rules, what is true today, and where to find a contract |
| [03-ui.md](03-ui.md) | How a page looks and behaves |
| [styling.md](styling.md) | Colours, sizes, spacing, states: the design rules in detail |
| [04-configuration.md](04-configuration.md) | Settings: where they are changed, the rules that can be switched, the fixed rules |
| [05-modules/](05-modules/README.md) | **All modules in one table**, then one page for each |
| [06-quality-and-release.md](06-quality-and-release.md) | When work is done, tests and automatic checks, Issue #71, hazards |
| [07-jobs-and-rights.md](07-jobs-and-rights.md) | The jobs, and how a person gets rights |
| [08-security-and-privacy.md](08-security-and-privacy.md) | Protection as designed |
| [09-operations.md](09-operations.md) | Installation, release, going back, backup, restore |
| [10-how-to-change.md](10-how-to-change.md) | Add a screen, an endpoint, a migration, a setting, a test |
| [11-glossary.md](11-glossary.md) | Words |
| [TRACKER.md](TRACKER.md) | The state of each feature and what is left. Written by a program, never by hand |
| [12-not-built-not-proven.md](12-not-built-not-proven.md) | What is missing or untested |
| [13-how-to-work-here.md](13-how-to-work-here.md) | One folder, one list, the order of a piece of work |
| features/ | Approved features: [job roles](features/SPEC-job-roles.md), [emergency access](features/SPEC-emergency-access.md), [advanced audit log](features/SPEC-advanced-audit-log.md), [staff ID and PIN](features/SPEC-staff-id-and-pin.md) |
| [../workflows/](../workflows/README.md) | How people work, step by step |

The hospital's IT person reads the product requirements, 09, 07, 04 and 12. Hospital staff read the [workflows](../workflows/README.md).

## How to change the specification

1. **Contract first.** For a change in behaviour, write or update the OpenAPI 3.1 contract (and the event schema, if any) before the handler or the screen. See [02-api.md](02-api.md).
2. **Then the code**, with tests.
3. **In the same pull request**, correct the feature in `registers/tracker.d/`, and the module's page in `05-modules/` where the work, the gaps or the settings changed.
4. A new blocker, check or hospital value is registered in `registers/facility-settings.d/` in the same change, with its default, and listed in the module file. See [04-configuration.md](04-configuration.md).
5. A product decision by the owner is written into the relevant file here, with its date. An undecided question goes under "Open decisions for the owner" in that file; nobody fills it in by guessing.
6. Module codes appear only in the [overview of the modules](05-modules/README.md). Setting keys, file names and API paths are shown as they are written in code.

---

*Medicuria is developed by Opes Health Systems. Lead developer: Jude Nshome, CEO. © 2026 Opes Health Systems.*
