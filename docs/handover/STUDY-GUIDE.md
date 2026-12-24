# Study guide for hospital staff

What each department does in Medicuria, in the order of a patient's visit. Page names and addresses were checked in the program on 24 December 2026.
Nobody has walked through this guide on the screens yet: if a name is different, report it on the [bug sheet](BUG-SHEET.md).

This guide teaches the pages. It does not teach medicine, and it is not a clinical, legal or production approval. The hospital's own procedures come first.

- One kind of work, step by step: [workflows](../workflows/README.md).
- Testing with boxes to tick: [testing guide](TESTING-GUIDE-2026-12-26.md).
- How the program is built: [learn the code](LEARN-THE-CODE.md).

## 1. Before you start

1. Ask the person in charge **which system to practise on** and how to sign in. Never practise with a real patient.
2. Invented patients have the family name **TEST** and **no telephone number**.
3. Use your own staff ID. Never share a password or a PIN.
4. If a real patient needs you, stop practising.

| Invented patient | Story |
|---|---|
| TEST Amina | Outpatient. Pays, is seen, has a blood test and an X-ray, goes home with a medicine |
| TEST Paul | Emergency. Arrives without a name |
| TEST Joseph | Admitted. Has an operation and goes home |
| TEST Marie | Pregnant. Gives birth |

**Bold** words are names on the screen. An address such as `/workforce/print-lists` comes after the hospital's own web address. Your menu shows only what your job
may do, so you will not see every page here. Read parts 1 and 2, then your own department, then the one before and the one after you.

### On every page

- Your name at the top opens **My profile**, **Print lists**, **Preferences**, **Help**, **Lock screen** and **All my pages**.
- Every page is in English and French.
- **Print lists** (`/workforce/print-lists`) prints a day's list, and empty sheets for when the network is down.
- Any department asks the store for supplies at `/workforce/stock-requests`.
- Wait until the page says your work is saved. If it says it could not save, it is **not** saved.

**Exercise 1.** Sign in. Change the language and change it back. Lock the screen and open it again. Print one empty sheet and find out where your department keeps them.

## 2. Five rules for everyone

1. **Who pays first.** An outpatient pays before triage or consultation, a sample, a scan, medicines, a planned operation or a planned trip. An admitted patient, an
   emergency and an urgent request do not wait. Sometimes a person with the right may go on without payment by writing a reason.
2. **Check the patient.** Name and patient number, before every action.
3. **A second person** is needed for some steps, for example a controlled medicine. The hospital can change some of these rules; others never change.
4. **Nothing important is erased.** A mistake is corrected with a new entry. The first one stays in the history.
5. **For anything urgent, telephone too.** A phone with the staff app closed does not ring. Alerts for vital signs and laboratory values need limits that the hospital has entered.

Read: [paying before service](../workflows/08-paying-before-service.md), [alerts](../workflows/18-alerts.md).

## 3. Reception and appointments

| Page | What it does | Address |
|---|---|---|
| **Arrivals** | Who has come today; add a person without an appointment; send to the cashier | `/workforce?desk=arrivals` |
| **Register patient** | A new patient file, with a search for the same person first | `/workforce?desk=register` |
| **Appointments** | Book and change visits | `/workforce?desk=appointments` |
| **Today's queue** | Who waits, and where | `/workforce?desk=queue` |
| **Waiting room screen** | The screen that patients look at | `/workforce?desk=screen` |
| **Patients**, **Patient documents** | Find a file; its papers | `/workforce?desk=patients`, `/workforce?desk=documents` |

**Exercise 2.** Register TEST Amina, without a telephone number. In **Arrivals**, press **Add walk-in**, choose her and send her to the cashier. Find her in **Today's queue**.
Then start to register her a second time. *You should see* her first file offered. Use that one; never make two files.

Read: [registration](../workflows/01-registration-and-consent.md), [appointments](../workflows/19-appointments-and-follow-ups.md).

