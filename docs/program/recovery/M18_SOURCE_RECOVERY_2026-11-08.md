# M18 Patient portal, mobile access and proxy accounts - source recovery and requirements map (2026-11-08)

Basis: `origin/main` 0769236e51c4a677f3839bc09603113d22b83edb. Worker: newest Claude (worker 7). Governing issue: #71 (source-unknown modules). Ownership register class: `unknown_insufficient_evidence`.

**This is a dossier only. It is NOT module completion.** No code, migration, API, screen, authentication, patient data access or consent logic was written. Anything patient-facing needs the independent Issue #71 authorization first. This dossier extends, and does not replace, `docs/program/mega600/M18_EVIDENCE_DOSSIER_2026-11-07.md` (Issue #96, baseline 3eb2894) and `registers/mega600/M18.json`.

## 1. Requirement (authority)
* Architecture v2.1 line 335: M18 Patient portal, mobile access and proxy accounts; Patient engagement / service; wave A; lifecycle `invited -> verified -> active -> suspended/closed; independent proxy authorization`.
* Architecture v2.1 line 435 and 534: ProxyGrant independently owns relationship, evidence, scope, expiry and revocation; minor/guardian rules are configurable by verified jurisdiction and policy, age alone grants nothing. ConsentDirective/ProxyGrant are scoped by tenant and grant ID with versioned scope and effective period.
* UI/UX Master v1.1 section "M18" (line 766) and workflow W09 (line 1113): proxy selection must visibly change subject; expired or revoked scope removes access; unreleased results stay inaccessible; payment outcome uses durable lookup.

## 2. Canonical screens versus what exists
All nine screens are `code_status: not_implemented`, `status: specified_baseline`, review pending (`registers/canonical-screens.json`). Routes are registered as `/workforce/clinical/M18-Sxx` (`registers/screen-routes.json`), i.e. generic preview shell, no domain adapter.

| Screen | Name | Needs (from spec) | Exists on main |
|---|---|---|---|
| M18-S01 | Patient home | upcoming care, tasks, released results, preferences | none (nav tile only) |
| M18-S02 | My health record | released notes, allergies, meds, reports, provenance | none; `/portal/records` nav entry only |
| M18-S03 | Appointment booking | service, location, slots | none; M02 scheduling-core is the likely data owner |
| M18-S04 | Appointment detail / check-in | status, preparation, check-in eligibility | none; M02 appointment links exist (scheduling-core V004) |
| M18-S05 | Patient messages | care-team threads, unread, attachments | none; no messaging service anywhere |
| M18-S06 | Message composer | recipient, text, attachments, emergency notice | none |
| M18-S07 | Proxy access management | relationship evidence, scope, expiry, revocation | none server-side; client-only fences (below) |
| M18-S08 | Bills and payments | invoices, payments, receipt | none; no billing/payment module found |
| M18-S09 | Preferences and corrections | language, channels, privacy, correction | none |

Printables (catalog `registers/hospital-document-template-catalog-v1.json`): DOC-M18-01..06 (visit summary, information access request, proxy caregiver authorization, appointment reminder copy, self-reported history, educational instruction record). Catalog entries exist; no renderer or form implementation was found for them.

## 3. Source that DOES exist (partial, client-side, not M18-complete)
1. `apps/patient-mobile/` (App.tsx 80 lines, app.json, index.js, package.json). README still says "No app/service code implemented or certified". App.tsx imports ux-core guards (visibility fence, privacy latch/curtain, proxy context, deep-link gate, offline write queue) and calls `nativeProxyGrantStatus(null,'','',0,Date.now(),false)`, i.e. wired with a null grant: a fail-closed shell, no login, no data fetch. Git history of the app (12+ commits): Expo entry/dependency commits plus P07/M03 feature commits that touched the directory (e.g. 4920007, 3fe8289, 3caa48e, abd2c64); none is titled as M18 work, and those commits were not individually diffed by this worker.
2. `packages/ux-core/src`: client-side privacy and proxy logic with tests: `proxy-relationship-fence.ts`, `native-proxy-grant-status.ts`, `patient-proxy-context.ts`, `patient-context.ts`, `patient-switch-coordinator.ts`, `patient-read-pipeline.ts`, `patient-request-fence.ts`, `patient-http-ports.ts`, `mobile-*`, `native-*`. Tests: `packages/ux-core/tests/v220-native-privacy.test.cjs`, `tests/test_v220_native_source.py`, `tests/test_v230_native_source.py`. These are display/fence helpers; the server-side `ProxyGrant` they assume is not present. Whether they run green in CI today was not verified by this worker.
3. `packages/ux-core/src/navigation.ts`: portal shell nav items (`my-record`, `my-appointments`, capability `portal:*`, modules M18). `apps/web/app/portal/page.tsx` is a 2-line `ShellFrame shell="portal"` placeholder.
4. `apps/web/app/ui/catalog/SpecificScreenPreview.tsx` lists M18 in the patient-scope module set (preview only).
5. Registers/docs: canonical-modules, canonical-screens, screen-routes, ownership register, mega600 M18 register and recovery-scan, reconciliation matrices.

