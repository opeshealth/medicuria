# Medicuria specification

**Version 1 (draft for the owner's review), 13 December 2026.** Written against `main` 7a4c9c82a.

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
| [00-product.md](00-product.md) | What Medicuria is, for whom, scope, deliverables, out of scope, open decisions |
| [01-architecture.md](01-architecture.md) | Stack, services, data and row-level security, transactions, audit, outbox, events, security, offline, deployment |
| [02-api.md](02-api.md) | API-first rules, conventions, contract list and current deviations |
| [03-ui.md](03-ui.md) | The one design system: tokens, layout, components, words, accessibility |
| [04-configuration.md](04-configuration.md) | The settings model, installation profile, every blocker and two-person rule as a setting, the fixed rules |
| [05-modules/](05-modules/README.md) | One file per module (40) plus integrated health programmes |
| [06-quality-and-release.md](06-quality-and-release.md) | Definition of done, acceptance evidence, Issue #71, CI gates, deployment, hazards |
| [archive-map.md](archive-map.md) | Where the content of every older specification now lives, and what happens to the old file |

Approved feature specifications still live in `docs/specs/` (job roles, emergency access, advanced audit log, staff ID and PIN). They move to `docs/spec/features/` in a later step; until then they are part of this specification as they are.

## How to change the specification

1. **Contract first.** For a change in behaviour, write or update the OpenAPI 3.1 contract (and the event schema, if any) before the handler or the screen. See [02-api.md](02-api.md).
2. **Then the code**, with tests.
3. **In the same pull request**, update the module file in `05-modules/` (state, gaps, settings, traceability) and the acceptance matrix `registers/acceptance/modules/<fileStem>.json`. CI requires the matrix change for any source change.
4. A new blocker, check or hospital value is registered in `registers/facility-settings.d/` in the same change, with its default, and listed in the module file. See [04-configuration.md](04-configuration.md).
5. A product decision by the owner is written into the relevant file here, with its date. An undecided question goes under "Open decisions for the owner" in that file; nobody fills it in by guessing.
6. Module and screen codes appear only in the traceability tables at the end of module files. Setting keys, file names and API paths are shown as they are written in code.

## No requirement lost

The extracted requirement ledger is kept, not retyped:

- `registers/acceptance/specifications/*.json`: 1,112 module requirements quoted from architecture v2.1 and UI/UX v1.1, 72 platform items, and 8 process rules.
- `registers/acceptance/modules/*.json`: 1,852 tracked acceptance items, all unverified on 13 December 2026.
- `registers/canonical-screens.json`: 272 screens.

Every requirement ID and every screen appears in exactly one file under `05-modules/`, or in the "dropped, with reason" list in [archive-map.md](archive-map.md). A small check proves it; run it from the repository root:

```
python tools/spec_coverage.py
```

(Draft location of the check: `spec-coverage.py`, to be added as `tools/spec_coverage.py` with this folder.)