## 4. Cashier, billing and insurance

| Page | Who | What it does | Address |
|---|---|---|---|
| **Cashier desk** | Cashier | Take a payment and print the receipt | `/workforce/billing/cashier-payment` |
| **Receipts & refunds** | Cashier | Find a receipt, ask for a refund | `/workforce/billing/payment-receipt` |
| **My shift** | Cashier | Open the shift; count the money and close it | `/workforce/billing/cashier-shift-reconciliation` |
| **Patient accounts** | Billing officer | Everything one patient owes and has paid | `/workforce/billing/billing-account` |
| **Charges**, **Invoices** | Billing officer | Check what is charged, make the invoice | `/workforce/billing/charge-capture`, `/workforce/billing/invoice-review-and-issue` |
| **Approvals** | Finance manager | Requests about money that wait for a decision | `/workforce/billing/billing-account?tab=approvals` |
| **Eligibility** | Insurance officer | Is this patient covered? | `/workforce/insurance/desk/eligibility` |
| **Authorisation requests** | Insurance officer | Ask the insurer for permission | `/workforce/insurance/desk/authorisation-requests` |
| **Claim preparation** | Insurance officer | Put the claim together | `/workforce/insurance/desk/claim-preparation` |

The hospital director decides on refunds, discounts, credit and exemptions, unless the hospital has changed this. Nobody decides on their own request. Prices are entered by
the hospital. No insurer is connected by computer: send claims and record answers by hand.

**Exercise 3.** Open a shift with **Open shift**. Take TEST Amina's consultation fee and print the receipt. Open **Patient accounts** with a billing officer. *You should see* the
payment once. At the end, count the money and press **Close shift**. If the count differs, write why.

Read: [cashier, billing and insurance](../workflows/14-cashier-billing-and-insurance.md).

## 5. Triage and emergency

| Page | What it does | Address |
|---|---|---|
| **Triage queue** | Patients to assess; vital signs, allergies, priority | `/workforce/triage/triage-queue` |
| **New arrival** | An emergency, with or without a name | `/workforce/emergency?view=arrival` |
| **Emergency patients** | Everyone in the department | `/workforce/emergency?view=patients` |
| **Resuscitation**, **Observation beds**, **Leaving the department** | For the emergency team | `/workforce/emergency?view=resus`, `?view=obs`, `?view=leaving` |
| **Mass casualty** | Many injured people at once | `/workforce/emergency?view=mass` |

**Exercise 4.** Take TEST Amina from the triage queue, record readings, an allergy and a priority, and press **Sign triage**. *You should see* her in the doctor's **Patient queue**.

**Exercise 5.** Register an emergency without a name in **New arrival**. *You should see* that nobody asks for money. Record a dangerous reading, press **Escalate now**, and telephone
the doctor. Later, reception adds the name TEST Paul. *You should see* the same file, with everything done before.

Read: [queue and triage](../workflows/02-queue-and-triage.md), [emergency](../workflows/03-emergency-and-mass-casualty.md).

## 6. The doctor

| Page | What it does | Address |
|---|---|---|
| **Patient queue** | Patients ready for you | `/workforce/triage/triage-queue` |
| **Consultations** | Notes, problems, requests, prescriptions, admission | `/workforce/clinical-notes/clinical-workspace` |
| **Results inbox** | New and critical results to read | `/workforce/laboratory/critical-result-acknowledgement` |
| **Follow-ups** | Who must come back | `/workforce/appointments/waitlist-and-rescheduling` |
| **Ward & beds** | Beds and admitted patients | `/workforce/admissions/bed-board` |
| **Referrals** | Send a patient to another service or hospital | `/workforce/referrals/referral-worklist` |

A specialist doctor also has pages for eight specialties, for example `/workforce/specialties/cardiology`.

**Exercise 6.** Open TEST Amina. Read the triage first. Write a note, add a problem, ask for one blood test and one X-ray, and prescribe a medicine to take home. Press **Sign and
finish**. *You should see* the requests at the laboratory, imaging, the pharmacy and the cashier.

