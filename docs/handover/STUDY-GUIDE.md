# Study guide: get to know what has been built

For the owner. Ten sittings of about 30 minutes. You need no knowledge of programming.

This guide was written on 23 December 2026 by reading the code. **Nobody has walked these steps on a screen for this guide.** If a page differs from what is written here, note it on a [bug sheet](BUG-SHEET.md). That is a useful result, not your mistake.

## What we have built

Medicuria runs a whole hospital, from the front desk to the mortuary, in English and French. Each member of staff signs in and sees the pages of their own job.

| What | Number | How it was counted |
|---|---|---|
| Jobs a person can be given | 37 | Lines in the job list, `deploy/synthetic/init/job-accounts.catalog` |
| Menu lines over all job menus | 505 | Lines in the drawn menus, `role-nav.json`. The same page in two menus counts twice |
| Drawn workspaces (the approved dashboards) | 22 | Drawings numbered 1 to 22 in `docs/drawings` |
| Web page files | 286, of which 261 for staff | Files named `page.tsx` in `apps/web/app`. One file can show several pages |
| Services (programs behind the screens) | 20, plus 2 helper programs | Folders in `services` built on Spring Boot. The helpers are `audit-relay` and `analytics-feed`. The plan is to join them into 6 larger programs; that is not done |
| Settings a hospital can choose | 673 | Entries in the built settings list. 30 of them have no form on a screen yet |
| Hospital workflows written down | 24 | Pages in [docs/workflows](../workflows/README.md) |
| Phone apps | 2, plus 1 older small one | Folders in `apps` ending in `-mobile`: staff, patients, and the older staff app |
| Tests of the services | 2,470 test cases, plus 226 test programs of an older style | `@Test` marks, and test files that run by themselves, in the Java test folders |
| Tests of the screens and tools | 706 files | Files ending in `.test` or `.spec` |
| Tests of the installation and checking tools | 190 files | Python files named `test_...` |
| Automatic checks on GitHub | 170 | Files in `.github/workflows` |

The work was still going on when these were counted, so a number may have moved a little.

**What these numbers do not say.** They show size, not quality. The tests were counted for this guide, not run. A page that exists is not a page proven in a hospital. No number here is a clinical, legal or production approval.

## Before you start

- Use the **demo** only. Never practise with a real patient.
- Invent one patient, for example family name `TEST`, given name `Amina`. Leave the telephone empty. Use the same patient in sittings 1 to 7.
- Ask the person in charge of the demo to let you sign in with each job.
- The menu is on the left. Your own name, top right, holds **My profile**, **Print lists**, **Preferences**, **Help** and **Lock screen**. **Activity log** is there only for jobs that may read it.
- A missing menu line may be a right, a setting or a fault. Write it down and go on.
- A refusal is often the system doing its work. Read the sentence before you call it a fault.
- For each sitting write three lines: what worked, what surprised you, what to ask.

| Sitting | Part | Sign in as |
|---|---|---|
| 1 | The front desk | Receptionist |
| 2 | Money | Cashier, Billing officer, Finance manager, Insurance officer |
| 3 | Triage and emergency | Nurse, Triage nurse |
| 4 | The doctor | Doctor |
| 5 | Laboratory and imaging | Laboratory scientist, Radiographer, Radiologist |
| 6 | Pharmacy and stock | Pharmacist, Storekeeper, Procurement officer |
| 7 | The wards | Doctor, Ward manager, Nurse |
| 8 | Birth, theatre, blood, death | Nurse, Surgeon, Theatre nurse, Blood bank scientist, Mortuary attendant |
| 9 | The staff | IT administrator, HR officer, Payroll officer |
| 10 | Who decides and who watches | Hospital director, IT administrator, Privacy and audit officer |

If time runs out, stop and continue next time. Sittings 7 and 8 are the fullest.

---

## Sitting 1. The front desk

**What it does.** Finds or registers the patient, records why they came and how they pay, and gives a queue ticket.

**Sign in as** Receptionist.

**Open in this order:** Arrivals → Register patient → Patients → Appointments → Today's queue → Waiting room screen.

**Try**
1. In **Register patient**, search for your invented patient. Nobody is found, so fill in the form and press **Save patient**.
2. Register the same person again with the same name.
3. In **Arrivals**, press **Add walk-in**. Choose **New problem** and **Send to cashier**.

