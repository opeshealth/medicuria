# Go-live gaps: from the synthetic demo stack to a real hospital

> **Older document.** Parts of it are wrong now. For what is missing or unproven, read [12-not-built-not-proven.md](../spec/12-not-built-not-proven.md).

6 December 2026. Derived from the repository only. Nothing was run. No approval, credential or clinical value is invented here. Where I did not check something in code, it says so.

The detailed chart inputs are in `deploy/production/REQUIRED_INPUTS.md`. An earlier audit is in `docs/program/handoffs/ui-v24-2026-12-05/GO-LIVE-BLOCKERS-2026-12-06.md`. This page adds the config keys, who supplies each item, and whether code changes are needed.

**Plain summary.** The running stack is `deploy/synthetic` plus the e2e overlay `compose.e2e.yaml`. It uses a throw-away sign-in issuer, a throw-away CA, fictional people and a fake clinical authorization. `deploy/production/README.md` states that hospital production release is denied. Real patients need the items below.

Code needed: **N** = configuration or a supplied document only. **Y** = engineering work. **P** = partly.

## 1. Clinical module authorizations (Issue #71)

The demo sets `MEDICURIA_<M>_ENABLED=true` and `MEDICURIA_<M>_AUTHORIZATION_REF=SYNTHETIC-CI-NOT-AUTHORIZED` in `deploy/synthetic/compose.e2e.yaml` (lines 105-162, 211-227, 336, 407-433). The file itself says this is not an authorization. The services read the pair on every request, so removing it takes effect at once.

| Module | Service that enforces the gate | Production key |
|---|---|---|
| M07 allergies, M08 medication, M09 dose administration, M10 nursing, M11 lab, M12 imaging | clinical-core | `gatedModules.M07..M12` in the chart, which sets `MEDICURIA_Mxx_ENABLED` and `_AUTHORIZATION_REF` |
| M13 pharmacy | pharmacy-core | `gatedModules.M13` |
| M14, M15, M19, M36 | operations-core | `gatedModules.M14`, `M15`, `M19`, `M36` |
| M17 specialty clinics | specialty-core | `gatedModules.M17` |
| M18 patient portal | portal-core | `gatedModules.M18` |
| M20 insurance | insurance-core | `gatedModules.M20` |

The web server checks the same pair before it proxies. Set the same values on the `web` pod.

- **Needed:** one written, independent clinical authorization per module you use, with its reference. In the chart: `gatedModules.<Mxx>.enabled: true` and `authorizationRef: "<real reference>"`. Production defaults for all 14 are `enabled: false` with an empty reference (`values.yaml` 284-297).
- **Who supplies it:** the independent Issue #71 reviewer, on the hospital's clinical governance decision. I cannot and did not create one.
- **Code changes:** N. The gate code exists. The chart cannot verify that a reference is genuine.
- Enable only the modules the hospital will use on day one. A module left dark answers 503 `module_not_authorized`. Check that no day-one screen depends on a dark module.

## 2. Production composition root: what is not met

`services/clinical-core/.../production/ProductionConfig.java` refuses to start on any missing or doubtful value. In the `production` profile it also requires: verified database TLS (`sslmode=verify-full`), a standard HTTPS issuer and a production-grade KMS provider.