**Exercise 7.** When the result is back, open **Results inbox**, read it and press **Mark reviewed, then next**.

Read: [consultation](../workflows/04-consultation.md).

## 7. Laboratory

| Page | What it does | Address |
|---|---|---|
| **Samples** | Requests; take, label, receive or reject a sample | `/workforce/laboratory/laboratory-orders` |
| **Worklist** | Enter results | `/workforce/laboratory/laboratory-bench-worklist` |
| **Results** | Validate, release, call critical values, correct a report | `/workforce/laboratory/results` |
| **Sent out tests** | Tests done by another laboratory | `/workforce/laboratory/sent-out-tests` |
| **Test Catalog** | Tests, normal ranges and critical limits | `/workforce/laboratory/test-catalog` |
| **Quality Control**, **Equipment**, **Reagents & Inventory** | Daily controls, machines, supplies | `/workforce/laboratory/quality-control`, `/workforce/laboratory/equipment`, `/workforce/laboratory/reagents-and-inventory` |

By default another person validates a result. The hospital can change this. Analysers are not connected: type the results and check them.

**Exercise 8.** Before TEST Amina pays, try to take her sample. *You should see* that she must pay first. After payment, take and receive it, enter a result and send it for validation.
A second person validates it. *You should see* it in the doctor's **Results inbox**.

Read: [laboratory](../workflows/05-laboratory.md).

## 8. Imaging

| Page | Who | What it does | Address |
|---|---|---|---|
| **Request queue** | Radiologist | Check new requests | `/workforce/radiology/request-queue` |
| **Arrival queue** | Radiographer | Check the patient in | `/workforce/radiology/arrival-queue` |
| **Scanning queue** | Radiographer | Do the examination and record the dose | `/workforce/radiology/scanning-queue` |
| **Reporting queue** | Radiologist | Write the report | `/workforce/radiology/reporting-queue` |
| **Verification queue** | Radiologist | Verify and release it | `/workforce/radiology/verification-queue` |
| **Critical findings** | Radiologist | Findings that a doctor must know now | `/workforce/radiology/critical-findings` |

The X-ray machines and the picture archive are not connected. Follow the hospital's way of keeping the pictures.

**Exercise 9.** Check TEST Amina in, before and after payment. Do the safety questions, record the examination and write a report. *You should see* the report reach the doctor only
after it is verified.

Read: [imaging](../workflows/06-imaging.md).

## 9. Pharmacy

| Page | What it does | Address |
|---|---|---|
| **Prescription Queue** | Prescriptions that wait | `/workforce/pharmacy/dispensing-queue` |
| **Dispensing** | Check, prepare, choose the batch | `/workforce/pharmacy/dispensing-workbench` |
| **Counselling** | Explain the medicine and hand it over | `/workforce/pharmacy/dispensing-handover` |
| **Stock & Expiry** | What is left, and until when | `/workforce/pharmacy/medication-stock-and-expiry` |
| **Returns & Waste** | Medicine that came back or was destroyed | `/workforce/pharmacy/medication-receipt-return-and-adjustment` |

Warnings about allergy, interaction and dose support you. They do not replace your own check.

**Exercise 10.** Open TEST Amina's prescription. Practise **Ask the doctor** with a question. Then press **Reserve stock and mark ready**, and after payment **Hand over and print
label**. Look at **Stock & Expiry** before and after. *You should see* the stock go down once.

Read: [prescription, payment and pharmacy](../workflows/07-prescription-payment-and-pharmacy.md).

## 10. Wards and nursing