**What should happen.** The patient gets a number. The second time, the system shows the similar record and offers **Use this record**. The arrival says it is waiting for the cashier.

**What it refuses, and why**
- A normal registration without male or female. Only an emergency may leave it empty.
- A second record for a similar person, until you say it is a different person. Two records split one history.
- **Pay later** without an emergency visit and a reason.

**Ask the staff**
- How long does one registration take? Which field do you never know?
- What do you do now when a patient has no paper?

**Not built or not proven**
- The national Health ID comes from OHN. Medicuria never invents one.
- The web pages do not save when the network is down. There are paper sheets for that (sitting 10).

**Read more:** [Registration](../workflows/01-registration-and-consent.md), [Queue](../workflows/02-queue-and-triage.md), [Appointments](../workflows/19-appointments-and-follow-ups.md).

---

## Sitting 2. Money

**What it does.** Takes payments, prints receipts, follows bills, and prepares insurance claims.

**Sign in as** Cashier first. Then look at Billing officer, Finance manager and Insurance officer.

**Open in this order**
- Cashier: My shift → Cashier desk → Receipts & refunds → Check a document → Price list.
- Billing officer: Patient accounts → Charges → Invoices.
- Finance manager: Approvals → Expenses → Bank reconciliation → Ledger.
- Insurance officer: Eligibility → Claim preparation → Submission and answers.

**Try**
1. In **Cashier desk**, try to take cash before opening a shift.
2. In **My shift**, open the shift with an invented starting amount.
3. Find your patient, take the consultation fee and print the receipt.
4. Ask for a discount. Then look for it as Finance manager.
5. Close the shift with a wrong count.

**What should happen.** The receipt has a number. Reception and the nurse see that the patient has paid. The count difference is written down, not hidden.

**What it refuses, and why**
- Cash without an open shift. Otherwise nobody can say whose money it is.
- A discount decided by the person who asked for it.
- Changing a payment already taken. A mistake is corrected with a new line.

**Ask the staff**
- Are the prices the real ones? Who may change them?
- What do you do when a patient can pay only half?

**Not built or not proven**
- No link to mobile money, banks or insurers. Staff check and send by hand.
- No instalment plan with dates.
- The hospital must enter and approve its own prices.

**Read more:** [Paying before service](../workflows/08-paying-before-service.md), [Cashier, billing and insurance](../workflows/14-cashier-billing-and-insurance.md).

---

## Sitting 3. Triage and emergency

**What it does.** The nurse decides who is seen first. In an emergency, care starts before the name and before the money.

**Sign in as** Nurse for ordinary triage, then Triage nurse for emergencies. They have different menus.

**Open in this order**
- Nurse: Triage queue → Vital signs.
- Triage nurse: New arrival → Emergency patients → Shift handover → Mass casualty (look only).

**Try**
1. As Nurse, open **Triage queue** and press **Triage** for your patient.
2. Type an impossible temperature. Then correct it.
3. Finish and press **Sign triage**.
4. As Triage nurse, open **New arrival** and register a person without a name, with an estimated age.

**What should happen.** The signed patient moves to the doctor's queue. The unnamed person appears in **Emergency patients** at once.

**What it refuses, and why**
- A value that cannot be right: it asks you to check and type again.
- A low priority when a danger sign is ticked. A danger sign means emergency.
- Going on with an ordinary patient who has not paid. An emergency is never held for payment.

**Ask the staff**
- Which priority list do you use today, and who approved it?
- In a real rush, which boxes would you skip?

**Not built or not proven**
- The hospital must approve its own priority list and enter its own critical limits. None are supplied.
- A mass casualty has not been practised with staff. Do not declare one on the demo without warning the others who use it.

**Read more:** [Queue and triage](../workflows/02-queue-and-triage.md), [Emergency and mass casualty](../workflows/03-emergency-and-mass-casualty.md).

---

## Sitting 4. The doctor

**What it does.** One page for the visit: history, tests, diagnosis, prescription, signature.

**Sign in as** Doctor.

**Open in this order:** Patient queue → the patient → Consultations → Results inbox → Follow-ups → Referrals.

**Try**
1. Call your patient from **Patient queue**.
2. Follow the five steps: history and examination, tests, diagnosis and plan, prescription, **Sign and finish**.
3. Record an allergy to a medicine, then prescribe that medicine.
4. Order one laboratory test and one image. Prescribe one other medicine.
5. Leave the visit open. You need it in sitting 5.

