# Finish list, 24 December 2026

One list. The work is finished when every line says Done. Updated after each step.

| # | Step | State | How we know it is done |
|---|---|---|---|
| 1 | Audit every workspace and the connections between them (25 reports) | Done | Reports 01 to 21 and 31 to 34 |
| 2 | Build the missing steps and repairs | Done, except the lines under "Left for later" | Pull request #697 merged |
| 3 | Full online check | Done | 108 of 108 passed |
| 4 | "Switch role" on live | Done, 18:40. Not yet tried by a person | The release ended without an error |
| 4b | One press: a button opens the filled-in form of that patient, one press saves (owner, 20:30) | Built in every area, 22:10. Full online check running: pull request #698. Not yet seen in a browser | The walk of step 6 counts the presses |
| 4c | Open decisions become settings with a working default (owner, 21:16) | Five built; ten small ones left, listed in the final report | An administrator changes it on the demo and the rule follows |
| 5 | New version on the demo | Waits for the online check of #698 | The demo shows the new version |
| 6 | Walk through every workspace on the demo, computer and phone width | To do | A list per job: works or fault |
| 7 | Repair what the walk finds | To do | The same page works on the demo |
| 8 | Rehearsal on a copy of live's data | To do | No table loses a row |
| 9 | Dashboards update on live | To do | Sign-in and pages work afterwards |
| 10 | Final report and handover | Started | Sent to the owner |
| 11 | Clean-up | 44 GB of old temporary files deleted. Project folder, GitHub and old demo backups: lists ready, after live | Lists carried out; the owner said yes to the rest by name |

## Left for later

Payroll: correcting a finished record, own overtime, transfer and resignation requests, proof files. Some smaller findings of the audits: they are
listed one by one in the final report, none is hidden.

## Agreed with the owner for after 26 December

- **Results on the page of the head of department** (owner, 25 December, 20:12): a "Results" tab in My department with the figures of that department only: patients seen, waiting time, work done and late, income where the head may see it. Figures come from the existing records; none is invented. Not before the update of 26 December is on live.

## Every area follows the control panel (owner, 27 December)

The owner's question: which module, dashboard, workflow, page, form or feature does not agree with the control panel, is not connected to it or does
not follow it? A line is ticked only when it is proven, not when the code is written.

- [x] Compare every area with the control panel: ten reports, every area had gaps.
- [ ] Repair every gap: a setting works, or it is not shown. A rule fixed in the code becomes a setting that starts with today's rule.
- [ ] One full list, area by area: what was not connected, what is repaired, what stays fixed and why, what the owner decides.
- [ ] Online checks pass, database tests included.
- [ ] On the demo: change settings in every area and see the pages, the phone view and the services follow. Put each value back.
- [ ] Live: only after the practice run, a fresh backup and a message to the owner.

Owner, 27 December: every rule becomes a setting, so nobody touches code to change one.

- [ ] The rules left at "always two people" become settings too: refunds, cancelled invoices, supplier bills, release of a body, second check of blood,
  undoing a merge and the like. They start with today's rule. Switching one off needs a reason and a second person.
- [ ] A check refuses new code that hides a rule.
- [ ] A "?" beside every setting explains, in English and French, what it does, what On and Off change and what the risk is: hover on a computer, tap on a
  phone.

Stays fixed (AGENTS.md section 5): nobody approves their own access, pay or leave; a witness for controlled drugs; emergency access is reviewed
afterwards; doses, payments and verified results are only added to; every change is written in the activity log.
