# Emergency: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/10-emergency.html` (its script, lines 397 to 855), the list in `10-emergency.INTEGRATION.md`, `EMERGENCY-GAPS.md`, and the code in `apps/web/components/dashboards/triage/emergency`, `services/clinical-core` and `services/operations-core`, read on 20 December 2026. **Status:** the drawing decides. Built means the code is written. Everything here was read, not tested.

## Who and why

Six jobs share one workspace. The job: register anyone who arrives at once, put the most urgent first, treat, watch, and send the person on safely. Care is never delayed for payment or papers.

| Job | Does | Built: how the job reaches the workspace |
|---|---|---|
| Emergency reception | Registers arrivals, completes identity. Sees who and when, never the clinical record (Summary, Identity, Documents only) | No menu entry: reception opens its own home |
| Triage nurse | Triage, reassess, escalate | Menu and home |
| Emergency nurse | Care, resuscitation, observation, orders done, stock | No menu entry: opens the ward nurse home |
| Emergency doctor | Treats, orders, decides the outcome | Menu and home |
| Charge nurse | All of it, plus staff, reports, settings | No menu entry: opens the ward manager home |
| Medical director | Confirms outcomes, reviews emergency access, approves settings | No menu entry: opens the director workspace |

The four without a menu entry can only open the pages by address (`/workforce/emergency`). Only the emergency doctor and triage nurse menus carry them (`role-nav.json`).

## The visit, from door to leaving

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Arrive | Reception, triage or charge nurse | New arrival. Only the arrival mode is needed. An unknown person gets a provisional record | Waiting for triage | Triage nurse, charge nurse |
| 2. Triage | Triage nurse, nurse or charge nurse | Complaint, danger signs, responsiveness, readings and priority. The person decides the priority, never the system | Waiting for doctor | Emergency doctor |
| 3. Start treatment | Emergency doctor | The doctor becomes the patient's doctor | In treatment | Emergency nurse |
| 4. Orders | Doctor writes, nurse records done | Laboratory, imaging, medicine or procedure | In treatment | Nurse, and the department asked |
| 5a. Observe | Nurse, doctor or charge nurse | A free bed, a plan and a review time (1 to 1440 minutes) | In observation | Observation beds |
| 5b. Resuscitate | Nurse, doctor or charge nurse | Team leader named, timed entries | In treatment, marked in resuscitation | Doctor, charge nurse, nurse |
| 6. Decide outcome | Doctor only, and not during a resuscitation | Outcome, destination, summary | Leaving: to confirm | Second person |
| 7. Send handover | Nurse, doctor or charge nurse | For an admission or a transfer: what the next team must know | Leaving: to confirm | Receiving team |
| 8. Confirm outcome | Another doctor, or the medical director | Decision checked. An open resuscitation is closed | Left the department, read only | Ward, other hospital, mortuary or home |

**Rules from the drawing**
- Register first; unknown details stay empty. Age is a whole number, 0 to 130. A recorded sex cannot be emptied.
- One open emergency file per person: "This person already has an open emergency file".
- Most urgent first. A patient not triaged counts between the second and third level. Past the target time, the row says "Over target"; before triage the limit is 10 minutes.
- Pain is 0 to 10. A changed priority needs a reason.
- A medicine order for a patient with an allergy needs "I have checked the allergy".
- One patient per observation bed. An admission needs a ward. A death needs the time and cause. A transfer needs the hospital and who agreed.
- The person who decided an outcome cannot confirm it (setting in the drawing, on by default).

**How far it is built**

| Step | Built |
|---|---|
| Arrive | Yes, for an unknown person and for someone already registered. The concern is saved straight after |
| Triage and reassess | Yes, on the shared triage screens, not in the drawn form |
| Start treatment | Different: opens the hand-over screen, where a clinician is assigned, asked, accepts and acknowledges. It does not set "In treatment" |
| Orders and doses | Yes, on the shared prescription, laboratory, imaging and bedside dose screens |
| Observe and resuscitate | Yes |
| Decide and confirm | Yes, on the patient file, by two people. The "Outcomes to confirm" list does not show it (see Hand-offs) |
| Handover to the receiving team | No |

## Other flows

