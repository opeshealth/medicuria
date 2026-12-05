# Nutrition (M26), privacy and consent (M32), audit (M34) screens against UI/UX v2.4

Date: 5 December 2026. Worktree `Medicuria-int`. Nothing committed, built or deployed. Presentation and wording only; no request, permission check, state rule, validation rule or data sent was changed. No consent, diet or allergy wording was changed.

## Nutrition (M26)
No file changed. Stylesheet already meets the rules (44px controls, 8px controls / 12px panels, 1px borders, no shadows, 14px minimum, tables in a scrolling block). Text is EN/FR from `lib/nutrition/i18n.ts`.

## Privacy and consent (M32)
Files: `apps/web/components/privacy/PrivacyWorkbench.tsx`, `apps/web/components/privacy/GovernancePanels.tsx`, `apps/web/app/workforce/privacy/privacy.module.css`.
- Record states (DRAFT, ACTIVE, PENDING …) in all tables, the status filter and the success message now show plain EN/FR words via the shared `codeLabel` (`lib/dashboards/doctor.mjs`). Values sent and compared are unchanged.
- Server refusals use the existing plain EN/FR `failureText` (was "rejected: invalid transition").
- Load error no longer shows the raw server code; it shows a "Retry"/"Réessayer" button calling the existing refresh.
- Labels say "ID"/"Identifiant" instead of "UUID"; success message "Saved."/"Enregistré.".
- Eyebrow text 14px (was 12px).

## Audit (M34)
Files: `apps/web/components/audit/AuditWorkbench.tsx`, `apps/web/app/workforce/audit/audit.module.css`.
- Event action, outcome and request status shown as plain words (`codeLabel`); error notices show humanised codes instead of raw ones. Search filter still matches on the raw values.
- "Stream UUID" → "Stream ID"; "Opaque subject UUID" → "Subject reference" (FR likewise).
- Eyebrow, code text and detail labels 14px (were 12px).

## Tests (node --test, all pass)
m26_nutrition_frontend 9/9, m32_privacy_frontend 5/5, m32_privacy_governance_web 9/9, m34_audit_frontend 4/4, m34_audit_governance_web 6/6, staff_entry_workflow_routes 11/11.

## Not verified
No TypeScript check, build or browser; no look at 1440/1024/375 in either language. Browser test `m32_privacy_session_recovery.browser.mjs` not run. `codeLabel` only knows a few codes; unknown codes are humanised in English words even on the French screen.

## Faults left
- `apps/web/components/privacy/PrivacyWorkbench.tsx:90` and `GovernancePanels.tsx` tables: record IDs shown truncated and an "ID"/"Version" column visible — internal values.
- `apps/web/components/privacy/PrivacyWorkbench.tsx` form labels ask staff for "Purpose code", "Recipient code", "Reason code" as free text (default `CARE`, `HOSPITAL`); needs proper pick-lists — behaviour change, not done.
- `apps/web/components/privacy/GovernancePanels.tsx:139` status filter is a free-text code box with placeholder "ACTIVE".
- `apps/web/lib/privacy/strings.ts` error "La disposition doit être ERASE ou ANONYMIZE" shows codes.
- `apps/web/components/nutrition/ui.tsx:110` unknown server codes shown raw in "The action was refused ({code})".
- `apps/web/components/audit/AuditWorkbench.tsx:292` source actor and stream IDs shown raw (audit evidence; left on purpose).
- New French wording needs review by a French-speaking staff member.
