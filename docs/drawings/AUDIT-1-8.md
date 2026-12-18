# Audit of drawings 1 to 8 (16 December 2026)

No drawing was changed.

## Verdict
The main work of each role is drawn. The large gap is **French**. The workflow gaps found are few.

## How it was checked
- The app's write actions were read from its API contracts and matched to the drawings by wording, then doubtful ones were opened in the drawing's code. This is not a click-by-click proof of every action.
- Menus were opened and up to 8 to 14 buttons on each screen were clicked. Phone width was measured at 375px.
- Not checked: paper printing, real phones, accessibility, French proofreading.

## Missing workflows

| Drawing | Missing | Note |
|---|---|---|
| 2 Doctor, 3 Nurse | Confirming a patient's death | The app has it. Drawn elsewhere (10 Emergency, 14 Wards), not on these roles' own screens |
| 6 Laboratory | Reviewing results sent in by an analyser | The app accepts them; only typing a result by hand is drawn |
| 6 Laboratory | Sending a test to an outside laboratory | Only a sample line mentions it. Not found as an app action either |
| 3 Nurse / settings | Setting the rules for vital-sign alerts and nursing tasks | The app has them; not found in any drawing |

## Buttons that did nothing

| Drawing | Screen and button | Likely |
|---|---|---|
| 1 Cashier | My work: "Cover & permission" | Fault |
| 2 Doctor | My work: "More" | Fault |
| 4 Reception | Arrivals and Today's queue: "Call again" | Fault (no confirmation shown) |
| 5 Pharmacy | Medication Review and Counselling: "State" | Probably a column heading that does not sort |
| 1 Cashier | "Previous" on the price list, "Cancel" on Check a document | Probably normal |
| 4 Reception | "Clear" on an empty registration form | Normal |

No button problems were seen in 6, 7 and 8, within the buttons tried.

## French

| Drawing | State |
|---|---|
| 1 Cashier, 2 Doctor, 4 Reception | Switches, but only partly (for example "Cashier desk", "Receipts & refunds" stay in English) |
| 3 Nurse | Screen did not change when switched |
| 5 Pharmacy, 7 Stock office, 8 Imaging | No French |
| 6 Laboratory | A language choice is shown; no French wording found |

## Styling and layout
- All eight fit a 375px phone without sideways scroll. The README still says the pharmacy phone layout is not readable; that was not re-judged by eye.
- 1 to 4 share one older layout. 5 and 6 each have their own. 7 and 8 use the newer layout of 9 to 21.
- None of 1 to 8 uses the newer settings-page style.

## Integrator packs
The item lists under-report forms where a drawing builds its own side panels: cashier lists 10, nurse 1, and the laboratory's "Tell the doctor: critical result" panel is drawn but not listed. Anyone building from the lists alone would miss forms.

## Suggested order
1. French on all eight.
2. The missing workflows above.
3. The dead buttons.
4. Complete the integrator item lists.
5. Bring layout and settings pages in line with 9 to 21. This changes how your screens look, so it needs your yes; pharmacy stays as it is unless you say otherwise.
