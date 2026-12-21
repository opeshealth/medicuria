# Wards and maternity: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/14-wards-maternity.html` (lines 577 to 966 and 1147 to 1172), its screen and form list `14-wards-maternity.INTEGRATION.md`, the open points in `WARDS-GAPS.md`, and the code in `D:/Medicuria`, all read on 20 December 2026. **Status:** the drawing decides. "Built" means the code was read, not tested. Other people were changing code the same day, so a line number may move.

## Who and why

Five roles share this account. The job: give each admitted patient a bed, watch and treat them, move or discharge them safely, and follow a woman from pregnancy to the care of her newborn.

| Role | Does | Does not |
|---|---|---|
| Ward nurse | Gives a bed, observations, medicines, care plan, tasks, notes, fluids, accepts transfers, writes the handover | Certify a death, prescribe, plan a discharge |
| Ward manager | Beds, nurse assignments, authorises discharges, ward access, settings | Take observations, give medicines |
| Ward doctor | Requests admission, prescribes, rounds, plans or authorises a discharge, certifies a death. Also antenatal care and labour | Give medicines, clean or close a bed |
| Midwife | Everything the nurse does at the bedside, plus antenatal care, labour, birth and newborn care | Give a bed from the admissions list, authorise a discharge |
| Admissions clerk | Requests an admission, gives a bed, issues the newborn record number | See observations, medicines or notes: only Summary, Documents and History |

**Who takes the vital signs?** On the ward, the ward nurse, the midwife or the doctor. The ward manager and the clerk cannot.

## The stay, from request to leaving

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Request | Clerk, doctor or midwife | Patient, ward, doctor and reason | Waiting for a bed | Manager, clerk, nurse |
| 2. Give a bed | Clerk, manager or nurse | A free bed of that ward and a nurse. The bed becomes Occupied | On the ward | Named nurse |
| | Clerk, doctor or manager | Or cancel the request, with a reason | Cancelled | |
| 3. Look after | Nurse, midwife, doctor | Observations, medicines, care plan, tasks, notes, fluids | On the ward | Next shift, doctor |
| 4. Plan the discharge | Doctor | Date, going to, summary, medicines, follow-up, results awaited | Discharge to authorise | Doctors and manager |
| 5. Authorise | Another doctor or the manager | Authorise, or send back with what is missing | Left, or On the ward again | Bed: To clean |
| 6. Clean | Nurse or manager | Cleaned and ready | Bed: Free | Next patient |

**Rules from the drawing**
- One open admission per patient, one patient per bed. A bed taken meanwhile is refused.
- The person who planned a discharge cannot authorise it. If results are awaited, someone must confirm they will be followed.
- A discharge date cannot be in the past.
- A freed bed always goes to cleaning first. An allergy stays in red at the top of the record.

**Built:** the request is saved on the patient's open visit. Approval, choosing the bed and assigning it are separate steps on other pages, and consent and a ward permission are needed. The plan and the two-person rule are kept by the service. See the broken hand-offs for what does not join up.

## Beds

Free, Reserved (a transfer is waiting), Occupied, To clean, Out of use. Only a free bed can be taken out of use, with a reason; it can be returned. The manager adds beds and may mark one for isolation.

**Built:** bed board, add a bed, out of service and back, a cleaning mark and an isolation mark. No Reserved state was found for a transfer.

## Observations and alerts

| Step | Who acts | What happens | Next state |
|---|---|---|---|
| 1. Record | Nurse, midwife, doctor | Pressure as 120/80, pulse, breathing, temperature, SpO2. All five are needed | Saved |
| 2. Alert | System | Fever, low oxygen, pulse or breathing outside the limits tells doctor and nurse, urgently | Not acknowledged |
| 3. Acknowledge | Someone else than the person who measured | | Acknowledged |
| 4. Act | Nurse, midwife, doctor, manager | Write what was done | Action recorded |
| Any time | | Escalate | Sent to the on-duty team |

