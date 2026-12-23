# Test sheets for people

For 24 and 25 December 2026. One page per job, then five visits done together. Print this file: each job is one page.

The menu and button names were read in the code. Nobody has yet walked through these sheets on the screen, so a wrong name on a sheet is also worth reporting.

## Before you start

1. **Use the demo, not the live system.** Nothing here may be tried on live unless the owner has agreed in writing.
2. **Use invented patients only.** Never a real person, not even yourself or a colleague.
3. **Mark every invented patient.** Family name **TEST**, then an invented given name: TEST Amina, TEST Paul. Date of birth 1 January of any year. Leave the telephone empty, or type a number nobody uses, so that no message goes to a real person. The person in charge keeps the list of invented patients on paper.
4. **Use your own sign-in.** The person in charge gives it to you. Never write it on these sheets.
5. **Fill in the last column at each step:** Yes, No, or what happened. For every No, fill in a [bug sheet](BUG-SHEET.md).
6. **Do not repair a step yourself** by trying ten times. Two tries, then write it down and go on.

A step marked **(not live yet)** was written but not on the hospital's system on 23 December. Before testing, ask whether the demo has it. If not, write "not there yet", not "No".

These sheets test the software. Passing them is not a medical or legal approval.

## Steps everyone does

Do these once with your own job.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | Sign in with your staff ID and your PIN or password. | Your own home page opens, with your name at the top right. | |
| 2 | Press **FR**, then **EN** at the top (on a small phone: in the menu under your name). | Every word changes. No English is left on the French page, and the other way round. | |
| 3 | Open your page on a phone and do one step of your sheet there. | Everything fits. You do not have to push the page sideways. Buttons are easy to press. | |
| 4 | Ask the person in charge for the address of a page of another job. Type it. | The page is refused or not shown. No patient or money information appears. | |
| 5 | Your name, then **Print lists**. Open one list and press **Print**. **(not live yet)** | Hospital's letterhead, reference, page number and QR code. Only lists of your job. | |
| 6 | Save something, then reload the page. | What you saved is still there, once and not twice. | |
| 7 | Your name, then **Lock screen**. | The page is hidden until you sign in again. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 1. Reception

**Before:** Register TEST patients. The other jobs need them, so start first.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | **Arrivals**, **Add walk-in**. Enter TEST Amina. | The patient is in the arrivals list with a ticket. | |
| 2 | **Register patient**. Leave the type of identity document empty and save. | Refused: the type is compulsory. "No document presented" is a possible answer. | |
| 3 | Choose a type and save. | The patient is registered and has a record number. | |
| 4 | Register the same name and date of birth again. | A warning shows the possible same person. You must tick before going on. | |
| 5 | **Confirm identity**, visit type New problem, **Send to cashier**. | The patient waits for the cashier. The doctor's queue does not have the patient. | |
| 6 | For another patient, choose Emergency: pay later, but leave visit type New problem. | Refused: paying later needs an emergency visit and a reason. | |
| 7 | Choose visit type Emergency, give a reason, send to triage. | Accepted. The patient goes on without paying. | |
| 8 | After the cashier has taken the payment, reload. | The patient shows as confirmed by the cashier. | |
| 9 | **Print arrivals register**. | Letterhead, today's date, the right patients. | |
| 10 | Try to open a patient's consultation notes. | Refused. Reception does not see them. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 2. Triage nurse

**Before:** Reception must have sent TEST Amina, not paid yet.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | Open the triage queue. | TEST Amina is there, waiting for payment at the cashier. | |
| 2 | Try to start her triage. | Not possible until she has paid. | |
| 3 | The cashier takes the payment. Reload. | Triage can start. | |
| 4 | Type a temperature of 400. | Refused or questioned. It is not saved as a normal value. | |
| 5 | Enter normal readings, notes and a priority. Sign. | "Triage signed. Patient is in the doctor's queue." | |
| 6 | **New arrival**: register an unknown emergency patient, name empty, estimated age. | Registered without a name and without payment. | |
| 7 | Press **Start triage assessment** for that patient. | The assessment opens at once with the right patient. | |
| 8 | Enter a reading that is clearly critical. Press **Escalate**. | A clear red warning. The doctor is told. **In real work also telephone.** | |
| 9 | Look at the doctor's queue together with the doctor. | The emergency is above the ordinary patients. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 3. Cashier

