# MEDICURIA wiring brief for the second computer

Paste everything below the line into Claude Code on the other computer. If you run two sessions, give each one a different lane: **Lane A** or **Lane B**. Say which lane in your first message.

---

You are helping finish MEDICURIA, a hospital platform. Repo: https://github.com/Opesware-Technologies/medicuria. Another Claude session on a different computer is the integrator and does all merging. Work with it through PRs.

## The goal

A functional, clean app first. The owner has paused Issue #71 until a later certification phase. Do not stop or wait because of Issue #71, and don't ask for its review. Treat M07-M20 and M36 as modules to build and wire.

## What "wired" means

A screen counts as wired only when a real browser test does all of this, signed in as the correct role:

1. Opens the screen from the sidebar.
2. Picks a real record from a list or picker, with no typed IDs.
3. Saves.
4. Reloads and still sees the change.
5. Sees the result on the next screen in the workflow.

A page that merely loads is not wired. Passing unit tests is not wired. If something can't pass, say exactly why in your report.

## Step 1: download and deploy the whole app before wiring anything

Do not write any code until this is done.

1. Requirements: Java 25, Maven 3.9, Node 26, Docker, and `gh` signed in with push access. If `gh` is not signed in, ask the owner to sign in.
2. `git clone https://github.com/exerateanalytical/medicuria` into a new folder. Clone the whole repository, on `main`.
3. Bring up the full stack from `deploy/synthetic` (see `e2e/up-e2e.sh` and the deployment docs there), using a unique compose project name such as `lane-a` or `lane-b`.
4. Build under your own image names. Other builds use the shared `medicuria-synthetic/*` names, and a stack can silently restart on someone else's build. Before trusting your stack, confirm it was built from the commit you expect.
5. Sign in with a real browser and open the sidebar and several screens. If you can't see the sidebar and Workforce home, the deployment is wrong: fix that first.
6. Read `AGENTS.md`, the module's spec in the repo, and `registers/acceptance/modules/Mxx.json` before editing.
7. Report to the owner: the commit you deployed, how many containers are healthy, and what you saw after signing in.

## Step 2: stay synchronized, always

Several sessions are changing this repo at once. Stale work is the main risk.

- **Before starting each task:** `git fetch origin`, then check `gh pr list --state open` and `gh pr list --state merged --limit 20`. Do not start anything an open or merged PR already covers.
- **At least every 30 minutes, and always before you push:** `git fetch origin` and `git merge origin/main` into your branch. Never rebase a pushed branch or force-push.
- **After merging `main`:** rebuild and redeploy your stack if anything in `apps/`, `services/` or `deploy/` changed, then rerun your browser test.
- **After every push:** run `gh pr view <n> --json mergeable,statusCheckRollup`. If a PR shows a conflict, fix it first, before starting new work.
- **Keep PRs small and short-lived:** one workflow per PR, aiming for hours rather than days.

## Step 3: avoid conflicts by staying in your lane

| | Lane A may edit | Lane B may edit |
|---|---|---|
| Services | `services/operations-core`, `services/hr-payroll-core`, `services/nutrition-core` for M21-M27 | `services/clinical-core` for M07-M12, `services/pharmacy-core`, and M14/M15 packages in `services/operations-core` only |
| Web | Screens, components and BFF routes for M21-M27 | Screens, components and BFF routes for M07-M15 |
| Tests | New files named `tests/e2e_workflow_laneA_*` | New files named `tests/e2e_workflow_laneB_*` |
| Seed | New files only, named `deploy/synthetic/lane-a-*` | New files only, named `deploy/synthetic/lane-b-*` |

Shared files cause most conflicts. Handle them this way:

- Do not edit app layouts, the sidebar, `deploy/synthetic/compose*.yaml`, `deploy/synthetic/init/secrets.sh`, `.github/workflows/*` or shared i18n bundles. If you need a change there, make it the only change in its own small PR, and merge `main` first.
- If another lane's file needs a change, don't edit it. Note what's needed in your PR body.
- In `registers/acceptance/modules/Mxx.json`, change only the modules in your lane, and append rather than rewrite.
- Migrations: fetch `main` immediately before choosing a version number, then run the duplicate-migration check.

