# Medicuria go-live recommendation

Independent engineering review, 9 December 2026. Review and planning only: no code, configuration or demo setting was changed.

## Recommendation: hold hospital go-live

The audit's own conclusion stands, but for sharper reasons than it gives. Its headline numbers are correct (1,518 scenarios: 35 passed, 114 failed, 1,369 blocked; recounted with no duplicates or gaps). The numbers understate the risk in two ways:

- **The 114 failures are almost all cosmetic.** 104 are a 44 px button where the design asks for 48 px at phone width. No clinical safety rule was observed failing on screen.
- **The serious problems sit outside the "failed" count.** They are in the blocked bucket, in findings with no scenario, or were missed by the audit and found by this review in source.

## The eight most consequential risks

| # | Risk | Status | Evidence |
| --- | --- | --- | --- |
| 1 | **Pharmacy cannot release any prescription on a fresh install.** A decoding fault reads an empty interaction-content version as 0, so the release gate never recognises a recorded pharmacy review. It fails safe (delay, not wrong release), but it stops the prescribing-to-pharmacy handoff and hid 19 downstream checks (cancellation, allergy change, expiry, single use, handover). | Confirmed in source by two reviewers and by me. The audit rated it an evidence gap, and its 30 scenarios are marked blocked, not failed. | `services/clinical-core/.../medication/MedicationInteractions.java` line 155; `evidence/pharmacy-peer.json` (5 of 14); `evidence/clinical-followup.json`; `scenarios/workflow-round-medication-jdbc.json` |
| 2 | **A full restore would not give staff a working sign-in.** The sign-in database, the cluster roles and grants, and the signing keys are in no backup. The shipped restore drill fails on all 21 databases. Database backups are not scheduled: one set exists, from 7 December. | Confirmed. I checked the task scheduler: the only Medicuria task is the GitHub code backup. Whether the archives themselves are sound is untested (the audit compared table definitions only). | `evidence/backup-targets.json`, `restore.txt`, `restore-diagnostic.json`, `backup-manifest.json`; `deploy/synthetic/restore-drill.sh` lines 51–54 |
| 3 | **Backup files are readable and changeable by any signed-in user of the machine**, in plain text, together with their checksum file. Each restore drill also leaves a full copy behind. | Confirmed. | `evidence/backup-permissions.json`, `restore-cleanup.json` |
| 4 | **Emergency (break-glass) access does not exist as a working feature.** The staff screen is a fixed "not switched on" panel, and no clinical service honours a grant. The identity administration module (M33) returns errors on every visit to six or seven screens because its connections are not configured. | Confirmed in source (product gap) and in receipts (configuration gap). The audit described it as intermittent on one screen. Fails closed: the risk is delayed care. | `apps/web/app/workforce/clinical/SharedOps001Workspace.tsx` line 229; `services/identity/db/break_glass_v1.sql` (unused by any service); `evidence/service-read-errors.json`, `targeted-ui.json` |
| 5 | **Unacknowledged critical laboratory results are not escalated automatically unless two settings are present, and no deployment file sets them.** | Confirmed in source; not in the audit. The running demo's setting was not inspected. | `services/clinical-core/.../laboratory/LabCriticalSweepWorker.java`; no match under `deploy/` |
| 6 | **Staff credential database is owned by the application's own account, with row security off.** That account can remove the protections on the sign-in audit table. Sign-in audit is also not forwarded to the central audit store. | Confirmed. Must be fixed before real credentials are loaded. | `evidence/signin-boundary.json`; `deploy/synthetic/init/staff-signin-init.sh` line 49; `evidence/supporting-db.json` |
| 7 | **Capacity for 5,000 patients a day and 500 staff is unmeasured, and two limits are already visible.** Service connection pools add up to about 185 (demo) and about 470 (production defaults) against roughly 100 database connections. The triage board measured about 15 s at p95 against a 500 ms target. No load-test tooling exists. The 3,000 physical visitors add no system load: no visitor logging exists. | Pool arithmetic and triage figure confirmed from source and the 6 December benchmark; everything else is missing evidence. | `evidence/capacity-config.json`; `docs/engineering/GO_LIVE_GAPS_2026-12-06.md`; reviewer report 04 |
| 8 | **Access control is unproven where it matters most.** None of 244 role scenarios passed. Twelve permissions that were removed from the source are still granted to seven demo accounts (for example a surgeon recording anaesthesia, a ward manager approving admissions). Three physician cards share one identity, so two-person approvals cannot be tested with them. The hospital seal is returned to every signed-in account on main. | Confirmed by receipts; referred to Codex. Server-side refusal has been tested for HR, procurement and theatre only. | Codex RBAC follow-up `grant-trace.json`; `scenarios/workflow-round-entitlements.json`; `services/operations-core/.../FacilityDisplayApi.java` lines 22–25 |

## Where the audit overstates or understates

- **Understated:** risks 1, 4 and 5 above; the seal exposure (the audit called it a local change only).
- **Overstated or unsupported:** the imaging handoff pass (W04-B01) depends on a test the auditor edited; "8 addresses retained after logout" are public patient-portal pages; the image finding's "signatures" is wrong (logo, seal, watermark only); the 7 December backup lacking sign-in is not itself an omission (sign-in arrived on 9 December).
- **Cannot be relied on for acceptance:** no running image can be tied to a source commit, and the demo was under heavy load during the audit (99% CPU, sign-in timeouts). Demo results justify holding go-live; they cannot accept a module.

## What must be true before go-live

1. Risks 1–6 fixed and proven by the acceptance tests in the [remediation register](02-remediation-register.md).
2. A clean-host restore that ends with a staff sign-in and one clinical read and write, with scheduled, protected backups.
3. One medication journey proven in a browser, from allergy and prescribing through pharmacy release to bedside administration.
4. A load run at the real arrival rate with 500 distinct sessions, within the architecture targets, after the connection budget is set. See the [test plan](03-test-plan.md).
5. Codex's access-control answers for medication, allergy, emergency access and refunds, and the retired grants removed.
6. Hospital decisions: interaction content and release policy, emergency-access policy, recovery time and data-loss targets, who may read the seal, and which features are off on day one (portal, blood bank, offline working, specialty packages).

## Order of work

Pharmacy release fix → backup inventory, protection and schedule → restore proof with sign-in → sign-in database ownership → identity (M33) configuration and emergency-access decision → critical-result escalation → connection budget and load harness → shared screen fixes (one stylesheet token clears about 104 failures).