**What should happen.** The note saves while you type. The orders reach the laboratory, imaging and the pharmacy without another approval. The allergy gives a warning.

**What it refuses, and why**
- Prescribing before the allergies have been read.
- Prescribing against a known allergy without a written reason. The doctor has the final say, but the reason stays on file.
- Changing a signed note. A correction is added beside it.

**Ask the staff**
- Does the page follow the order in which you really work?
- Which warning would you stop reading after a week?

**Not built or not proven**
- No video consultation. No growth curves for children.
- The medicine warnings are only as good as the medicine list and rules the hospital has approved.

**Read more:** [Consultation](../workflows/04-consultation.md).

---

## Sitting 5. Laboratory and imaging

**What it does.** Takes the sample or the image, records the result, has it checked, and sends it back to the doctor.

**Sign in as** Laboratory scientist, then Radiographer, then Radiologist.

**Open in this order**
- Laboratory scientist: Samples → Worklist → Results → Quality Control.
- Radiographer: Arrival queue → Scanning queue → Radiation dose log.
- Radiologist: Request queue → Reporting queue → Verification queue → Critical findings.

**Try**
1. In **Samples**, open your patient's test before it is paid. Pay it as Cashier and look again.
2. Collect and receive the sample. Reject one sample with a reason.
3. In **Worklist**, enter a result and submit it for verification. Try to validate your own result.
4. Take the image order through arrival, scan and report.
5. As Doctor, open **Results inbox**.

**What should happen.** The screen says when payment is missing. Another qualified person validates the laboratory result. The doctor then finds it in **Results inbox**.

**What it refuses, and why**
- Taking an unpaid sample, unless the case is exempt or somebody writes a reason.
- Validating your own laboratory result, at the starting setting. Two pairs of eyes find more mistakes. For imaging, the starting setting allows a radiologist to verify their own report.
- Using a test whose quality control failed.

**Ask the staff**
- At night there is often one person in the laboratory. Should one person be allowed to validate?
- Are your tests, units and normal values in the list?

**Not built or not proven**
- No laboratory machine and no scanner is connected. Results are typed.
- There is no connection to an image archive.
- The last automatic test of a whole visit passed 29 of 32 steps on 22 December. It stopped at receiving the laboratory sample. A repair followed; its result was not known when this was written. **Watch this step closely.**

**Read more:** [Laboratory](../workflows/05-laboratory.md), [Imaging](../workflows/06-imaging.md).

---

## Sitting 6. Pharmacy and stock

**What it does.** The pharmacy gives out medicines and keeps its own stock. The stock office keeps other goods. Purchasing buys.

**Sign in as** Pharmacist, then Storekeeper, then Procurement officer.

**Open in this order**
- Pharmacist: Prescription Queue → Dispensing → Counselling → Stock & Expiry → Returns & Waste.
- Storekeeper: Items → Request queue → Picking queue → Receiving queue → Stock counts.
- Procurement officer: Reorder → Purchase requisitions → Quotations → Purchase orders → Three-way match.

**Try**
1. Open your patient's prescription. Press **Reserve stock and mark ready**.
2. Try to hand it over unpaid. Pay as Cashier, then press **Hand over and print label**.
3. Use **Ask the doctor** on another prescription.
4. As Pharmacist, open **Stock requests** and ask the stock office for gloves. Follow the request as Storekeeper.

**What should happen.** Stock goes down when the medicine is handed over. The request moves from the department to the stock office and back.

**What it refuses, and why**
- Expired or recalled stock.
- A controlled medicine without a second person as witness. This is never a setting.
- An unpaid medicine, unless the patient is admitted, an emergency, or a reason is written.
- Medicines in the stock office. They belong to the pharmacy.

**Ask the staff**
- Does the stock on the screen match the shelf? When was the last count?
- What do you do when only half the medicine is in stock?

**Not built or not proven**
- No link to outside pharmacies or to suppliers.
- Real stock, lots and expiry dates must be entered before the numbers mean anything.

**Read more:** [Prescription and pharmacy](../workflows/07-prescription-payment-and-pharmacy.md), [Stock and purchasing](../workflows/15-stock-and-purchasing.md).

