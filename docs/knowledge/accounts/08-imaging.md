# Imaging: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/8-imaging.html` (lines 807 to 1236, with notifications from line 349 and stock requests from line 611), its `INTEGRATION.md`, and the code in the working folder on 20 December 2026: `apps/web/components/imaging-drawn/`, `apps/web/components/imaging/`, the proxy `apps/web/lib/imaging/proxy-policy.ts` and the service `services/clinical-core/src/main/java/org/medicuria/imaging/`.

**Status:** the drawing decides. "Built" means the code is there. Everything here was read, not tested. No clinical approval is claimed.

## Who and why

Imaging receives an order, makes sure the examination is right and safe, takes the images, writes and verifies the report, and gets the result to the doctor. A critical finding is told to the doctor by a person.

| Role in the drawing | Main work | Built |
|---|---|---|
| Imaging reception | Orders on paper, booking, arrival, release, payment status, tariffs | No job of its own. The demo sign-in for it opens the radiographer menu and holds no imaging permission |
| Radiographer | Safety, X-ray and CT scans, dose, machines, stock, own badge | Yes |
| Sonographer | Ultrasound, measurements, first report | A menu exists, no job card |
| Radiologist | Accepts orders, reviews risks, reports, verifies, calls critical findings | Yes |
| Head of imaging | Everything, plus approvals, audit trail and settings | Yes |
| Ordering doctor | Orders, answers, acknowledges, confirms receipt | On the doctor's own account |

## The examination, from order to result

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Order | Doctor, or reception for a paper order or walk-in | Patient, examination, priority (Routine, Urgent, Emergency), contrast, clinical question | New | Radiologist, Request queue |
| 2. Accept | Radiologist or head | Gives the protocol, may change priority or contrast | To schedule | Reception |
| 3. Book | Reception or head | Right kind of room, in service and free, today or later, preparation explained | Scheduled | Patient, by appointment slip |
| 4. Check in | Reception, radiographer or sonographer | Name, date of birth, examination and side confirmed; preparation followed | Arrived | Radiographer or sonographer |
| 5. Safety questions | Radiographer or sonographer | Pregnancy, allergy; for contrast also earlier reaction, creatinine, kidney disease, metformin, consent | Ready, or Review when there is a risk | Scan room, or the radiologist |
| 6. Risk review | Radiologist or head, not the person who ordered | Approve or decline, with a reason | Ready, or Returned | Scan room, or the doctor |
| 7. Scan | Radiographer or sonographer | Machine, identity again, series, images, dose, contrast, rejected images with a reason | To report | Radiologist or sonographer |
| 8. Report | Radiologist; sonographer for ultrasound | Template, technique, findings, impression, measurements, critical or not | Draft, then To verify | A second person |
| 9. Verify | Radiologist or head, not the author | Verify, or return with a reason | Verified, or Draft | Release, or the author |
| 10. Release | Reception, radiologist or head | To the doctor, doctor and patient, or doctor and representative. Collector's name and identity | Released | Doctor and patient |
| 11. Receipt | Ordering doctor | Confirms the result was received | Closed | |

**Built, step by step.**

| Step | In the code |
|---|---|
| 1 | Built. The safety questions are asked here, by the person ordering. An approved question set for that kind of examination must exist, or the order is refused |
| 2 | Built. Whether an order must be accepted before booking is a setting, off by default. The protocol is free text |
| 3 | Different: an existing appointment of the scheduling module is linked. The day view by room is built |
| 4 | Built, with payment before the scan when that setting is on |
| 5 | Different: done at step 1. There is no Ready state |
| 6 | Built. Decline is a dead end, see Hand-offs |
| 7 | Built. The machine, the consumable and a contrast reaction are not saved with the scan |
| 8 | Built, with ultrasound measurements and attached images. An approved report template must exist |
| 9 | Built. The author can never verify, in the service and in the database |
| 10 | Built |
| 11 | Built on the imaging request screen, not on the doctor's own lists |

## Rules from the drawing

