# Support screens layout pass (UI v2.4), 5 December 2026

Scope: privacy (M32), audit (M34), mortuary (M27), nutrition (M26), operations / stores / procurement workbenches, lib/ops-lang. Presentation only. Nothing built, committed or pushed.

## Checked
- Radius: panels 12px, controls 8px, badges 4px in privacy, audit, nutrition CSS (matches spec). Mortuary panels use 8px (spec says 12px) — left, see below.
- Controls: buttons, links and inputs are 44px or more (48px on phones) in all four CSS files.
- Tables: wrapped in horizontal-scroll containers with min-width 0 for 375px.
- ISO dates: `toISOString` only appears in data sent to the server, not on screen.
- Most code/wording fixes were already done earlier today (see support-screens.md, nutrition-privacy-audit-screens.md).

## Changed
- `apps/web/lib/nutrition/i18n.ts` — `err.generic` EN/FR: plain sentence first ("The action was refused. Nothing was saved."), code moved to a "Reference for support" tail instead of "refused (CODE)". Nutrition strings are not in FRENCH_REVIEW_QUEUE.json; the new French needs review.

## Not done / left
- Mortuary `.panel` radius 8px vs spec 12px.
- Privacy free-text code boxes (purpose / recipient / reason, status filter "ACTIVE") need pick-lists: behaviour change.
- `lib/privacy/strings.ts` disposition error names ERASE / ANONYMIZE (file outside this lane).
- Audit hashes / stream IDs shown truncated (evidence, kept).
- "One navy primary per group" not checked screen by screen; no browser look at 375/1024/1440.

## Tests (node --test, all pass, 47)
ops_lang_parity, m26_nutrition_frontend, m32_privacy_frontend, m32_privacy_*web, m34_audit_*, mortuary_screen_contract.
