# Platform audit and remediation plan - 28 November 2026

The desktop navigation and form audit is in progress. Independent hospital release review is pending.

## Verified on 29 November

On the earlier build, 12 of 12 sampled French pages arrived in English before switching to French. On the published build `-MZN8abCWHHhINyF94d8t`, all 24 sampled English and French visits arrived in the selected language and retained it after loading. The browser checked the language of the initial documents and marked content regions for all 261 registered routes in both languages. The login and patient portal also honored a direct French link. An earlier browser preference survived an upgrade, and preloading a link left the saved language intact. [First-response results](evidence/ui-2026-11-29/workspace-first-language.json)

The mobile menu now moves keyboard focus into the opened workspace. Returning to the current workspace keeps the active task. An authorized nurse opened the existing medication round through **More starting tasks** at both phone and desktop widths in English and French. The encounter overview exposes **Open clinical workspace** once the patient and encounter have been verified. Its destination rechecks both. The installed doctor’s encounter service still refused the patient-filtered lookup, so the live chart-to-note save remains open. [Navigation readbacks](evidence/ui-2026-11-29/shared-navigation-usability.json) · [Doctor workflow](evidence/ui-2026-11-29/clinician-entry-workflows.json)

The featured medication-round nurse received HTTP 403 from the ward task service. The existing ward planner and checker both received HTTP 200 for their own worklist. All three nursing personas received HTTP 403 from the HR roster and attendance reads. The HR screen displayed the access refusal and an empty staff-selected time entry form. The visible record button was disabled. Hospital-only self check-in still needs a nurse-to-employee mapping and a trusted on-site presence source. [Nursing shift and attendance checks](evidence/ui-2026-11-29/nurse-shift-attendance-observations.json)

On build `MRO-wKpn6i0v4WTa-xBaY`, the patient entry retained the server’s language through loading for both a direct French link and a link containing conflicting choices. The same build passed the 24 sampled visits and 522 canonical language reads. In a separate, disposable installation of that build, a stores clerk saved a quarantined stock item and reopened it after a full reload. The restricted database account confirmed the record and its audit trail. The second cell and second facility were isolated. [Portal verification](evidence/ui-2026-11-29/workspace-first-language.json) · [Stock form verification](evidence/ui-2026-11-29/additional-form-persistence.json)

The full local regression run on this published application passed 260 distinct integrated tests and all 25 standalone browser programs. The passing browser cases cover the six previously failing programs, including the French editor and laboratory scenarios, the patient portal and both workspace homes. All 30 test commands exited successfully. [Exact commands, counts and build](evidence/ui-2026-11-29/sealed-ui-regressions.json)

Two trusted-HTTPS browser sweeps each opened all 261 desktop routes at 320px and 1440px. Across the 1,044 measurements, visible text met the 20px floor and pages fit their viewport. Each sweep saw 137 rendered workstations, 74 permission refusals, 33 sign-in requests and 17 service outages. The French and English sweeps used separate frozen builds. Nine pages initially declared the wrong language during the French run. A later 20-page check verified the French correction. [English results](evidence/ui-2026-11-29/english-desktop-screen-audit.json) · [French results](evidence/ui-2026-11-29/final-desktop-screen-audit.json) · [Correction check](evidence/ui-2026-11-29/post-fix-desktop-verification.json)

A subsequent pair of sweeps repeated all 1,044 width measurements on the same deployed build, `KhqnC25OnXV1Brwu2q1Vq`. The layout and access-state counts matched the earlier results. Three French pages initially displayed English before applying the saved language. Two observation workspaces kept a section in English after loading. The repair reached desktop build `tWviAy613bzEZ9VYMm8bG`. Eight checks in four signed-in doctor and nurse sessions then exercised 20 language controls across both workspaces, retained every selected patient when switching languages and restored French after reload. [Paired sweep](evidence/ui-2026-11-29/final-bilingual-screen-audit.json) · [Displayed workspace verification](evidence/ui-2026-11-29/observation-locale-desktop.json)

Doctor, nurse, pharmacy and laboratory work-area and task links passed 296 checks across 16 signed-in journeys. Eight further sign-ins passed 104 checks of French and English continuity. The login and role landings passed 28 automated accessibility scans with no confirmed violations. Three initially inconclusive contrast results measured 7.56 to 1 against the painted background. [Role navigation](evidence/ui-2026-11-29/role-menu-clicks.json) · [Accessibility results](evidence/ui-2026-11-29/accessibility-desktop.json)