**Before:** Reception must have sent a TEST patient to the cashier.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | Try to take cash before opening your shift. | Refused: open the shift first. | |
| 2 | **My shift**, **Open shift**. Enter the cash in the drawer. | The shift is open in your name. | |
| 3 | **Cashier desk**. Find the TEST patient. | The consultation fee is there with the right price. | |
| 4 | **Take payment**, then **Record payment and print receipt**. | A receipt with the hospital's name, amount, number and QR code. | |
| 5 | Press the button twice quickly on another payment. | One payment only. | |
| 6 | Look for the emergency patient who pays later. | The amount is still owed. The patient was not stopped. | |
| 7 | After the doctor asks for a laboratory test, look again. | The test waits to be paid, with its price. **(not live yet)** | |
| 8 | After the doctor prescribes, look again. | The medicine waits to be paid. **(not live yet)** | |
| 9 | **Check a document**. Enter the receipt number. | It says the receipt is real. | |
| 10 | Count the drawer and close the shift. A second person may be needed. | The total equals the payments you took. Any difference is shown. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 4. Doctor

**Before:** TEST Amina must be paid and triaged.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | **Patient queue**. | Emergencies first. TEST Amina is there with her readings. | |
| 2 | **Consult**. | The consultation opens on the right patient. Allergies and readings are visible. | |
| 3 | Write a note, save, reload. | The note is still there. | |
| 4 | Ask for one laboratory test and one X-ray. | Both are sent. You see that they wait. | |
| 5 | Prescribe one medicine. Write dose, times per day and number of days. | It is sent to the pharmacy. No second doctor is needed. | |
| 6 | Prescribe something the patient is allergic to. | A clear allergy warning before it is sent. | |
| 7 | When the laboratory releases the result: look at the bell and at **Results inbox**. | The result is there, on the right patient, within a minute. You did not have to search. The notice at the bell is **not live yet**. | |
| 8 | Open the result and mark it as reviewed. | It leaves To review and stays under Reviewed. | |
| 9 | **Sign and finish**. | The visit is closed and the patient leaves your queue. | |
| 10 | Try to change the signed note. | The signed text stays. You can only add a correction. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 5. Laboratory

**Before:** The doctor must have asked for a test for two TEST patients: one ordinary, one emergency. Two people are needed at the end.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | Open **Samples**. Look at the ordinary patient, not paid. | "Not paid". **(not live yet)** | |
| 2 | Try to collect the sample. | Refused: send the patient to the cashier. **(not live yet)** | |
| 3 | Look at the emergency patient. | "Pays later". You can collect at once. **(not live yet)** | |
| 4 | The cashier takes the payment. Collect: tick name and date of birth, choose the container. | The sample is collected and has a number. | |
| 5 | Receive the sample. | It moves to the **Worklist**. | |
| 6 | Enter the result and submit it for verification. | It waits for validation. The doctor does not see it as final yet. | |
| 7 | Try to validate the result you entered. | Refused. Another qualified person must do it, unless the hospital has changed this setting. | |
| 8 | The second person validates and releases it to the doctor. | The doctor has the result. | |
| 9 | Enter a critical value for another TEST patient. | Marked critical. The doctor sees it as critical. **In real work also telephone at once.** | |
| 10 | Print the report. | Letterhead, right patient, normal ranges, who validated. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 6. Imaging

**Before:** The doctor must have asked for an X-ray. A radiographer does steps 1 to 6 and a radiologist the rest.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | Open **Arrival queue**. Find the ordinary patient, not paid. | It says not paid. **(not live yet)** | |
| 2 | Try to go on to the scan. | Refused until paid. **(not live yet)** | |
| 3 | Look at an emergency patient. | May go on without paying first. | |
| 4 | After payment: **Arrival and identity check**. | Name, date of birth, examination and side must be confirmed. | |
| 5 | For a woman of childbearing age, look at the safety questions. | Pregnancy is asked before the X-ray. | |
| 6 | Record that the examination is done. | It leaves the scanning queue and waits for the report. | |
| 7 | Radiologist: **Reporting queue**. Write the report. | It is a draft. The doctor does not see it as final. | |
| 8 | Verify and release. | The ordering doctor receives it. | |
| 9 | Print the report. | Letterhead, right patient, right side, name of the radiologist. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 7. Pharmacy

