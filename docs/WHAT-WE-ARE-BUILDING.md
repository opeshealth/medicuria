# Medicuria: what we are building

> **Older document.** Parts of it are wrong now. For the product and the decisions after 12 December, read [00-product.md](spec/00-product.md).

**Read this first.** Updated 12 December 2026. It records the owner's decisions in one place. The working rules are in `AGENTS.md` and the full specification in `docs/spec/`. Where a handoff, status page or older document disagrees with them, `AGENTS.md` and `docs/spec/` win; the owner's own words win over everything. It grants no clinical, legal or production approval.

## 1. The product

An integrated hospital information system for on-premises hospitals in Africa, in English and French: a web workstation for staff, staff and patient phone apps, backend services and installation tools.

- **First hospital:** Padre Pio Hospital, Douala, Cameroon. Its name and every other hospital value are administration settings, never written in code.
- **Goal:** a complete, production-ready product that the hospital pilots for one month on demo data. The pilot shows which settings the hospital needs.
- **Connectivity:** the hospital must be able to work offline; offline or hybrid is the target. An online install is for demonstration.
- **Sign-in:** the existing staff ID with password or PIN. Do not build Keycloak unless the owner asks.
- **Time:** the hospital time zone is a setting; its default is Africa/Douala.

Background knowledge, including the workflows of the owner's OPES Triage product, is in the [knowledge base](knowledge/README.md).

## 2. Technology (mandatory)

- **Backend: Java with Spring Boot, and PostgreSQL.** Plain Java servers (such as the JDK HTTP server) are not accepted. A Spring Boot Maven parent alone does not count: the service must run on Spring Boot.
- **Web:** keep Next.js and TypeScript. No rewrite.
- **API first:** write or update the versioned OpenAPI contract before changing a handler or screen. New contracts use OpenAPI 3.1.
- **Migrating existing services:** in stages, keeping clinical rules, API behaviour, database schema, row-level security, transactions, audit and outbox. Prove the same behaviour before switching. Do not delay a broken workflow for the migration.
- No Kafka or service splits without a real need.

**State on 12 December, evening (`main` at `11336f0dc`), by source inspection:** `clinical-core` runs only on Spring Boot (the plain Java server was removed), but its handlers still use the old JDK handler interface behind an adapter. `staff-signin` moves to Spring Boot in PR 631. `analytics-feed` and `audit-relay` still have no Spring Boot application class, and the identity backend (M33 administration and staff login) lives in the Next.js app. The audit and the plan to finish: [backend target architecture plan](engineering/backend-target-architecture-plan-2026-12-12.md).

## 3. What must be delivered

**First:** one complete, tested workflow, triage → doctor's queue → consultation. See [the first delivery](engineering/first-delivery-triage-to-consultation.md), including what it lists as not proven. Then expand, one workflow at a time.

**Must have: check-in by QR code, with no account** (owner, 12 December).

1. Staff create a consultation point and Medicuria generates its QR code.
2. The patient scans it and enters their information. No account or sign-in is required.
3. The patient joins the queue automatically, is seen there by staff and is called to have vitals taken.

The routine payment rule and the emergency bypass still apply. Source code for the QR poster and self-registration already exists (`apps/web/components/check-in/SelfRegistration.tsx`, `ConsultationArrivalHttpHandler.java`): check and extend it, do not rebuild it. It answers "not configured" until `MEDICURIA_M03_SELF_CHECKIN_ACTOR_ID` and `MEDICURIA_M03_SELF_CHECKIN_FACILITY_ID` are set. It was not run when this was written.

**Before go-live:**

| Deliverable | Where it is specified |
|---|---|
| All modules in the module register and all screens in the screen register | [modules](../registers/canonical-modules.json), [screens](../registers/canonical-screens.json) |
| Job roles with assignment, one merged dashboard per job; nobody sees what they may not access | [job roles](specs/SPEC-job-roles.md) |
| Emergency (break-glass) access | [emergency access](specs/SPEC-emergency-access.md) |
| Advanced audit log | [audit log](specs/SPEC-advanced-audit-log.md) |
| Offline or hybrid working, including blood bank and specialty clinics | architecture, section 12 |
| Doctor's orders arrive directly in the laboratory, imaging and pharmacy queues | owner decision, 10 December |
| Integrated health programmes (an addition to the modules) | [programmes](authority/health-programmes/README.md) |
| Hospital seal upload | owner decision, 9 December |

Nothing that exists today (screen, form, report, printout or workflow) may disappear while merging or cleaning up.

## 4. Product rules

