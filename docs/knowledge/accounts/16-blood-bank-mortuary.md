# Blood bank and mortuary: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/16-blood-bank-mortuary.html` (register engine, lines 560 to 632; screens, steps and settings, lines 645 to 668), its list of forms `16-blood-bank-mortuary.INTEGRATION.md`, and the code in the folder on 20 December 2026. **Status:** the drawing decides. "Built" means the code is written. All of this was read, not tested. Other people were changing the doctor's pages while this was read.

## Who and why

| Role | The job | Drawn menu, besides My work, Reports, Notifications and Help |
|---|---|---|
| Blood bank technician | Donors, units, requests, compatibility, issue | Donors, Intake and screening, Inventory, Requests, Compatibility, Issue and return, Reactions, Discards |
| Blood bank lead | The second check, release to stock, conclusions | Inventory, Intake and screening, Compatibility, Reactions, Discards, Donors, Settings |
| Nurse | Ask, check at the bedside, transfuse, watch | Requests, Bedside verification, Monitoring, Reactions |
| Mortuary attendant | Receive, keep, move and hand over the deceased | Register, Intake, Storage and custody, Release review, Handover |
| Hospital director | Authorise a release, see reactions | Register, Release review, Reactions, Settings |

Two aims: the right blood to the right patient, traced from donor to bed; and the right body to the right family, with two people agreeing.

## Blood, from request to bedside

In the drawing each page is its own register. The steps below follow one unit through them. The drawing does not move a unit from one page to the next by itself.

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Request | Nurse or technician | Patient, ward, product, number of units, urgency, reason, prescriber | New | Technician |
| 2. Accept | Technician | Accept, or Cannot supply with a reason | In progress, or Refused | Ward |
| 3. Cross-match | Technician | Sample, patient group, unit, result, reserved until | Waiting for a second person | Lead or another technician |
| 4. Second check | A different person | Ticks "I have checked this" | Accepted | Technician |
| 5. Issue | Technician | Unit, patient, carrier, time, transport box | New | |
| 6. Hand over to ward | Technician | Ticks the check | Sent | Nurse |
| 7. Receive on the ward | Nurse, not the sender | Ticks the check | Done | |
| 8. Bedside check | First nurse, then a second | Patient, unit, prescription. Match, or Stop: does not match | Done, or Refused | |
| 9. Transfuse | Nurse | Start time, observations before, volume | In progress | |
| 10. Observe | Nurse | Observations, as often as needed | same | |
| 11. Finish | Nurse | Ticks the check | Done | |
| Any time in 9 to 11 | Nurse | Suspected reaction: stop, then Escalate to doctor, both with a reason | Needs action now, then Closed | Doctor, lead |
| At the end | Technician | Mark fulfilled | Done | |

## The deceased, from arrival to family

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Intake | Attendant | Name if known, sex, from, authorising document, belongings, proof of identity, time | New | |
| 2. Receive the body | Attendant | Ticks the check; or Refuse: document missing, with a reason | Done, or Refused | Register |
| 3. Identify | Attendant | Record identification. Police notified can be added, with a note | Accepted | |
| 4. Move | Attendant | From, to, seal number, condition | Waiting for a second person | Receiver |
| 5. Receiver confirms | Another attendant, or the director | Ticks the check | Done | |
| 6. Ask for release | Attendant | Claimant, relationship, identity document, death certificate number, police or court clearance, fees receipt | Waiting for a second person | |
| 7. Check the documents | Attendant | Ticks the check | In progress | Director |
| 8. Authorise | Director, not the checker | Authorise, or Refuse with a reason | Accepted, or Refused | Attendant |
| 9. Hand over | Attendant | Release reference, recipient, belongings returned, witness, time, then Sign | New, then Done | Family |

## The rules

**From the drawing**
- A step marked for a second person is refused to whoever did the step before: "Another person must do this."
- A required field left empty: "Fill in: ...". A check not ticked: "Tick the confirmation."
- Refusing, holding, discarding and correcting need a written reason. History is only added to.
- New units stay in quarantine until every test is recorded and checked.
- Always on, not settings: two people at the bedside, and a second person for every release from the mortuary.

**Added by the service**
- A unit cannot be reserved without a verified patient group, a hospital compatibility rule and, where the rule asks, a verified cross-match for that patient and unit. This is checked again at issue and at the start.
- The person who receives an issued unit is another person, on shift.
- A wrong patient or bag at the bedside is recorded and blocks the unit until it is returned.
- A transfusion with an open reaction cannot be finished. The reviewer is not the reporter.
- Transfusion consent is needed for a request (a setting, on by default).
- Receiving a body is refused when every cold place is taken. A handover needs an authorised release, and only one handover per release.
- The person who asked for a release cannot authorise or refuse it.