**Escalate a worry** is separate: nurse, midwife or doctor writes what worries them. The doctor and manager are told and the words stay in red on the record.

**Built:** five readings are saved and sent for verification. SpO2 is not saved by this form; the page says so and opens the vital signs page after five seconds. The alert card with Acknowledge is not on the ward record.

## Other bedside work

| Flow | Steps and rules |
|---|---|
| Medicines | Doctor prescribes (allergy tick if there is one) and may stop with a reason. Nurse or midwife records Given, Refused, Not available or Held. Given needs the five checks; anything else needs a reason. Built: the buttons open the Orders page and the medicines round |
| Care plan | Need, goal, actions, review date. Then Goal met, Continue or Change the plan. Built: needs approval by another person before it counts |
| Tasks | To do, then Done or Not done with a result. Built, under the first active task policy |
| Rounds and notes | The doctor writes a ward round, the nurse a note. Built: saved as a round with every bedside check marked not done |
| Fluids | In or out, what, 1 to 5000 mL, with a running balance. Built |
| Precautions and diet | Precautions, diet, resuscitation status, allergies. Only a doctor changes the resuscitation status. Built |
| Nurse assignment | The manager names a nurse per patient and sees the load. Built: per ward or bed, for a shift |
| Transfer | A free bed and a handover note. The bed is Reserved. Another person at the receiving ward accepts; the old bed goes to cleaning |
| Left against advice | Doctor writes the risks explained. The patient leaves, the bed goes to cleaning. Built: a second person confirms |
| Death | Time and cause. Only a doctor certifies; the manager is told, the bed goes to cleaning |
| Files | Attach to the stay. Built, in the document store |

## Maternity, from pregnancy to newborn

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Register the pregnancy | Midwife or doctor | Age, pregnancies, births, due date, blood group. Births must be fewer than pregnancies. One open pregnancy | Open | |
| 2. Antenatal visit | Midwife or doctor | Weeks 4 to 44, pressure, weight, fundal height, fetal heart, advice, next visit in the future. HIV and risk kept as background | Open | Next visit |
| 3. Admit in labour | Midwife or doctor | A maternity bed and the state of the membranes. The admission is made if there is none | In labour | Labour ward |
| 4. Readings | Midwife or doctor | Time, dilation 0 to 10, fetal heart, contractions, pressure. Drawn on the partograph with an alert line. Fetal heart outside 110 to 160 is urgent | In labour | Doctor, midwife |
| 5a. Call for caesarean | Midwife or doctor | The indication | Sent to theatre | Doctor, theatre |
| 5b. Birth | Midwife or doctor | Time, how, outcome, sex, weight, Apgar 1 and 5, blood loss, placenta, perineum | Delivered | |
| 6. Danger check | System | Blood loss of 500 mL or more, or placenta not complete: "Check the mother now" | Urgent | Doctor, midwife |
| 7. Newborn care | Midwife or doctor | Vitamin K, eye care, breastfeeding, BCG, polio 0, hepatitis B; each with name and time | To do, Done | |
| 8. Checks after birth | Midwife or doctor | Mother, and baby | Listed | |
| 9. Birth notification | Midwife or doctor | Marked sent, and printed. It is not a birth certificate | Declared | Family |

**Newborn record:** the midwife registers and checks mother and tag; then another person, the clerk or manager, issues the record number.

**Built:** all these forms save, and the same danger limits are kept by the service. Differences:
- The birth is timed when it is saved. The form does not ask the time of birth (`MaternityJdbc.java:276`), nor does a reading ask its time.
- Weeks of pregnancy are worked out from the due date, not typed.
- The list of women comes from obstetric episodes. A woman must first be enrolled there (`MaternityDrawn.tsx:330`).
- "How" offers Normal, Assisted and Caesarean instead of Vaginal, Vacuum and Caesarean. Perineum is free text.
- "Blood group not yet known" is not offered.
- After a call for caesarean the woman stays In labour with a mark, so that the birth can still be recorded.

