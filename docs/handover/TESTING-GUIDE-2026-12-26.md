# Testing guide for hospital staff

For 24 and 25 December 2026, before the hospital starts on 26 December. It describes the second release of 24 December. First five journeys across departments, then one table for each job.

Longer sheets, one page for each job: [HUMAN-TEST-SHEETS.md](HUMAN-TEST-SHEETS.md). They were written before this release: steps marked "not live yet" there are now in the system. Report faults on the [bug sheet](BUG-SHEET.md).

## Before you start

1. **Use invented test patients agreed with the hospital. Never a real patient**, not even yourself or a colleague. The person in charge keeps the list.
2. Give every invented patient the family name **TEST**: TEST Amina, TEST Paul. Leave the telephone number empty, so that no message goes to a real person.
3. Ask the person in charge which system to use, and how to open it. Test on the hospital's real system only if the owner has agreed in writing.
4. Never write a password or a PIN on this paper or in a photo.
5. **When something fails, write down four things: the page, your job, the time, and what happened** (copy the message). Use a [bug sheet](BUG-SHEET.md). Try twice, then go on.
6. **If a real patient needs you, stop testing.** For anything urgent in real work, always telephone too.

In the last column, tick the first box if it worked and the second if it did not. Tick "worked" only if you saw it happen.

**Bold** words are names in the menu or on a button. The address after a name comes after the hospital's own web address. The names were read in the program; nobody has walked through this guide on the screen. A wrong name is worth reporting too. Your menu shows only the pages of your job.

Passing these tests is not a medical or legal approval.

### Ask first: is this entered?

Some steps fail only because the hospital's own information is missing. Ask the person in charge, and write "not entered yet" instead of "did not work".

- Prices of the consultation, tests, scans and medicines
- Critical limits for vital signs and laboratory values. Without them no alert comes by itself
- Doctors linked to a consultation point, and duty rosters
- The examinations offered, and the second person who may validate laboratory results
- Wards and beds, theatre rooms and operations, blood rules
- Which departments may ask the stores for supplies

# Five journeys across departments

Each person sits at their own screen. One person reads aloud and ticks. If a step fails, write down where the journey stopped. **These journeys matter most:** nobody has yet proved one patient's whole way on the screens of this version.

## Journey 1. An outpatient who has not paid

Patient: TEST Amina. An outpatient pays before a test, a scan or medicines.

| No. | Who | Do this | This should happen | Worked / did not work |
|---|---|---|---|---|
| 1 | Reception | **Register patient**, then **Arrivals**: choose **Send to cashier** | She has a patient number and waits for the cashier | ☐ / ☐ |
| 2 | Triage nurse | **Triage queue**: try to start before she pays | Not possible: waiting for payment | ☐ / ☐ |
| 3 | Cashier | **My shift**: open the shift. **Cashier desk**: take the consultation fee | A receipt; the nurse can go on | ☐ / ☐ |
| 4 | Triage nurse | Record readings, an allergy and the priority, then sign | She is in the doctor's **Patient queue** | ☐ / ☐ |
| 5 | Doctor | Ask for one blood test and one X-ray | The laboratory, imaging and the cashier have them | ☐ / ☐ |
| 6 | Laboratory | **Samples**: try to take the sample before payment | Refused: send her to the cashier | ☐ / ☐ |
| 7 | Imaging | **Arrival queue**: try to check her in before payment | Refused: send her to the cashier | ☐ / ☐ |
| 8 | Cashier | Take the payment for both | The laboratory and imaging show it as paid and can go on | ☐ / ☐ |
| 9 | Doctor | Prescribe a medicine to take home | It is in the pharmacy's **Prescription Queue** | ☐ / ☐ |
| 10 | Pharmacy | Try to hand over before payment, then again after it | First refused, then handed over; the stock goes down | ☐ / ☐ |
| 11 | Cashier | Look at her account | Each thing is there once, with its price | ☐ / ☐ |

## Journey 2. An emergency, treated first

Patient: an invented person without a name, later TEST Paul.

