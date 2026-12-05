# Programme pages and other staff text: internal codes removed — 5 December 2026

Wording and one link only. No request, permission, state, validation or sent data was changed. Nothing was committed.

## Files changed (6)

| File | What changed |
|---|---|
| `apps/web/lib/programmes/pages.ts` | 64 lines of EN/FR text. Module and screen codes (M03, M04, M05, M08, M09, M11, M11-S02, M13, M13-S06, M16, M17, M19, M20, M22, M22-S01, M28), the page code `X-F-P06`, the programme code `MAL` and the gate codes `G2` / `G4` are replaced by plain names ("the billing module", "the insurance module", "the analytics module", "the OHN feedback page", "the malaria programme" and so on). |
| `apps/web/components/programmes/FinanceWorkspace.tsx` | Two visible sentences: "gate G4" / "étape G4" removed (cost-centre banner, cashier "not available" note). |
| `apps/web/components/programmes/IndicatorsPanel.tsx` | One visible sentence: "(gate G2)" / "(étape G2)" removed. |
| `apps/web/lib/signing/strings.ts` | `codesHelp` EN and FR: "M05 privilege codes" is now "privilege codes from the practitioner registry" / "codes de privilège du registre des praticiens". |
| `apps/web/components/notifications/RoleRoutes.tsx` | `note` and `resources` EN and FR: "(M02)" removed; the field label is now "Scheduling resource ids" / "Identifiants des ressources de planification". The matrix names this file as `components/RoleRoutes.tsx`; the real path is `components/notifications/RoleRoutes.tsx`. |
| `apps/web/app/workforce/clinical/HelpAndSafeNavigation.tsx` | The "Canonical hospital workflow guide" topic, which linked to the engineering catalogue (`/ui/catalog/workflows`), is **removed**. This file is itself the Help and support screen (G-S11, `/workforce/workspace/help-and-support`), and no staff workflow guide exists, so there was no staff destination to point to. This was also the one coded link on a staff screen in matrix part 4A. The help page now lists 6 topics instead of 7. |

## What was already correct and left alone

- Page ids (`X-F-P01`, `SUR-F-P04`, `MAL-F-P07`, `UHC-F-P02`, `FIN-F-P13` …) are never drawn as a label, heading, breadcrumb or title. The programme components show `page.en` / `page.fr`. The id is used only in `data-programme-page`, in request fields (`pageId`, `page=`), in the settings lookup and in code comments. All `id` fields are unchanged.
- Before this change, the codes in `pages.ts` text were already swapped for names when drawn (`programmeDisplayText`, `word`, `errorText`). So staff did not see `M19`; they saw awkward sentences such as "Billing and cashier does not have exactly one active currency". The source text is now plain, and that swap stays as a safety net (not changed).
- The table of screen codes in `CareWorkspace.tsx` (`SCREENS`, `OwnerScreens ids=[…]`) is identifier-only: it is used to build readable links and names.
- `M06_ON_DUTY_TEAM` in the role-key example in `RoleRoutes.tsx` is a real role key that staff must type (it is the default value in the facility settings), not a screen code. Left.
- `"connectors/M37/role-routes/activate"` in `RoleRoutes.tsx` is a request path. Left.
- Engineering catalogue and document library pages: not touched.

## Tests

No test asserted any of the changed visible text, so no test file was changed. Run with `node --test`, after the edits:

| Test file | Result |
|---|---|
| `tests/programmes_exchange_web.test.mjs` | 14 of 14 pass |
| `tests/human_readable_workforce_routes.test.mjs` | 8 of 8 pass |
| `tests/m37_notifications_web.test.mjs` | 11 of 11 pass |
| `tests/m05_diagnoses_web.test.mjs` | 4 of 4 pass |

A scratch script also printed every programme page intro, word and error message in EN and FR after the change: none contains a module, screen, page, gate or `MAL` code.

## Not verified

- No web build, type check or browser run (not allowed here; no `node_modules`). The edits are inside string literals, plus one removed array entry.
- The new French wording was not reviewed by a French-speaking member of staff.
- "Gate G2" and "gate G4" were read as "two-person approval of indicator definitions" and "owner authorisation of real payment exchange", from the surrounding text. The programme owner should confirm the new sentences say the same thing.
- Other programme codes that may come from the server at run time (for example a programme key in a table cell) were not checked.