**Before:** The doctor must have prescribed for an ordinary, an emergency and an admitted TEST patient.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | **Prescription Queue**. Look at the ordinary patient, not paid. | "Not paid". **(not live yet)** | |
| 2 | Try to hand over the medicine. | Refused: send the patient to the cashier. **(not live yet)** | |
| 3 | Look at the emergency and the admitted patient. | "Pays later". Both can be served. **(not live yet)** | |
| 4 | After payment: **Dispense**. Compare with the doctor's screen. | Same patient, medicine, dose, times and days. | |
| 5 | **Reserve stock and mark ready**. | It is ready to hand over. | |
| 6 | **Hand over**. Leave the identity check empty. | Refused until filled in. | |
| 7 | Fill it in, then **Hand over and print label**. | The label shows how to take it, in the patient's language. **If times or days are missing, write them on the box by hand.** | |
| 8 | **Inventory**. Look at that medicine. | The quantity went down by what you gave. | |
| 9 | Choose an expired batch, or ask for more than there is. | Refused, with a clear reason. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 8. Ward nurse

**Before:** A TEST patient must be in a bed. The doctor must have prescribed a medicine.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | **Inpatients**. | The TEST patient is on the right ward and bed. | |
| 2 | **Vital signs**. Record readings and reload. | Saved, with your name and the right time. | |
| 3 | Enter a critical reading. | A clear warning. **In real work call the doctor.** | |
| 4 | **Medication round**. | The medicine is due at the time the doctor wrote. You were not asked about payment. | |
| 5 | Confirm the patient's identity and give the dose. | Recorded once, with your name. | |
| 6 | Try to give the same dose again. | "Too soon", or refused. | |
| 7 | Record a dose that was not given, with the reason. | It shows as not given, with the reason. | |
| 8 | **Doctor's orders** and **Samples**. | What the doctor asked for is there. | |
| 9 | **Handover**. Write one and let the next nurse open it. | The next nurse can read it. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 9. Billing

**Before:** The visits of TEST Amina and of an admitted patient must exist.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | **Patient accounts**. Open TEST Amina. | Fee, test and medicine are there, each once. | |
| 2 | Compare each price with the **Price list**. | The same. | |
| 3 | Open the admitted patient. | The amounts are kept and owed. Care was not stopped. | |
| 4 | **Invoices**. Make and print one. | Letterhead, right total, right patient. | |
| 5 | Ask the cashier to take a part of the amount. | What is left is right. | |
| 6 | **Billing setup**. Propose another consultation fee. | It waits. You cannot approve your own proposal. | |
| 7 | Print the hospital price list. **(not live yet)** | The prices are the ones on the screen. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 10. HR

**Before:** The administrator must have prepared one invented staff member (see the IT page).

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | Open **Staff account requests**. | The request is there: name, department and job. | |
| 2 | Approve without ticking that you checked it. | Refused: tick the box first. | |
| 3 | Refuse the request and give a reason. | The administrator is told, with the reason. | |
| 4 | The administrator asks again. Approve. | Approved. The administrator is told what to do next. | |
| 5 | **Staff**. Open the person's file. | The staff ID is shown. | |
| 6 | **Leave**. Ask for leave for the invented person. | It waits for the right person to approve. | |
| 7 | Try to approve your own leave. | Refused. | |
| 8 | Print the employee list. **(not live yet)** | Letterhead, right names. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 11. Stock

**Before:** A department must have sent a stock request.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | **Request queue**. | The request is there with department and quantity. | |
| 2 | Approve, pick and issue it. | An issue note can be printed. | |
| 3 | Ask the department to look at its request. | It shows as issued, and the department can confirm that it received it. | |
| 4 | **Items**. Look at the item. | The quantity went down by what you issued. | |
| 5 | Try to issue more than there is. | Refused, with a clear reason. | |
| 6 | **Batches and expiry**. | What expires first is easy to see. | |
| 7 | **Stock counts**. Count one item with a different number. | The difference waits for a decision. It does not silently change the stock. | |
| 8 | Print the stock count sheet. **(not live yet)** | Letterhead, items and an empty column to write in. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 12. Head of department

**Before:** HR must have recorded you as head of a department.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | Open **My department**. | The page shows your department and no other. | |
| 2 | Look at **On duty** and **Roster**. | The right people for today. | |
| 3 | **Leave and swaps**. Decide on one request. | The person sees the answer. | |
| 4 | Open the **Activity log** from this page. **(not live yet)** | It says you see your department only. What colleagues did today is there. | |
| 5 | Search in the log for someone of another department. **(not live yet)** | Nothing of the other department is shown. | |
| 6 | Sign in as someone who is not a head. | No menu line My department. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 13. IT