- No second open order for the same patient and examination. An obstetric ultrasound is for a female patient. Neither refusal was found in the code.
- Pregnancy is asked for women aged 10 to 55, except for ultrasound.
- Payment before the scan is a hospital setting. It never stops an emergency.
- The result goes to the doctor even when payment is outstanding. Imaging does not take money.
- A critical finding must be handled before release. Drawn: the call is recorded. Built: stricter, the doctor must have acknowledged it.
- A verified report is never edited. A correction is a new version that is verified again.
- An order can be cancelled with a reason until images exist.
- Nobody approves their own settings version, report or risky screening.

## Side steps of an order

| From | Who | Action | To |
|---|---|---|---|
| New | Radiologist or head | Return to doctor, with a reason | Returned |
| Returned | Ordering doctor | Answer and resend | New |
| Scheduled | Reception or head | Reschedule | Scheduled |
| Scheduled | Reception | No show, with what was tried | No show |
| No show | Reception or head | Reschedule | Scheduled |
| Before images | Permitted staff | Cancel, with a reason | Cancelled |
| Verified or Released | Radiologist | Addendum or amendment | A new version, to be verified |

Built: all of these, except that only an amendment exists, not an addendum. A no-show can be recorded only after the booked time.

## Critical finding

| From | Who | Action | To |
|---|---|---|---|
| Not communicated | Radiologist or head | Records the call: person, method, time, read back | Communicated |
| Communicated | Ordering doctor, or another doctor if the setting allows | Acknowledges, with the action taken | Acknowledged |

Built: the alert is raised when the report is signed, with a time limit (30 minutes by default) and an optional role to escalate to. Each call attempt is kept.

## Department work

| Page | Flow |
|---|---|
| Rooms and machines | In service, Restricted, Out of service, with a reason. The head adds a machine |
| Maintenance | Fault report becomes a work order: Open, Planned, Closed |
| Quality checks | Due, then Passed or Failed. A failed check needs an action and restricts the machine |
| Staff dose badges | Worn, Sent for reading, reading entered by the head. Others see only their own |
| Contrast and consumables | Used, Wasted or expired, Counted. Never more than is on hand. Low at or below the minimum |
| Repeat and reject | Why images were repeated: patient moved, positioning, exposure, artefact, contrast timing. Then a review note |
| Radiation dose log | One line for each X-ray or CT |
| Payment and cover | Paid, Insurance cover, Not paid, Sent to cashier |
| Tariffs | View only, and "Ask finance for a change" with a price and a reason |
| Settings versions | Waiting approval, Active, Retired: report templates, screening questions, critical findings. The drawing also has protocols |
| Audit trail | Only added to |
| Stock requests | Draft, Submitted, Approved, Picking, Issued or Part issued, Received; also Rejected and Cancelled |
| Notifications | Read and acknowledge; a critical one needs a note |

Built: the imaging pages exist and read the service. Lists stop at 200 rows. Exceptions are under "Not built yet". Stock requests and Notifications are shared pages.

## Hand-offs: does the next person really receive it?

| From, to | Received? | Evidence |
|---|---|---|
| Order to Request queue | Yes | `ImagingJdbc.java`, list `requests` |
| Risk declared to Screening review | Yes | List `screening` |
| Scan to Reporting queue | Yes | State ACQUIRED, `ImagingDrawnPages.tsx:184` |
| Signed report to Verification queue | Yes | Submitted versions, default case of `ImagingJdbc.list` |
| Order to the cashier's charges | Only when charge capture is configured | `ChargeCaptureWorker.java:36` |
| Returned order to the doctor | **No** | The doctor's order list shows no return (`OrdersPage.tsx:67-80`). The answer form is only on imaging's Request queue (`ImagingDrawnPages.tsx:224`) |
| Declined risk review to the doctor | **No, dead end** | The order stays requested, is in no queue (`ImagingDrawnPages.tsx:114,180-192`) and cannot be resent |
| Verified result to the doctor's home and Results inbox | **No** | The page looks for `request_id` (`doctor.mjs:51`). The service sends `requestId` (`ImagingJdbc.java:172`). Every row is dropped and the list looks empty |
| Doctor's "Imaging requests" tab | **No** | Same cause, `ResultsInbox.tsx:95` |
| Critical finding to the doctor | **Only if the doctor opens the imaging request screen** | The panel is on M12-S01 only (`ImagingWorkbench.tsx:266-268`). The doctor's home drops the row, and its link goes to the verification screen (`DoctorDashboard.tsx:383`) |
| Escalation to the chosen role | **No message** | No reader of imaging events for notifications was found |
| Returned report to its author | **No** | The order stays REPORTED (`ImagingJdbc.java:594-611`). It is in neither the Reporting nor the Verification queue |
| Amendment draft to its author's queue | **No** | The Reporting queue holds only "To report" (`ImagingDrawnPages.tsx:184`) |
| Arrival to the scan room | **Not as drawn** | The scanning list has booked patients whether they arrived or not (`ImagingJdbc.java:1343`) |
| Send to cashier | **No** | The button is disabled (`DrawnExtras.tsx:50`) |
| Price request to finance | **No** | It is saved (`ImagingJdbc.java:1129`); no finance screen reads it |
| Release to the patient | **No** | The release event has no reader (`ImagingJdbc.java:1053`) |
| Contrast used in a scan to the stock count | **No** | Staff must enter it again (`ImagingWorkbench.tsx:617-618`) |

