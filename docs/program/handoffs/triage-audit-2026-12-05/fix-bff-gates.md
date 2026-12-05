# Fix: web BFF triage read gates (rbac.md MEDIUM-7, LOW-8)

Date: 2026-12-05. Not built, not committed. Unit tests only.

## Backend checks (source of truth)
- TriageReadHttpHandler (case + history): patient evidence for `triage:read`, else 404.
- TriageWorklistHttpHandler (views): evidence for `triage:read`, else 404.
- TriageFacilityQueueHttpHandler: `triage:queue` (404) and per-row evidence for `triage:read`.
- TriageAcuityPolicyHttpHandler GET: `triage:policy_read` or `triage:prioritize`, else 403.

## Change in apps/web/lib/clinical-cell.mjs
| Function | Before | After |
|---|---|---|
| readTriageCase | triage:assess + patient:view | triage:read + patient:view |
| readTriageWorklist | triage:queue + patient:view | triage:read + patient:view |
| readTriageAudit (history) | triage:assess + patient:view | triage:read + patient:view |
| readFacilityTriageQueue | triage:queue + patient:view | triage:queue + triage:read + patient:view |

The BFF stays at least as strict as the backend everywhere (it adds patient:view). Writes unchanged (triage-connected.mjs: action capability + triage:read).

## LOW-8 refusal codes
BFF refusals for missing capability or scope are already 404 not_found (`admission`), and `safeFetch` maps any upstream 403 to 404. The acuity-labels BFF route (`triage:prioritize`) therefore already returns 404; no change. It is stricter than the backend (no `policy_read`-only path), which is allowed. The backend 403 in TriageAcuityPolicyHttpHandler and EmergencyIntakeHttpHandler is outside this fix.

## Tests (node --test, 8 files, 62 pass, 0 fail)
- tests/triage_audit_integration.test.mjs: cookie default now triage:read; new receiver test (allowed with triage:read+receive+patient:view; assess+queue without read -> 404, no upstream call).
- tests/real_clinical_screen_runtime.test.mjs: session now carries triage:read; new test for case read + worklist (receiver allowed; write-only rights and read-without-patient:view -> 404, no upstream call).
- tests/clinical_wiring_bff.test.mjs: queue caps include triage:read; new refusal for queue without triage:read.