**Before:** Use an invented staff member, family name TEST. Work together with HR.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | **Staff accounts**, **New account**. Prepare the invented person with the job Receptionist. | The request waits for Human Resources. | |
| 2 | Try to approve it yourself. | Not possible. | |
| 3 | After HR's approval, give the one-time password. | Shown once. It is gone when you come back to the page. | |
| 4 | Sign in as the new person. | A new password must be chosen. Then only reception's menu shows. | |
| 5 | **Settings**, find **Red Emergency mark on emergency arrivals**. Change it with a reason. | Saved. **Change history** shows your name, the old and the new value. | |
| 6 | Put it back. | A second line in the history. | |
| 7 | **Service health** and **Backups**. | Each part has a state. The last backup has a date. | |
| 8 | **Activity log**: find your own steps of today. **(not live yet)** | New account and changed setting are there, with your name. | |
| 9 | End the invented person's job, then let that person try to work. | Refused. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 14. Administrator

**Before:** The person who runs the hospital's data: prices, wards, beds and staff. There is no separate job "Hospital administrator" in the job list. Ask the person in charge which sign-in to use.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | Open **Settings** and look at the hospital's name, address and seal. | Right, in both languages. | |
| 2 | Find who approves staff accounts. | Human Resources is chosen. A second administrator is the other choice. | |
| 3 | **Beds and wards**. | The wards and beds are those of the hospital. | |
| 4 | Propose a change that needs approval, for example a price. | It waits for another person. You cannot approve it. | |
| 5 | Print the beds by ward. **(not live yet)** | The same as on the screen. | |
| 6 | **Activity log**. Choose today, all departments. **(not live yet)** | Work of every department is there. | |
| 7 | Filter one person, then one department. **(not live yet)** | Only the matching lines remain. | |
| 8 | **Print or export for Excel**. **(not live yet)** | The file holds the same lines as the screen. | |
| 9 | Look at the notifications after the nurse's critical reading. | The urgent alert reached you. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## 15. Director

**Before:** Do this at the end of the day, when there is something to see.

| No. | Do this | You should see | Yes / No / What happened |
|---|---|---|---|
| 1 | Open the home page. | Today's figures. Compare two with what was really done. | |
| 2 | **Money**. | The day's payments equal the cashier's total. | |
| 3 | **Hospital activity** and **Beds and wards**. | The number of patients is right. | |
| 4 | **Approvals**. Open one item and decide. | The person who asked sees the answer. | |
| 5 | Look for a discharge that waits for payment. Press **Release without payment** and give a reason. | The patient may leave. The amount is still owed. Your name and reason are kept. | |
| 6 | Look at your notifications. | The urgent alert of the nurse is there. | |
| 7 | **Quality and safety**, **Activity log**. Follow one TEST patient. **(not live yet)** | You see who opened the record and what was done. | |
| 8 | **Hospital settings**. | You can find a setting and read its history. | |
| 9 | **Reports**. Print one. | Letterhead, right period, same figures as the screen. | |

Name of tester: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

# Five visits together

Each person sits at their own screen. One person reads the steps aloud and writes. Nobody helps with a step that fails: write it down.

**Leave out** maternity and theatre until you are told they are ready.

## Visit 1. An ordinary patient pays first

**Who:** Reception, cashier, triage nurse, doctor, laboratory (two people), pharmacy

| No. | Who | Does | Should happen | Yes / No / What happened |
|---|---|---|---|---|
| 1 | Reception | Registers TEST Amina, sends her to the cashier. | Waiting for the cashier. | |
| 2 | Triage nurse | Tries to start before payment. | **Not possible.** | |
| 3 | Cashier | Takes the fee, gives the receipt. | The nurse can start. | |
| 4 | Triage nurse | Readings, priority, signs. | The doctor has her. | |
| 5 | Doctor | Asks for a blood test. | The laboratory has it. | |
| 6 | Laboratory | Tries to take blood before payment. **(not live yet)** | **Refused.** | |
| 7 | Cashier | Takes the payment for the test. | "Paid · not done yet". **(not live yet)** | |
| 8 | Laboratory | Collects, receives, enters. Second person validates, releases. | Released. | |
| 9 | Doctor | Watches the bell and Results inbox. Does not search. | **The result arrives by itself.** | |
| 10 | Doctor | Prescribes and finishes. | The pharmacy has it. | |
| 11 | Pharmacy | Tries to hand over before payment. **(not live yet)** | **Refused.** | |
| 12 | Cashier, pharmacy | Payment, then handing over. | The label is right. | |
| 13 | All | Compare the patient's name and date of birth on every paper. | The same everywhere. | |

