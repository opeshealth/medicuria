# Theatre: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/13-theatre.html` (lines 397 to 863), its screen list `13-theatre.INTEGRATION.md`, `THEATRE-GAPS.md`, and the code in `D:/Medicuria`, all read on 20 December 2026. **Status:** the drawing decides. "Built" means the code is written on both sides, the screen and the service. Everything here was read, not tested. Procedures, rooms, scores and steriliser values in the drawing are samples for the hospital to set.

## Who and why

Six roles share this account. The job: bring the right patient, prepared and consented, to a ready room with sterile instruments, record what was done, and hand the patient over to a named person who accepts.

| Role | Does |
|---|---|
| Surgeon | Books, moves and cancels, records consent, writes and signs the operation record, changes the settings |
| Theatre nurse | Confirms the patient ready, runs the three safety checks, counts, moves the patient in and out, releases a steriliser load |
| Anaesthetist | Assesses before, records readings, medicines, events and times, confirms a consent exception |
| Recovery nurse | Observes, scores, sends the handover |
| Sterilisation technician | Cleans, packs, sterilises, issues and takes back instrument sets; tests the machines |
| Ward manager | Books, follows readiness, accepts the patient back |

## The operation, from booking to the ward

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Book | Surgeon or ward manager | Patient, procedure, side, surgeon, room, date, time and priority: Planned, Urgent or Emergency | Booked | Theatre nurse, anaesthetist |
| 2. Consent | Surgeon | Given by the patient or next of kin, with what was explained; or an emergency exception with the reason | same | |
| 3. Assess | Anaesthetist | ASA I to V, airway, last food, planned anaesthesia | same | |
| 4. Tests and blood | Nurse or surgeon | Results seen, blood reserved | same | |
| 5. Reserve a set | Nurse, or the technician who issues one | A sterile, in-date set that no other open case holds | same | |
| 6. Confirm ready | Theatre nurse | Four ticks: wristband, fasting, jewellery removed, site marked | Ready for theatre | Theatre |
| 7. Sign in | Theatre nurse | Seven points, before anaesthesia | same | |
| 8. Enter | Nurse or anaesthetist | The patient enters; the reserved sets become Issued | In theatre | |
| 9. Time out | Theatre nurse | Six points aloud, before incision | same | |
| 10. Operate | All | First count, readings, medicines, events, times, specimens, implants, operation record | same | |
| 11. Closing count and Sign out | Theatre nurse | Counts must agree, then five points | same | |
| 12. Leave | Theatre nurse | The sets become Used: to clean | In recovery | Recovery nurse, sterilisation |
| 13. Observe | Recovery nurse or anaesthetist | Aldrete score 0 to 10 and a note, repeated | same | |
| 14. Hand over | Recovery nurse or anaesthetist | Receiver, destination, and the four SBAR parts | Waiting | Ward |
| 15. Accept | Ward manager | Accept the patient | Completed | Ward |

Before step 8 the surgeon may Reschedule, with a new date, time, room and reason, or Cancel, with a reason from a list. The drawing still shows both buttons while the patient is in theatre.

**Rules from the drawing**
- Two cases cannot overlap in one room. An emergency may. A past date is refused.
- Confirm ready stays closed while consent, the anaesthesia assessment or a sterile set is missing. The screen names what is missing.
- The three checks go in order, and every point must be confirmed. The first needs a patient who is ready.
- Sign out is refused when a count is missing or wrong. The right count is: before, plus added, equals after. A wrong count alerts the surgeon, the nurse and the anaesthetist.
- The patient cannot leave without the sign out and the operation record.
- A consent exception is only for an emergency. A second person confirms it.
- A known allergy is shown at the top of the case and must be ticked before each medicine.
- Handover needs an Aldrete score of 9 or more (sample).
- Blood pressure is written 120/80. Anaesthesia entries are only added; a correction is a new entry.

**Built:** the whole path has a screen and a service behind it. The database also holds the main gates: site and consent at readiness, the three checks, counts present, outcome, recovery criteria, score, and a named receiver on shift. The differences are listed further down.

## Instrument sets and sterilisation

| From | Action | To |
|---|---|---|
| New set | Name and pieces, 1 to 500 | Used: to clean |
| Used: to clean | Record cleaning: method, visibly clean and dry | Cleaned: to pack |
| Cleaned: to pack | Record packing: the count equals the set list, indicator placed | Packed: to sterilise |
| Packed | Start a cycle | In steriliser |
| In steriliser | Load released | Sterile: ready, with an end date |
| In steriliser | Load failed | Used: to clean |
| Sterile: ready | Issue to theatre, for a case | Issued to theatre |
| Issued | Receive back: complete, piece missing or damaged (say which) | Used: to clean |
| Sterile or Issued | Load recalled | Held: do not use |
| Held | Send back to cleaning | Used: to clean |

