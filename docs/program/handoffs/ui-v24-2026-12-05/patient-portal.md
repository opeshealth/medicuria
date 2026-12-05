# Patient portal restyle (UI v2.4) — 5 December 2026

Status: source changed, NOT built and NOT seen on screen. Nothing committed.

## Files changed (5, all existing)
- `apps/web/components/m18/PatientPortal.tsx`
- `apps/web/components/m18/PatientPortalEntry.tsx`
- `apps/web/components/m18/patient-portal.module.css` (rewritten, same class names kept, new ones added)
- `apps/web/components/m18/portal-entry.module.css` (added `.shell`, `.gate`, `.foot`; nothing removed)
- `apps/web/lib/m18/patient-i18n.ts`

No new route, API, request, component file or design system. `/portal` and `/portal/documents` are untouched.

## What changes on screen (`/portal/patient` and its eight pages)
- Brand bar (white, 64px, 1px bottom line): Medicuria logo (links to `/portal`), the words "Patient portal", language list on the right. The same bar is used on the "Sign in required" page, where the language control is the existing link.
- Menu: one row of eight tabs with icons at 1280px and wider (labels wrap inside a tab instead of overflowing), four columns from 768px, two columns on phones. The open page has the light blue fill and blue text it had before, plus a bottom line on wide screens.
- Page title is now just the page name ("Home"), no "Patient portal: " prefix.
- "Whose records" card: "Viewing records for: myself", the field, the Switch button and a one-line hint. The label no longer says "patient UUID": it reads "Reference of the person you care for (leave empty for your own records)" / "Référence de la personne dont vous vous occupez (laissez vide pour votre propre dossier)". The value typed, its check and what is sent are unchanged.
- Home: three shortcut buttons to existing pages (my appointments, my health record, write to my care team; one is hidden only when the server says that area is not allowed), then a "Your summary" card with the same table and the same "Open next care task" button.
- States (all pages): "Loading"; after 5 seconds a second line "This is taking longer than usual…"; empty ("Nothing to show."); no access; identity not verified / session ended; hospital system not answering; a new generic "could not be loaded" text for other errors (these used to show the "unavailable" text). Each failure is a bordered notice with a Refresh button. The raw code is still shown, as "Detail for the hospital help desk: …", no longer in code type.
- "Portal document samples" moved from the top links to a footer link "Blank document samples".
- Phones: 16px gutters, 48px controls, single column, portal name under the logo below 480px.

## Why the home card stayed on "Loading"
The card waits for one request: `GET /api/m18/patient/home` (`useLoad("home")` in `PatientPortal.tsx`). The web server forwards it to the portal service `/api/v1/portal/me/home` with a 9 second limit (`apps/web/app/api/m18/patient/[...segments]/route.ts`, `AbortSignal.timeout(9000)`). Every refusal in that file answers at once; only a portal service that does not answer keeps the card on "Loading", and then for 9 seconds, after which it shows "unavailable". So "Loading" at 8 seconds means the portal service was not answering the web server. On the installed stack the web container points at `https://portal-api-synthetic.test:8443`; an unauthenticated call to `/api/m18/patient/home` answers 401 in 0.05s, so the gate and cookie settings are fine. I could not test the web-to-portal-service hop (needs a signed-in patient or a command inside the container, which was refused). The code already handled loading, ready, sign-in, forbidden, unavailable, external and error; there was no stuck state in the client.

## Kept for tests
- `section[data-module="M18"][data-screen]`, the eight `nav button`s and their names, `aria-current="page"`, the language `select` inside the first child `div` of the section, the subject `form` as a direct child of the section with one input and one button ("Switch"/"Changer"), the subject shown once in `<strong>`, `#pp-h`, `a[href="/portal?lang=…"]` once on the sign-in page, `PatientPortalLocaleLink`, the exact "Loading"/"Chargement" text, all field labels, all request routes and bodies.
- Colours checked by `tests/action_palette.browser.cjs` (active tab, inactive tab, Switch button) are unchanged.

## Tests run (source tests only)
All pass: `m18_patient_screens_frontend` 5, `m18_portal_frontend` 3, `m18_portal_navigation` 3, `m18_portal_page_docs` 4, `m18_portal_time_zone` 2, `navigation_contract_p03` 9, `ops_gated_wiring` 6. `uiux_v22_shared_contract`: 4 pass, 1 fails because `react` is not installed (not related to this work).
A global `tsc` run on the two components found no syntax errors; every remaining error comes from the missing React and Next packages, so types are not really checked.

## Not verified
- No web build, so no real TypeScript check and nothing seen on screen at 1440, 1024 or 375. The French tab row at 1280–1440px is the tightest fit; labels wrap rather than overflow, but it needs a look.
- Browser tests not run (need node_modules and Chrome): `tests/m18_portal_navigation.browser.mjs`, `tests/m18_portal_draft_guard.browser.mjs`, `tests/portal_triage_locale.browser.mjs`, `tests/action_palette.browser.cjs`, `tests/demo_login_browser.cjs`.
- French wording is mine and needs a native read.
- `docs/engineering/verification/FOUR-PR-INTEGRATION-2026-12-05/report.json` lists hashes of the two portal CSS files; they are now out of date.

## Blocks a clean portal
1. No patient sign-out exists. The patient cookie is set in `apps/web/app/api/operations/auth/callback/route.ts` (line 45–50) and nothing clears it; `/api/auth/logout` and `/api/operations/auth/logout` are staff only. No sign-out button was added.
2. No hospital name for patients. The patient routes (`apps/web/lib/m18/patient-policy.ts`) expose only `time-zone` from settings; the facility profile is behind the staff proxy. The bar shows no hospital name rather than a hardcoded one.
3. Acting for someone else still needs a typed patient reference (a UUID). There is no route that lists the people a patient may act for, so there is no picker, and the hint text assumes the hospital gives that reference out.
4. Other pages still ask patients for codes ("Service code (configured)", "Care team code", "Cancellation reason code", language code, attachment references). Browser tests assert these labels; they need pick-lists from the server, not a restyle.
5. The home "Not available (…)" cell and the help-desk detail line show server reason codes with underscores removed, not translated text.
6. The language control is a list inside the portal (tests select it) and a link on the sign-in page: two different controls for one job.
7. The portal service did not answer the home request on the installed stack (see above); needs a look at the web-to-portal route on that stack.