| Requirement | What is needed | Who supplies it | Config key | Code? |
|---|---|---|---|---|
| Staff identity provider | OIDC issuer, JWKS, pinned keys, maximum login age, one audience per service. The demo uses `oidc-synthetic.test` and one-click role cards with no password | Hospital IT, plus the session owner for the login age (no default) | `oidc.issuer`, `oidc.jwksUri`, `oidc.jwksPins`, `oidc.maxLoginAgeSeconds`, `services.<name>.oidcAudience`, `web.opsOidc.clientId`, `web.identity.*` (all of `web.identity` is off by default). Env: `MEDICURIA_OIDC_ISSUER`, `_JWKS_URI`, `_JWKS_PINS`, `_AUDIENCE`, `_MAX_LOGIN_AGE_SECONDS` | P. Wiring exists. The demo `demo-start` route and the persona catalogue must not ship. I did not verify that the web tier refuses `demo-start` outside the synthetic profile. Check it |
| Staff accounts and role grants | Two named operators and two database logins for M33 approval, then grant sync | Hospital names the people. Engineering and the DBA commission them | `web.m33.enabled`, `grantSync.*`, `web/identity-admin-dsn`, `web/identity-m33-screens-dsn`. Steps: `M33_AUTHORITY_COMMISSIONING.md`, `M33_GRANT_SYNC.md` | N |
| Token exchange and service clients | Per-service client credentials; per-facility short-lived peer tokens (900 s at most) for M06, M08, M09, M11, M12, M03 and M37 roster | Hospital IT or the credential provider | `oidc.tokenEndpoint`, `<worker>/oidc-client-secret`, `clinical-core/<m08-content, m09-devices, m06-*, m11-alerts, m03-clearance>/<facility UUID>/token`, `operations-core/m37-roster/<facility UUID>/token`. Demo equivalent: the `clinical-peer-tokens` container | N. A token-minting process must be run at the site |
| Patient identity | The patient portal has no real session resolver. The default `PatientSessionResolver` throws `patient_identity_unverified`, and the default `ConsentPort` says no (`portal-core/.../PatientPorts.java`). The seeded portal account is `INVITED`. Local identity proofs for M01/M02 booking are off without keys | Engineering built the token adapter 2026-12-06 (`MEDICURIA_PORTAL_PATIENT_SESSION=token`, off by default; set only on the synthetic stack). It accepts only a verified `patient.self` token. Accounts still go INVITED -> VERIFIED -> ACTIVE through three different staff, and M32 consent is still refused by default. A clinical reviewer authorizes M18. Hospital supplies the proofing process. OHN issues Health IDs; M01 must not invent them | `identityProof.enabled`, `identityProof.publicKeys`, secret `clinical-core/identity-proof-key` | **Y** for the portal adapter. Keep M18 dark until then |
| Evidence issuers (two-person) | M16 referrals, M32 privacy, M27 mortuary issue signed evidence. Each stays closed until commissioned | Hospital names two people per issuer. Hospital or KMS owner generates the Ed25519 keys | `evidenceIssuers.referrals/privacy/operations.enabled`, `.signingKeyId`; secrets `<service>/evidence-issuer-db-password`, `<service>/evidence-signing-key` | N |
| Attestation publisher and internal signing | M05 attestation key, M31 native signing keys, audit relay signer and independent proof | Audit governance approves the signer key ID and registers the public key. Hospital IT holds the keys | Env `MEDICURIA_M05_ATTESTATION_KEY_FILE`, `_KEY_ID`, `MEDICURIA_OPS_SIGNING_ATTESTATION_DIRECTORY`, `MEDICURIA_OPS_SIGNING_KEK_DIRECTORY`, `_KEK_ID`; secret `audit-relay/signing-private-key`; `workers.audit-relay.*` | **Y.** `REQUIRED_INPUTS.md` states "The Helm chart does not mount these yet". Without them signing stays off and fails closed. Whether the hospital needs it on day one is a decision |
| Key management | A managed KMS or HSM adapter. The base production image has none. The synthetic provider is refused in `production` | Hospital IT or the KMS vendor | `kms.provider` (`MEDICURIA_KMS_PROVIDER`), `kms.*KeyId` (four ids), `kms.cidrs`, `kms.port`, `kms.providerSecretKeys`. Guide: `KMS_PROVIDER_INTERFACE.md` | **Y** unless the provided managed-transit adapter in `tools/` suits the hospital's KMS. Then build a derived image |
| SMS and e-mail | M37 notifications go through an HTTPS gateway. With no URL the dispatcher is `FailClosed`, so nothing is sent. The code accepts only public HTTPS hosts on an allowed list and a bearer of at least 16 characters. I found no SMS or e-mail vendor adapter, only this generic gateway | Hospital chooses a provider or gateway that fits this request format | Spring keys `medicuria.ops.notify.provider-url`, `.provider-name`, `.allowed-hosts`, `.bearer`, `.callback-keys`. I did not find a chart value that sets them | **P.** I did not check whether any real provider speaks this request format. The chart may need a values entry |
| Payer endpoints | Insurance (M20) keeps payers, rules and claims inside the system. I found no outbound payer or clearing-house submission adapter. The claim relay goes to programmes-core only | Hospital and each payer decide the exchange method | `claimProgrammesRelay.*`, `insuranceBillingLedger.clientId`. Payer data is entered in the screens | **Y** if electronic submission is required. If staff submit on paper or by portal and record the result, N |
| Databases | PostgreSQL 18.6 with verified TLS. Separate runtime and migrator roles per service. Identity-database scripts applied by a DBA | Hospital DBA | `database.host`, `.port`, `.adminUser`, `.cidrs`, secrets `shared/db-ca-pem`, `<service>/db-password`, `<service>/migrator-password`. Migrator needs `BYPASSRLS` | N |
| TLS certificates | A certificate from a real CA for the real hostname. The demo CA is `CN=SYNTHETIC ONLY CA`, made by `deploy/synthetic/init/secrets.sh` (90 days by default). Every device trusts it by hand today | Hospital IT | `shared/edge-tls-crt`, `shared/edge-tls-key`, `shared/truststore-p12`, `shared/truststore-password`, `edge.*`, `web.host` | N. Check the live certificate expiry today |
| Secrets management | External Secrets Operator and a secret store. The chart creates no `Secret` | Hospital IT | `secretStore.name`, `secretStore.pathPrefix` | N |
| Platform | Kubernetes 1.29 or later with a NetworkPolicy-enforcing CNI, image digests, cell, tenant and facility UUIDs, time zone | Hospital IT, engineering for images | `*.image.repository`, `*.image.digest`, `cell.id`, `cell.tenantId`, `cell.facilityId`, `cell.facilityZone` (Africa/Douala) | N. Images must be built and scanned first |
| Backups and restore | The runbook says "never executed against a production system" and claims no RPO or RTO. Inputs not provided: backup KMS, object store with retention lock, WAL archive, retention, RPO, RTO. The repository's nightly GitHub backup is source code, not patient data | Hospital IT sets RPO and RTO and runs the drill | Chart block `reliability` / M40 backups (`values.yaml` around line 245; every value is mandatory and has no default). Procedure: `deploy/production/BACKUP_RESTORE_RUNBOOK.md` | N. A restore drill on the real target must pass first |
| Monitoring | A telemetry contract exists. I saw no deployed alerting for dead-lettered events, `M37_UNAVAILABLE`, archive lag or certificate expiry | Hospital IT | `deploy/monitoring/TELEMETRY_CONTRACT.md` | **Y** for alert rules |