## Ward handover, stock and tests

| Flow | States and rules |
|---|---|
| Ward handover | Written per ward: risks, pending work, changes. Waiting, then Accepted by another person. Shows the ward's patients |
| Stock request | Ward, item, whole quantity, reason. Submitted, then Cancelled, or Issued by the stock office, then Received (never more than asked) |
| Tests, imaging, blood | Doctor orders and sends: New, Sent. Nurse or doctor notes Result received; doctor marks Result reviewed. Cancel with a reason. Built: laboratory orders are sent; imaging and blood are refused here and must be placed on the doctor's Orders page |

**Built for stock:** sending the request and the list. The ward page has no Open, Cancel or Confirm received.

## Printed sheets

Wristband, admission sheet, observation chart, medicine chart, care plan, transfer form, discharge summary, against-advice form, death record, ward handover, stock requisition, antenatal card, partograph, birth notification, baby wristband, admission register, birth register, death register, daily census, and any list. Paper A4, A5 or 80 mm; a second copy is marked Duplicate.

**Built:** the patient sheets, maternity sheets, birth register and lists. The registers page prints only the inpatient list (`WardScreens.tsx:162`).

## Who wards and maternity depend on

| Gives to | Gets from |
|---|---|
| Doctor: alerts, worries, danger signs in labour | Doctor: admission request, prescriptions, discharge decision |
| Theatre: call for caesarean | Theatre: the operation done |
| Receiving ward: patient and handover note | Bed cleaning: bed ready |
| Mortuary: a certified death | Laboratory, imaging, blood bank: results |
| Stock office: requests | Stock office: goods issued |
| Pharmacy, reception, cashier: discharge medicines, follow-up, the bill | Reception or records: the registered patient |

## Hand-offs that do not arrive

Web paths are under `apps/web/components`; service paths under `services/clinical-core/src/main/java/org/medicuria`. Patient safety first.

