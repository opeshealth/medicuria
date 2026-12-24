# Testing guide for hospital staff

For the testing days after the release of 23 December 2026. One table per job, then one patient from the door to going home.

## Before you start

1. **Ask the person in charge two things:** which address to use, and whether the new version is there. Without the new version, leave out every step marked **N** and write "not there yet".
2. **Use the test system and invented patients only.** Test on the hospital's real system only if the owner has agreed in writing.
3. Give every invented patient the family name **TEST**: TEST Amina, TEST Paul. Leave the telephone number empty, so that no message goes to a real person.
4. Use your own sign-in. Never write a password or a PIN on this paper.
5. Tick ☐ only if you saw it happen. If not, leave it empty and fill in a [bug sheet](BUG-SHEET.md). Two tries, then go on.
6. **If a real patient needs you, stop testing.** For anything critical in real work, always telephone too.

Button names were taken from the program. If a name on your screen is different, write that down as well. Passing these tests is not a medical or legal approval.

**N** = new in this release.

## Everyone

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | Sign in with your staff ID and your PIN or password | Your own home page opens, with your name | ☐ |
| 2 | Press **FR**, then **EN** | All words change | ☐ |
| 3 | Open your page on a phone | Everything fits; no pushing sideways | ☐ |
| 4 | Open a patient or a record, then look at the address at the top. **N** | No long number and no patient's name | ☐ |
| 5 | Your name, **Print lists**, open one, **Print** | Letterhead, reference and QR code. An empty list says so | ☐ |
| 6 | Save something, then reload the page | It is still there, once | ☐ |
| 7 | Your name, **Lock screen** | The page is hidden until you sign in again | ☐ |

## Reception

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | **Register patient**, leave the type of identity document empty, save | Refused: the type is needed | ☐ |
| 2 | Choose a type and save | Registered, with a patient number such as SPH-0000123. **N** | ☐ |
| 3 | Register the same name and birth date again | A warning shows the possible same person | ☐ |
| 4 | Search by the patient number. **N** | The right patient is found | ☐ |
| 5 | **Arrivals**, add the patient, **Send to cashier** | The patient waits for the cashier | ☐ |
| 6 | Add another patient as an emergency who pays later, with a reason | Goes to triage without paying | ☐ |
| 7 | Try to open a doctor's notes | Refused | ☐ |

## Triage nurse and ward nurse

The bedside steps are under "Ward".

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | **Triage queue**: open an ordinary patient who has not paid | "Waiting for payment at the cashier"; triage cannot start | ☐ |
| 2 | Open the emergency patient | Triage starts at once | ☐ |
| 3 | Type a temperature of 400 | Refused or questioned | ☐ |
| 4 | Enter normal readings and a priority, then sign | The patient is in the doctor's queue | ☐ |
| 5 | Record an allergy during triage. **N** | The doctor sees it, or the card asks you to record it | ☐ |
| 6 | Register an emergency without a name | The assessment opens at once | ☐ |
| 7 | Enter a dangerous reading and press **Escalate** | A clear warning; the doctor is told | ☐ |

## Doctor

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | **Patient queue** | Emergencies come first | ☐ |
| 2 | **Consult** | The right patient; readings and allergies are visible | ☐ |
| 3 | Look at the page. **N** | Note, tests, scans and medicines are on one page | ☐ |
| 4 | Write a note, save, reload | The note is still there | ☐ |
| 5 | Ask for one laboratory test and one X-ray, reload | Both are still there and waiting | ☐ |
| 6 | Prescribe a medicine: dose, times a day, days | It is sent to the pharmacy | ☐ |
| 7 | Prescribe a medicine the patient is allergic to. **N** | A warning; you must give a reason to go on | ☐ |
| 8 | When the result is ready, press the bell. **N** | It opens the result of the right patient | ☐ |
| 9 | Mark the result as reviewed | It leaves the list to review | ☐ |
| 10 | **Sign and finish** | The patient leaves your queue. The signed note cannot be changed, only corrected with an addition | ☐ |

## Laboratory