Optional connections that default to off and make clinical functions refuse (see `deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md`):

| Connection | Effect if left off | Config |
|---|---|---|
| `medicationContent.*` (M08 reads M30) | Formulary refused | needs the M30 package and a token per facility |
| `bedsideDevices.*` (M09 reads M36) | Bedside checks refused. `maxScanAgeSeconds` has no default | clinical governance sets it |
| `laboratoryAlerts.*` (M11 to M37) | Critical lab results stay pending and nobody is alerted | needs `bedProjection`, and M37 templates `M11_REPORT_RELEASED`, `M11_REPORT_AMENDED`, `M11_CRITICAL_RESULT`, `M11_CRITICAL_ESCALATED` approved by two people |
| `observationContent/Devices/Alerts.*` (M06) | A connection that is on but cannot answer refuses captures | M37 template `M06_CRITICAL_OBSERVATION` and role route `M06_ON_DUTY_TEAM` |
| `m37Roster.enabled` | Every role message is held and escalated | one M02 token per facility |
| `paymentClearance.enabled` (M03 from M19) | Routine triage is refused. Emergency is never blocked | token per facility |
| `imaging.*` (M12 PACS and scheduling) | M12 cannot link or launch images | `imaging.facilityIds`, `.scheduling.*`, `.pacs.*` |

## 3. Issue #71 gates, module by module

All 14 are source-unknown modules waiting for independent review: M07, M08, M09, M10, M11, M12, M13, M14, M15, M17, M18, M19, M20, M36. The M07-M13 evidence notes are in `docs/program/mega600/M0x_ISSUE338_GAP_AND_EVIDENCE_*.md`. Acceptance records are in `registers/acceptance/modules/Mxx.json`.

For each module, the authorization is the same kind of item: a written reference from the independent reviewer, entered at `gatedModules.<Mxx>.authorizationRef`. Beyond that, these module-specific inputs are open:

