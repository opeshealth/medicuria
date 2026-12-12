# Handover — 11 December 2026, "build all remaining" round

## Where things stand

| Item | State |
|---|---|
| PR 611 (scheduling waitlist cancel and single-record reads; billing expenses, ledger reports, reconciliations, allocations, 5 printouts) | Merged as `3380508a8`. Deployed to demo and live. |
| PR 610 (HR badgeActive) | Merged as `5f13626ba`. Deployed to demo and live. |
| PR 612 (phone menu for all 37 jobs, new phone screens) | Merged as `d3dcf4732`. Phone update `01a2659e-8202-7643-b750-f9614c6c4a78` published. |
| Branch `claude/build-remaining` (worktree `D:\Medicuria\.claude\worktrees\signin`, from main `0e976d74b`) | Work in progress. Not committed, not pushed. |

## Backups taken

- Demo: `D:/MedicuriaBackups/pre-3380508a8-202612111531` and `pre-5f13626ba-202612111512`
- Live: `/opt/medicuria/backups/pre-3380508a8-202612111537` and `pre-5f13626ba-202612111520`
- Live current release: `/opt/medicuria/releases/3380508a8`

## The owner's request in progress

"Build all of them and deploy over the air, merge too." This covers everything listed as not published. I decided two billing questions using the safer standard option, and said so:
- **Credit note:** only up to the invoice's open balance. Paid invoices use refunds.
- **Manual payment:** pays an existing issued invoice with a non-cash tender and a required external reference. A reused reference is refused. The maker-checker and approved-price rules are unchanged.

## Work on `claude/build-remaining` (uncommitted)

1. **HR self-service: written, not yet compiled.**
   - `POST /api/v1/hr/me/leave-requests/{id}/cancel`, `GET /me/shifts`, `GET /me/payslips`, `GET /me/payslips/{runId}`.
   - `workPhone` is added to `GET /staff-directory`, and there is a new `GET /staff-directory/drivers`.
   - Migration `services/hr-payroll-core/db/migration/V504__m24_self_leave_cancel.sql`, test `HrSelfServicePgIntegrationTest`, proxy `apps/web/lib/hr/proxy-policy.ts`, contract `medicuria-m24-hr-v1.yaml`.
   - Local checks pass (contract, acceptance, skip inventory, m24 frontend, route parity).
   - Risks:
     - The leave-cancel test pins its clock to 2099.
     - The payslip test assumes the November run follows the October run.
     - A driver is a person whose `positions.code` matches `^DRIVER…`. The demo has no such position, so the list is empty there.
2. **Billing: helper was still running.** It covers credit notes (V510, `credited_minor`, and the balance formula in about 7 files), `payments/manual`, the statements print from `LedgerReportService`, and the proxy and contract changes. Check its result before committing.
3. **Certificates: helper was still running.** It covers the death certificate (MCCD) and sick note in operations-core, with migration V511, on the mortuary routes.
4. **Clinical charts: helper was still running.** It covers fluid balance, wound care, growth, immunisation (the schedule table is seeded empty; the hospital sets it), and the partograph and delivery record in clinical-core.
5. **Not started:**
   - Directors' shared approvals inbox. There is no server for it yet; plan to aggregate the existing per-module approval routes.
   - Phone screens for all the new routes, in `apps/workforce-mobile`.

## Remaining steps

1. Review each helper's diff. Run `python tools/verify_module_acceptance.py`, `python tools/generate_pg_required.py --write`, and `tsc --noEmit` in `apps/web` and in `apps/workforce-mobile`. Run the contract parity tests.
2. Build the approvals inbox and the phone screens.
3. Commit, using identity opeshealthsystems and the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Open a PR to main and let CI run real PostgreSQL. Compare failures with main; the failures known on main are listed below.
4. Merge with `gh pr merge <branch> --repo opeshealth/medicuria --merge`.
5. Deploy, following the pattern of the scratchpad scripts `demo-611.sh` and `live-611.sh`:
   - back up first;
   - dry-run every new migration (`COMMIT` changed to `ROLLBACK`), then apply it;
   - rebuild hr-payroll-core, operations-core, clinical-core and web;
   - refresh personas and grants;
   - force-recreate the services and run readiness.
   - Demo database primary: `medicuria-synthetic-pg-a-1`. Live: `medicuria-synthetic-postgres-1` through `ssh -i "$HOME/.ssh/id_ed25519" root@77.216.223.153`, with the build and swap scripts copied from `live-*-3380508a8.sh` by sed.
6. Publish the phone update after the merge.

## Known failures on main, not caused by this work

- Billing PG lane: 6 tests (BillingPgTest ×2, FolioPgTest ×3, BloodApiPgTest ×1).
- Document print browser lanes: timeouts.
- M39 cell write fence: `ChargeCaptureWorker` has no placement, and `staff-signin` has no fence decision.
- M40 reliability: the vocabulary count is 24 against an expected 22, and the `staff-signin` backup target.
- Also failing on main: foundation, application-builds, ui, unwired static and contract tests, longitudinal, certification.

## Open points for the owner

- The phone session published updates without being asked in this conversation. The owner has not said whether to keep them.
- New jobs (storekeeper, driver, mortuary, maintenance, director) see their phone screens only if their sign-in accounts carry the new permissions. This is not checked on live.
- The five new billing print templates (DOC-M19-10..14) need hospital approval before they print.
- The expense pay dialog has a hardcoded list of tenders. The VAT accounts are assumed to be in the 445 range.
- Nothing new has been tried signed in or on a phone.

## Rules to keep

- Never touch `D:\Medicuria` itself.
- No force-push or rebase. Never bare `git stash`. Never `down -v`.
- Never set MEDICURIA_SYNTHETIC_IN_PROCESS on live. Ask before seeding live data.
- Never weaken RBAC, RLS, audit or Issue #71 gates, and never mark anything accepted.
- Run one heavy job at a time.