Two people are needed.

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | **Samples**: try an ordinary patient who has not paid. **N** | Refused: send the patient to the cashier | ☐ |
| 2 | Try an emergency patient who has not paid. **N** | Not stopped | ☐ |
| 3 | After payment, collect and receive the sample | It is in the **Worklist** | ☐ |
| 4 | Enter the result | It waits for validation | ☐ |
| 5 | Try to validate your own result | Refused, unless the hospital has changed this setting | ☐ |
| 6 | The second person validates and releases | The doctor is told once. **N** | ☐ |
| 7 | Enter a critical value | Marked critical; the doctor is told at once. **N** | ☐ |
| 8 | Print the report | Letterhead, right patient, normal ranges | ☐ |

Step 5 needs a second person who is registered to validate results. Step 7 needs the hospital's critical limits. Ask the person in charge if they are entered.

## Imaging

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | Check in an ordinary patient who has not paid. **N** | Refused: send the patient to the cashier | ☐ |
| 2 | Check in an emergency patient who has not paid. **N** | Not stopped | ☐ |
| 3 | After payment, check in the ordinary patient | You confirm name, birth date, examination and side | ☐ |
| 4 | Look at the safety questions | Pregnancy is asked where it matters | ☐ |
| 5 | Record that the examination is done | It waits for the report | ☐ |
| 6 | Radiologist: write, verify and release the report | The doctor is told once. **N** | ☐ |
| 7 | Print the report | Letterhead, right patient, right side | ☐ |

## Pharmacy

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | **Prescription Queue**: try to hand over to an ordinary patient who has not paid. **N** | Refused: send the patient to the cashier | ☐ |
| 2 | Try an emergency and an admitted patient. **N** | Not stopped | ☐ |
| 3 | After payment, compare your screen with the doctor's | Same patient, medicine, dose, times and days | ☐ |
| 4 | Prepare, then **Hand over** without the identity check | Refused until it is filled in | ☐ |
| 5 | Fill it in and hand over | The label says how to take the medicine | ☐ |
| 6 | Look at the stock of that medicine | It went down by what you gave | ☐ |
| 7 | Choose an expired batch | Refused, with the reason | ☐ |
| 8 | Take back a medicine. **N** | You are asked for the patient and its condition | ☐ |

## Cashier

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | Try to take cash before opening your shift | Refused | ☐ |
| 2 | **My shift**, **Open shift**, enter the cash in the drawer | The shift is open in your name | ☐ |
| 3 | **Cashier desk**: find the patient, take the fee | A receipt with name, amount and QR code | ☐ |
| 4 | Press the payment button twice quickly | One payment only | ☐ |
| 5 | After the doctor's orders, look again. **N** | Test, scan and medicine are there, each once, with a price | ☐ |
| 6 | Open the emergency patient's account | The amounts are owed; care was not stopped | ☐ |
| 7 | **Check a document**: enter the receipt number | It says the receipt is real | ☐ |
| 8 | Close the shift | The total equals what you took; a difference is shown | ☐ |

## Ward

| No. | Who | Do this | This must happen | OK |
|---|---|---|---|---|
| 1 | Ward manager | Give a bed to a patient the doctor wants to admit | The bed shows this patient only | ☐ |
| 2 | Nurse | **Vital signs**: record, then reload | Saved, with your name and the right time | ☐ |
| 3 | Nurse | **Medication round** | The medicine is due at the right time; nobody asks for payment | ☐ |
| 4 | Nurse | Give the dose, then try to give it again | Recorded once; the second is refused or "too soon" | ☐ |
| 5 | Nurse | Record a dose not given | It asks for the reason | ☐ |
| 6 | Two nurses | One writes the **Handover**, the other accepts | Only the named colleague can accept | ☐ |
| 7 | Ward manager | After a discharge, look at the bed | To be cleaned first, then free | ☐ |

## HR

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | **Staff account requests**: open the request IT made | Name, department and job are right | ☐ |
| 2 | Approve it | IT is told | ☐ |
| 3 | Add an invented staff member in Laboratory. **N** | The staff ID starts with the letters of that department | ☐ |
| 4 | Ask for leave for the invented person | It waits for a decision | ☐ |
| 5 | Try to approve your own leave | Refused | ☐ |
| 6 | Print the employee list | Letterhead, right names | ☐ |

## IT

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | **Staff accounts**, **New account**: an invented receptionist | It waits for HR | ☐ |
| 2 | Try to approve it yourself | Not possible | ☐ |
| 3 | After HR's approval, give the one-time password | Shown once only | ☐ |
| 4 | Let the "new colleague" sign in | A new password must be chosen; only reception's menu shows | ☐ |
| 5 | Change a small setting with a reason, then put it back | The history shows both changes and your name | ☐ |
| 6 | **Service health** and **Backups** | Each part has a state; the last backup has a date | ☐ |
| 7 | **Activity log**: find your own steps. **N** | They are there, with your name and the time | ☐ |