| No. | Who | Do this | This should happen | Worked / did not work |
|---|---|---|---|---|
| 1 | Triage nurse | **New arrival**: no name, only an estimated age. Mark the danger | Registered at once; nobody asks for money | ☐ / ☐ |
| 2 | Triage nurse | Record a dangerous reading and press **Escalate now**. Telephone too | The doctor has an alert | ☐ / ☐ |
| 3 | Doctor | Open the patient, ask for an urgent test, prescribe | Nothing waits for payment | ☐ / ☐ |
| 4 | Laboratory | Take the sample at once | Not stopped | ☐ / ☐ |
| 5 | Imaging | If a scan was asked, do it at once | Not stopped | ☐ / ☐ |
| 6 | Pharmacy | Give the medicine at once | Not stopped | ☐ / ☐ |
| 7 | Reception | Add the name later: TEST Paul | The same record; nothing done before is lost | ☐ / ☐ |
| 8 | Cashier | Open his account | Everything he received is there and still owed, each once | ☐ / ☐ |

## Journey 3. Admitted, from the bed to the bill

Patient: TEST Joseph. An admitted patient is treated first and pays at the end.

| No. | Who | Do this | This should happen | Worked / did not work |
|---|---|---|---|---|
| 1 | Doctor | Press **Request admission** for the patient | He is on the ward's **Admissions** list | ☐ / ☐ |
| 2 | Ward manager | **Bed board**: place him in a free bed | The bed shows this patient only | ☐ / ☐ |
| 3 | Doctor | Prescribe a medicine three times a day and ask for a blood test | The ward and the laboratory have them | ☐ / ☐ |
| 4 | Pharmacy, laboratory | Prepare the medicine; take the sample | Not stopped for payment | ☐ / ☐ |
| 5 | Nurse | **Medication round**: give the first dose, then try to give it again | Recorded once; not a second time | ☐ / ☐ |
| 6 | Doctor | Plan and sign the discharge | He is on **Discharges** and waits for the cashier while money is owed | ☐ / ☐ |
| 7 | Cashier | Open the account | Bed days, medicine and test are there, each once | ☐ / ☐ |
| 8 | Cashier | Take the payment | The ward can free the bed | ☐ / ☐ |
| 9 | Ward manager | Look at the bed | To be cleaned first, then free | ☐ / ☐ |
| 10 | Director | With a second invented patient: let the patient leave without paying, with a reason | The patient may leave; the money is still owed | ☐ / ☐ |

## Journey 4. An insured patient

Patient: TEST Marie, with an invented insurance card. Nothing is sent to a real insurer: the papers are handled by hand.

| No. | Who | Do this | This should happen | Worked / did not work |
|---|---|---|---|---|
| 1 | Insurance | **Payers and plans**: check that an insurer and a plan for testing exist | The plan is there with what it covers | ☐ / ☐ |
| 2 | Insurance | **Eligibility**: record the answer for TEST Marie | She shows as covered, with dates | ☐ / ☐ |
| 3 | Reception | **Arrivals**: choose **Insurance card checked** | She goes on without paying the full fee first | ☐ / ☐ |
| 4 | Doctor | Ask for a covered test | The laboratory is not stopped if the cover was accepted | ☐ / ☐ |
| 5 | Billing | Prepare the bill and enter the insurer's share | The share follows the agreement. Another share is refused, or asks for a reason | ☐ / ☐ |
| 6 | Cashier | Take only the patient's part | The receipt shows the patient's part, not the whole bill | ☐ / ☐ |
| 7 | Insurance | **Claim preparation**, then **Submission and answers**: record an invented answer | The claim follows; a refused part goes back to the patient's account | ☐ / ☐ |

## Journey 5. A result reaches the doctor

Use the paid test of TEST Amina. Two laboratory people are needed.