## Other flows

| Flow | States | Built |
|---|---|---|
| Donors | New, In progress (fit to give), Done (bag collected), or Refused | Yes, with corrections. Age and haemoglobin limits are settings. The answers to the questions are kept but not judged |
| Intake and screening | Held, Waiting for a second person, Done (in stock), or Refused | Receive on the drawn page. Results and release only on the older working screen |
| Inventory | Accepted, Needs action now, Held, Closed. Hold, Put back in stock (second person), Discard | Add a unit on the drawn page. Hold and discard on the working screen. **A held unit can never go back to stock** |
| Return | Return unused, then Check return condition by the technician | Working screen, two different people |
| Reactions | Open, In progress (investigation), Closed (conclusion by the lead) | Report on the drawn page. Review on the working screen, in one step: there is no "investigation started" |
| Discards | Waiting for a second person, then Done with a witness | **One person discards. No witness is asked** |
| Reservation | Release the reservation, with a reason | Working screen, no reason asked |
| Correct details | Any register, with a reason | Donors only |
| Attach a file | Any register | Blood registers only. The mortuary registers have none |
| Settings | Changed, then approved by a second person | Blood bank yes. The mortuary page is not connected |
| Notifications | New, Read. Urgent ones cannot be turned off | Blood bank: the person's shared inbox. The mortuary menu item has no page in its own area |

The "working screen" is the older full page, one button away on each connected register.

## Hand-offs: does the next person receive it?

| From | To | In the code |
|---|---|---|
| Doctor's request | Technician | Yes, on the Blood requests page. **Partly:** haemoglobin, consent and the needed-by time are not shown, and nothing appears on My work |
| Request | Reservation and issue | **No, in practice.** See 3 below |
| Technician's refusal | Doctor | Being added now in the doctor's pages (`ReturnedWork.tsx`, not yet committed) |
| Ward request | Ward list | Yes, product, units and state |
| Cross-match | Second person | Yes, on the page and on the lead's My work |
| Verified cross-match | Reservation | By hand: the drawn form does not reserve the unit |
| Issued bag | Nurse | Yes, in the ward round and in Bedside verification, until the list limit in 1 below |
| Bag received on the ward | Technician | **No.** That step does not exist |
| First bedside check | Second nurse | Yes, the count of passed checks |
| Reaction | Blood bank | Yes, in the open reactions list |
| Reaction or mismatch | Doctor | **No.** No message and no doctor's list on the web |
| Donor's bag | Unit intake | **No.** The number is typed again |
| Signed death | Mortuary intake | **No.** |
| Asked, checked or authorised release | Director, attendant | On the Release review page, yes. **On My work, no** |
| Authorised release | Handover | Yes, by its REL reference, checked by the service |
| Mortuary fees | Cashier | **No link found** |

**Broken or weak, patient safety first**

1. **New bags disappear from the lists.** Every unit list takes the 200 units that expire first, and used or destroyed units stay in it (`BloodStore.java:108-110`). Once a hospital has more than 200 units on record, a newly issued bag can be missing from the ward round (`NurseTransfusion.tsx:100-103`) and from Bedside verification, and typing its number answers "not found" (`connect-blood.ts:59-66`).
2. **A reaction is not told to a doctor.** The service writes the events `REACTION_ESCALATION` and `BEDSIDE_MISMATCH_ESCALATION` (`BloodStore.java:604, 629`), but no reader was found except the statistics feed. "Escalate to doctor" is drawn; the web step says it is not connected.
3. **A request is not joined to its unit.** The reservation asks for a typed request reference (`BloodBankWorkbench.tsx:543-548`). The service joins the two only when it is the full reference (`BloodRequestStore.java:132-138`); the list shows the first 8 characters (`connect-blood.ts:246`). So the request stays "In progress" after the blood has gone, and Mark fulfilled is refused because it needs an issued request (`BloodRequestStore.java:40-42`).
4. **Intake shows values under the wrong headings.** The register fills five drawn columns with six values (`connect-blood.ts:84-85`): the date is under Component, the product under Blood group, and the blood group under Storage.
5. **A quarantined unit looks as if it waits for release.** Units that failed screening or were put on hold are shown as "Waiting for a second person" with a Release to stock button (`connect-blood.ts:85`). The button is not connected and the service does not allow it, so the unit stays safe, but the words mislead.
6. **The reason of a refusal is hidden.** On the drawn pages every conflict says "This record changed" (`RegisterApp.tsx:254`). An expired unit, an incompatible cross-match and a wrong patient at the bedside all give that same line (`BloodErrors.java:20-25`). A full mortuary, a release not yet authorised and a donor outside the limits are answered as "not allowed" (`OperationsErrors.java`, default).
7. **A finished transfusion still shows "In progress".** The unit keeps its state after Finish, and the page reads only that state (`BloodStore.java:639-643`, `connect-blood.ts:155-156`).
8. **The carrier's name is not accepted.** Issue a unit wants at least 8 characters of a staff reference, not a name (`connect-blood.ts:131-137`). The working screen has a list of names.
9. **The dead are not announced.** The doctor's "Send to mortuary" is saved as words for the family (`DoctorInpatients.tsx:444-446`). The working intake offers only people with separately issued evidence (`MortuaryStore.java:515-526`). The drawn intake starts from empty fields.
10. **My work misses the mortuary's daily work.** It reads the older evidence cases only (`area-homes.ts:59-70, 144`), not the drawn intake, moves, releases and handovers.
11. **The death certificate check can pass silently.** If the list of signed deaths cannot be read, the release is saved without the link and nobody is told (`connect-mortuary.ts:95-102`).

