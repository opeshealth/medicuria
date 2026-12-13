# Handover from ORIGINAL CLAUDE (2026-11-10)

The owner has stopped this session and is handing over the work. Everything below is pushed to GitHub; nothing is held only on the local machine except local run scripts.

## State of main (36c5eb61 or later)

- Merged this period include: app shell and sidebar (#417), clean login and demo role cards (#426), operations module homes and the demo-login CI wiring (#454), demo dataset v2 and v3 (#432), synthetic CI unblock with gated modules on in the e2e overlay only (#464), M07-M27 wiring (#418), test coverage gaps (#420), production deployment assets (#423), mobile (#422), M17 screens (#421), and the M01/M04/M06 navigation evidence (#433, #434, #435).
- Gated modules stay off by default and in production; they are on only in `deploy/synthetic/compose.e2e.yaml`.

## Open and not merged

- **Big feature PRs that conflict with main:**
  - #425 M01-M06 wiring: patient pickers, discharge and transfer, admission and check-in, triage queue, unmerge. Its unmerge test still fails.
  - #424 M28/M38/M32 wiring.
  - #419 deploying the remaining services and the every-screen test.
- **Navigation evidence PRs from the ORIGINAL CLAUDE work order:** #436-#453. Most were updated onto main and were rerunning CI. #437 and #441 conflict.
- **P03 work:** #429, #430, #431, #455-#467. Dependabot: #416.

## Honest status

- The last navigation evidence run covered 114 screens: 9 PASS, 16 BROKEN, 21 NOT_VERIFIED, 68 BLOCKED. That run was before #464 unblocked the CI setup, and it has not been rerun.
- Screens still ask for typed patient and encounter UUIDs. The M05 clinical workspace shows "Clinical writes disabled". Many roles see "Your role has no access".
- Known BROKEN items:
  - Duplicate current-page markers in M04/M07.
  - Double breadcrumbs in M03.
  - Lost unsaved edits in M03/M27.
  - M04-S06/S07 placeholders.
  - Triage patient context not carried over.
- Not done:
  - End-to-end workflow browser tests ("open, pick, save, reload, next screen").
  - A clean `.test` URL on port 443. The local stack uses `web-synthetic.test:13443`.
  - M26 sender, M36/M14/M15 consumers, and the shift feed.

## Local machine notes

- Local stack: Docker project `medicuria-local`, run by scripts in `C:\medicuria\local-run` (not in git). It pins its own `medicuria-local/*` images, because other builds reuse the `medicuria-synthetic/*` names.
- A local clone (`C:\medicuria\local`) has one uncommitted edit, to `.github/workflows/canonical-route-261.yml`. Its origin is unknown and it was not pushed.
