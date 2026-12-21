# Plan: all 22 accounts match their drawings and run on live

Written 20 December 2026. Updated each time an account changes stage. Times are actual, not promised.

## Goal

Every one of the 22 accounts looks and works like its approved drawing, in English and French, with real data behind it, on the demo and on live.

**First target:** the main patient journey, six accounts: Reception, Cashier, Nurse, Doctor, Laboratory, Pharmacy. The hospital can start with these.

## How we know an account is finished

All seven must be true. If one is missing, the account is not finished.

1. **Compared before:** every drawn page, form, pop-up, workflow and printout is on a numbered list, in English and French.
2. **Compared again after, with zero open:** a fresh comparison of the corrected account finds nothing left, or only differences kept for a written reason (a safety rule, or a hospital setting).
3. **Nothing dead:** every drawn button does its job, and everything typed is saved and shown again.
4. **Compiled and merged** into main.
5. **On the demo,** and every page looked at beside its drawing and every workflow followed through.
6. **On live,** after a backup, with sign-in working.
7. **Reported:** what changed, what an administrator must set, and what is not proven.

Automated tests are not being run, by the owner's order of 20 December 2026. So "finished" here means matched, connected and checked by eye. It does not mean certified for clinical use.

## Use the owner's references, do not re-derive them

| Reference | Used for | How |
|---|---|---|
| `<n>.html`, the drawing | Words in both languages, order, rules, workflows | Opened as a working page and read by the comparer. Its script is the source of the workflow page |
| `<n>.theme.css` and `SHARED-STYLE.css` | Look | Loaded as they are (`apps/web/styles/drawn`, `components/drawn`). Pages use the drawing's own class names. No new styles for something already drawn |
| `<n>.icons.svg`, `COLOURS.md` | Icons and colour meaning | The Lucide icon of the same meaning; one meaning per colour |
| `<n>.INTEGRATION.md` | Checklist | Every screen, form, field and pop-up on it is ticked |
| `INTEGRATOR-GUIDE.md` | Rules | Its visual rules of 17 December win over older files |
| `docs/knowledge/accounts/` | Workflows and hand-offs | Written from the drawing before the account is corrected |
| Reception, finished | Shared parts | Print sheets, lists, notifications, search and home page are reused, not rebuilt |

## Parity comparison

**The program** `tools/drawing_compare.cjs` opens the drawing and the build in one hidden browser and lists every difference in headings, buttons, columns, labels, hints, choices, filters, icons, order, sizes and colours, in English and French, with a picture of each side. First run on 20 December 2026: 34 Reception pages in 51 seconds.

**Three passes per account**

| Pass | When | By |
|---|---|---|
| 1 | Before corrections: makes the work list | the program |
| 2 | On the demo after corrections: list must be empty | the program |
| 3 | Same time as pass 2: each workflow followed from start to end, printouts, spacing, phone width | an agent that did not build it |

Result per account: compared, matching, corrected, kept different and why, still open. **Parity is reached when "still open" is 0.** The older register (`registers/drawing-parity`) only proves that a label exists, so it is not proof on its own.

**What the program cannot see yet:** pop-ups and forms behind a button, printed sheets, phone width, and buttons that only show when the demo has a row in that state. Until these are added to it, pass 3 covers them.

## Order and stage

| # | Account | Corrections found | Compared | Corrected | Merged | Demo | Compared again, open items | Live |
|---|---|---|---|---|---|---|---|---|
| 1 | Reception | 324 | yes | yes; ID document codes and reminders remain | yes | yes | first run done: only small style items open, lists without rows still to be seen | yes, 20 December 23:33 |
| 2 | Nurse | 141 | yes | yes | #689, #690 | 20 December 23:40 | yes: see "After release" | 20 December 23:46 |
| 3 | Cashier, billing, finance | 179 | yes | yes | #689, #690 | 20 December 23:40 | yes, all three roles: see "After release" | 20 December 23:46 |
| 4 | Doctor | 268 | yes | yes, some items left | #691 | 21 December 03:41 | no, pages opened only | 21 December 04:02 |
| 5 | Laboratory | 74 | yes | yes, some items left | #691 | 21 December 03:41 | no, pages opened only | 21 December 04:02 |
| 6 | Pharmacy | 184 | yes | | | | | |
| 7 | Stock office | 359 | yes | | | | | |
| 8 | Emergency | not counted | | | | | | |
| 9 | Imaging | not counted | | | | | | |
| 10 | Wards and maternity | not counted | | | | | | |
| 11 | Theatre | not counted | | | | | | |
| 12 | Blood bank and mortuary | not counted | | | | | | |
| 13 | Insurance, referrals, transport | not counted | | | | | | |
| 14 | HR | not counted | | | | | | |
| 15 | Payroll | not counted | | | | | | |
| 16 | Director | not counted | | | | | | |
| 17 | Administration and IT | not counted | | | | | | |
| 18 | Records corrections | not counted | | | | | | |
| 19 | Support services and clinics | not counted | | | | | | |
| 20 | Health programmes | not counted | | | | | | |
| 21 | Patient portal and staff phone | not counted | | | | | | |
| 22 | Account recovery and role | not counted | | | | | | |