| Module | Also needs |
|---|---|
| M07 | Allergy terminology and severity lists approved by clinical governance |
| M08 | Real formulary and interaction content through M30, then `medicationContent.*` |
| M09 | Real dose policy (windows, reason codes, witness rules, privileges), approved by two people in the product. `deploy/synthetic/init/seed-dose-policy.sh` is "SYNTHETIC-DEMO only. NOT A CLINICAL POLICY". Bedside device registry from M36 and `bedsideDevices.maxScanAgeSeconds` |
| M10 | The published M24 roster feed (`M10_PUBLISHED_ROSTER.md`) |
| M11 | Lab test catalogue and critical limits approved by the lab director; alert relay to M37 |
| M12 | PACS and scheduling connections |
| M13 | Real formulary and stock codes. The pharmacy release authority needs an issuer token exchange. The demo uses a synthetic issuer, and `compose.e2e.yaml` carries its own `M13_AUTHORIZATION_REF` for the feed relay |
| M14, M15 | Not checked in detail. Read `registers/acceptance/modules/surgery-and-theatre.json` and `blood-bank.json` |
| M17 | Approved specialty clinical definitions. None exist, so M17 stays off |
| M18 | Patient identity adapter (section 2) and a consent policy |
| M19 | Approved currency (XAF with 0 decimals) created and approved by two people in Setup. The server takes whole smallest-unit numbers only, and the screen sets the scale. The guard has only unit tests, not a browser test |
| M20 | Payer set-up and the claims route (section 2) |
| M36 | Real device registry and proofs |

Nothing here may be marked authorized until the reviewer has signed. The product refuses to run the module without a reference, which is the intended behaviour.

## 4. Synthetic content that real people must replace or approve

| Item | Where it lives | Who must act | How to replace |
|---|---|---|---|
| Dose administration policy | `deploy/synthetic/init/seed-dose-policy.sh` | Medication safety leads | Propose and approve in the product (maker and checker differ). Do not seed from the script |
| Nursing, clinical windows and labour rule | `services.nutrition-core.governed.allergyMaxAgeHours`, `.mealWindowMinutes`; `services.hr-payroll-core.governed.minRestHours` | Clinical governance, HR | Chart values (nutrition) or screen M24-S03 (labour, two people) |
| Rule packages, formulary, terminology | M30 clinical content (`services/clinical-content-core`) and `deploy/synthetic/init/seed-clinical.sh`, `seed-demo-clinical.sql` | Clinical content owner, then a second approver | Load real packages through M30 governance. The demo data must not carry over |
| Privilege codes and role permissions | `deploy/synthetic/init/pilot-roles.catalog`, `personas.catalog` | Hospital administration, through M33 | Real grants come from M33 approval, not the catalogue files. The demo grants are for fictional personas |
| Tariffs, charges, payers | M19 and M20 set-up (`V120`, `V121`, `V130` schemas). Demo values are in `seed-demo-operations.sql` | Hospital finance | Create and approve in Setup. I did not inspect the demo tariff values, so assume they are fictional |
| Hospital profile, seal and letterhead | M29 facility settings | Hospital admin | Fill in. Roles without facility-profile access print no hospital name (known gap, source fix not built) |
| Patients, staff, wards, beds, rosters | `demo_dataset.py`, `create-demo-wards.sh`, `seed-demo-*.sql` | Owner | Do not carry over. Isolate or remove. Real data enters only through an approved import. The 200 GB SQL Server history is not imported |
| M37 message templates and routes | M37 screens | Clinical governance | Two-person approval, per the connection notes above |
| French text | `docs/certification/FRENCH_REVIEW_QUEUE.json` | A native French speaker. For clinical terms, also a clinician | 4,792 entries, 0 marked `reviewed`, 3,802 flagged `needsClinicalTerminologyReview`. Its note says all were drafted without a native speaker. After review set `reviewed: true` per entry. Code changes: N for the file, then regenerate any generated French catalogue. Print strings included |

## 5. Cutover from the demo stack to production