| No. | Who | Do this | This should happen | Worked / did not work |
|---|---|---|---|---|
| 1 | Laboratory | **Samples**: check two identity details, collect and receive the sample | It is in the **Worklist** | ☐ / ☐ |
| 2 | Laboratory | Enter the result and send it for validation | It waits; the doctor does not have it as final | ☐ / ☐ |
| 3 | Laboratory | The same person tries to validate it | Refused, unless the hospital changed this setting | ☐ / ☐ |
| 4 | Second laboratory person | **Results**: validate and release | Released, with name and time | ☐ / ☐ |
| 5 | Doctor | Wait for the bell. Do not search | One message, not two | ☐ / ☐ |
| 6 | Doctor | Open it from the bell, or from the **Results inbox** | The right patient, the right result, the normal range | ☐ / ☐ |
| 7 | Laboratory | For another TEST patient, enter a critical value and telephone the doctor | Marked critical; the doctor is told before the release | ☐ / ☐ |
| 8 | Doctor | Confirm that you have seen it | Your name and the time are kept | ☐ / ☐ |

At the end of each journey, compare every paper: same name, birth date and patient number everywhere.

# One table for each job

## Everyone

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | Open the system as the person in charge showed you | Your own home page, with your name | ☐ / ☐ |
| 2 | Press **FR**, then **EN** | All words change | ☐ / ☐ |
| 3 | Open your page on a phone | Everything fits; no pushing sideways | ☐ / ☐ |
| 4 | Save something, then reload the page | It is still there, once | ☐ / ☐ |
| 5 | Your name, **Print lists**: open one and print it | Letterhead, reference and code to scan. An empty list says so | ☐ / ☐ |
| 6 | Your name, **Lock screen** | The page is hidden until you unlock it | ☐ / ☐ |

## Reception

Start page: `/workforce?desk=arrivals`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Register patient**: leave the identity document empty and save | Refused. "No document presented" is a possible choice | ☐ / ☐ |
| 2 | Choose a document and save | A patient number, such as SPH-0000123 | ☐ / ☐ |
| 3 | Register the same name and birth date again | A warning shows the similar patient | ☐ / ☐ |
| 4 | Search by the patient number | The right patient | ☐ / ☐ |
| 5 | **Appointments**: book a time, then move it | One appointment, at the new time | ☐ / ☐ |
| 6 | **Today's queue**: remove a ticket | It asks for the reason | ☐ / ☐ |
| 7 | **Patient documents**: add an invented paper | It opens again after a reload | ☐ / ☐ |

## Triage

Start page: `/workforce/triage/triage-queue`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Triage queue**: open a patient who has not paid | Waiting for payment | ☐ / ☐ |
| 2 | Open an emergency patient | You can start at once | ☐ / ☐ |
| 3 | Type a temperature of 400 | Refused or questioned | ☐ / ☐ |
| 4 | Record normal readings and an allergy, choose the priority, sign | The doctor has the patient, the readings and the allergy | ☐ / ☐ |
| 5 | Mark a danger sign | The priority becomes emergency | ☐ / ☐ |
| 6 | Triage a waiting patient again | The new priority changes the place in the queue | ☐ / ☐ |

## Nurse

Start page: `/workforce/nurse`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Vital signs**: record, then reload | Saved, with your name and the right time | ☐ / ☐ |
| 2 | **Doctor's orders** | The new orders of your patients | ☐ / ☐ |
| 3 | **Medication round**: record one dose as refused | It asks for the reason | ☐ / ☐ |
| 4 | Give a dose without scanning | A second person must confirm | ☐ / ☐ |
| 5 | **Handover**: write one, name a colleague, send | Only that colleague can accept it | ☐ / ☐ |
| 6 | **Tasks**: finish one | It leaves the open list | ☐ / ☐ |

## Ward manager

Start page: `/workforce/wards/views/patients`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Admissions**: open a waiting patient | You see who asked and why | ☐ / ☐ |
| 2 | **Bed board**: place the patient | The bed is taken; nobody else can be put there | ☐ / ☐ |
| 3 | **Nurse assignments**: give the patient to a nurse | The nurse sees the patient | ☐ / ☐ |
| 4 | **Transfers**: ask for another ward | The other ward has the request | ☐ / ☐ |
| 5 | **Discharges** | You see who waits for the cashier | ☐ / ☐ |
| 6 | After a discharge, look at the bed | To be cleaned, then free | ☐ / ☐ |

## Doctor