| Page | Who | What it does | Address |
|---|---|---|---|
| **Admissions** | Ward manager | Patients who need a bed | `/workforce/admissions/admission-assessment` |
| **Bed board** | Ward manager | Free, used and closed beds | `/workforce/admissions/bed-board` |
| **Nurse assignments** | Ward manager | Which nurse cares for whom | `/workforce/nursing/ward-nursing-worklist` |
| **Vital signs**, **Doctor's orders** | Nurse | Record readings; see what to do | `/workforce/nurse?view=vitals`, `/workforce/nurse?view=orders` |
| **Medication round** | Nurse | Give each dose and record it | `/workforce/medication-administration/medication-administration-record` |
| **Handover** | Nurse | Tell the next shift | `/workforce/nursing/shift-handover` |
| **Transfers**, **Discharges** | Ward manager | Move or send home | `/workforce/wards/views/transfers`, `/workforce/wards/views/discharges` |

If the medicine cannot be scanned, a second person confirms it. A controlled medicine always needs a witness. A dose that was recorded cannot be erased.

**Exercise 11.** The doctor presses **Request admission** for TEST Joseph. Place him in a bed, assign a nurse and record vital signs. Give one dose. Record another as **Not given**, with
the reason. *You should see* both on the chart. Hand him over to the next shift.

**Exercise 12.** Discharge him. *You should see* that the discharge waits for the cashier. The director or the finance manager can release it with a written reason.

Read: [inpatient stay](../workflows/09-inpatient-stay.md).

### Diets and kitchen

The dietitian uses **Patients and diets** (`/workforce/nutrition/patients-and-diets`) and **Diet orders** (`/workforce/nutrition/diet-orders`). The kitchen uses **Meal production**
(`/workforce/nutrition/meal-production`) and **Meal delivery** (`/workforce/nutrition/meal-delivery`). By default the person who writes a diet order may put it in force alone.

**Exercise 13.** Order a diet for TEST Joseph with one restriction. *You should see* the restriction in the kitchen. Record one meal as delivered.

## 11. Maternity and newborn

The usual nurse menu has no line for maternity. Open these pages by their address:

