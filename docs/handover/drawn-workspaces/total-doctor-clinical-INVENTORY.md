# Doctor clinical workflows: inventory of D:\Medicuria-drawings\2-doctor.html

The drawing was served on 127.0.0.1:4621 and every state was captured with playwright-core and Chrome at 1672x941, plus 390x844 for the main states.
For each state the capture folder holds:
- `<state>-desk.png`, and `-phone.png` for the main states;
- `<state>.txt`, with the page state, the panel, the toast, the page text and the controls;
- `<state>-desk.metrics.json`, `-phone.metrics.json`, with the rectangle and computed style of each element.

The captures are in `C:\Users\Flex Network\AppData\Local\Temp\claude\s\338321833160\scratchpad\total-doctor-clinical-work\shots\` (92 captures).

| # | State | How it is reached in the drawing | What it shows | Actions |
|---|---|---|---|---|
| 1 | resume-list | Home, Resume consultation | Side panel "Resume a consultation (n)". One card per paused visit: person, name, sex · age · MRN · reason, a pill saying why it waits, 5 progress chips, and "Resume · since hh:mm" | Resume, Close |
| 2 | consult-one | Attend next patient | Patient bar (name, meta, Urgent, allergy, Full record, Step view). Three columns: 1 Triage, ✓ Vital signs (+ Record), ! Safety and background, 2 History and examination, 3 Diagnosis and plan, 4 Prescription, 5 Laboratory, 6 Imaging, 7 Blood, Send. Bottom bar: 4 progress pills, Refer, Document, Follow-up, Admit, Pause, Save draft, Sign and finish | All listed |
| 3 | consult-one-drop-rx | Focus the prescription search | Drop-down with All and group chips (with counts) and options with + or ✓ | Choose, filter |
| 4 | consult-one-drop-lab | Focus the laboratory search | The same drop-down for tests | Choose |
| 5 | consult-one-chosen | After choosing | Chosen rows with ×; the count beside the title; "Send N requests" | Remove, Send |
| 6 | consult-one-sent | Send | "Requested" pills; bar with "Add more tests" | Add more |
| 7 | consult-one-arrived | Result arrives (the drawing simulates this) | Value in red or green, View, "Acknowledge results" | View, Acknowledge |
| 8 | consult-one-result-view | View | Side panel with the preview: letterhead, "Laboratory result report", the table, and "What you can do" (Mark as reviewed, Prescribe, Repeat, Write note, Open record, Print) | All listed |
| 9 | consult-one-acked | Acknowledge | Pill "Results reviewed" | — |
| 10 | consult-one-sign-refused | Sign with something missing | Toast: diagnosis, history or exam, acknowledge, or send first | — |
| 11 | consult-one-signed | Sign and finish | Pill "Signed. Prescription sent to the pharmacy"; button "Attend next patient" | Attend next |
| 12 | consult-pause | Pause | Returns to My work and opens the resume list | — |
| 13–18 | dlg-vitals / refer / document / document-check / followup / admit | Bottom-bar buttons and the vitals Record link | Vitals shows only the toast "Record vitals ✓". Refer, Document and Follow-up open side forms. Admit opens a side form with patient, ward and reason | Save or send in each |
| 19–24 | steps-0-review … steps-5-finish | Step view | 6 steps: Review, History, Tests, Results, Diagnosis and prescription, Finish (summary table) | Back, Save draft, Pause and next, Next, Sign and finish |
| 25–36 | record-summary + 11 tabs | Full record | Patient record: summary, Triage, Consultation, Vitals, Results, Orders and prescriptions, Problems and allergies, Notes, Visits, Documents and referrals, Admission, Bills and payments | Tab switches |
| 37–46 | record-action-* | Record action bar | Consult, Vitals (6 inputs, "Save vital signs"), Lab, Imaging, Prescription, Document, Refer, Follow-up, Admit, Print visit summary | Save in each |
| 47–49 | results-inbox, results-open, results-open-critical | Menu: Results inbox, then Open | List, then side panel "What did you do?" and "Acknowledge and record, then next" | Open, Acknowledge |
| 50–55 | orders, orders-open-rx, orders-open-lab, orders-result, orders-new, orders-transfusion | Menu: Orders and prescriptions | List, detail panels, new order, transfusion | Open, New |
| 56–59 | referrals, -new, -open, -reply | Menu: Referrals | List, new referral, open, reply | Open, New, Reply |
| 60–63 | documents, -new-sick, -open-0, -open-1 | Menu: Clinical documents | List, new sick note, open document | Open, New, Print, Sign |