---

## Sitting 7. The wards

**What it does.** Follows an admitted patient from the bed to the way home.

**Sign in as** Doctor, then Ward manager, then Nurse.

**Open in this order**
- Doctor: Inpatients → Ward & beds.
- Ward manager: Admissions → Bed board → Nurse assignments → Discharges.
- Nurse: Inpatients → Doctor's orders → Vital signs → Medication round → Handover.

**Try**
1. As Doctor, open **Inpatients**, press **Admit a patient** and request the admission.
2. As Ward manager, find the patient in **Admissions**. Give a bed from **Bed board**.
3. As Doctor, prescribe a medicine for the stay. The pharmacy must dispense it before the nurse can give it.
4. As Nurse, open **Medication round** and record the dose as given. Record another as **Not given**, with a reason.
5. Write a **Handover** to a named colleague.
6. As Doctor, sign the discharge. Then look at **Discharges** as Ward manager.

**What should happen.** The bed board changes at once. Each dose shows its time and who gave it. The discharge waits for the cashier, then the bed must be cleaned before the next patient.

**What it refuses, and why**
- A dose too early, or for a patient whose identity was not checked.
- Changing a recorded dose. A correction is added beside it.
- Freeing the bed before the bill is settled. The hospital director or the finance manager can let a patient leave who cannot pay.

**Ask the staff**
- Are the wards and beds on the board the real ones?
- How do two teams hand over today, and what gets lost?

**Not built or not proven**
- No bedside monitor is connected. Vital signs are typed.
- Admission, ward doses and discharge are not covered by the automatic test of a whole visit.
- A night shift and a power cut have not been tried with staff.

**Read more:** [Inpatient stay](../workflows/09-inpatient-stay.md).

---

## Sitting 8. Birth, theatre, blood, death

**What it does.** Four departments where a mistake costs most. Walk slowly and read more than you type.

**Sign in as** Nurse, Surgeon, Theatre nurse, Blood bank scientist, then Mortuary attendant.

**Open in this order**
- Nurse, for maternity. There is no menu line for these pages. Type the end of the address yourself: `/workforce/wards/maternity?view=anc`, then the same with `labour`, `births` and `newborn` in place of `anc`.
- Surgeon: Book a procedure → Theatre schedule → Readiness.
- Theatre nurse: Recovery → Instrument sets → Steriliser cycles.
- Blood bank scientist: Donors and collection → Unit intake and screening → Blood unit inventory → Compatibility and reservation → Issue and return.
- Mortuary attendant: Mortuary intake → Storage and custody transfer → Release review → Handover record.

**Try**
1. Register a pregnancy for a new invented woman and add one visit.
2. As Surgeon, book two procedures in the same room at the same time.
3. In **Readiness**, see what is still missing for the first one.
4. As Blood bank scientist, record an invented donor and bag. Try to use the bag before its tests are done.
5. Read the mortuary pages. Do not invent a death on the demo unless the others who use it know.

**What should happen.** The pregnancy appears in the list with its due date. The second booking is refused. The bag stays out of use until its tests are recorded and it is released.

**What it refuses, and why**
- Two cases in one room at the same time. An emergency may take the room with a reason.
- Blood that has not passed its tests or its match.
- Recording a death by anyone but a doctor.
- Giving a body to a person without the documents.

**Ask the staff**
- Midwives: is the labour chart the one you were trained on?
- Theatre: who says "stop" when something is missing?
- Mortuary: which papers do families really bring?

**Not built or not proven**
- No monitor for the baby's heart or for anaesthesia is connected.
- No link to the civil registry.
- Birth and theatre are not covered by the automatic test of a whole visit.
- The starting limits for maternity need confirmation by the hospital's own clinicians.

**Read more:** [Maternity](../workflows/10-maternity-and-newborn.md), [Theatre](../workflows/11-theatre.md), [Blood bank](../workflows/12-blood-bank.md), [Death and mortuary](../workflows/13-death-and-mortuary.md).

---

## Sitting 9. The staff

**What it does.** Keeps the staff files, gives access, plans leave and prepares the pay.

**Sign in as** IT administrator, then HR officer, then Payroll officer.

**Open in this order**
- HR officer: Staff → Time and rosters → Leave → Waiting for me.
- IT administrator: Onboarding and verification → Staff accounts → Roles and permissions.
- Payroll officer: Staff pay files → Monthly payroll → Approvals → Payslips.