| Page | Address |
|---|---|
| Antenatal care | `/workforce/wards/maternity?view=anc` |
| Labour | `/workforce/wards/maternity?view=labour` |
| Births | `/workforce/wards/maternity?view=births` |
| **Newborn records** (in the ward manager's menu) | `/workforce/wards/views/newborn` |

**Exercise 14.** For TEST Marie, press **Register a pregnancy** and record one visit. Then record readings in labour and a birth. *You should see* that the baby has its own file, linked
to the mother.

Read: [maternity and newborn](../workflows/10-maternity-and-newborn.md).

## 12. Operating theatre

| Page | What it does | Address |
|---|---|---|
| **Theatre schedule** | Operations of the day, by room | `/workforce/surgery/theatre-schedule` |
| **Book a procedure** | Ask for a date, room and team | `/workforce/surgery/surgical-booking` |
| **Readiness** | Consent, tests and checks before the operation | `/workforce/surgery/preoperative-readiness` |
| **Anaesthesia chart** | The anaesthetic record | `/workforce/surgery/anesthesia-assessment-and-record` |
| **Recovery** | After the operation, and back to the ward | `/workforce/surgery/recovery-and-handover` |
| **Instrument sets**, **Steriliser cycles** | For the theatre nurse | `/workforce/surgery/instrument-sets`, `/workforce/surgery/steriliser-cycles` |

**Exercise 15.** The surgeon books an operation for TEST Joseph. The theatre nurse opens **Readiness** and says what is still missing. *You should see* the operation on the schedule.

Read: [theatre](../workflows/11-theatre.md).

## 13. Blood bank

| Page | What it does | Address |
|---|---|---|
| **Donors and collection** | Donors and donations | `/workforce/blood-bank/donors-and-collection` |
| **Unit intake and screening** | A new unit and its tests | `/workforce/blood-bank/blood-unit-intake-and-screening` |
| **Blood requests** | What doctors ask for | `/workforce/blood-bank/blood-requests` |
| **Compatibility and reservation** | Test and keep a unit for a patient | `/workforce/blood-bank/compatibility-and-reservation` |
| **Issue and return** | The unit leaves or comes back | `/workforce/blood-bank/blood-unit-issue-and-return` |
| **Transfusion reactions** | Report and follow a reaction | `/workforce/blood-bank/transfusion-reactions` |

**Exercise 16.** Follow one invented unit from intake to issue for TEST Joseph. Say aloud at each step what is checked. *You should see* that a new unit waits for its tests before it is released to stock.

Read: [blood bank](../workflows/12-blood-bank.md).

## 14. Referral, transport and death

| Page | What it does | Address |
|---|---|---|
| Referral list | Referrals sent and received | `/workforce/referrals/referral-worklist` |
| **Transport requests** | Who must go where | `/workforce/transport/transport-requests` |
| **Dispatch board** | Vehicles, crews and trips | `/workforce/transport/dispatch-board` |
| **Trips and handover** | The trip, and who received the patient | `/workforce/transport/trips-and-handover` |
| **Mortuary intake** | A deceased person arrives | `/workforce/mortuary/mortuary-intake` |
| **Release review**, **Handover record** | Check the papers; give the body to the family | `/workforce/mortuary/decedent-release-review`, `/workforce/mortuary/decedent-handover-record` |

**Exercise 17.** Refer an invented patient to another hospital, ask for an ambulance, and record who received the patient.

**Exercise 18.** Only with your department head, and only on a system for practice: read the mortuary pages in order, and say which papers are needed before a release.

Read: [death and mortuary](../workflows/13-death-and-mortuary.md).

## 15. Stores, purchasing and equipment

| Page | Who | What it does | Address |
|---|---|---|---|
| **Request queue** | Storekeeper | What departments ask for | `/workforce/stores/request-queue` |
| **Picking queue**, **Issue notes** | Storekeeper | Prepare and give out | `/workforce/stores/picking-queue`, `/workforce/stores/issue-notes` |
| **Receiving queue** | Storekeeper | Deliveries from suppliers | `/workforce/stores/receiving-queue` |
| **Batches and expiry**, **Stock counts** | Storekeeper | Dates; counting | `/workforce/stores/batches-and-expiry`, `/workforce/stores/stock-counts` |
| **Purchase requisitions**, **Purchase orders** | Purchasing | Ask to buy; order | `/workforce/procurement/purchase-requisitions`, `/workforce/procurement/purchase-orders` |
| **Three-way match** | Purchasing | Order, delivery and invoice must agree | `/workforce/procurement/three-way-match` |
| **Equipment register**, **Work orders** | Biomedical technician | Machines; repairs | `/workforce/maintenance/equipment-register`, `/workforce/maintenance/work-orders` |

**Exercise 19.** A ward asks for gloves. The storekeeper prepares and issues them. The ward confirms them. *You should see* the stock of the store go down once.

**Exercise 20.** Record a broken machine as a work order. Then find where its return to service is decided.

Read: [stock and purchasing](../workflows/15-stock-and-purchasing.md).

## 16. Staff office and pay

| Page | What it does | Address |
|---|---|---|
| **Waiting for me** | Requests to decide, new accounts too | `/workforce/hr/waiting` |
| **Staff** | Staff files | `/workforce/hr/area/people` |
| **Time and rosters**, **Leave** | Who works when; absences | `/workforce/hr/area/time`, `/workforce/hr/area/leave` |
| **Monthly payroll** | Prepare the month | `/workforce/hr/payroll/runs` |
| **Approvals** (pay) | A person other than the preparer decides | `/workforce/hr/payroll/approvals` |
| **Payslips** | The slips | `/workforce/hr/payroll/payslips` |

By default the administrator prepares a new account and the staff office approves it. The person then gets a one-time password and chooses their own.

**Exercise 21.** Ask for one day of leave as an invented member of staff. The staff office decides. Check that nobody can approve their own leave.

Read: [staff accounts](../workflows/16-staff-accounts-and-leaving.md), [payroll](../workflows/17-payroll.md).

## 17. Records, privacy and statistics

| Page | Who | What it does | Address |
|---|---|---|---|
| **Possible duplicate patients** | Records officer | Two files that may be one person | `/workforce/records/possible-duplicate-patients` |
| **Merge approval and history** | Records officer | Join them, and see earlier merges | `/workforce/records/merge-approval-and-history` |
| **Audit search** | Privacy officer | Who did what, and when | `/workforce/audit/audit-search` |
| **Emergency access review** | Privacy officer | Files opened in an emergency | `/workforce/access/emergency-access-review` |
| **Prepare and submit reports** | Statistician | The hospital's reports | `/workforce/support-clinics/prepare-and-submit-reports` |
| Activity log | Jobs that have the right | What happened in the hospital | `/workforce/activity-log` |

The health programme pages, for example malaria (`/workforce/programmes/malaria/dashboard`), are missing from some menus. Open them by their address. You still need the right.

**Exercise 22.** Find who opened TEST Amina's file today. Then say why opening a colleague's file out of curiosity is not allowed, and will be seen.

Read: [privacy and activity log](../workflows/21-privacy-and-activity-log.md).

## 18. Management and administration

| Page | Who | What it does | Address |
|---|---|---|---|
| **Approvals** | Director | Decisions that wait | `/workforce/analytics/director?view=approvals` |
| **Hospital activity**, **Money** | Director | The hospital's figures | `/workforce/analytics/director?view=activity`, `/workforce/analytics/director?view=money` |
| **Staff accounts** | Administrator | Prepare, block or close an account | `/workforce/access/workforce-accounts` |
| **Settings** | Administrator | The hospital's own choices | `/workforce/facility/facility-hierarchy?view=settings` |
| **Service health** | Administrator | Is each part running? | `/workforce/reliability/service-health-and-capacity` |
| **Backups** | Administrator | Backups, and whether they were checked | `/workforce/reliability/backup-catalogue-and-verification` |

**Exercise 23.** The director opens a request in **Approvals**, reads who asked and why, and decides. Then try with a request of your own. *You should see* that you cannot decide it.

**Exercise 24.** The administrator opens **Settings**, types "Emergency mark" in **Find a setting**, and reads its meaning and **Change history**. Do not change it on the working system.
A setting that protects patients is changed only after a decision of the hospital.

Read: [settings](../workflows/23-administrator-settings.md), [backup, release and going back](../workflows/24-backup-release-and-going-back.md).

## 19. When the network or the system stops

1. Use the empty sheets from **Print lists**. Web pages do not save while you are offline.
2. Write the time, the patient's name and number, and your name on every sheet.
3. Telephone urgent requests and results.
4. When the system is back, enter each sheet once, and mark it as entered.

**Exercise 25.** With your team, work for ten minutes on paper with an invented patient. Then enter it. Compare the paper and the page.

Read: [offline and phones](../workflows/22-offline-and-phones.md), [printing](../workflows/20-printing.md).

## 20. The whole visit, together

Do this last, with one person at each desk. Use the five journeys of the [testing guide](TESTING-GUIDE-2026-12-26.md): write down where a journey stops.

```text
Outpatient   Reception -> cashier -> triage -> doctor -> cashier -> laboratory and imaging -> doctor -> cashier -> pharmacy
Emergency    New arrival -> triage and doctor -> tests and medicines at once -> name -> cashier later
Admitted     Doctor -> bed -> ward care -> theatre if needed -> discharge -> cashier
```

You are ready when you can say, without looking:

- [ ] which page I open first, and which I look at before I go home
- [ ] who works before me and after me, and how they know that it is their turn
- [ ] who pays first and who does not
- [ ] what I do with a dangerous value
- [ ] what I do when a page says it could not save
- [ ] where our paper sheets are
- [ ] how I report a fault

---

*Medicuria is developed by Opes Health Systems. Lead developer: Jude Nshome, CEO. © 2026 Opes Health Systems.*