- Default to the shortest real hospital path. Extra approval steps are settings a hospital can switch on. Automatic safety checks stay.
- Make choices configurable with a safe default, so that a question does not block work. Access checks, audit and isolation are not settings.
- Never delete hospital reference data such as drug lists; an administrator changes its status.
- One patient-list design, one critical-alert design, one font, flat cards, row actions shown in words, an icon on every navigation item and action, no page action that repeats the sidebar.
- Do not build what already exists. Check the source, the live system and the demo first.

## 5. Which document wins

| Subject | Authority |
|---|---|
| Product scope, technology, priorities | this page |
| Architecture, clinical safety, security, data rules | [Architecture v2.1](authority/MEDICURIA_Platform_Architecture_v2.1.md) |
| Look and styling | [Styling v3.0](authority/MEDICURIA_Master_Styling_v3.0.md) |
| Screen layout, composition and interaction | [UI/UX v2.4](specifications/medicuria-2026-12-05/package/specifications/MEDICURIA_FABLE_Master_UIUX_Design_v2.4.md) |
| Screen identities and count | the screen register (272 on 12 December) |
| What a screen must do, where v2.4 is silent | [UI/UX v1.1](authority/MEDICURIA_UIUX_Master_v1.1.md) |
| Specialty clinics | [M17 framework v1.0](specifications/medicuria-2026-12-05/package/specifications/MEDICURIA_M17_Specialty_Framework_v1.0.md), a proposal: new packages stay inactive until approved |

The design order above is a default chosen to settle the earlier conflict between v2.2, v2.4, v3.0 and v1.1; the owner may change it. Older text that says 261 screens is out of date, and the checking tools that still expect 261 need updating.

## 6. When something is done

Done means tested: a signed-in browser, the real API and PostgreSQL; save and reload; a retry after a lost reply makes no duplicate; the wrong role or facility is refused; queues update correctly; English and French; desktop and phone widths. A UI change also needs screenshot and accessibility evidence.

A merge, a passing CI run or a route that renders is not acceptance. Follow the [acceptance policy](quality/MODULE_ACCEPTANCE_POLICY.md). Clinical and release gates (Issue #71) stay in force.

## 7. One folder, one GitHub repository

- **One project folder:** `D:\Medicuria`, on branch `main`.
- **One repository:** https://github.com/opeshealth/medicuria, using the `opeshealthsystems` account.
- No second clones, extra worktrees, export or build copies, or project files on other drives. Temporary files go in a temporary folder and are removed in the same piece of work.
- One writer in the folder at a time. Pull before starting. Commit and push each finished piece; leave nothing loose.
- Deploy on this computer only a build that passed and keeps sign-in working. No force push.
- The one exception outside the folder is `D:\Medicuria-backup`, the nightly backup.

## 8. Cleanup instructions

The computer does not yet follow section 7. On 12 December there were more than 20 worktrees (inside `D:\Medicuria\.claude\worktrees`, in the user profile and temporary folders, and `D:\Medicuria-mobile-preview`), about 90 local branches, a stash, several `D:\medicuria-export-*`, build and backup folders, and `D:\Medicuria` itself was on a side branch, hundreds of commits behind `main`, with uncommitted changes.

Clean up in this order. Save first, delete last.

1. **Stop other writers.** Close or finish every other session using the repository.
2. **List.** `git worktree list`, `git branch -vv`, `git stash list`, `git status` in the folder and in each worktree.
3. **Save work.** Push every branch with commits that GitHub does not have. Commit and push uncommitted work in each folder to a `backup/...` branch, including the stash. Never commit secrets, patient data or database dumps: the repository is public.
4. **Return the main folder to `main`.** Only after step 3: `git switch main`, then `git pull --ff-only`. Bring saved work back by reviewed merge; never overwrite newer work with older.
5. **Ask the owner** before deleting anything. Show the list of folders and branches, their size, and whether each is saved on GitHub.
6. **Remove worktrees** with `git worktree remove <path>`, without `--force`. If it refuses, go back to step 3. Then `git worktree prune`.
7. **Delete local branches** that are merged, with `git branch -d`.
8. **Folders outside the repository** (`D:\medicuria-export-*`, `D:\medicuria-apk-*`, `D:\medicuria-mobile-build-*`): delete after checking that nothing in them is the only copy.
9. **Check before touching:** `D:\MedicuriaBackups`, `D:\medicuria-backups` and `D:\Medicuria-demo-backups` may hold the only database backups, and running demo containers may use them. `D:\medicuria-website` may be a separate website; confirm first.
10. **Verify.** `git worktree list` shows only `D:\Medicuria`; `git status` is clean on `main`; the demo still starts and staff can sign in.

Do not use `git clean -fdx`, `git reset --hard`, or a Docker volume prune as a shortcut.
