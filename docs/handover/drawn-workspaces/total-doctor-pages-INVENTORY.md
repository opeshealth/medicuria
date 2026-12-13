# Doctor drawing inventory (2-doctor.html, my area), 13 Dec 2026

Captured by clicking every control in scope (crawler `scratchpad/shots-tool/td-crawl.cjs`, fresh reload per path, depth 2 to 3) at 1672x941 and 390x844.
Every state has `<state>-desk.png`, `<state>-phone.png`, `<state>.txt` (visible text) and `<state>-desk.metrics.json` / `-phone.metrics.json`
(rect and computed styles per element). Base page HTML of each menu item: `scratchpad/total-doctor-work/html/<page>-desk.html` (and `-phone`, `-app`).
Generic sub-screens: `html/gen-*.html|png`.

Folders (all under `C:\Users\Flex Network\AppData\Local\Temp\claude\s\338321833160\scratchpad\total-doctor-work\`):
`inv-Myw` (My work and what it opens), `inv-Pati` (Patient queue, Appointments, Follow-ups, Patients, Notifications), `inv-Inpa` (Inpatients,
Ward & beds), `inv-Team` (Team & roster, Reports, Handover, Incidents, Stock requests, Doctor profile, Preferences), `inv-Wd` (My workday),
`inv2` (Tasks, Help). `crawl-*.log` lists every state with its signature (page, sub screen, tab, dialog, heading, selected tab).

| Page | States | What the states are |
|---|---|---|
| My work (home) | 27 | home, queue tabs, Attend, More menu, critical banner, Find patient, Resume consultation |
| Patient queue | 29 | Triage queue list, 5 generic sub screens (Queue and handover, Encounter worklist, Emergency intake, Triage assessment, Triage reassessment), day chip, Attend, More |
| Appointments | 13 | 7 day buttons, Day / List, appointment detail drawer, Book appointment, free slot booking |
| Follow-ups | 25 | Today / Upcoming / Missed / Done, Details drawers, Mark done, Book follow-up, Discharge planning, Discharge authorisation, date chooser |
| Inpatients + Ward & beds | 47 | My patients / Ward & beds / Discharges, bed drawer (ward round note, order, task, transfer, discharge), free / reserved / cleaning bed drawers, Admit a patient, Transfer, Discharge, 4 generic sub screens, top buttons |
| Patients | 13 | Patient search, Patient identity profile, top buttons (Consent, Register patient, Health record, Emergency access) |
| My workday | 28 | workday page, Open on each timeline line, Ask for leave or a swap |
| Tasks | 88 | 4 tabs, Task drawer (record, comments, history, reassign, cancel, remind), New task, Report incident |
| Team & roster | 8 | On duty now, Week roster, All staff, Cover & swaps, Assign task (New task), Department roster print, Ask for a swap, Send request |
| Reports | 37 | Today / This week / This month x Overview / Patients & waiting / Orders & results / Notes & referrals / Documents (+ 7 document chips), Print preview |
| Handover | 8 | For me / Sent by me / History, handover page, Write handover, Print |
| Incidents | 14 | Open / Reported by me / Closed, incident page, Report an incident form, Open task, print, attachments |
| Help | 6 | page, the five How to drawers, Describe the problem |
| Notifications | 45 | All / Unread / Action needed / Urgent / Read, type and date filters, preview, Settings |
| Stock requests | 19 | 10 state chips, New request form |
| Doctor profile | 37 | 12 tabs (Overview ... Security), Change PIN, Lock screen, Sign out, Mobile view |
| Preferences | 37 | profile Preferences tab (Language, Start page, Text size, Notify me of results), Save |
