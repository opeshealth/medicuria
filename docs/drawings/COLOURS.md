# What each colour means (17 December 2026)

| Colour | Meaning | Examples | Text / background |
|---|---|---|---|
| Red, solid | Critical: a life may be at risk, act now | Critical result, emergency, resuscitation | white on #B42318 |
| Red, outlined | Urgent: see or do before anything routine | Urgent, STAT, very urgent; the patient row gets a thin, even red edge; no thick side strip | #B42318 on #FDECEC |
| Amber | Waiting, late or needs attention | Pending, due, overdue, missed, low stock | #854D0E on #FFF4D6 |
| Green | Finished or in order | Completed, normal, paid, approved, available | #166534 on #E8F5EC |
| Blue | Information, routine, under way | Routine, in progress, scheduled, admitted | #174EA6 on #EAF2FF |
| Grey | Not live | Draft, cancelled, closed, inactive, not recorded | #475569 on #EDF1F5 |
| Sidebar navy | Actions, selection, headings, patient list edge | Buttons, selected tab | #073656 |

Rules:
- Red is never used for decoration, delete buttons excepted (they keep their danger style).
- Colour never stands alone: the word, and where possible an icon, says the same thing.
- "No critical" or "Not urgent" is not red.
- In the drawings the block `mc-colors` picks the colour from the word. **The app must not do this**: it takes the colour from the stored status or priority value, using the tokens in `apps/web/app/globals.css` (`--danger`, `--warning`, `--success`, `--info`).
- The values are written once, in `apps/web/app/globals.css` (`--light-danger` and the others). The drawn sheets (`apps/web/styles/drawn`) read them through `tools/drawn-colour-list.mjs`: after a change of a drawing run `node tools/scope-drawing-css.mjs` (`--check` compares). The sign-in pages of the Java service (sheet 22 and the gate) keep their own copy.

## On paper, in previews and in "On screen" (27 December 2026)

The same meanings, for every document, report, list, receipt and label of the print engine (`apps/web/components/print/print-colours.ts`). The hospital picks the shade of each in Control panel > Documents > Printing > Colours of the papers; the table shows the standard.

| Meaning | On paper | An area says | Standard | Shades to pick |
|---|---|---|---|---|
| Critical | white on solid red, bold, with a "!" mark | `tone:"critical"` | #B42318 | reds only |
| Urgent, overdue | red words in a red outline | `tone:"urgent"` | #B42318 on #FDECEC | reds, magenta |
| Waiting, late, outside the usual values without being critical; ordinary warnings | amber in an outline | `tone:"attention"`, `alert:true` | #854D0E on #FFF4D6 | amber, orange, ochre, brown, olive |
| Done, paid, normal, approved | green in an outline | `tone:"done"` | #166534 on #E8F5EC | greens, teal, sky blue |
| Information, under way | blue in an outline | `tone:"info"` | #174EA6 on #EAF2FF | blues, teal, violet |
| Not live: draft, cancelled, closed | grey in an outline; the pale word across the page | `tone:"off"` | #475569 on #EDF1F5 | greys, brown |
| Amount or balance below zero | red bold figure with its minus sign | by itself when it has a currency; else `money` or `negative` | #B42318 | reds only |
| Main colour | letterhead, titles, headings of tables | nothing | #073656 | eight dark shades |

- Critical and negative are always red (owner, 27 December 2026).
- A "high" or "low" result that is not critical is attention, not red. The area passes the stored state; no word is ever read for its meaning.
- A discount, an insurance part, a difference in days and a clinical value with a minus are not debts, and are not red.
- "Black only": critical keeps bold letters, a thick frame and its mark; a negative amount is bold with its minus.
- Every shade has a contrast of at least 4.5 to 1.
- The picks colour the screens too: `components/print/screen-colours.ts` writes them into the tokens of `globals.css` for signed-in pages (lighter shades in the dark theme). The main colour also colours the sidebar and the buttons. A shade its words cannot be read in is not used.
- One list (27 December 2026): the colours are written only in `apps/web/app/globals.css`, and what a stored state means only in `apps/web/lib/status-colours.ts`. An area keeps its own map only where the same code means something else there; `tests/one_colour_list.test.mjs` names each of those and refuses a new one.
- Critical is always solid red, never the outlined red of urgent. Refused or failed is outlined red; cancelled, closed, expired or a draft is grey.
- An account or an amount below zero is red with its minus on screens too (`belowZero`), from the stored amount.
