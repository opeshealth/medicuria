# Web app drawings: handover to the integrator (17/12/2026)

## Start here
1. `INTEGRATOR-GUIDE.md` (shared rules, logos, seals), then `0-letterhead.html` (every printed document).
2. `README.md` lists drawings 1 to 21 by role. `22-account-recovery-and-role.html` adds the two screens that were missing.
3. For each drawing: the `.html` is the specification, `.INTEGRATION.md` lists menus, screens and forms with a checklist, `.theme.css` and `.icons.svg` are the styling.
Serve the folder over http. Do not edit the drawings; report differences.

Project rules in `D:\Medicuria\AGENTS.md` win over any drawing: extend what exists, never remove a screen or workflow that the app has, settings not hardcoded, ask the owner before changing how an existing screen looks.

## Audit (17/12)
- Drawings 1 to 21 were opened role by role, menus and up to 14 buttons per screen clicked: no script errors, no blank screens, no broken text. Three Export buttons in Emergency download a file and change nothing on screen. Time limits cut off the last roles of the stock office and imaging drawings.
- French switches in every drawing. Left in English: page counts such as "8 of 8" (cashier, reception, laboratory, stock office) and some sample free text. Take counts from the app's translation files.
- The screen register (`registers/canonical-screens.json`, 273 screens) was matched by wording and related terms, not screen by screen. The two found with no drawing (G-S02, G-S03) are now drawing 22. MFA itself is not drawn: sign-in stays staff ID plus PIN or password.
- Workflow gaps in `AUDIT-1-8.md` (death confirmation, analyser results, sent-out tests, alert limits) have since been drawn.
- Not checked: printed paper, real phones, accessibility, French proofreading, every button on every record.

## Document previews (17/12)
Every document preview has two views: **Print preview** (the paper, unchanged, shown first) and **On screen** (the same content laid out to read in the app). Build both. The shared code is the block `mc-inapp` at the end of each drawing.

## Workflow check against the app (17/12)
The 897 state-changing actions in `contracts/openapi` were grouped into workflows per dashboard and searched for by wording; misses were then checked by hand. Missing ones were added to drawings 15, 17, 18 and 19 (see the end of their `.INTEGRATION.md`). This is a wording check, not an action-by-action proof: report any action of the app you find with no screen.

## Not for the integrator
- `mobile/` (staff phone app) is parked; its home hero is not accepted.
- `*-GAPS.md` record what each drawing leaves to the hospital (rates, limits, sample values). Read the one for the area you build; never ship sample values.
- Gated modules stay gated: a drawing does not switch one on.
- The two `sample-export-*.csv` files are sample downloads; export files are to be drawn and saved later.

## Doctor workspace: final audit (17 December 2026)
Checklist for the integrator: `2-doctor.INTEGRATION.md`.
- One patient record (the old "Health record" page is inside it).
- Consultations: history per patient, detail page with who did each step, print with QR code.
- Patient Print summary is the complete record. My reports opens with the printable reports.
- Checked: menu pages and patient record tabs for dead buttons; a consultation signed from start to finish.
Not proven in the drawing: paper printing; every form's save step; names, times and QR codes are samples.
Some newer headings and typed sample text stay in English when French is chosen: translate all through the app's own mechanism.

Doctor workspace, current handover and integration guide: `2-doctor.HANDOVER.md`.

## Colour meanings (17/12)
See [COLOURS.md](COLOURS.md). Applies to every workspace: urgent and critical are red.

## Home screen seal and glass cards (17/12)
Every workspace home screen has the hospital seal behind it (centred, 16% opacity, never printed). Cards are 55% white, table cells transparent; flat, no blur, no shadow. Other screens stay solid. In the app the seal is the facility setting uploaded at installation, not a fixed image; keep text contrast at WCAG AA over it. Urgent edges stay a thin even line (no thick side strip).

## Final check before handover (17/12)
All 22 workspace drawings were opened over http and their menu items clicked (first 40 at most): no script errors and no blank screens. This did not re-test forms, other roles, phone width or printing.
