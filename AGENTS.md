# Medicuria: instructions for every agent

**The goal: the first hospital works with Medicuria.** Order of work, timeline and the meaning of "complete", "bug" and "gap": [docs/GOAL.md](docs/GOAL.md). Where each feature stands and what is left: [the tracker](docs/spec/TRACKER.md). What the product must do: [docs/PRD.md](docs/PRD.md). How it is made, and the stage of every module: [docs/spec](docs/spec/README.md).

The first specification (architecture v2.1, UI/UX v1.1, 261 or 273 screens, batches, checkpoints, 1,857 acceptance items) was rejected by the owner and removed on 28 December 2026. Do not bring it back from the history and do not measure anything against it. The owner's words, the approved drawings and this file decide.

## 1. What Medicuria is
- A hospital information system (EMR) for on-premises hospitals in Africa, in English and French: staff web workstation, staff and patient phone apps, backend services, installer.
- First hospital: Padre Pio Hospital, Douala, Cameroon. It is built for many hospitals, each configured at installation.
- Build for production readiness, not for show. Offline or hybrid working is the target; online is for demonstration.
- Staff sign in with the existing staff ID plus password or PIN. Do not build Keycloak unless the owner asks.
- Patient Health IDs come from OHN. Medicuria links to them and never invents one.
- Patient sex is male or female, nothing else. A sex that is not yet recorded is an empty value, allowed only where a patient is registered before anyone can examine them (emergency, mass casualty); it is shown as "Not recorded" and is never an option in a list.