Start page: `/workforce/triage/triage-queue`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Patient queue** | Emergencies first | ☐ / ☐ |
| 2 | Call a patient | The right patient; readings and allergies visible; everything on one page | ☐ / ☐ |
| 3 | Write a note, leave the page, come back | The note is still there | ☐ / ☐ |
| 4 | Prescribe a medicine that matches the recorded allergy | A warning. If there is none, write it down: the pharmacist's list may be missing | ☐ / ☐ |
| 5 | Ask for a test and a scan | Both are listed and waiting | ☐ / ☐ |
| 6 | **Sign and finish** | The patient leaves your queue. The signed note cannot be changed, only added to | ☐ / ☐ |
| 7 | **Results inbox**: confirm a result | It leaves the list to review | ☐ / ☐ |

## Surgeon and theatre

Start page: `/workforce/surgery/theatre-schedule`. Needs a theatre room and an operation set up first.

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Book a procedure** for an outpatient who has not paid | It waits for payment | ☐ / ☐ |
| 2 | Book an emergency | Not stopped for payment | ☐ / ☐ |
| 3 | **Readiness**: leave the consent out | It says what is missing | ☐ / ☐ |
| 4 | **Theatre schedule**: open the case, name the team, do the safety checks and the first count | Each step has a name and a time | ☐ / ☐ |
| 5 | Enter a final count that does not match | The case cannot be closed | ☐ / ☐ |
| 6 | **Anaesthesia chart**: enter a reading | It is on the chart | ☐ / ☐ |
| 7 | **Recovery**: hand over to a named nurse | The patient leaves only when the nurse accepts | ☐ / ☐ |

## Midwife

Start page: `/workforce/wards/maternity?view=anc`. If the page is not in your menu, open this address.

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Antenatal care**: register a pregnancy | She is on the list after a reload | ☐ / ☐ |
| 2 | Record a visit with a high blood pressure | Marked; the doctor is told | ☐ / ☐ |
| 3 | **Labour ward**: admit a TEST patient in labour and enter two readings | They are drawn on the chart | ☐ / ☐ |
| 4 | Call for a caesarean. Telephone too | The doctor and theatre see it | ☐ / ☐ |
| 5 | **Births and newborns**: record a birth | The baby has an own record, linked to the mother | ☐ / ☐ |
| 6 | Check the tag of mother and baby | Your name and the time are kept | ☐ / ☐ |

## Laboratory

Start page: `/workforce/laboratory/laboratory-orders`. Also do journey 5.

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Samples**: reject one with a reason | The doctor's request asks for a new sample | ☐ / ☐ |
| 2 | **Worklist**: enter a result | It waits for another person | ☐ / ☐ |
| 3 | **Results**: correct a released result | It asks for the reason; the first version is kept | ☐ / ☐ |
| 4 | **Quality Control**: record a failed control | Work on that machine or test is blocked until a good control | ☐ / ☐ |
| 5 | Print the report | Letterhead, right patient, normal range | ☐ / ☐ |

## Blood bank

Start page: `/workforce/blood-bank/donors-and-collection`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Donors and collection**: record an invented donor and a bag | The bag is in quarantine | ☐ / ☐ |
| 2 | **Unit intake and screening**: try to use the bag before its tests | Refused | ☐ / ☐ |
| 3 | **Blood requests**: open the doctor's request | Right patient, group and number of bags | ☐ / ☐ |
| 4 | **Compatibility and reservation**: record the cross-match | Another person must check it | ☐ / ☐ |
| 5 | **Issue and return**: issue for an outpatient who has not paid | Refused, except an emergency | ☐ / ☐ |
| 6 | **Discard register**: discard a bag | It asks for a reason and a witness | ☐ / ☐ |

## Imaging

Start page: `/workforce/radiology/arrival-queue`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Request queue**: open the X-ray request | Right patient, right body side | ☐ / ☐ |
| 2 | **Arrival queue**: check in a paid patient | The patient is in the **Scanning queue** | ☐ / ☐ |
| 3 | **Scanning queue**: record the examination and the dose | It is in the **Reporting queue** | ☐ / ☐ |
| 4 | Radiologist: **Reporting queue**, then **Verification queue** | The doctor is told once | ☐ / ☐ |
| 5 | **Critical findings**: record one, and telephone | The doctor has an alert | ☐ / ☐ |
| 6 | Print the report | Letterhead, right patient, right side | ☐ / ☐ |