**Try**
1. As HR officer, create a file for an invented colleague.
2. As IT administrator, prepare an account with one job and send it for approval.
3. As HR officer, open **Waiting for me** and refuse it with a reason. Send it again and approve.
4. As IT administrator, give the one-time password.
5. As Payroll officer, read one month. **Do not approve anything.**

**What should happen.** The new person cannot sign in before HR approves. The one-time password is shown once only. The person then chooses their own password and PIN.

**What it refuses, and why**
- Approving your own access, pay or leave. This is never a setting.
- Showing the one-time password again. A new one must be made.
- Sign-in after several wrong PINs, until the account is unlocked.

**Ask the staff**
- HR: who approves when you are away?
- Payroll: are the tax and social rates right for this year? Who confirmed them?

**Not built or not proven**
- No link to the bank. The payment file is made here and sent by hand.
- Tax and social rates are starting values. An accountant must confirm them.
- Professional licences are checked by hand.

**Read more:** [Staff accounts and leaving](../workflows/16-staff-accounts-and-leaving.md), [Payroll](../workflows/17-payroll.md).

---

## Sitting 10. Who decides and who watches

**What it does.** Lets the director decide, the administrator set up the hospital, and the auditor see who did what.

**Sign in as** Hospital director, then IT administrator, then Privacy and audit officer.

**Open in this order**
- Hospital director: Approvals → Money → Departments → Quality and safety → Delegation → Hospital settings.
- IT administrator: Settings → Service health → Backups → Offline and pending changes.
- Privacy and audit officer: Audit search → Clinical record history → Emergency access review.
- Any job: your name → **Print lists**.

**Try**
1. As director, read **Approvals**. Open one line and see who asked and why.
2. As IT administrator, open **Settings** and use **Find a setting**. Search for "Emergency mark". Change it, give the reason "practice", save, then put it back.
3. Open **Change history** and find both changes.
4. As IT administrator, open your name → **Activity log**. Find what you did in sitting 1.
5. In **Print lists**, look at the paper sheets for a computer failure.

**What should happen.** Every change shows who, when and why. The printed list carries the hospital's letterhead.

**What it refuses, and why**
- Approving your own request, even as director.
- Changing or deleting a line in the log.
- A setting without a reason. Some settings also wait for a second person.
- Showing a head of department the log of another department.

**Ask the staff**
- Director: which five numbers do you want to see each morning?
- IT: when was a backup last restored as a test, and by whom?

**Not built or not proven**
- The phone app does not ring when it is closed. For something urgent, telephone.
- Text messages and calls are not sent.
- Not every web page is in the phone apps. Nobody has recorded a proof of the patient app on a real phone.
- An approved request to erase data does not erase it by itself.
- Failure of power or network needs a drill with staff and paper.

**Read more:** [Alerts](../workflows/18-alerts.md), [Printing](../workflows/20-printing.md), [Privacy and activity log](../workflows/21-privacy-and-activity-log.md), [Offline and phones](../workflows/22-offline-and-phones.md), [Settings](../workflows/23-administrator-settings.md), [Backup and release](../workflows/24-backup-release-and-going-back.md).

---

## After the ten sittings

**Not visited on this tour:** the eight specialties, dietitian and kitchen, transport and ambulance, equipment repair, the gate, statistics, the health programmes (malaria, surveillance and others) and the patient portal. Most have their own job, so sign in as that job and read its menu from top to bottom. The health programme pages are in no job's menu that we found; their address ends in `/workforce/programmes`.

**Your decisions, in this order**
1. Which three things from your notes would stop a department from working?
2. Which hospital values are still missing: prices, priority list, critical limits, tax rates, real stock?
3. Which clinician checks each clinical part and signs for it?
4. Which settings should be stricter or easier than they are now?

**Next**
- To test with staff: [HUMAN-TEST-SHEETS.md](HUMAN-TEST-SHEETS.md) and [TESTING-GUIDE-2026-12-26.md](TESTING-GUIDE-2026-12-26.md).
- To report a fault: [BUG-SHEET.md](BUG-SHEET.md).
- To see how it is made: [LEARN-THE-CODE.md](LEARN-THE-CODE.md).
- To read what each part should do: [the specification](../spec/README.md).