## 2. Stack (fixed)
- Backend: Java 25 and Spring Boot. Every backend process must run on Spring Boot; the few that do not yet are listed in `registers/backend-runtimes-baseline.json` and are being moved. No new backend in another language, and no new business logic or SQL in the web app.
- Shape (owner decision, 13 December 2026): six Spring Boot deployables (clinical, operations, identity, evidence, portal, platform), each a modular monolith with one database and a schema per module, designed domain-driven. See `docs/architecture/decisions/ADR-backend-shape-2026-12-13.md`. Every module, package and table has one owner in `registers/module-boundaries.d/`; a module uses another only through its `api` package or events, never its tables. CI (`architecture-boundaries.yml`) fails on a new breach, and on a fixed one still listed in a baseline: baselines only shrink. ArchUnit is allowed as a test-only dependency.
- Two forms of one software (owner's direction, 2 January 2027, **not started**): the installer will ask Simple (few programs, one database, a schema per module; smaller hospitals) or Enterprise (separate programs and databases, as today; large hospitals). Never two copies of the code. See `docs/architecture/decisions/ADR-simple-and-enterprise-2027-01-02.md`. It starts after the former records are on live.
- Database: PostgreSQL 18.6 with FORCE row-level security and a restricted runtime role. Plain SQL migrations.
- API first: write or update the OpenAPI 3.1 contract before the handler or the screen. A generated spec, a mock or a hardcoded status is not a working feature.
- Web: Next.js and TypeScript. The web app is a front end and proxy, with no business rules and no SQL in new code.
- Durable hand-offs use the outbox. No Kafka, no service splits and no CQRS unless a real, measured need exists.

## 3. How we work
- One folder: `D:\Medicuria`, on `main`. No extra worktrees, clones, export folders or long-lived branches. **Never create folders anywhere on the computer** for this project: no copies, exports, worktrees or sessions with their own worktree. The only other folder is the backup folder `D:\MedicuriaBackups` (the newest demo backup, and the nightly GitHub copy in `github-nightly`). Scratch files go in the session's temporary scratchpad and are removed when done.
- One writer in the folder at a time. Pull before you start.
- **Plan, build, verify.** `/plan` before code (which feature in the tracker, what exists, how we will know), `/verify` before the word "ready", `/release` for the demo and live. The steps are in `.claude/skills/`; an agent without these commands reads the files.
- `python tools/check.py` is the check for everything that changed. `python tools/tracker.py verify` fails when a feature lost a file or page, or claims what it cannot prove.
- One feature, one version: new code takes the place of the old in the same change, and the tracker points to it.
- Each piece of work: small change, test, commit, PR, merge the same day, deploy to the demo and live (backup first), push.
- At the end of a task, leave no uncommitted work and no open PR. Unreviewed work goes to a pushed branch, never loose in the folder.
- Before building, check the code, the demo and the live system. Do not build what already exists: extend it.
- Do not build features nobody asked for. Do not add process rules that slow development.
- Never roll back or overwrite the owner's work. When two versions clash, merge them by enhancing. Ask before changing how one of the owner's screens looks.
- Never replace real code with placeholders or stubs. Nothing that exists today (screen, form, report, printout, workflow) may disappear in a merge or cleanup.
- Use industry-standard defaults and keep building. Record the choice and its basis in the module document. Do not list blockers in chat; put them in the goal page, or in the owner's private notes when they concern the hospital.
- Checks run on GitHub Actions when it is available, otherwise here with `tools/check.py` and `tools/local_ci.py`. Run at most one local container job at a time. Remove images, volumes and logs that a local build leaves.
- Sub-agents: 4 by default, more only when the owner asks. Each owns its own files. Sub-agents never build, run Docker, commit or push; the main session does.
- When the owner says to work alone, do not stop to ask about demo changes. Back up, apply, note it, continue.

**Every pull request** that changes what a module does also corrects its feature in `registers/tracker.d/` (files, what is left, proof), runs `python tools/tracker.py write`, and corrects the module page where staff work differently. Migration numbers are unique per service, and a merged migration is never edited: add a new one.

**Words we use honestly.** The levels of the tracker are the only ones: PARTIAL, BUILT, TESTED (automatic checks, with a real database where there is one), SEEN (used by hand on the demo, English and French, save and reload, a repeated request that makes no double, a wrong role refused) and ACCEPTED (a member of staff did the work with it). Only ACCEPTED is "complete" or "done", and only the hospital gives it. Never say "finished", "tested by hand" or "live" for less. Report the commit, what changed for the user, exact results, and what is not proven. More: [quality and release](docs/spec/06-quality-and-release.md).

## 4. Configurable, never hardcoded
- Every blocker, check, approval and hospital value is a setting. It gets an industry-standard default, is chosen at installation and can be changed later by administrators.
- Register each new setting in `registers/facility-settings.d/` in the same change and run `python tools/build_facility_settings.py`. `tools/check_hardcoded_settings.py` must pass; a constant that is truly not a hospital choice goes in `registers/hardcoded-settings-allowlist.json` with its reason.
- The database enforces the same rule as the Java code. When a check becomes a setting, keep the database check and let it read the setting stamped on the row (for example `approved_by <> created_by OR single_person_allowed`), so nobody can bypass it.
- Medicuria will run in more than 100 institutions. Anything that differs between hospitals is a setting.
- Default to the shortest real path (Cameroon practice): the doctor prescribes and the pharmacy sees it; lab and imaging orders reach their queues directly. Extra approval steps are settings a hospital switches on.
- Automatic safety checks (allergy, interaction, dose) stay on by default. Tell the owner before removing any check that protects patients. Turning one off is an administrator's audited decision.
- Hospital name, seal, fees, roles and time zone are settings. The time zone default is Africa/Douala.

## 5. Safety (not negotiable, not settings)
- Permissions are checked on the server. Tenant and facility isolation through row-level security. Patient consent is enforced.
- Every state change writes its audit record in the same transaction; durable hand-offs to other services go through the outbox in that transaction. No bypass for speed.
- Some rules are never settings: nobody approves or grants something for themselves (access, pay, leave), emergency access is reviewed afterwards, controlled drugs need a witness, dose records, payments and verified results are only ever added to, never edited.
- Issue #71 and the hospital release gates stay. Gated modules (M07–M15, M17–M20, M36) run only when `MEDICURIA_<M>_ENABLED` and a real `MEDICURIA_<M>_AUTHORIZATION_REF` are configured; the owner switched on M15, M18, M19 and M36 on 11 December. Agents never invent a reference or switch a gate on.
- A CI run, a merge or a rendered page is never clinical, legal or production approval. Never claim one.
- Never seed test or real patient data on live without asking the owner first.
- No real credentials, keys or patient data in code or commits. The repository is public.
- Never run `docker compose down -v` on the demo or live. Never enable demo login or `MEDICURIA_SYNTHETIC_IN_PROCESS` on live.
- Hospital reference data (drug lists, stock lists) is never deleted by an agent. Removal is a status change by an administrator.
- Money, messages to outside people and deletion of institutional data always need the owner's clear yes.

## 6. UI rules
- One design system: [Styling](docs/spec/styling.md) and the tokens in `apps/web/app/globals.css`. No second component library. A screen follows its approved drawing in `docs/drawings/`.
- Flat: 1px borders, no shadows, bevels, gradients or glow. No 3D edge on a card when it is clicked.
- Every navigation item and action has an icon (Lucide, one stroke width). Icon and card sizes follow one scale.
- Page actions never repeat the sidebar, and the sidebar never repeats page actions.
- Every patient list uses `table.list-rows`. Row actions show their words (Call, Consult, Triage).
- One critical alert component, `CriticalAlert`. One font, `--font-ui` (Inter), tabular figures for codes. Button colours from shared tokens only.
- Controls: 44px desktop, 48px phone and bedside; row controls 32px desktop, 48px phone.
- Every visible text in English and French. WCAG 2.2 AA. Staff URLs are plain words (`/workforce/...`), never module or screen codes.
- A dashboard never shows or fetches what its viewer has no permission for.
- Look at the screen in the browser before calling UI work done.

## 7. Deploy
- **Demo:** https://medicuria.hospital:13443, reachable from other devices on the network. Built from `D:\Medicuria\deploy\synthetic`. Before `docker compose`, export `MEDICURIA_SYNTHETIC_BIND_ADDRESS=0.0.0.0`, `MEDICURIA_SYNTHETIC_WEB_HOST=medicuria.hospital`, `MEDICURIA_SYNTHETIC_OIDC_PORT=443`, `MEDICURIA_SYNTHETIC_HTTP_PORT=80`, `MEDICURIA_E2E_BFF_BACKENDS=1`, `MEDICURIA_SYNTHETIC_FAILOVER=1`, `MEDICURIA_SYNTHETIC_PILOT_ROLES=1`, `MEDICURIA_SYNTHETIC_PATIENT_SCOPE=facility-registered` (care staff can open patients registered after start-up), `MEDICURIA_BACKUP_HOST_DIR=D:/MedicuriaBackups`, `MSYS_NO_PATHCONV=1`. Compose: `docker compose -p medicuria-synthetic -f compose.yaml -f compose.e2e.yaml -f compose.ha.yaml -f compose.staff-signin.yaml -f compose.identity.yaml` with the profiles `workers`, `needs-governed-config`, `m13-pharmacy`, `m17-specialty`, `m20-insurance`. Build one service at a time, then recreate only named services with `--no-build --no-deps --force-recreate` and wait with `bash ./readiness.sh --wait 600 <service>`. Check staff sign-in after every swap.
- **Live:** app.medicuria.com on the Contabo server, reached by SSH key (address and keys are not written here). Releases in `/opt/medicuria/releases/<sha>`, `current` symlink, settings in `/opt/medicuria/live.env`.
- Live procedure: only with the release script, never step by step by hand: `bash deploy/live/deploy-release.sh <commit>` on the server, first with `--dry-run`, then without, detached and with a log, never inside a time limit. It makes the backup, applies the migrations, replaces only services whose image changed and checks each one. While GitHub builds no images, they are built on this computer, copied over and used with `--images-local`. Afterwards check sign-in and the public pages from outside. Details: [operations](docs/spec/09-operations.md).
- Deploy only a build that passed and keeps sign-in working. No force push.

## 8. Git identity
- Commit as `Claude (for opeshealthsystems) <290550585+opeshealthsystems@users.noreply.github.com>`. Push and open PRs with the opeshealthsystems account (`gh auth token -u opeshealthsystems`), never exerateanalytical.
- End every commit message with: `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>` (use the model you actually are).
- End every PR description with: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`
- Repository: https://github.com/opeshealth/medicuria. Branch from `main`, PRs target `main`.

## 9. One of each
- One goal and timeline: `docs/GOAL.md`. One tracker: `registers/tracker.d/`, shown in `docs/spec/TRACKER.md` (owner's order, 2 January 2027). One product document: `docs/PRD.md`. One specification: `docs/spec/`. One set of drawings: `docs/drawings/`.
- Replace a page, never add a second one beside it. No other status files or trackers, no handovers per day, evidence folders or plans in the repository. What ran and what was tried stands in the pull request.
- The repository is public: what the hospital still lacks, its lists and the state of the live system stay in the owner's private notes.
- Where anything conflicts with this file or with the owner's own words, this file and the owner win.
