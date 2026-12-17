# Doctor workspace: handover and integration guide

17 December 2026. Drawing: `2-doctor.html`. This file is the current word on the doctor workspace.

## 1. Status
| Item | State |
|---|---|
| Menu pages open | Checked, no script errors |
| Consultation: start, record, sign | Checked |
| Consultation print with QR code | Checked (preview only) |
| Printing on paper | Not tested |
| Every form's save step | Not tested |
| Phone width after the last button and tab changes | Not rechecked |
| French | Partial: newer headings, buttons and the reports are English only |
| Data | All names, figures, times, staff and QR codes are samples |

This is a design drawing. It is not clinical, legal or production approval.

## 2. Read in this order
1. This file.
2. `2-doctor.html`: open it and use it. Behaviour and look come from here.
3. `2-doctor.INTEGRATION.md`: screens, columns, fields and buttons. It was generated before the 17 December changes; where it differs from this file or the drawing, the drawing wins ("Attend" is now "Consult", "Full record" is "Open record", free slots say "Book").
4. `INTEGRATOR-GUIDE.md`, `2-doctor.theme.css`, `2-doctor.icons.svg`.

**Do not copy the drawing's scripts.** The `<script id="mc-...">` blocks are layers that patch the page after it is drawn. Build the behaviour in the app's own components.

Build rules: the repository `AGENTS.md` applies (API contract first, server-side permissions, audit in the same transaction, EN and FR, WCAG 2.2 AA, no new component library). Check what the app already has before building.

## 3. Changes to build

### 3.1 Consultations
- [ ] "Consult" (stethoscope icon) starts that patient's consultation from every list.
- [ ] Consultations page: history by patient with count, search and "See all".
- [ ] Patient record, Consultations tab: every consultation, newest first; "View" opens the detail page.
- [ ] Detail page: reason, what the patient said, examination, diagnosis, vital signs, doctor's notes, decision, patient's state at the end, medicines, laboratory, imaging, plan, follow-up. Read only once signed.
- [ ] Who did each step, with date and time: vitals nurse, prescriber, dispenser and recipient, requester, sampler, performer, verifier, signer, registration number. Taken from records, never typed.
- [ ] Preview and print: letterhead, seal, reference, signature, QR code. The QR must hold a real verification link.
- [ ] Extra screens sit in one closed "More screens" list (notes and visits; specialty care; diagnoses, vitals and allergies). Inside a screen, one dropdown and "Back to consultations".

### 3.2 Patient record
- [ ] One record per patient. The old "Health record" page is inside Problems & allergies.
- [ ] Print summary: the complete record (allergies, diagnoses, vitals history, admission, every consultation, referrals, documents, bills, check code); tables stack on phones.
- [ ] Admission tab: "Ward round" opens Inpatients, "Transfer" opens Admit & transfer, carrying the patient over.

### 3.3 Reports
- [ ] One bar on top: Today, This week, This month, date, report type; views Report, Figures, Documents.
- [ ] Report types: consolidated, general, consultations, prescriptions, laboratory, imaging, blood, inpatients, referrals and follow-ups, safety, documents.
- [ ] Written for the Medical Director and inspectors: summary in sentences, matters needing action with owner and time, figures with how each is counted, cases, limits, two signatures.
- [ ] Patients by record number, sex and age only.
- [ ] Every figure and list comes from the same records, for the chosen period. **In the drawing, week and month totals are separate samples and do not match their lists.**
- [ ] Deadlines such as "At once" and "Before end of shift" are suggestions: make them hospital settings.

### 3.4 Buttons, tabs, cards
- [ ] Page actions and screen tabs 44px; row buttons and filter chips 32px; phone 48px.
- [ ] Screens are underlined tabs; filters are chips with counts.
- [ ] Unselected: white, dark text, icon in the sidebar navy. Selected: solid navy. No tinted fills.
- [ ] One filled button per list (first row). Row menu says "More". Every button has an icon.
- [ ] Critical and urgent are red (rows, tabs, the patient's Results tab, report lines), always with the word. Missed and overdue are amber. See COLOURS.md.
- [ ] One card corner and inner spacing. No pie or ring charts: short tables with totals. No charts by sex.
- [ ] Task count cards filter the task list.
- [ ] Every patient row and patient card has a 1.5px edge in the sidebar navy (red on a critical row).
- [ ] List column headings (Patient, MRN, Reason for visit, Waiting, Acuity, Action) are bold in the sidebar navy, on every list.

## 4. Acceptance (per AGENTS.md)
Signed-in browser with real API and database; save and reload; a retry makes no duplicate; wrong role or facility refused; queues update; English and French; desktop and phone; screenshots and accessibility evidence.

## 5. Open decisions for the owner
- Move patient-specific screens out of "More screens" into the patient record (recommended, not done).
- Confirm the report deadlines and who countersigns.

- [ ] Every Consult button, on every row and screen, is solid sidebar navy with white text (an exception to one filled button per list).