The shared clinical test exposed an overflow that required a populated triage queue to reproduce. The command-pane selector made a 320px document 623px wide. Both review and command selectors now fit at 320px, 768px and 1440px, with 20px text in all 12 measured controls. On the published build `3XiJknke2hORFDrkFnNys`, the shared clinical suite passed all 57 viewport cases and 12 API checks. The separate regression suite passed all 223 integrated tests and 23 standalone browser programs. [Populated triage and refusal checks](evidence/ui-2026-11-29/shared-clinical-route-runner.json) · [Published-build regressions](evidence/ui-2026-11-29/final-publication-regressions.json)

A synthetic procurement draft survived save and full browser reload through PostgreSQL. A fresh doctor-note exercise recorded an active synthetic consent directive and one planned encounter. The installed clinical service rejects the patient-specific lookup. The newer source accepts the parameter and still requires a permission absent from the published doctor role. The deployment and clinical owners have the evidence to reconcile those two issues. Other form saves and hospital-only nurse attendance remain open. [Doctor-note integration handoff](evidence/ui-2026-11-29/m05-isolated-note-followup.json) · [Form findings](FORM_PERSISTENCE_FINDINGS_2026-11-28.json) · [Engineering results](evidence/ui-2026-11-29/desktop-verification.json)

## Scope and working rule

One designated auditor maps all 40 canonical modules and 261 screens against the existing architecture, UI specification, source, APIs, persistence and tests. No module regeneration. Findings must distinguish source inspection, executed runtime evidence and unverified coverage. Preserve existing work and current module ownership. Fix selection follows this audit; no speculative bulk changes.

## Initial evidence

- Web typography does not meet the requested 20-21 px reading size: apps/web/app/globals.css sets html to 16px; HR root is 16px, labels 14px and table headers 13px. These are source measurements, not a complete computed-style audit.
- Existing M24 attendance screen: /workforce/clinical/M24-S04. Existing roster screen: /workforce/clinical/M24-S03.
- Existing attendance capture is a privileged HR workflow accepting a staff identifier and submitted timestamps. services/hr-payroll-core/src/main/java/org/synqoria/hr/TimeService.java:315 checks the capture permission. Hospital-only nurse self check-in/out is not established by that workflow.
- Source inspection must trace nurse identity-to-staff binding, own-record visibility, published shifts and server-verified hospital presence separately from HR corrections/imports.

## Ordered work

1. Complete the evidence inventory and issue register. For each finding record severity, module/screen, source reference, reproduction, existing behavior, expected behavior, owner, dependencies and regression test. Mark inaccessible runtime checks unverified; never infer a pass from source presence.
2. Resolve critical wrong-record writes, unauthorized access and lost-save defects first. Keep existing API contracts and safe denial states. Existing verified UI changes remain preserved; additional changes need a concrete finding and a bounded file scope.
3. Plan web typography around a 20px base reading and form-control size, with 21px where useful. Audit explicit overrides in labels, navigation, tables, dialogs, errors and status text. Headings retain hierarchy. Record any proposed exceptions; do not silently retain unreadably small text. Verify EN/FR wrapping, 320/768/1024/1440 widths, browser zoom and absence of clipping after changes. This is a web requirement; native sizing is audited separately.
4. Complete an attendance design using existing M24/M10/P03 boundaries: authenticated staff mapped server-side; own attendance and check-in/out history; assigned/published shifts; hospital/facility scoping; server time; duplicate/concurrent check-in protection; audited correction and approval paths. Hospital-only self check-in needs a trusted on-site mechanism, such as an enrolled hospital terminal or verifiable hospital-controlled presence authority. Browser GPS, a client checkbox, a user-supplied timestamp or an untrusted forwarded IP alone must not establish presence. Select the hospital's approved mechanism before implementing that gate; missing evidence denies self check-in. Preserve separately authorized HR correction/import workflows with explicit provenance.
5. Implement bounded batches in severity order and record actual evidence: real PostgreSQL 18.6 restricted-role/FORCE RLS tests for persistence and isolation; actual browser API workflows; off-site, wrong-facility, revoked-access, stale, duplicate, outage and reload cases; EN/FR and responsive checks. Publish commits/PRs and remaining blockers. Merge only reviewed compatible changes with required verification; no hospital deployment or acceptance inferred from a green build.

## Required audit deliverables

- PLATFORM_GAP_UI_ATTENDANCE_AUDIT_2026-11-28.json and readable .md in this directory.
- Coverage for every canonical module/screen, with runtime versus source-only evidence clearly separated.
- Prioritized repair backlog and attendance/presence decisions for owner review.
- Existing FORM_PERSISTENCE_FINDINGS_2026-11-28.json remains part of the backlog; its unresolved findings must not disappear.

## Existing verification blockers

GitHub Actions jobs have been prevented from starting by the repository Actions budget. The existing full synthetic Compose lane has duplicate pharmacy-origin keys and requires owner reconciliation. No approved live hospital presence environment or verified production identity environment is claimed.