**Cycle:** Running, then Waiting for check (temperature, pressure, holding time), then Released or Failed, and Recalled after a release.

Rules: the machine is in service, passed today's test, and has no other cycle running. Another person than the one who started it releases. Release needs a passed indicator, dry and intact packs, and the programme's temperature. A recall needs a reason, holds the sets and lists the patients who received one.

**Sterilisers:** daily test (a fail takes the machine out of service), out of and back to service with a note, weekly biological test (a fail takes it out of service and asks for a recall), maintenance date.

**Built:** every step and every form. An overdue maintenance date also stops a new cycle. The indicator is entered with the values, not at release.

## Other flows

| Flow | States and rules |
|---|---|
| Team | Scrub nurse, circulating nurse, assistant. Scrub and circulating are two people |
| Times | Anaesthesia start, incision, closure, anaesthesia end. They must follow each other |
| Incident on a case | Kind and what happened. Surgeon and theatre nurse are told. Goes to the incident register |
| Specimen | What and from where; it receives a number and a label |
| Implant | Implant and lot or serial number. Goes to the implant register |
| Anaesthesia chart | New (times, pulse, pressure, oxygen, drugs), a note with a reason, attach a file, then Signed by the anaesthetist |
| Stock request | Submitted, then Cancelled, or Issued and Received. Not more received than asked |
| Settings change | Proposed with a reason, then Approved or Refused by a second person |

## Printed sheets

- **From a case:** consent form, anaesthesia assessment, WHO checklist, anaesthesia record, operative summary, count sheet, specimen labels, recovery handover.
- **From the lists:** theatre list, operation register, sterilisation register, implant register, incident register, set label, cycle record, stock requisition, anaesthesia chart.

A case sheet appears only when its record exists. The consent form can always be printed. Built: the list and register sheets, the WHO checklist, the anaesthesia record, the count sheet and the operative summary with the surgeon's signature. See the gaps for the others.

## Who theatre depends on

| Gives to | Gets from |
|---|---|
| Ward: the patient, with an SBAR handover | Doctor: the decision to operate |
| Cashier: the procedure, once started | Maternity: the call for a caesarean |
| Laboratory: specimens (drawn as a label only) | Emergency: a patient sent to theatre |
| Stock office: requests | Ward nurse: the patient prepared |
| Quality: incidents (drawn as a register) | Laboratory and blood bank: results and blood |

## Hand-offs, as read in the code

**Received by the next person**
- Booking to preparation: a booked case shows in the theatre list and in Readiness (`M14Service.java` listCases, `M14Workbench.tsx`), with the same field names.
- Theatre to recovery: the case appears in Recovery when the outcome is recorded.
- Recovery to ward: the named receiver gets it under "Handovers waiting for you" on the Recovery page, with the SBAR text. The receiver confirms identity and repeats the key points. The names match on both sides (`requestId`, `readBack`, `expectedVersion`). Finding the page is the difficulty: see below.
- Theatre to cashier: a started operation becomes a charge (`FolioCaptureWorker.java:164`). A patient booked by an outside reference is not charged automatically.
- A reserved set to its patient: the set, the cycle and the case all show each other.

