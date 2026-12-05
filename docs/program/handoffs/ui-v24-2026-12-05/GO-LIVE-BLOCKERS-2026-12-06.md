# Go-live blockers, Padre Pio Hospital, 6 December 2026

Read-only audit of `Medicuria-int`, 5 December 2026. No builds or containers were run and nothing was changed. "Verified" means I read it in source. "Inferred" means it comes from handoff notes or reasoning and I did not check it in code.

**Bottom line:** the installed stack is the synthetic demo stack (`deploy/synthetic`). It is not a production install. The production chart says: "**Hospital production release is denied.**" (`deploy/production/README.md`, intro paragraph). Using the demo stack for real patients tomorrow is not safe.

## STOP items

| # | Item | Evidence | Who acts |
|---|---|---|---|
| S1 | **No real staff identity.** Sign-in goes through the synthetic OIDC issuer (`oidc-synthetic.test`) on the demo stack. The persona catalogue (`deploy/synthetic/init/personas.catalog`) holds fictional role accounts. Staff choose a role card and enter no password (inferred from the brief and notes, not re-read in the login code). Production needs `oidc.issuer`, `oidc.jwksUri`, `oidc.jwksPins`, `oidc.maxLoginAgeSeconds` and `web.opsOidc.clientId`, plus `web.identity.*`, which is "off by default". None of these is supplied. | Verified: `deploy/synthetic/compose.e2e.yaml:197-203`, `deploy/production/REQUIRED_INPUTS.md` (Identity and governance table) | Hospital IT supplies the identity provider. Engineering wires it up. |
| S2 | **No real staff accounts or role grants.** Grants come from M33 approval and grant sync. That needs two named operators and two database logins, and none is commissioned. | Verified: `REQUIRED_INPUTS.md` (`web.m33.enabled`, `grantSync.*`), `deploy/production/M33_AUTHORITY_COMMISSIONING.md` | Hospital names the operators. Engineering commissions them. |
| S3 | **Gated clinical modules are switched on in the demo with a fake authorization.** The demo compose sets `MEDICURIA_M07..M20/M36_AUTHORIZATION_REF: SYNTHETIC-CI-NOT-AUTHORIZED`. Its own comment says this "is not an authorization". In production every gated module (M07–M15, M17–M20, M36) defaults to `enabled: false` with an empty reference. M19 billing and M18 portal are on that list. | Verified: `deploy/synthetic/compose.e2e.yaml:3-4, 83-93`, `deploy/production/chart/medicuria/values.yaml:283-297` | A clinical reviewer gives a written Issue #71 authorization for each module. The owner must not use these modules on real patients until then. |
| S4 | **Everything on the stack is fictional.** Patients, staff, wards and the medicine-dose policy are invented. Only the "demo" wording was removed, so screens show the real hospital name over fictional records. Demo clinical values are marked `SYNTHETIC-DEMO, not real policy` (for example the nutrition allergy age and meal window). | Verified: `HANDOVER.md` (lines 24-25), `compose.e2e.yaml:194-195` | Owner. Clinical governance supplies the real values. |
| S5 | **There is no production install.** The chart refuses to render until required inputs are supplied: Kubernetes ≥1.29, External Secrets, PostgreSQL 18.6 with verified TLS, image digests, cell, tenant and facility IDs, and a KMS. None is supplied. "None of these exist in this repository." The identity database "files are marked for DBA review". | Verified: `deploy/production/REQUIRED_INPUTS.md` lines 1-3 and the Database table | Hospital IT and engineering |
| S6 | **No backup or restore has been proven for the target install.** The runbook says: "never executed against a production system… No RPO or RTO is claimed". It also lists missing inputs: the backup KMS, object store, WAL archive and retention. I found no schedule for the demo stack. The nightly GitHub backup pushes source code, not the patient database (inferred from memory notes). | Verified: `deploy/production/BACKUP_RESTORE_RUNBOOK.md:3, 27, 53` | Hospital IT sets RPO/RTO and runs a restore drill. Engineering supports. |
| S7 | **Billing cannot take payments safely yet.** No currency is approved. The server takes only whole numbers in the smallest unit and cannot tell 5000 from 500000, so the screen alone sets the scale. The screen guard is new and has only been checked in unit tests, not in a browser. M19 is also a gated module (see S3). | Verified: `billing-amount-safety.md:7-8`, `Body.java:33-37`, `values.yaml:295` | The hospital creates and approves XAF (0 decimals) in Setup with two people. A clinical reviewer or the owner authorizes M19. |

## HIGH