## Pharmacy

Start page: `/workforce/pharmacy/dispensing-queue`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Prescription Queue**: compare with the doctor's screen | Same patient, medicine, dose, times and days | ☐ / ☐ |
| 2 | Use **Ask the doctor** | The doctor sees the question | ☐ / ☐ |
| 3 | **Dispensing**: **Reserve stock and mark ready** | The batch that expires first is proposed | ☐ / ☐ |
| 4 | Choose an expired batch | Refused, with the reason | ☐ / ☐ |
| 5 | **Hand over and print label** | The label says how to take it; the stock goes down | ☐ / ☐ |
| 6 | Give only a part | It asks for the reason; the rest stays open | ☐ / ☐ |
| 7 | Prepare a controlled medicine | A witness must confirm | ☐ / ☐ |
| 8 | **Returns & Waste**: take one medicine back | It asks for the patient and the condition | ☐ / ☐ |

## Cashier and billing

Start page: `/workforce/billing/cashier-payment`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | Take cash before opening your shift | Refused | ☐ / ☐ |
| 2 | **My shift**: open it with the starting cash | Open, in your name | ☐ / ☐ |
| 3 | **Cashier desk**: take a payment; press the button twice quickly | One payment, one receipt | ☐ / ☐ |
| 4 | **Receipts & refunds**: ask for a refund | It waits for a decision; you cannot decide your own | ☐ / ☐ |
| 5 | **Check a document**: enter the receipt number | It says the receipt is real | ☐ / ☐ |
| 6 | Billing: **Charges**, then **Invoices** | Each service once; the total is right | ☐ / ☐ |
| 7 | Count and close the shift with a small difference | The difference is shown and kept | ☐ / ☐ |

## Finance

Start page: `/workforce/billing/billing-account?tab=approvals`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Approvals**: decide a request made by someone else | The person sees the answer | ☐ / ☐ |
| 2 | **Price list**: propose a new price | Another person approves it before it counts | ☐ / ☐ |
| 3 | Look for services without a price | They are listed, not lost | ☐ / ☐ |
| 4 | Look at who left at night without paying, on the patient accounts | Name, amount and who allowed it | ☐ / ☐ |
| 5 | **Expenses**: record an invented one | It waits for approval | ☐ / ☐ |
| 6 | **Reports**: compare the day with the cashier's total | The same amount | ☐ / ☐ |

## Insurance

Start page: `/workforce/insurance/desk/eligibility`. Also do journey 4.

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Payers and plans**: open a plan | What it covers, and its dates | ☐ / ☐ |
| 2 | **Authorisation requests**: make one | It is under **Authorisation tracking** | ☐ / ☐ |
| 3 | **Claim preparation**: prepare a claim with a paper missing | It says what is missing | ☐ / ☐ |
| 4 | **Appeals and settlement**: record a part payment | The rest is still shown | ☐ / ☐ |
| 5 | **Reports** | Same numbers as the lists | ☐ / ☐ |

## Stores

Start page: `/workforce/stores/request-queue`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | Another department: make a new request on **Stock requests** | It is in the **Request queue** | ☐ / ☐ |
| 2 | Approve it, then use the **Picking queue** | The stock goes down once | ☐ / ☐ |
| 3 | The department confirms what it received | The person who issued it cannot confirm it | ☐ / ☐ |
| 4 | **Receiving queue**: receive goods with batch and expiry | They wait for inspection | ☐ / ☐ |
| 5 | **Recall and quarantine**: block a batch | It can no longer be given out | ☐ / ☐ |
| 6 | **Stock counts**: enter a count with a difference | The difference is shown; a large one asks for a new count | ☐ / ☐ |

## HR and payroll