## 4. Source that is MISSING (no trace found)
* No server-side M18 service, migration, table or API (no `services/*portal*`; `git log --all -S"portal" -- services` found nothing relevant). 
* No server ProxyGrant (relationship evidence, scope, expiry, revocation), no portal account entity or invited/verified/active/suspended/closed lifecycle.
* No patient-facing authentication; no patient session; no release-of-results (patient-visible) flag or gate; no secure messaging; no patient billing/payment; no correction-request workflow; no DOC-M18 renderers.
* No dedicated M18 CI workflow (workflows only mention `apps/patient-mobile/package.json` as a shared check in M02/M16 web workflows).

## 5. Forensic coverage
* Tracked tree on current main (3195+ paths per prior scan; main has since advanced 1205 commits total): `git grep M18` hits are registers, authority docs, ux-core navigation, preview catalog; no domain code.
* History: `git log --all` (149 remote branches) for the strings "patient portal" and "M18" yields only the prior dossier commit 329087b; `git log --all -- apps/patient-mobile` shows Expo/dependency/build commits and P07/M03 commits (not diffed; none M18-titled). The prior scan covered every PR head and 3215 historic paths with zero domain-code hits; this worker did not re-run `tools/mega600/recovery_scan.py` and relied on it plus the greps above.
* Limits: private branches, other machines/repos and unpushed work are not visible. Absence is a finding, not proof it was never built.

## 6. Dependencies on other modules and P03 (do not duplicate)
* P03 identity (Issue #145, integration lead): patient authentication, sessions and issuer are not mine to define. M18 must consume a verified patient/proxy subject from P03; today services/identity has only staff-oriented SQL.
* M01 Registration/patient identity: patient-to-account linkage, identity verification evidence ("verified" lifecycle step).
* M32 Privacy/consent: ConsentDirective and the patient-visible release policy (services/privacy-core exists: PrivacyApi/PrivacyStore); proxy scope must be independent of, but checked against, consent.
* M33 IAM: portal account lifecycle and revocation; the grant administration added in PR #182 covers staff workforce only, not patients.
* M02 scheduling-core: booking/check-in data. M16 referrals, M37 notifications (reminders/outbox), M38 offline (patient queue), billing owner unknown.

## 7. Authorization needed before any build (Issue #71)
1. Independent reviewer confirms the recovery finding (above) and scope; integration lead answers whether other repositories/archives hold M18 source.
2. P03 patient identity contract published (subject, proxy, assurance level).
3. Then a minimal first slice is reasonable: server ProxyGrant + portal account lifecycle with FORCE RLS, maker-checker/independent authorization, revocation and audit, behind the P03 fail-closed interface. Not started.

## 8. Checkpoint statement
Not complete, not production-ready, not accepted. Inventory is verified by search; client fences are unverified in CI by this worker; everything server-side is absent.

## 9. Update 2026-12-02: patient reply bound to the displayed conversation

Sections 1 to 8 describe 2026-11-08, before the portal service and screens were built. This section covers commit `470c553bdca8bd028511c972607e9b6f5b4ada40`. Every M18 requirement stays `unverified`, and Issue #71 review is still required.

**Fault (audit in PR #517, `platform.md`, P1 M18 native patient messaging; reproduced).** In `packages/mobile-runtime/ui/PatientHome.tsx` the load hook kept the previous conversation on screen while the next one loaded, and accepted responses in any order. Send used the newly selected ID, and one draft was shared by all conversations. A reply written under one care team's conversation could therefore be posted to another team. The server could not notice, because a reply carried no team.

**Behaviour now**
* Loaded data belongs to the route and subject that requested it. After a switch the old conversation and its form disappear at once, and late responses or refusals are dropped.
* Send and Mark as read use the ID of the conversation on screen. A response naming another conversation is not shown.
* The receiving care team is shown above the messages (EN/FR).
* Drafts are kept per conversation, in memory only. A successful send clears only the text that was sent. Mark as read no longer erases the draft.
* `POST /api/v1/portal/me/threads/{id}/messages` requires `teamCode`. If it is not the thread's own team the service answers 409 `thread_team_mismatch` and writes nothing, not even the idempotency record. A missing or malformed `teamCode` is refused before anything is written. The web portal sends the field too. No migration was needed: the V114 trigger already makes a thread's team immutable.
* Deploy the service with the web portal and app. An older client's reply is refused and not stored.

**Basis.** IEC 62366-1 (use errors in medical device user interfaces) and the Joint Commission patient-safety goal on correct identification are the general principles: the recipient is visible and checked again when the action is taken. They were not opened for this work and no clause is quoted.

**Tests run**
* `node --test packages/mobile-runtime/tests/patient-messages.test.mjs`: 9 of 9 failed before, 9 of 9 pass after.
* `PatientScreensPgTest` on PostgreSQL 18.6 with the team check absent: 12 run, 1 failed (the new test). With the check, `mvn verify`: 28 run, 0 failed, 0 errors, 0 skipped. All tables in `medicuria_portal` have FORCE RLS.

**Not covered.** No device or emulator run. A staff reply is checked by permission and facility, not by care-team membership, because M18 holds no team roster. In the mobile appointment screen (M18-S04) the cancellation-reason text still carries over when another appointment is opened; the cancel action itself uses the appointment on screen.
