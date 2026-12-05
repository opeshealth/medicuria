# Clinical layout pass C: lab, imaging, pharmacy, theatre (M14), blood bank (M15), referrals

Date: 2026-12-05. Presentation only. Not built, not committed, not pushed. Wording was done earlier (clinical-screens-codes.md).

## What changed

One navy primary per action group
- Lab (M11): all buttons used to be navy. Buttons are now secondary (white, navy text, 48px) and the main step in each group is marked `workspace.primaryAction` (accept, submit request, collect, receive, enter result, verify, release report, acknowledge critical, amend result).
- Imaging (M12) and referrals (M16): they shared `app/workforce/referrals/referrals.module.css`, where every button is navy. New local modules `components/imaging/imaging.module.css` and `components/referrals/referral-workspace.module.css` are layered over the shared root (same pattern as lab). Primaries: submit request, approve protocol, submit report, launch viewer, propose PACS numbers, save scanner draft; referrals create, authorise, send, bind, escalate, accept, transfer, attend, close. Only one of the status-specific buttons shows at a time.
- Pharmacy (M13): removed the extra navy on prepare, reconcile, and status lookup. Request release, handover, and consume stay primary.
- Theatre (M14): each form's submit button, start procedure, and the confirm dialog's confirm button use `opsPrimary`. Cancel case stays secondary.
- Blood bank (M15): buttons are now secondary by default. Form submits, screening review, and policy approve are primary. Quarantine, discard, administer, reaction and complete stay secondary. Their behaviour has not changed.

Dates
- M14 `when()` printed raw UTC ISO times. It now uses `showTime` (hospital format and time zone), and the screen calls `useFacilityProfile()`.
- Imaging: event, verified, booking and submitted times now use `showTime`.
- Pharmacy: ticket expiry, exception opened/escalated, and batch ledger times now use `showTime`.
- Lab: critical-result due time and report release time now use `showTime`. Collection time and observed time were free-text ISO fields. They are now `datetime-local` inputs that default to the browser's current time. The payload still sends ISO through `new Date(value).toISOString()`.
- Pharmacy handover "occurred" is also `datetime-local`.

M14 unknown errors
- `lib/m14/m14.ts` now has `plainWords(code, locale)`, written locally with no imports so `tests/m14_ui_logic.test.mjs` can still import the file on its own. An unknown code now shows "Not recorded: " followed by a plain sentence (permission, check entries, case changed, not found, or try again and tell the theatre lead). The code itself is never shown. EN and FR are included. Known `e_*` sentences are unchanged.

Lab interpretation flags
- These still show the configured code, because clinical review is pending. Any flag other than NORMAL is wrapped in `.flag`: bold text with a 2px frame. The flag never depends on colour alone. NOT_EVALUATED keeps its localised text.

Other
- Focus outlines added for textarea (lab) and for all controls in the new imaging and referrals modules. Radius stays at 8px for controls and 12px for panels.
- Tables keep the existing scroll frame (`tableWrap`). Lab and M15 tables get a smaller minimum width at 420px or less.

## Issue #71
M14 and M15 have no new clinical behaviour. Only classes, date display and error wording changed. No routes, payloads or gates were changed.

## Tests (node --test)
- m11_lab_web, m11_lab_workspace_navigation, m12_imaging_web, m13_pharmacy_web, m14_proxy_mount, m14_ui_logic, m15_blood_web, m16_referrals_openapi, m16_referrals_web: pass.
- m13_pharmacy_workspace: fails with `Cannot find module 'react'` in this worktree. It fails the same way without these changes, so it is an environment problem.
- `tsc --noEmit` shows no errors in the owned files.
- Not yet checked in a browser at 375px.

## Files
apps/web/components/lab/LabWorkbench.tsx, lab-workspace.module.css; components/imaging/ImagingWorkbench.tsx, ImagingCommissioning.tsx, imaging.module.css (new); components/pharmacy/PharmacyWorkbench.tsx; components/m14/M14Workbench.tsx; components/m15/BloodBankWorkbench.tsx, BloodPolicySettings.tsx, blood-bank.module.css; components/referrals/ReferralWorkbench.tsx, referral-workspace.module.css (new); apps/web/lib/m14/m14.ts.