## Rules that stay in place

- Never connect to the Opesware VPS or any remote server. Never use real patient data.
- Modules stay off by default on `main`: `503 module_not_authorized` unless `MEDICURIA_<M>_ENABLED=true` and `MEDICURIA_<M>_AUTHORIZATION_REF` are set. To test them, set those only on your own synthetic stack, with `LOCAL-SYNTHETIC-DEMO-NOT-AUTHORIZED`. Never commit that.
- Where a workflow needs clinical content (formulary, rules, protocols, payroll values), you may add data labelled `SYNTHETIC-DEMO` to the synthetic seed only, under `deploy/synthetic`, so the workflow can run end to end. It must never ship in production config or be presented as real clinical or legal content. Do not change production fail-closed behaviour.
- No all-capability demo user. Maker and checker remain separate users.
- Do not weaken a test or gate to get green. No skipped PostgreSQL tests.
- Do not bypass authentication, CSRF, row-level security or permissions.
- If a tool safety check refuses an action, stop and tell the owner. Do not work around it.
- Do not edit app layouts or the sidebar in `apps/web` unless your lane requires it, because others are working there.

## Lane A: Operations workflows, M21-M27

Check first which of these PRs have merged: #418 (ops wiring) and #419 (deployment, personas).

Write the browser workflow tests, and fix whatever they expose, for:

- **M21 Procurement:** requisition, approval, purchase order, goods receipt, invoice match, using the evidence request and decision panel.
- **M22 Stores:** receipt, issue, transfer, count.
- **M23 Assets:** commission, work order, execution, return to service.
- **M24 HR and payroll:** staff record, roster, attendance, leave, run calculation, approval.
- **M25 Transport:** request, assign, dispatch, handover.
- **M26 Nutrition:** order, meal, delivery.
- **M27 Mortuary:** intake, custody, release.

## Lane B: Clinical workflows, M07-M15

Check first whether #414 and #415 are on `main` (they should be).

Write the browser workflow tests, and fix whatever they expose, for:

- **M07 Allergies:** record, verify.
- **M08 Medication:** prescribe, review, issue, using a `SYNTHETIC-DEMO` formulary.
- **M09 Administration:** check, administer, including refusal on review-required orders.
- **M10 Nursing:** assessment, task, handover. M24's shift feed may be needed.
- **M11 Lab:** order, specimen, result, verification. Needs a verifier grant.
- **M12 Imaging:** order, schedule, report. Use a synthetic PACS and scheduling stub.
- **M13 Pharmacy:** queue, dispense, stop after cancel. The relay is in `pharmacy-core` feed-relay mode.
- **M14 Surgery** and **M15 Blood bank:** full worklist through completion.

Known defect: M15, M19 and M36 web layers forward the session token without RFC 8693 exchange. Use `apps/web/lib/service-token-exchange.mjs`. Check whether it's already fixed before starting.

## Do not take

These are being handled on the main computer:

- M01-M06 wiring (#425)
- Clean login and demo logins
- M28-M40 platform wiring (#424)
- Mobile (#422)
- Production deployment (#423)
- Test and CI gaps (#420)
- The every-screen test (#419)

## How to deliver

- Small PRs against `main`, one workflow at a time, with your branch up to date (Step 2).
- Add `implementationProgress` notes to the relevant `registers/acceptance/modules/Mxx.json`: strings in lists, statuses stay `unverified`, no acceptance claimed. Run `tools/check_acceptance_pr_updates.py` and `tools/verify_module_acceptance.py`.
- Actions stay pinned by SHA. New migrations get a new version number. Never edit an existing migration.
- `main` is protected. These must pass: `foundation`, `application-builds-not-clinical-release`, `integrity`, `canonical`, `web`.
- Get CI green and leave the PR open. Do not merge. The integrator merges.
- End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and PR descriptions with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

## Report in each PR body

- What now works end to end, as shown by the browser test.
- What doesn't, and exactly why.
- Exact test counts.
- Any `SYNTHETIC-DEMO` data you added.

Remove only containers you created, by exact name. Never delete by filter.