1. **Call for caesarean to theatre and doctor.** The call is saved and an event is written (`nursing/MaternityJdbc.java:343-345`), but no reader of that event was found. Only the maternity pages show it (`wards-maternity/MaternityDrawn.tsx:369`, `WardsHome.tsx:117`); the theatre pages have nothing about it. The midwife reads "Sent to theatre" while theatre sees nothing. **Until this is fixed, call theatre by phone.**
2. **Danger in labour and after birth to the doctor.** Fetal heart outside limits (`MaternityJdbc.java:244`) and "Check the mother now" (`:292`) also write events with no reader. The doctor sees them only by opening the maternity pages.
3. **Nurse's report of a death to the doctor on duty.** It is saved with an event (`nursing/NurseDeathReportJdbc.java:44-46`). No reader of the event, and no page or route that lists the reports, was found. The form says "This calls the doctor on duty".
4. **Allergy typed on the ward to the prescriber.** "Precautions and diet" saves it as free text of the stay (`InpatientRecord.tsx:109-110`, field `allergies`). Prescribing uses the separate allergy list (`allergy/AllergyJdbc.java:102`). Neither shows the other, and the ward record has no allergy warning at the top.
5. **Ward handover to the next shift.** Writing saves a note to the role NURSE (`WardDialogs.tsx:51`, field `body`). The ward page reads another list, patient handovers (`WardScreens.tsx:66`, field `situation`), and so does the nurse's page (`nursing/NursingWorkbench.tsx:375`). Only reception's pages read the notes. The written handover is not shown to the next nurse. "Record action" uses the same path (`WardDialogs.tsx:86`), and does not change the alert.
6. **Bed board to the ward record.** The Open button sends `patient` and `bed` (`beds/BedBoard.tsx:432, 506`). The record needs `patientId` and `encounter` (`apps/web/app/workforce/wards/views/[view]/page.tsx:18`, `InpatientRecord.tsx:46`). It opens with no data and no form can save. Opening from Inpatients works.
7. **Transfer from the ward record.** The handover note is sent as `reason` (`InpatientRecord.tsx:96`), but the service accepts only TRANSFERRED or BED_CHANGE (`facility/BedOccupancyJdbc.java:185`), so it is refused. This call would also move the patient at once, without acceptance, and never appear under Transfers.
8. **Accepted transfer to the bed.** Transfers lists only requests waiting for acceptance (`InpatientRecord.tsx:288`). Accepting does not move the patient; the bed move is a separate step on the transfer page (`BedBoard.tsx:353`). After acceptance the patient leaves the list and nothing says a move is due.
9. **Freed bed to cleaning.** Ending a stay or moving a patient does not mark the old bed To clean (`BedOccupancyJdbc.java:149-159, 207`). The old isolation mark stays too. Placing a patient does not check cleaning (`:127-141`), so an uncleaned bed looks free.
10. **Warning limits and task rules.** They are proposed and approved in Ward settings, but no other service reads them (`wardlist/WardObservationSettings.java`, `wardlist/WardTaskRules.java`). Changing the fever limit changes no alert. Nursing tasks follow a different list (`nursing/NursingPolicyJdbc.java`).
11. **Certified death to the mortuary.** "Record a death" on the ward saves an outcome (`InpatientRecord.tsx:81`). The deaths register the mortuary checks reads the doctor's separate death confirmation (`drawn-support/register/connect-mortuary.ts:98`).
12. **Admission request to the clerk.** The clerk's My work says no service lists requests (`WardsHome.tsx:108, 120`), although the list exists (`encounters/EncounterWorklist.tsx:67`).
13. **Discharge planned on the ward.** The proposal is refused unless the doctor already authorised the discharge elsewhere (`facility/AdtWorkflowJdbc.java:180-181`). The plan lines are saved, the patient does not reach "To authorise". The doctor's own discharge does not reach it either (`dashboards/doctor/drawn/DoctorInpatients.tsx`, `signDischarge`).
14. **Discharge medicines and follow-up.** Kept in the plan and read only by the ward record (`InpatientRecord.tsx:558`). No pharmacy or appointment page receives them.
15. **Woman admitted in labour to the bed board.** The bed is typed as text (`MaternityJdbc.java:203-212`). No admission is made and no bed is taken, so the board can show it free.

## Settings an administrator must choose

- Hours between rounds, when a task is late, fever, oxygen, pulse and breathing limits, cleaning before reuse, isolation warning. Two administrators; see hand-off 10.
- Task rules by category, and nursing task policies. Days shown in the list of people who left (30).
- Fetal heart limits (110 and 160), contractions in 10 minutes (5), blood loss alert (500 mL), whether one person may confirm a newborn record (no by default).
- Which role is the doctor on duty. Wards, beds, and who may admit or transfer on each ward.

The limits in the drawing are samples. Clinicians of the hospital set them.

## Built differently, on purpose

- The newborn record opens by itself at a live birth and the service gives the number. The clerk confirms it after the mother and tag check. It is a local number, not a Health ID.
- Patients are chosen from the registry; sex and age are not typed again.
- Ward settings are changed by administrators. The drawing gives this to the ward manager and doctor.
- A nurse reports a death; only a doctor confirms it.

## Not built yet

- Alert card on the ward record: acknowledge, action, escalate, and the red line for a worry.
- Reserved beds, moving a patient on acceptance, and automatic cleaning.
- Imaging and blood orders from the ward, Send, Attach, and noting a result received or reviewed on this page.
- Admission, death and census registers in print.
- Partograph alert line. The page shows dilation as columns only.
- Stock request: open, cancel and confirm received on the ward page.
- Fever and oxygen marks in the Inpatients list. It shows isolation and acuity only.