Start page: `/workforce/hr/waiting`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Waiting for me**: open an account request and approve it | The administrator is told | ☐ / ☐ |
| 2 | **Staff**: add an invented person in Laboratory | The staff number starts with the letters of that department | ☐ / ☐ |
| 3 | **Leave**: ask for leave for the invented person | It waits for a decision | ☐ / ☐ |
| 4 | Try to approve your own leave | Refused | ☐ / ☐ |
| 5 | Payroll, **Staff pay files**: open the invented person | A missing pay file is said clearly | ☐ / ☐ |
| 6 | **Monthly payroll**: calculate a test month. Make no real payment | Totals and differences are shown, or it says which rule is missing | ☐ / ☐ |
| 7 | **Approvals**: the person who prepared the pay tries to approve it | Refused | ☐ / ☐ |

## Records

Start page: `/workforce/records?role=records`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Possible duplicate patients**: open two TEST records of one person | Both are shown side by side | ☐ / ☐ |
| 2 | Ask to merge them | A second person must decide | ☐ / ☐ |
| 3 | Second person: **Merge approval and history**, approve | One record is left, with the allergies and results of both | ☐ / ☐ |
| 4 | **Document archive and print**: print a paper | Letterhead, right patient | ☐ / ☐ |
| 5 | Open a paper of a TEST patient | It opens; the opening is in the activity log | ☐ / ☐ |

## Kitchen

Start page: `/workforce/support-clinics?role=kitchen`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | Dietitian or doctor: make a new diet order for an admitted TEST patient | It is in force; allergies are shown | ☐ / ☐ |
| 2 | **Meal production** | The patient and the right diet are on the list | ☐ / ☐ |
| 3 | **Meal delivery**: record one meal delivered and one not delivered | Both are kept; "not delivered" asks why | ☐ / ☐ |
| 4 | **Meal substitutions**: propose one that contains the allergy | Refused, or a clear warning | ☐ / ☐ |
| 5 | **Kitchen incidents**: report an invented one | It is on the list with your name | ☐ / ☐ |

## Director

Start page: `/workforce/analytics/director?view=approvals`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Approvals**: decide a refund or a discount asked by someone else | The person sees the answer | ☐ / ☐ |
| 2 | Try to decide a request you made yourself | Refused | ☐ / ☐ |
| 3 | **Money** | The payments equal the cashier's total | ☐ / ☐ |
| 4 | **Staff**: press the department tabs | Each shows the people of that department | ☐ / ☐ |
| 5 | **Action follow-up**: mark the second of two actions as done | The second is closed, not the first | ☐ / ☐ |
| 6 | Activity log (under your name): follow one TEST patient | Who did what, and when | ☐ / ☐ |
| 7 | Print a report | Letterhead; the same figures as the screen | ☐ / ☐ |

## Administrator

Start page: `/workforce/access/workforce-accounts`

| No. | Do this | This should happen | Worked / did not work |
|---|---|---|---|
| 1 | **Onboarding and verification**: prepare an account for an invented receptionist | It waits for HR | ☐ / ☐ |
| 2 | Try to approve it yourself | Not possible | ☐ / ☐ |
| 3 | After HR's approval, open the account in **Staff accounts** | It is active, with the right job and department | ☐ / ☐ |
| 4 | The "new colleague" opens a pharmacy page | Refused | ☐ / ☐ |
| 5 | **Settings**: change a small one with a reason, then put it back | Both changes are in the history, with your name | ☐ / ☐ |
| 6 | **Backups** and **Service health** | The last backup has a date; each part has a state | ☐ / ☐ |
| 7 | Activity log (under your name): find your own steps | They are there, with the time | ☐ / ☐ |

# At the end of the day

1. Count: worked, did not work, not tried, not entered yet.
2. Put the bug sheets that stop care on top. Give them to the person in charge at once.
3. Did anyone see something they should not see? Tell the owner directly. Do not write it on a list others read.
4. Hand in the list of invented patients. Do not delete them.

How each part should work, page by page: [docs/workflows](../workflows/README.md).

---

*Medicuria is developed by Opes Health Systems. Lead developer: Jude Nshome, CEO. © 2026 Opes Health Systems.*