## Printed sheets

Drawn: each list, each register, and one sheet for every record, with paper size, print and a "Duplicate" mark. Built: lists, registers and records with preview; from the working screens also the cross-match sheet, issue slip, reaction report and transfusion record. The first three are marked as working copies, not signed.

## Who it depends on

| Gives to | Gets from |
|---|---|
| Wards and nurses: checked units | Doctors and wards: blood requests, consent |
| Doctors: verified group, cross-match, refusals | Registry: the patient's record number |
| Lead: checks and reactions to conclude | Nurses: bedside checks, observations, reactions, returned bags |
| Families: the deceased and belongings | Doctors: signed deaths (looked up only at release) |
| Director: releases to authorise | Families, police and courts: the documents, on paper |
| Cashier: storage fees (amount shown only) | Cashier: fees receipt number, typed by hand |

## Settings an administrator must choose

**Needed before work can start** (the service refuses without them): approved storage places, accepted result of each screening test for each product, and the compatibility rules. Each is proposed by one person and approved by another.

| Setting | Default |
|---|---|
| Warn before expiry | 7 days (drawing's sample: 5) |
| Keep a reservation for | 24 hours (sample: 48). Shown only; nothing frees the unit by itself |
| Screening tests required | HIV, hepatitis B, hepatitis C, syphilis |
| Shelf life | Whole blood 35 days, red cells 42, plasma 365, platelets 5 |
| Donor limits | Age 18 to 65; haemoglobin 13.0 g/dL for men, 12.0 for women |
| Consent before a blood request | Required |
| Cold places | 6 |
| Daily storage fee | 5000, in the hospital's currency |

Also: which jobs hold each permission, since one person can never do both halves of a check, and which staff may take custody of blood on each shift.

## Built differently, on purpose

- A bedside check records what was scanned. A tick alone is not accepted. The second nurse signs in as herself.
- Cross-match saves two laboratory results, the group and the cross-match. Each needs its second check.
- A reaction from the drawn form is saved as "not yet known" and "not yet graded". The reviewer decides.
- A reaction is reported from a running transfusion only, for the patient the unit is reserved for.
- A donor's age, sex, haemoglobin and answers cannot be corrected after they were accepted.
- Finishing needs the volume given, 1 to 2000 mL.
- Request blood has one more tick: "Transfusion consent obtained".
- The mortuary keeps two sources: the drawn registers and the older cases with issued evidence. Older cases are shown beside the drawn rows, and their steps stay on the working screen.
- An unidentified body can be named by its intake reference (MIN-...) in a move or a release.

## Not built yet

- On the drawn blood pages, these steps open but say "Not connected": Record screening results, Release to stock, Reject unit, Hold, Put back in stock, Discard from the inventory, Release the reservation, Hand over to ward, Receive on the ward, Return unused, Check return condition, Witness confirms, Stop: does not match, Record observations, Finish, Suspected reaction: stop, Escalate to doctor, Start investigation, Conclude, Witness the destruction. The working screens cover most of them. "Receive on the ward", "Put back in stock" for a held unit, "Escalate to doctor", "Start investigation" and "Witness the destruction" exist nowhere.
- Reserving a unit from the drawn cross-match form. A second unit for a joined request once the first has been issued.
- The reason in the Discard register: recorded, but shown empty.
- The mortuary settings page, corrections and attached files.
- The drawn pages for the hand-offs marked No above.
- Not checked: whether the lead, the nurse and the director each reach their own drawn menu here. Only the technician's and the attendant's drawn menus were found in the menu file.
