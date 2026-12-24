# Medicuria specification

**New here? Read [START-HERE.md](START-HERE.md): one page that leads to all the others in order.**

**Version 1.3, checked against the code on 24 December 2026.** For the owner's review.

The specification says what the system is. What is running today is in the [handover](../handover/HANDOVER-2026-12-13.md); what comes next is in the [finish list](../handover/FINISH-LIST-2026-12-24.md).

This folder is the one current specification of Medicuria: what we build, how it is built, and what each module must do. It replaces the many older specification documents as the place where decisions are written down. The older documents stay available as reference (see [archive-map.md](archive-map.md)).

It approves nothing clinically, legally or for production. Issue #71 and the hospital release gates stay in force.

## Which document wins

1. **The owner's own words.**
2. **`AGENTS.md`**: the working rules for every agent and developer.
3. **This folder (`docs/spec/`)**: product and technical decisions.
4. **Frozen source documents**, read by CI and therefore never edited: architecture v2.1 and UI/UX v1.1 (`docs/authority/`), the OHN health programmes specification v2.0, the stable release policy. See [docs/authority/README.md](../authority/README.md).
5. **Archived documents**: history only.

When two documents disagree, the higher one wins. When this folder is silent, the frozen source documents describe the intended behaviour, as long as they do not contradict a decision recorded here.

## Files

| File | What it covers |
|---|---|
| [START-HERE.md](START-HERE.md) | The way in, in reading order |
| [00-product.md](00-product.md) | What Medicuria is, for whom, decisions of the owner, scope |
| [01-architecture.md](01-architecture.md) | Services, databases, web app, phones, hand-offs, with diagrams |
| [PLATFORM.md](../architecture/PLATFORM.md), [MODULE-MAP.md](../architecture/MODULE-MAP.md) | Beside this folder: which programs run and call each other, and where the code of each module is |
| [HOW-MODULES-TALK.md](../architecture/HOW-MODULES-TALK.md) | Beside this folder: what each department sends to the next, how fast, and what happens when it fails |
| [02-api.md](02-api.md) | Contract rules and the list of all contracts |
| [03-ui.md](03-ui.md) | The one design system |
| [04-configuration.md](04-configuration.md) | Settings: where they are changed, the rules that can be switched, the fixed rules |
| [05-modules/](05-modules/README.md) | **All modules in one table**, then one page for each |
| [06-quality-and-release.md](06-quality-and-release.md) | When work is done, tests and automatic checks, Issue #71, hazards |
| [07-jobs-and-rights.md](07-jobs-and-rights.md) | The jobs, and how a person gets rights |
| [08-security-and-privacy.md](08-security-and-privacy.md) | Protection as designed |
| [09-operations.md](09-operations.md) | Installation, release, going back, backup, restore |
| [10-how-to-change.md](10-how-to-change.md) | Add a screen, an endpoint, a migration, a setting, a test |
| [11-glossary.md](11-glossary.md) | Words |
| [12-not-built-not-proven.md](12-not-built-not-proven.md) | What is missing or untested |
| [13-how-to-work-here.md](13-how-to-work-here.md) | One folder, one list, the order of a piece of work |
| [archive-map.md](archive-map.md) | Where the content of older documents went |
| [../workflows/](../workflows/README.md) | How people work, step by step |

The hospital's IT person reads 00, 09, 07, 04 and 12. Hospital staff read the [workflows](../workflows/README.md).

Approved feature specifications still live in `docs/specs/` (job roles, emergency access, advanced audit log, staff ID and PIN). They are part of this specification as they are.

## How to change the specification

1. **Contract first.** For a change in behaviour, write or update the OpenAPI 3.1 contract (and the event schema, if any) before the handler or the screen. See [02-api.md](02-api.md).
2. **Then the code**, with tests.
3. **In the same pull request**, update the module file in `05-modules/` (state, gaps, settings, traceability) and the acceptance matrix `registers/acceptance/modules/<fileStem>.json`. CI requires the matrix change for any source change.
4. A new blocker, check or hospital value is registered in `registers/facility-settings.d/` in the same change, with its default, and listed in the module file. See [04-configuration.md](04-configuration.md).
5. A product decision by the owner is written into the relevant file here, with its date. An undecided question goes under "Open decisions for the owner" in that file; nobody fills it in by guessing.
6. Module and screen codes appear only in the traceability tables at the end of module files. Setting keys, file names and API paths are shown as they are written in code.

## No requirement lost

The extracted requirement ledger is kept, not retyped:

- `registers/acceptance/specifications/*.json`: 1,114 module requirements quoted from architecture v2.1 and UI/UX v1.1, 72 platform items, and 8 process rules.
- `registers/acceptance/modules/*.json`: 1,857 tracked acceptance items, all unverified on 24 December 2026.
- `registers/canonical-screens.json`: 273 screens.

Every requirement ID and every screen appears in exactly one file under `05-modules/`, or in the "dropped, with reason" list in [archive-map.md](archive-map.md). A small check proves it; run it from the repository root:

```
python tools/spec_coverage.py
```

---

*Medicuria is developed by Opes Health Systems. Lead developer: Jude Nshome, CEO. © 2026 Opes Health Systems.*