1. **Decide scope.** List the modules for day one. Everything else stays dark.
2. **Obtain inputs.** Collect every item in sections 1 and 2. Use `deploy/production/REQUIRED_INPUTS.md` as the checklist. The chart refuses to render without them.
3. **Close code gaps.** Section 2 rows marked Y (portal patient adapter, KMS adapter if needed, signing mounts, notification values, alert rules) and the permission gaps for roles that do real work (ward manager; facility profile for nurse, receptionist and pharmacist).
4. **Build and scan images.** Digests are pinned. The UI branch `backup/claude-ui-v24-2026-12-05` is unverified. Build and check it on screen for every role before use.
5. **Install production infrastructure.** Cluster, secret store, PostgreSQL 18.6 with verify-full TLS, KMS, certificate. Label the namespace `pod-security.kubernetes.io/enforce: restricted`.
6. **Provision databases and run migrations.** The chart's pre-install jobs do this. The DBA applies the identity scripts. Migration versions must stay unique across services.
7. **Commission authority.** Two named operators propose and confirm the first administrators (`authority_commissioning_v1.sql`). Run `m33_web_check.mjs` in the web pod.
8. **Start with an empty database.** Do not copy the demo database. It holds fictional records and demo grants. Demo seed scripts must not run.
9. **Load real configuration through the product.** Facility profile, wards and beds, roles, formulary, tariffs, currency, dose policy, M37 templates. Each uses the product's two-person route.
10. **Authorize modules.** Set `gatedModules.<Mxx>` with the real references only after the reviewer signs.
11. **Prove recovery.** Take a backup, restore it on another machine with two people, and record RPO and RTO.
12. **Check sign-in and access.** Real staff sign in at the hospital identity provider. Confirm that `demo-start` and the persona catalogue are unreachable.
13. **Supervised start.** A named engineer on site. Paper stays the record of care at first. Keep a written problem list.
14. **Migrate history (optional, later).** The 200 GB legacy import has not started. Health IDs come from OHN.

## 6. Load and volume findings (2026-12-06)

Measured on the demo stack (one host, 8 cores, synthetic data) with `deploy/synthetic/load/dashboards-load.mjs` (reads) and `deploy/synthetic/load/writes-load.mjs` (writes). These show where it breaks. They do not certify a hospital.

| What | Result |
|---|---|
| Front-desk-to-doctor writes alone (register, record arrival, open visit, lab order), 200 patients, 20 in parallel | 0 errors, about 570 patients a minute. Each step p50 0.4–0.6 s, p95 under 1.4 s. A realistic peak is about 10 a minute |
| Same writes together with 60 dashboard users for 60 s, 100 patients, 10 in parallel | 0 errors after the fix below. Writes p50 0.8–1.5 s, p95 2.5–3.5 s. Dashboard reads p50 0.4–1 s, p95 1.8–3.8 s |
| Triage queue under that combined load | 0 errors. p50 10–12 s, p95 about 15 s. One cold read of 837 open patients takes 3.7–5.3 s |

Fixes made: the triage queue was reading every open patient one by one for every user. It now uses an open-patient index (V451/R451), a 5 s per-user result cache, at most 3 board reads at a time, and a one-second settle after writes. When all read slots are busy a user who already has a result is shown it (at most 30 s old). Before the cap, the same test returned 503 on about 40 % of queue calls and on registry, lab and bed calls too, because the board reads starved the database pool.

Still open:

- The board cost grows with the number of open patients (about 4.5 ms of database work each, six round trips). At several hundred open cases it is acceptable. At thousands it is not. The next step is a stored summary per case, kept up to date on write, so the board needs no per-patient read. That changes how access is proven for the board and needs clinical-governance review.
- In production each patient also needs a consent check against the database (`ConsentBackedEvidenceSource`), which the demo does not do. The demo numbers are therefore optimistic for the board.
- The result cache and the read cap are per process. With several clinical-core instances each keeps its own.
- The load tools create real synthetic patients (names start "Zzload"). A triage case closes only after assessment, priority, assignment and hand-over, so these cannot be cleared through the product. Run the tools on a disposable database copy, not the demo. On 2026-12-06 the 613 test patients were removed from the demo by the owner's instruction: a single transaction per database as the database owner (clinical and operations), with a full dump of each taken first. That removal bypasses the product's audit rules on purpose and is for synthetic data only. The lab command chain loses only its tail, so it still verifies. Run `VACUUM ANALYZE` afterwards: straight after the delete the triage board took 25 s and failed until statistics were refreshed (2.2 s cold, 0.1 s cached after).
- Medication ordering (draft, check, authorize, dispense) and billing write paths are not load tested.

## What I did not check

I did not run any part of the stack. I did not read all 14 module acceptance files in detail, the M14 and M15 inputs in particular. I did not confirm the live certificate expiry or the demo tariff values. I did not check whether the web tier blocks `demo-start` outside the synthetic profile. I found no chart value for the notification gateway keys and no payer submission adapter, which may mean they do not exist or that I missed them.