**Waiting patients.** Call, Call again, No answer, and Left without being seen. Leaving unseen needs at least one call and where you looked; the file closes and the charge nurse and doctor are told. First look: "Needs help now" tells triage, charge nurse and doctor at once; "Can wait for triage" is only noted. Built: calling, absent patient and first look are on the shared triage queue, not on the patient file. Left without being seen has a stored code but no button.

**Ambulance pre-alert.** What is coming, from where, minutes to arrival. State: expected, then arrived. In the drawing Has arrived registers the patient from the pre-alert, and everyone's My work shows a red line. Built: recorded, and closed as Arrived or Cancelled; the patient is then registered separately.

**Resuscitation.** Started, timed entries (airway, breathing, circulation, medicine given, reading, other), Ended as Stabilised, Transferred to theatre or intensive care, or Died. Entries are only added; a correction is a new entry. Built. The team leader offered is only the person signed in. "Died" does not record an outcome: the doctor still decides it.

**Observation.** Review with findings and next review time, Change bed, Back to treatment with a reason. A passed review time is shown as Overdue on the bed, on My work and by an urgent message. Built: beds, reviews and return to treatment. The next review time is saved as text inside the note, so nothing turns overdue. The plan is not asked for.

**Second opinion.** Another person gives a priority and a reason. In the drawing it becomes the current priority. Built: recorded as an opinion; the priority in the lists does not change.

**Escalate.** To the emergency doctor or the charge nurse, with what worries you. A red line stays on the file. Built: recorded, and one critical message is sent to the role the hospital has set. The red line on the file follows the triage escalation, not this one.

**Staff.** Assign or change the doctor (doctor, charge nurse) and the nurse (charge nurse). Built: the clinician on the hand-over screen only; no emergency nurse can be assigned.

**Identity.** Edit name, sex, age, telephone, next of kin, allergies; then date of birth and language. A provisional record can be linked to an existing one, saying how identity was checked. Built: name, sex, age, birth date and language. Telephone, next of kin and allergies are kept on their own records and the form says so. Linking is not connected.

**Emergency access to a restricted record.** Doctor or nurse gives a reason; the medical director reviews it: Waiting for review, then Justified or Not justified. Built with the hospital's emergency access: chosen permissions, reason, PIN again, then review by another person.

**Procedure consent.** Procedure, risks explained, who consents (patient, next of kin, or emergency with nobody able), name. Not built here.

**Payment check.** Only for the lowest priorities (P4, P5): fee paid, covered by insurance, to pay later, or sent to social support. It never delays care. Not built here.

**Death and mortuary.** After a confirmed death: belongings seal number, belongings, and the receiving person, who cannot be the sender. Not built here.

**Shift handover.** Waiting, then Accepted. All open patients are attached. Another person accepts. Built, with the first 50 patients.

**Mass casualty.** Normal, Alert, Mass casualty, and back to Normal (Stand down, with a reason). The doctor, charge nurse or director declares. Everyone in emergency gets an urgent message. Built, with a kind of incident and a reason besides.
- Casualties: tag (immediate, delayed, minor, expectant, dead), sex and age if known, then change tag with a reason, record a move (theatre, ward, intensive care, transferred, discharged, died), identify, and open an emergency file. Built: register, change tag (no reason asked), move (no ward or hospital named). Identify and open a file are not connected.

**Stock requests.** Sent, Approved, Picking, Issued or Part issued, Received; or Refused, Cancelled. Whole quantities above zero. Cancel only while Sent or Approved, with a reason. A short receipt needs a reason. Built on the shared stock request pages.

**Settings.** A change is proposed with a reason, then approved or refused by another person. Built, but the reason typed by the user is not asked for.

**Notifications.** Read and unread, by job. Urgent ones cannot be turned off. Built: the shared inbox. Only Escalate sends a message from this workspace.

## Hand-offs: does the next person receive it?