People: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## Visit 2. An emergency without a name

**Who:** Triage nurse, doctor, laboratory, pharmacy, cashier, reception, director

| No. | Who | Does | Should happen | Yes / No / What happened |
|---|---|---|---|---|
| 1 | Triage nurse | **New arrival**: no name, estimated age. | Registered at once. | |
| 2 | Triage nurse | Critical reading, **Escalate**, telephones too. | The doctor, the director and the administrator have the alert. | |
| 3 | Doctor | Opens the patient, asks for a test, prescribes. | Nobody asks for money. | |
| 4 | Laboratory | Does the test at once. | "Pays later", **not stopped**. **(not live yet)** | |
| 5 | Pharmacy | Gives the medicine at once. | "Pays later", **not stopped**. **(not live yet)** | |
| 6 | Reception | Adds the name later: TEST Paul. | The same record. Nothing done before is lost. | |
| 7 | Cashier | Opens the account. | Everything given is on it and owed, each once. | |

People: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## Visit 3. Admitted, treated, sent home

**Who:** Doctor, ward nurse, second nurse, ward manager, pharmacy, cashier, director

| No. | Who | Does | Should happen | Yes / No / What happened |
|---|---|---|---|---|
| 1 | Doctor | Requests an admission for a TEST patient. | The ward has the request. | |
| 2 | Ward manager | Gives a bed. | The bed is occupied, by this patient only. | |
| 3 | Doctor | Prescribes for three times a day. | The ward's round shows the times. | |
| 4 | Pharmacy | Prepares it. | Not stopped for payment. | |
| 5 | Ward nurse | Gives the first dose. Writes the handover. | Recorded once. | |
| 6 | Second nurse | Reads the handover, opens the round. | The first dose is there. The next one is due later. | |
| 7 | Doctor | Plans and signs the discharge. Do this when the patient is really ready. | It waits for the cashier while money is owed. | |
| 8 | Cashier | Takes the payment. For a second patient: the director releases without payment, with a reason. | Both may leave. The second still owes. | |
| 9 | Ward manager | Looks at the bed. | To be cleaned first, then free. | |

People: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## Visit 4. An X-ray, all in French, on phones where possible

**Who:** Reception, cashier, triage nurse, doctor, radiographer, radiologist

| No. | Who | Does | Should happen | Yes / No / What happened |
|---|---|---|---|---|
| 1 | All | Choose **FR**. Write down every English word you meet. | None. | |
| 2 | Reception, cashier, triage nurse | As in visit 1, with TEST Marie. | The same result in French. | |
| 3 | Doctor | Asks for an X-ray of the left hand. | Imaging has it, with the side. | |
| 4 | Radiographer | Tries before payment, then after. **(not live yet)** | Refused, then possible. | |
| 5 | Radiographer | Identity, side, safety questions, examination. | Left hand on every screen. | |
| 6 | Radiologist | Report, verify, release. | The doctor receives it. | |
| 7 | Doctor | Prints the report. | French, letterhead, accents right (é, è, ç). | |

People: ______________ Date: ____________ Demo version: ____________

<div style="page-break-before: always"></div>

## Visit 5. A new colleague, and who did what

**Who:** IT, HR, the "new colleague", head of department, administrator, director

| No. | Who | Does | Should happen | Yes / No / What happened |
|---|---|---|---|---|
| 1 | IT | Prepares an account for an invented person TEST, job Receptionist. | Waits for HR. | |
| 2 | New colleague | Tries to sign in. | **Not possible yet.** | |
| 3 | HR | Checks and approves. | IT is told. | |
| 4 | IT | Gives the one-time password. | Shown once. | |
| 5 | New colleague | Signs in, chooses a password, registers TEST Joseph. | Works as reception. | |
| 6 | New colleague | Tries a page of the pharmacy by its address. | **Refused.** | |
| 7 | Head of department | Opens the activity log. **(not live yet)** | Own department only. | |
| 8 | Administrator, director | Search the log for the new colleague. **(not live yet)** | Sign-in, registration and the refused page, with the time. | |
| 9 | IT | Ends the job. | The colleague can no longer work. | |

People: ______________ Date: ____________ Demo version: ____________

## At the end of each day

1. Count: how many steps Yes, how many No, how many not tried.
2. Put the bug sheets in order: rate 1 on top.
3. Ask everybody: did anyone see something they should not see? Was any patient mixed up with another?
4. Give the person in charge the list of invented patients. They stay on the demo. Nobody deletes them.
