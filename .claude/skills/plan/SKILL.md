---
name: plan
description: Plan a piece of work on Medicuria before any code is written. Use for every new feature, repair or change that touches more than one file. Finds what exists, names the feature in the tracker and says what will count as done.
argument-hint: [what the hospital needs]
---
Plan this: $ARGUMENTS

Write no code until step 5 is answered.

1. **Which feature is it?** Find it in `registers/tracker.d/` (`python tools/tracker.py next` lists what is open). If it is new, add it there first with `accept` and `left`. If nobody asked for it, stop and say so.
2. **What is already there?** Search page, component, service, table and test. The tracker names the files in use. Name any second, older version: this work ends with one.
3. **Is it the next thing?** The order is in `docs/GOAL.md`. Work that stops a patient or staff on the first days comes before all else.
4. **What changes?** List the files, the contract, the migration number (`python tools/check_duplicate_migration_versions.py`), the settings, the English and French words, the paper that prints it. Which hospital choice becomes a setting, and with what default?
5. **How will we know?** One `accept` sentence a member of staff can answer with yes or no; the automatic test that fails today; what to look at by hand, with which job; what a wrong job must be refused.
6. **What could it break?** Patient safety, money, stock, access, data already entered, the way back.

Give the plan in under 25 lines, in simple words, then start. Ask only for what AGENTS.md says needs the owner: money, messages to people outside, deleting a hospital's data, removing a check that protects patients, a new look for a page of the owner.