The consultation page and the staff phone app read the right names, so a verified result can be seen there.

## Printed sheets

| Group | Sheets drawn |
|---|---|
| For one order | Imaging request, appointment slip, work label (80 mm), safety screening and consent, radiology or echography report, critical finding record, results handover receipt (A5), image copy release note, radiation dose record, payment notice |
| Registers | Examinations, requests, contrast, radiation dose, critical findings, results release |
| Reports | Daily activity, monthly, turnaround, repeat and reject, machines and quality checks, staff dose statement, stock sheet, tariff list, payment and cover |
| Equipment | Quality check sheet, maintenance report |

The preview offers paper size, language (both, French, English), duplicate, print and export. Built: the order sheets, registers and reports. The order sheets open from the older imaging screen (M12-S01); the page behind "Open" on the drawn lists does not have them. The two equipment sheets were not found.

## Who imaging depends on

| Gives to | Gets from |
|---|---|
| Doctor: report, critical finding, returned order | Doctor: order, answer, acknowledgement |
| Patient: slip, report, image copy | Reception: patient record, visit |
| Cashier: what was ordered | Cashier: receipt number, payment status |
| Finance: price requests | Finance: prices |
| Stock office: stock requests | Stock office: contrast and consumables |
| Audit: every change | Scheduling: rooms and appointments. Image store (PACS): the pictures |

## Settings an administrator must choose

Without these the work stops:

- The module switch and its approval reference. Without both the pages say imaging is not switched on.
- An approved set of safety questions, and an approved report template, for each kind of examination.
- The list of examinations, the imaging rooms and their appointment times.

Rules, with their defaults:

| Setting | Default |
|---|---|
| An order must be accepted before booking | Off |
| A risky screening needs a second person | On |
| Only the ordering doctor may acknowledge | Off |
| Payment before the scan, never for emergencies | Off |
| Sonographer writes first ultrasound reports | On |
| Walk-in without a booking | On |
| Minutes to acknowledge a critical finding | 30 |
| Role to escalate to | None |

Also: critical finding list, image viewer address, image store and worklist addresses, scanner names, patient number issuer, time zone (Africa/Douala), prices and charge mapping, machines, stock items and minimums.

## Built differently from the drawing

The reason was not written down for all of these. The owner decides which stay.

- Safety questions come with the order, not at arrival.
- With walk-in on, a safe order goes straight to the scanning queue, without booking or arrival.
- A second person always verifies. The drawing has a switch for it.
- The doctor may read a verified report before it is released.
- Machines and bookable rooms are two separate lists, so a machine out of service does not stop a booking.
- Payment first asks for the cashier's receipt number.

## Not built yet

- Imaging reception as a job, and a job card for the sonographer.
- My drafts, and Resume.
- The booked time and the ordering doctor's name in the queues; the image count in Studies.
- Technique as its own field; the machine, consumable and reaction of a scan.
- The viewer tools inside Medicuria. The outside viewer opens instead.
- Detail pages with a timeline for machines, maintenance, badges, repeats and tariffs.
- The review note on a repeat, and "return to service" from a work order (it is done on Rooms and machines).
- The print buttons on the badge and stock pages.
- Insurance price and price group in Tariffs; the children tab of the dose log.
- Addendum, protocol versions, writing images to a CD.
- The two refusals named under Rules.
