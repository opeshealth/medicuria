# M31 hospital documents — UI v2.4 pass (2026-12-05)

Presentation-only. Not built, not committed, not browser-tested.

## Changes
- Raw status fallback replaced with readable words (underscores removed, sentence case) in
  DocumentArchive.tsx, DocumentContentPanel.tsx, DocumentSigningPanel.tsx, RetentionCatalogueForm.tsx,
  matching DocumentPrintPanel.tsx. Known statuses still use the EN/FR dictionaries; the fallback only
  applies to statuses with no translation (it is English-shaped text, not a code).
- tests/hospital_documents_contract.test.mjs: expectation "P01–P18 canonical" -> "Core templates".
  Commit 6965c71f deliberately renamed the visible filter button to remove codes (UI v2.4 no-codes rule),
  so the test now requires the new plain label as an exact string; no other check changed.
  Result: `node --test tests/hospital_documents_contract.test.mjs` 7/7 pass.

## Audit
- Codes: remaining "M31"/"M31-S06" strings are API paths and screenId props, not visible text.
  The retention table shows the retention code as data (a hospital-configured value), acceptable.
- Raw dates, button order, 44px controls, 375px layout: not verifiable without a running browser;
  controls inherit shared opsActions/opsToolbar styles (not owned here). Needs a visual check at 375px.