**Not received, patient safety first**
1. **Recall misses patients.** The technician can issue a sterile set to a case that did not reserve it. The recall, the set page and the case page read only reservations, so that patient is not listed. If the set was reserved for one patient and issued to another, the wrong patient is named (`M14CssdService.java:121`, `:165`, `:223` to `:229`, `:261`).
2. **A correct count can block the patient.** When items are added during the operation, the service accepts before plus added equals after. The screen compares only before and after: it shows an alert and closes the button that ends the operation. A new correct count does not clear an earlier wrong one (`M14Workbench.tsx:598`, `:635`; `M14Service.java:126`).
3. **"Sign in done" is shown to the doctor too early.** The service sends a word such as INCOMPLETE. The doctor's list treats any word as done (`DoctorWorklists.tsx:174`, `doctor.mjs:70`, `M14Service.java:293`).
4. **A caesarean call does not reach theatre.** Maternity says "Sent to theatre", but no case is made and no theatre screen reads the call (`MaternityJdbc.java:334` to `:345`).
5. **The handover text disappears once accepted.** The service returns the accepted handover without the four SBAR parts, but the case page and the printed sheet look for them there and show dashes (`M14Service.java:321`; `M14Workbench.tsx:360`, `:414`).
6. **The ward nurse has no visible way to the acceptance page.** Her menu item opens her own patients. The message she receives has no link to the handover (`role-nav.json`, drawn R06; `PersonalInbox.tsx:23`, `:78`).
7. **Medicines and orders stay in theatre.** Medicines given there and the orders after the operation are read only on the theatre case, not by the ward's medication round or tasks (`M14PeriopService.java:95`, `:116`).
8. **A recall tells nobody.** The recall writes one event for each affected case, but no reader turns it into a message (`M14CssdService.java:352`). The same is true of a new booking, an emergency case, an incident, a wrong count and a load waiting for release.
9. **A specimen does not reach the laboratory.** It stays a line on the case, without an automatic number (`M14Service.java:445`).
10. **A cancelled case keeps its sterile set reserved.** The set is not offered to another case until it expires or is issued by hand (`M14Service.java:272` to `:283`; `M14CssdService.java:244`).
11. **Emergency and the ward's preparation do not arrive.** "Transferred to theatre" is a result word in the emergency record only (`ed-resus.ts:61`). The nurse's "Before theatre" form is not connected.
12. **The time of the readiness check shows a dash.** The service sends `reviewedAt`; the page reads `confirmedAt` or `recordedAt` (`M14Service.java:313`; `M14Workbench.tsx:400`, `:401`).

## Settings an administrator must choose

- **Entered first; the screens stay closed without them:** procedures with their usual minutes, rooms, the points of the three checks, monitoring fields, items to count, recovery criteria, destinations. Emergency reasons are needed for exceptions. One person proposes each and another approves.
- **Rooms and hours:** when lists start (07:30), minutes between two cases (30), whether a second person approves settings (off).
- **Recovery and consent:** score to leave (9), hours to confirm a consent exception (24), days a consent is valid (30).
- **Sterilisation:** programmes, days a set stays sterile (30), daily test required (yes), most pieces in a set (500).
- **Lists:** team roles, incident kinds.
- **On the roster:** who may receive a handover. The receiver must be on shift.
- Theatre is a gated module and must be switched on for the hospital.

Always on in the drawing, never a setting: the WHO checklist, the three counts, and release of a load by a second person.

## Built differently, on purpose

- A booking starts as Proposed. Room and time are given in a second step, which makes it Booked.
- Sign in is done before Confirm ready, because the database asks for it at readiness. The drawing does it after.
- Consent is the reference of the signed form, with a period of validity.
- The second person must confirm a consent exception before the patient can be made ready. The drawing allows the confirmation afterwards.
- A point of the checklist may be "Not applicable", with a note. In an emergency a whole check may be waived when a second person approves.
- Recovery asks for every configured criterion to be met as well as the score.
- The receiver accepts by confirming identity and repeating the key points. A handover can be given to someone else with a reason.
- A set returns to "Used: to clean" when the technician receives it back, not by itself when the patient leaves.
- The signed operative summary is amended only by adding a new version.
- Approval of settings values by a second person is itself a setting, off by default. The drawing always asks for it.

## Not built yet, or not as drawn

- **Reschedule:** the button opens a page whose room and time form is shown only for a Proposed case. A Booked case cannot be moved on screen, though the service allows it.
- **Emergency in a busy room:** the drawing allows it; the service refuses any overlap.
- **Readiness:** the service does not require the anaesthesia assessment or a sterile set. The four ticks are replaced by identity, side and two notes. The lists do not name what is missing; only the case page does, and it does not mention the assessment.
- **Allergy tick** before a medicine is recorded.
- **First count alone:** before and after are entered together, at the end.
- **A failed daily or biological test** does not take the machine out of service or ask for a recall by itself.
- **At release:** the tick for dry and intact packs, and the check of the programme's temperature.
- **Team** can be named only while the patient is in theatre.
- **Next of kin** as the person who consented, and what was explained.
- **Anaesthesia chart:** New chart, signing and attaching a file. The curves are drawn from the readings.
- **Case sheets:** consent form, anaesthesia assessment and specimen labels are closed buttons. The operative summary leaves out blood loss, implants, medicines and items added to the count.
- **Set label and cycle record** print the page on screen, not a label or a letterhead sheet.
- **Held** sets have no filter in the set list; failed and recalled cycles have none in the cycle list.
- **Stock requests** use the shared department page. Theatre's own items are not preset.
- **Blood reserved** is a tick; it does not reserve blood in the blood bank.