## Director

| No. | Do this | This must happen | OK |
|---|---|---|---|
| 1 | Open the home page | Compare two figures with what was really done | ☐ |
| 2 | **Staff**: press the tabs of the departments. **N** | Each tab shows the people of that department | ☐ |
| 3 | **Approvals**: open one and decide | The person who asked sees the answer | ☐ |
| 4 | **Money** | The payments equal the cashier's total | ☐ |
| 5 | Open two actions to follow, press **Mark done** on the second. **N** | The second is closed, not the first | ☐ |
| 6 | **Activity log**: follow one TEST patient. **N** | You see who did what, and when | ☐ |
| 7 | Release a discharge without payment, with a reason | The patient may leave; the money is still owed | ☐ |
| 8 | Print a report | Letterhead; same figures as the screen | ☐ |

# One patient, from the door to going home

**Patient:** TEST Amina. **People:** reception, cashier, triage nurse, doctor, laboratory (two), imaging, pharmacy, ward manager, ward nurse, director.

One person reads aloud and ticks. If a step fails, write it down, and note where the visit stopped. This walk matters most: in the last automatic test, the ordering and prescribing steps (6 and 12) did not finish.

| No. | Who | Does | This must happen | OK |
|---|---|---|---|---|
| 1 | Reception | Registers TEST Amina, sends her to the cashier | She has a patient number | ☐ |
| 2 | Triage nurse | Tries to start | Not possible before payment | ☐ |
| 3 | Cashier | Takes the consultation fee | Receipt; the nurse can start | ☐ |
| 4 | Triage nurse | Readings, allergy, priority, signs | She is in the doctor's queue | ☐ |
| 5 | Doctor | Opens the consultation, writes a note | Right patient, readings and allergy visible | ☐ |
| 6 | Doctor | Asks for a blood test and an X-ray | Laboratory, imaging and cashier have them | ☐ |
| 7 | Laboratory, imaging | Try before payment | Both refused. **N** | ☐ |
| 8 | Cashier | Takes the payment for both | Both now show as paid. **N** | ☐ |
| 9 | Laboratory | Sample, result; the second person validates and releases | The doctor is told. **N** | ☐ |
| 10 | Imaging | Examination, report, release | The doctor is told. **N** | ☐ |
| 11 | Doctor | Opens both from the bell | Right patient, right results | ☐ |
| 12 | Doctor | Prescribes a medicine to take home | The pharmacy has it | ☐ |
| 13 | Pharmacy | Tries to hand over before payment | Refused. **N** | ☐ |
| 14 | Cashier, pharmacy | Payment, then handing over | Label is right; stock went down | ☐ |
| 15 | Doctor | Decides to keep her: asks for admission | The ward has the request | ☐ |
| 16 | Ward manager | Gives a bed | The bed shows TEST Amina | ☐ |
| 17 | Doctor, pharmacy | Prescribe and prepare a ward medicine | **Not** stopped for payment | ☐ |
| 18 | Ward nurse | Gives the dose, writes the handover | Recorded once, with the name and time | ☐ |
| 19 | Doctor | Signs the discharge | It waits for the cashier while money is owed | ☐ |
| 20 | Cashier | Opens the account | Everything is there, each thing once | ☐ |
| 21 | Cashier, or director | Takes the payment, or releases with a reason | She may leave | ☐ |
| 22 | Ward manager | Looks at the bed | To be cleaned, then free | ☐ |
| 23 | Director | Opens the activity log | All steps, with names and times. **N** | ☐ |
| 24 | Everyone | Compares the papers | Same name, birth date and number everywhere | ☐ |

**Do it once more with TEST Paul as an emergency who pays later.** Nobody may stop him for money at the laboratory, imaging or the pharmacy. At the end, everything he received must be on his account.

Date: ____________ Version: ____________ Stopped at step: ____________

## At the end of the day

1. Count: ticked, not ticked, not tried.
2. Put the bug sheets that stop care on top and give them to the person in charge at once.
3. Did anyone see something they should not see? Tell the owner directly, not in a public place.
4. Hand in the list of invented patients. Do not delete them.
