# Medicuria workforce app

The one phone and tablet app for the hospital's staff: every job, on Android phones, Android tablets, iPhone and iPad. `apps/staff-mobile` is an older
small app (gate attendance and offline sync) and is left alone. App ID `com.medicuria.app`, Expo SDK 58, own lock file: install and build from this folder.

## How it is built
- The drawing (`D:\Medicuria-drawings\mobile\22-staff-phone-app.html`) is read as data into `src/drawn/spec.generated.json`: 30 desks, their menus, pages,
  tabs, buttons, forms and documents. `app/(staff)/desk/[screen].tsx`, `form.tsx` and `doc.tsx` draw any of them.
- `src/drawn/wire/<group>.ts` connects a drawn page to the hospital's services: its list, its forms, the buttons on a record. A button with no service
  behind it says so in plain words; nothing shows invented figures.
- `src/drawn/links.ts` opens the older, fuller screens (consultation, ward, laboratory, pharmacy, cashier...) from the drawn buttons.
- Phone: one column and the bottom bar. From 760 px wide (tablets, iPad): list on the left and the open record on the right; three columns from 1080 px.
- Adding a page: find its id in `spec.generated.json`, add it to its group's `SCREENS`, add a test with `tests/bench.mjs`.

## Address and sign-in
- One setting, the hospital's own address, gives the sign-in, the gateway, offline sync and the hospital's name and seal. Nothing is fixed in the code
  (`src/medicuria/config.ts`; the list is in `docs/deployment/MOBILE_APPS_LIVE_CONFIGURATION.md`).
- Staff sign in on the hospital's own page (staff ID or e-mail, with password or PIN) in the system browser. The app never sees the password.
- After sign-in the person confirms their job; it only chooses the menu. Every service checks the person's own rights.
- A session lasts 15 minutes and the server does not renew it for phones. When it ends the page stays, covered, and the same person signs in again.
- An entry keeps one key from the first try to the last. When the network drops, the filled form stays sealed on the phone and is sent again with that key.

## Look
The look is taken from `22-staff-phone-app.html` in the owner's drawings and is not chosen here:
- `tools/extract-phone-drawing.cjs`, then `tools/merge-phone-acts.cjs`: pages, buttons, which button is the main one, and each button's icon. Run both, in that order.
- `tools/extract-phone-icons.cjs`: the 68 drawn icons.
- `src/drawn/look.ts`: corners and text sizes that differ between Android and iPhone. `src/drawn/icons.ts`: words that make a line red or amber.
- `tests/drawing-look.test.mjs` and `tests/buttons.test.mjs` check it.

One shell: the top bar, the menu and the bottom bar come from `app/(staff)/_layout.tsx` only. A page never draws its own menu, bottom bar or top bar colours (`tests/one-shell.test.mjs`).

The plan to 26 December, and the table for what people find, are in `PLAN-2026-12-26.md`.

## Checks
`npm run typecheck`, `npm test`, and the `workforce` job of `.github/workflows/mobile-apps-ci.yml` (also an Android export). Icons: `tools/make-icons.mjs`,
picture of every shape: `tools/icon-sheet.mjs`.

## History
Imported 2026-12-10 from the owner's OpesCare Triage app. Patient screens are parked in `parked/patient-screens`. The first connection checklist is
`CONNECTION-CHECKLIST.md`; what the hospital's services must still add is in `SERVICE-NEEDS.md`. Where the checklist and this page differ, this page is newer.