The corrections found come from reading the code beside the drawing. Looking at the pages on the demo can add a few more.

## Hand-offs between accounts

Writing the workflow pages from the drawings showed 159 places, in twelve accounts, where one person's work does not reach the next person's screen: Nurse 9, Cashier 10, Doctor 15, Laboratory 12, Pharmacy 12, Stock office 18, Emergency 10, Imaging 14, Wards 15, Theatre 13, Blood bank 14, Insurance 17. They were found by reading the code. PR #690 repairs most of those of the first eight accounts; the repairs are compiled and released but not walked through one by one on screen. Wards, Theatre, Blood bank and Insurance (59) are not started. An account is not finished while one of its hand-offs is open. They come before wording and spacing.

### After release: Nurse and Cashier, still open

- Lists without rows show no table headings, so the program counts their columns as missing. They have to be seen with rows.
- French: the build keeps better words than the drawing where the drawing's French is machine-made ("Montant" for a dose, "Examiner" for a review).
- Finance manager: New bill, New reconciliation, Propose new and Change settings are drawn as usable but the job has no permission for them. This is a money permission: the owner decides.
- Hand-offs left open: 02-H5, 02-H12 to 02-H15, 01-H7, 03-H9, 05-H9, 05-H10, 06-H11 and the menu entries of 10-H8.

## Steps for each pair of accounts

1. The program compares; the workflow page is written from the drawing's script. Both feed one work list, server gaps included.
2. The server fields and settings on the list are written first, contract before code.
3. Exact replacements (wording, order, icons, sizes) are applied in one go from the list, not reasoned about one by one.
4. Ten agents do only what needs thought: missing server work, dead buttons, workflows. Each owns its files. What could harm a patient, lose money or crash comes first.
5. One read-through for mistakes. Compile on GitHub. Merge the same hour.
6. Demo: backup, database changes, switch over, passes 2 and 3. Anything open is corrected before live.
7. Live: backup, then one service at a time, stopping at the first problem.
8. The next pair starts at step 1 while this pair is at step 5.

## Gaps found in the first plan, and how they are closed

| Gap | Closed by |
|---|---|
| Agents compared by reading code: slow, costly, and missed what the eye sees | The program |
| No description of workflows | One page per account, from the drawing |
| No second comparison | Passes 2 and 3 |
| Server gaps found halfway | Step 2 |
| Agents waiting while something builds | Step 8 |
| The same code built three times (GitHub, this PC, live server) | The demo now downloads what GitHub built. The live server still builds its own copy, in about 7 minutes, so that no GitHub password is kept there |
| Agents opening browsers and choking the PC | Forbidden. Only the main session runs the program, one browser |

## Time

**Target: at least 70% less time per account than Reception's pace suggested.** It is a target, not a promise.

| Work | Before | Now or target | Measured? |
|---|---|---|---|
| Comparing the main pages | 11 minutes, 8 agents (forms and prints included) | under 1 minute, no agent (main pages only) | yes |
| Correcting and merging a pair | 1.5 to 2.5 hours | 30 to 45 minutes | no, target |
| Demo and live for a pair | 1 hour or more | 20 to 30 minutes, with GitHub packages | no, target |
| All 21 remaining accounts | 25 to 40 hours | 8 to 12 hours | no, target |

| Actual | |
|---|---|
| Reception, from start of the comparison to merged | about 1.5 hours |
| Nurse and Cashier, corrections and read-through (started the old way) | 46 minutes, 22:14 to 23:00 on 20 December 2026 |
| Nurse and Cashier, live switch-over with backup | under 3 minutes, 20 December 23:43 to 23:46 |
| Doctor and Laboratory, from start to live (02:42 to 04:02 on 21 December 2026) | 1 hour 20 minutes; the second comparison is still to be done |

Missing server work does not shrink as much as page work. Accounts with much of it (Stock office, Health programmes, Support services, patient portal and staff phone) may miss the target. If the Doctor and Laboratory pair misses it, this table is corrected with the real number the same day.

## What stops the work

- The PC off or the app closed: nothing runs.
- Anything else that blocks becomes a hospital setting whose default follows the drawing, and work goes on. Safety rules in AGENTS.md section 5 are the exception.