| # | Item | Evidence | Who acts |
|---|---|---|---|
| H1 | **The patient portal refuses every patient.** The only `PatientSessionResolver` is the default, which throws `patient_identity_unverified`. The default `ConsentPort` always says no. The seeded account is `INVITED`, not `ACTIVE`. Treat the portal as off. It is not dangerous, but it cannot be used. | Verified: `services/portal-core/src/main/java/org/medicuria/portal/PatientPorts.java:42-45` (no other implementor found), `portal-identity.md` | Engineering (P03 patient identity adapter) and a clinical reviewer (M18 is gated) |
| H2 | **Permission gaps for working roles.** The ward manager has no nursing, medication, observation-alert or M37 permission, so the task, dose and alert columns are refused. Nurse, receptionist and pharmacist get 403 on the facility profile, so their screens and printouts show no hospital name. That fix is "source written, not compiled, not built". | Verified in notes: `ward-manager-home.md:12-29`, `hospital-name-access.md:3`, `HANDOVER.md:37` | Engineering. The hospital decides each role's permissions. |
| H3 | **Optional clinical connections are off.** M08 formulary and M09 bedside checks refuse. M11 lab critical alerts stay pending unless the alert relay to M37 is configured. `bedsideDevices.maxScanAgeSeconds` has no default. A critical lab result would not be delivered as an alert. | Verified: `REQUIRED_INPUTS.md` (`laboratoryAlerts.*`, `medicationContent.*`), `CLINICAL_OPTIONAL_CONNECTIONS.md:74, 89` | Clinical governance, engineering |
| H4 | **The certificates are a synthetic CA** (`CN=SYNTHETIC ONLY CA`). Default lifetime is 90 days, or `MEDICURIA_SYNTHETIC_CERT_DAYS`. The expiry depends on when `secrets.sh` was last run. The memory note gives 11 December 2026, but I did not check the live certificate. Every device must trust this CA manually. There is no rotation plan. | Verified: `deploy/synthetic/init/secrets.sh:22-30, 54-57` | Hospital IT: a real certificate for the real hostname. Run `openssl x509 -enddate` on the live certificate today. |
| H5 | **The current UI work is unverified.** The branch is "UNVERIFIED work saved in a hurry" on `backup/claude-ui-v24-2026-12-05`, not rebased on main. Do not merge it before a build and an on-screen check. React render tests have not been run on this machine. Six roles were checked on screen. Ward manager, HR, stores, radiographer and the rest were not. | Verified: `HANDOVER.md:6-8, 18, 36` | Engineering |
| H6 | **The 200 GB SQL Server history is not imported.** Not started, by the owner's choice, so there is no patient history. A Health ID must come from OHN and must not be invented by M01 (memory note). | `HANDOVER.md:32` | Owner |

## MEDIUM

| # | Item | Evidence | Who acts |
|---|---|---|---|
| M1 | **French has not been reviewed.** Thousands of texts are machine or engineer written, and five spelling fixes were made only in M19. | Inferred, plus `revenue-screens.md:19` | A French-speaking clinical reviewer |
| M2 | **Specialty clinics (M17) are off.** They are blocked on approved clinical definitions. | `HANDOVER.md:30`, `values.yaml:293` | Clinical reviewer |
| M3 | **Printouts need hospital profile values and a seal.** These are set in M29 facility settings, and roles without access print without a name (H2). I did not check whether the seal and letterhead are filled in on the live stack. | Inferred, plus `HANDOVER.md:37` | Hospital admin |
| M4 | **Time zone.** Production needs `cell.facilityZone` (an IANA zone, Africa/Douala). I did not confirm what the demo stack uses. | `REQUIRED_INPUTS.md` Platform table | Hospital IT |
| M5 | **Monitoring and alerting.** Only a telemetry contract exists. I saw no deployed alerting for dead-lettered events or certificate expiry. | `deploy/monitoring/TELEMETRY_CONTRACT.md:12`, `CLINICAL_OPTIONAL_CONNECTIONS.md:89` | Hospital IT |
| M6 | **Audit log, offline use and power cuts.** An audit relay image exists and is disabled by default. I did not verify offline or downtime procedures. A paper fallback is needed. | `deploy/production/README.md` Images section | Hospital and engineering |
| M7 | **The labour rule and clinical windows have no real values.** `minRestHours`, `allergyMaxAgeHours` and `mealWindowMinutes` must come from governance. | `REQUIRED_INPUTS.md` | HR and clinical governance |

## Minimum to start a supervised pilot (fictional data only, parallel to paper)

1. Run it as a training and demo pilot on fictional patients only, with paper remaining the record of care.
2. Check the live certificate expiry today. Re-issue it if it is before the end of the pilot.
3. Build and screen-check the UI branch for every role, or deploy the last verified build.
4. Approve XAF (0 decimals) in Setup with two people, and test one receipt end to end.
5. Fix or accept the H2 permission gaps for the roles taking part.
6. Take a database dump each night and do one restore test on another machine.
7. Have a named engineer on site, and keep a written list of any problems found.

## Do not go live with real patients until

1. A real staff identity provider is in place, with named accounts and passwords or MFA, and role grants are approved through M33 (S1, S2).
2. Each Issue #71 module used has a written independent authorization. The `SYNTHETIC-CI-NOT-AUTHORIZED` references are removed (S3).
3. The real dose policy, clinical windows and lab critical-alert routing are approved by clinical governance (S4, H3, M7).
4. Production infrastructure is installed: TLS from a real CA, KMS, and a database with verified TLS (S5, H4).
5. Backups are scheduled and a restore drill has passed, against an RPO and RTO agreed with the hospital (S6).
6. The fictional records are removed or isolated, and real data is loaded only through an approved import (S4, H6).
7. French is reviewed for the screens in use (M1).
