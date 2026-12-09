# M03-S03 Triage assessment: workspace fixes (2026-12-05)

Files changed: `apps/web/components/TriageCaseWorkspace.tsx`, new `apps/web/components/triage-case.module.css` (the old `triage-workspace` classes in `globals.css` are left as they were).

## What changed
- **Sign works again.** `ASSESSMENT_ATTEST` is shown as a navy primary button when the session grants it (capability `triage:sign`), the case stage is `ASSESSING` and there is no safety hold. This is the same rule as `TriageAssessmentService.java:29`. The server still decides. It also refuses a signature when nothing has been documented.
- **No full UUIDs.** Station and assignee now show as "Station" or "Staff member" plus a 6-character reference. The read model has no names, so a name lookup is still a backend gap.
- **Step layout:** queue actions, then 1 First look, 2 Vital signs (link to `/workforce/clinical/M06-S01`), 3 Assessment, 4 Sign, 5 Handover, then the audit history. Each step shows Done or Not yet, based on the server stage.
- **Acuity:** the screen invents no acuity. It shows a plain notice that acuity comes only from the approved policy and that, without one, an authorized clinician enters the priority.
- Audit times use the facility `showTime`. The hardcoded "(UTC)" label is removed. Stage and audit operation codes are shown as EN/FR words.
- One navy primary per group. Buttons are at least 48px and history rows at least 44px. The layout becomes one column under 600px. Focus moves to the alert on an error and to the status after a successful action. A confirmation message is announced.
- Request payloads, the command set and the session API are unchanged (sign sends no payload, as the catalogue defines).

## Not done or still open
- First look and assessment entry (text and observations) are not on this component. They live in the triage case panel (TCP), which this owner does not own.
- The component is still not routed (spec-gaps.md:61).
- Station and staff names need a server read field.
- No browser test was run. `node --test tests/m03_connected_screens_web.test.mjs tests/m03_emergency_intake_web.test.mjs` passed. No `m03_*case*` test exists.

## Follow-up: mounting on M03-S03 (same day)
**Not mounted, on purpose.** `TriageCaseWorkspace` needs a `TriageCaseSession`, which is built on `triageClient` from `packages/ux-core`. That client calls `/api/v1/triage/...` directly with a browser-held bearer token and `credentials:'omit'`. The web app instead uses the cookie + CSRF BFF (`/api/clinical/triage/...`). The BFF case read also returns `{case, facilityId}`, and `triageDecodeSummary` rejects that because it allows only the `case` key. No web transport for this session exists anywhere in `apps/web`. Mounting it would need either a browser token (against the session design) or a new adapter that changes request shape and decoding in ux-core or the BFF. Both are outside this owner's files and the "no request/server change" rule.

The M03-S03 route also already has Sign: `TriageCommandPanel` (`components/triage/TriageCommandPanel.tsx:193`) offers ASSESSMENT_ATTEST while the stage is ASSESSING. It also offers observations and priority. Mounting the workspace as well would show two Sign buttons and two status blocks. So `page.tsx` is unchanged: M03-S03 still renders `ClinicalReadWorkspace` + `TriageCommandPanel`.

**Changed:** the M03-S03 `limitsEn`/`limitsFr` in `ClinicalReadWorkspace.tsx`. The old text said that observations, priority, sign-off and handover were not enabled, which was false. It now says the screen shows case status, that observations, signing and priority are in the panel below, and that handover is on the handover screen. No test pinned the old text.

**Tests:** `node --test` on canonical_261_route_registry, facility_zone_screens, patient-search-and-identity-profile, m03_connected_screens_web and r05_triage_officer_patterns gave 24 pass, 0 fail. The browser suites (`nav_m03_triage_browser.cjs`, `r05_triage_officer.browser.mjs`, `real_clinical_screen_browser.mjs`) need a running stack and were not run.

**Decision for the coordinator:** either fold this component's step layout into TriageCommandPanel (its owner), or approve a cookie-BFF transport adapter in ux-core. Until then this component stays unmounted.