| From | To | In the code |
|---|---|---|
| New arrival | Triage nurse | Yes, in the shared triage queue |
| Triage done | Emergency doctor | Yes, under "Waiting for a doctor", when a priority is recorded |
| Doctor's orders | Laboratory, imaging, pharmacy | Placed on their shared order screens; the receiving lists were not read here |
| Escalate | Doctor or charge nurse | Sent to the inbox of the set role |
| Shift handover | Next shift | Yes, in the list of waiting handovers |
| Stock request | Stock office | Yes, in its request queue |
| Emergency access | Reviewer, director | Yes, in the access review and the director's view |
| Settings change | Second person | Yes, on the settings page, for whoever can open it |
| **Outcome decided** | **Medical director** | **No.** "Outcomes to confirm" reads the ward stay outcomes, not the emergency ones |
| **Outcome decided** | **"Leaving: to confirm" lists** | **No.** That chip needs a stage nobody records |
| **Admission or transfer** | **Ward or other hospital** | **No.** Nothing is sent; the ward is not told |
| **Death** | **Mortuary** | **No.** No send button, and no signed death confirmation is created |
| **Pre-alert** | **Doctor, nurse** | **No.** Shown only on New arrival, which they do not have |
| **Mass casualty declared** | **Everyone in emergency** | **Partly.** A red line on this workspace's My work; no message, so other homes stay silent |
| **Casualty** | **Emergency file** | **No.** Not connected |
| **First look, arrival, order, resuscitation started** | **The jobs named in the drawing** | **No message.** The lists and counts update instead |

## Printed sheets

Drawn: patient list, emergency register, deaths register, casualty list, casualty card, major incident report, shift handover, arrival slip, triage sheet, emergency record, wristband, laboratory, imaging and medicine requests, stock requisition, consent form, belongings and custody form, and one outcome sheet by type: discharge summary, admission summary, transfer letter, death record, left against advice with a signature. Each has a preview, a paper size (A4, A5, 80 mm) and a DUPLICATE mark on a second print. Lists export to CSV.

Built: all except the consent form, the belongings form and the five outcome sheets. The triage sheet shows no name of who took the readings. The emergency record lists open orders but also carries an old line saying orders are not recorded.

## Who emergency depends on

| Gives to | Gets from |
|---|---|
| Laboratory, imaging, pharmacy: orders | The same: results and medicines |
| Wards: admitted patients (drawn, not connected) | Reception: emergency visits, pay later |
| Mortuary: the deceased and belongings (drawn, not connected) | Ambulance crew: pre-alert, by phone, typed by staff |
| Stock office: requests | Stock office: goods to receive |
| Medical director: outcomes and accesses to review | Cashier: answer on payment (drawn only) |
| Records office: provisional identities to complete | Registry: existing patient records |

## Settings an administrator must choose

| Setting | Install default |
|---|---|
| Observation beds | OBS 1 to OBS 4 |
| Arrival modes | Walk-in, ambulance, private vehicle, police, referral, other |
| Common concerns | Empty |
| Longest pre-alert | 600 minutes |
| Settings change needs a second person | Yes |
| Priority levels and their names | None: clinicians set and approve them in the priority policy |
| Who receives an escalation to the doctor, and to the charge nurse | Role DOCTOR, and role EMERGENCY_NURSE |
| Reception's emergency visit does not wait for the cashier | No |
| PIN asked again for emergency access | Yes |

Always on: care is never delayed for payment or paperwork, and emergency access is reviewed afterwards.

## Built differently, on purpose

- Triage, reassessment, orders and doses open the shared screens, which keep their own safety checks.
- The second person for an outcome cannot be switched off: the service and the database refuse the author.
- After an outcome is decided, only documents or a corrected outcome can be added. In the drawing the file stays open until it is confirmed.
- A pre-alert can be cancelled. Declaring an incident also asks the kind and a reason.
- Attached files are really stored; the drawing only names them.

## Not built yet

- The broken hand-offs above: outcomes to the director, ward or hospital handover, mortuary, pre-alert to the doctor and nurse, casualty to a file.
- Menu entries for the emergency nurse, charge nurse, emergency reception and medical director.
- Procedure consent, payment check, link to an existing record, assign a nurse, left without being seen.
- Review time, overdue mark and plan for observation. Target times: lists use fixed 30 and 60 minute marks, not the hospital's times.
- The "In treatment" state is set only by Back to treatment, so the filter misses patients whose treatment has started.
- "Arrivals by mode" has no source: no screen or service records that event. The arrival form uses its own fixed mode and concern lists, not the settings.
- The settings page shows the second person for an outcome as off, although it is always enforced. Emergency access used is not listed in Reports; a button opens the review.
- The patient list leaves the concern empty, and searching by concern finds nothing.
- Ward or destination, time and cause of death, receiving hospital and who agreed are not checked when deciding an outcome.
- From `EMERGENCY-GAPS.md`: priority names and times are samples for the clinicians; paper printing, phones, accessibility and French remain to be checked.
