# Platform audit and remediation plan - 28 November 2026

The desktop navigation and form audit is in progress. Independent hospital release review is pending.

## Verified on 29 November

All 261 desktop routes returned HTML over trusted HTTPS. The 522 phone and desktop measurements found no visible text below 20px or horizontal overflow. The original sweep includes sign-in, role refusal and service outage pages. A later 20-page check verified the corrected French document language and visible text across triage and the patient portal. [Full screen sweep](evidence/ui-2026-11-29/final-desktop-screen-audit.json) · [Follow-up on changed pages](evidence/ui-2026-11-29/post-fix-desktop-verification.json)

The six priority observations and imaging editor findings now have controlled browser regressions. A procurement draft also completed a visible save and reload through PostgreSQL. Verification continues on the doctor note journey and the remaining forms. The on-site nurse attendance dependency in step 4 remains open. [Form findings and updates](FORM_PERSISTENCE_FINDINGS_2026-11-28.json) · [Engineering results](evidence/ui-2026-11-29/desktop-verification.json)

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
