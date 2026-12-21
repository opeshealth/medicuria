# Insurance, referrals and transport: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/17-insurance-referrals-transport.html` (lines 555 to 672), its `INTEGRATION.md`, and the web and service code, read on 20 December 2026. **Status:** the drawing decides; the last sections say what is built. Everything here was read, not tested.

## Who and why

| Role | The job | Pages in the drawing |
|---|---|---|
| Insurance officer | Know if the patient is covered, ask the insurer first, prepare and follow the claim | Payers and plans, Eligibility, Authorisation requests, Authorisation tracking, Claim preparation, Submission and answers, Appeals and settlement, Settings |
| Hospital director | Second person for claims, write-offs, insurers and trip costs | Trip costs, Payers and plans, Claim preparation, Appeals and settlement, Settings |
| Doctor | Decide and sign a referral, answer one | Authorisation requests, Referral preparation, Referral worklist, Acceptance, Follow-up and closure |
| Referral coordinator | Move the referral along and see the patient safely away | Worklist, Preparation, Acceptance, Transition handover, Follow-up and closure, Transport requests |
| Transport dispatcher | Choose vehicle and crew, and solve delays | Dispatch board, Transport requests, Dispatch assignment, Trips and handover, Delays and exceptions, Fleet, Trip costs |
| Ambulance crew | Check the vehicle, make the trip, hand the patient over | Dispatch board, Trips and handover, Delays and exceptions, Vehicle checks, Trip costs |

Every role also has My work, Reports, Notifications and Help.

**How the drawing hands over.** Each page is a list of its own. Nothing moves by itself from one list to the next. A new record sends a notification to all six roles, and the next person starts the next record, writing the number of the one before. "Handed to" below is who the drawing shows acting next.

## Referring a patient to another hospital

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Prepare | Doctor or coordinator | Patient record, destination, reason, summary, current treatment, and why it may be shared (consent or emergency) | New | Doctor |
| 2. Sign | Doctor | Ticks "I have checked this" | Waiting for a second person | Coordinator |
| 2b. Patient refuses | Doctor | With a reason, before sending | Refused | |
| 3. Send | Coordinator or doctor | The referral leaves | Sent | The other hospital |
| 4. Work the list | Coordinator or doctor | Outgoing or incoming, other hospital, urgency, answer-by date. Take charge | In progress | Coordinator |
| 5. Review | Coordinator or doctor | Referral, a named receiving person, and a bed or slot | Waiting for a second person | Doctor |
| 6. Answer | Doctor or coordinator accepts; only the doctor refuses, with a reason | | Accepted or Refused | Coordinator |
| 7. Ask for transport | Coordinator or dispatcher | See the next table | New | Dispatcher |
| 8. Hand over at departure | Coordinator | Transport, clinical risks, results still awaited, receiver. Patient leaves | Sent | Receiver |
| 9. Receiver acknowledges | Coordinator, another person | | Done | Coordinator |
| 10. Follow up | Coordinator or doctor | Attended or not, advice returned, open tasks | Open | Doctor |
| 11. Close | Coordinator or doctor | With a reason. The worklist line is closed by the coordinator | Closed | |

## Moving a patient

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Check the vehicle | Crew | Fuel, oxygen, kit complete, faults. Signed before each shift | Done | Dispatcher |
| 2. Ask | Coordinator or dispatcher | Pickup, destination, clinical needs, time, requester. The patient is optional | New | Dispatcher |
| 3. Accept | Dispatcher | | In progress | Dispatcher |
| 4. Assign | Dispatcher | Request, vehicle, crew, route, receiving site | New | Crew |
| 5. Equipment checked | Dispatcher or crew | Ticks the confirmation | Accepted | Dispatcher |
| 6. Dispatch | Dispatcher | | Sent | Crew |
| 7. Start the trip | Crew or dispatcher | Assignment and departure time | Sent | Crew |
| 8. On the road | Crew | Events and care are added, each with a note | same | |
| 9. Arrived | Crew | | In progress | Receiver |
| 10. Hand over the patient | Crew | Ticks the confirmation | Done | Receiving staff |

A request can be cancelled, with a reason, while New or In progress.

## Being paid by the insurer

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Eligibility | Insurance officer | Policy, beneficiary, valid dates. Covered or not, with a note | Accepted or Refused | |
| 2. Ask first | Officer or doctor | Services, clinical reason, estimate, wanted date | New | Officer |
| 3. Send to payer | Officer | Ticks the confirmation | Sent | Payer |
| 4. Follow | Officer | Answer due, approved limit, valid until. Chase the payer | In progress | |
| 5. Answer | Officer | Approved or refused, with a note; tracking becomes Done | Accepted or Refused | |
| 6. Prepare the claim | Officer | Visit, diagnosis code, charges, total, authorisation | New | Officer |
| 7. Check | Officer | Ticks the confirmation | Waiting for a second person | Director, or another officer |
| 8. Approve for sending, or send back with a reason | Director or officer; another person approves | | Accepted, or New | Officer |
| 9. Record the submission | Officer | Claim, version, date sent | Sent | Payer |
| 10. Answer | Officer | Paid in full, or partly paid or refused | Done, or Needs action now | Officer |
| 11. Appeal | Officer | Refused items, grounds, amount. Won, or lost and write-off asked | Sent, then Done or Waiting | Director |
| 12. Approve the write-off | Director, another person | With a reason | Closed | |

A refused submission can be corrected and sent again: back to Sent. The exact version sent is kept.

## Rules from the drawing

- Where a second person is needed, the person who did the last step is refused: "Another person must do this". This applies to: reactivating an insurer, approving a claim, a write-off, a trip cost, and the receiver's acknowledgement.
- Required fields are marked with a star. A step that needs a reason or a tick is refused without it: "Tick the confirmation".
- Correct details needs a reason and a real change: "Nothing was changed". The history is only added to.
- Numbers on a step are zero or more.
- Emergency transport never waits for payment. This is always on.
- Settings are changed by the insurance officer or director, with a reason, and approved by another person.

## Other flows

| Page | Flow |
|---|---|
| Payers and plans | Active, Suspend with a reason, Not in use, Reactivate by the director |
| Dispatch board | Accepted (free), Mark busy, Back and free. Out of service and Return to service, with a reason |
| Vehicle checks | New, then Signed; or Report a fault, Needs action now, Fault fixed by the dispatcher |
| Fleet | Registration, type, insurance and service dates. Send for service, Back from service |
| Delays and exceptions | Open, Escalate, Resolve by the dispatcher |
| Trip costs | Fuel, toll, repair or other. Waiting, then approved or refused by the director |
| Follow-up and closure | Record news, Escalate, Answered, Close |
| Every record | Correct details, attach a file, print |
| Notifications | Open, Mark all read, choose which to receive |

## Printed sheets

One register sheet for each list, one record sheet with details and history, and each register by state in Reports. Lists can be exported. The drawing marks sheets "Prepared by" and "Checked by". There is no separate drawing of a referral letter, claim form or trip sheet in this account. The doctor's own Referrals page prints a referral letter.

## Who this account depends on

| Gives to | Gets from |
|---|---|
| Cashier: cover and insurer's answers | Cashier: the charges of the visit |
| Doctor: answers to referrals and requests | Doctor: referral, clinical reason, diagnosis code |
| Other hospital: referral and handover | Other hospital: acceptance, advice, incoming referrals |
| Emergency and wards: a patient on the way | Wards: beds; nurses: transport needs |
| Director: claims, write-offs, trip costs to approve | Payer: decisions and money |

## What is built

All 20 pages exist, in `apps/web/components/drawn-support/register/`. Lists mix two kinds of record:

- **Working records**, from the older screens. They have strict steps, coded values and proofs. "Open the working screen" leads to them.
- **Form records**, made by the drawn forms. The words are kept as typed, with each step, the second person, history and audit. **They are not joined to anything else.** A form record on one page never creates or changes a record on another (`ReferralRegisterStore.java:95`, `InsuranceRegisterStore.java:112`, `TransportRegisterService.java:82`).

Fleet, vehicle checks, trip costs and new insurers use real records.

## Hand-offs that do not arrive

Patient safety first.

| Hand-off | What happens now |
|---|---|
| Incoming referral to the coordinator | The coordinator's lists read only this hospital's own referrals (`connect-referrals.ts:22`, `ReferralStore.java:178`). The received list is read only by the doctor's page (`ReferralsPage.tsx:76`) |
| Incoming referral to the doctor, to answer | It is listed under To answer, but the Answer button is hidden for received ones (`ReferralsPage.tsx:113`). The service also acts only on the sender's own rows (`ReferralStore.java:126`) |
| Signed referral to Acceptance and the worklist | A referral prepared on the drawn form stays on Referral preparation. Send writes a held message; nobody receives it (`ReferralRegisterStore.java:56`) |
| Drawn referral back to the doctor | The doctor's Referrals page reads only working records (`ReferralsPage.tsx:74`), so the doctor does not see it there |
| Accepted referral or departure to transport | "Transport" is typed text. No transport request is made (`ReferralRegisterStore.java:95`) |
| Vehicle taken out of service, to the dispatcher | The fleet record changes, but the board reads another record (`TransportFleetService.java:94`, `TransportTrackingService.java:88`). The vehicle still shows as free |
| Vehicle fault to dispatch | A fault does not change the vehicle or stop an assignment (`TransportFleetService.java:142`) |
| Vehicle check to Dispatch, when the setting is on | The service wants a reference in the note (`TransportRegisterService.java:112`), but the Dispatch form has no note (`connect-cases.ts:53`; no reason in `spec17.ts`). Every dispatch is refused |
| Ambulance on the way to emergency | No trip creates a pre-alert. Emergency staff type it by hand |
| Transport request to assignment, assignment to trip | Each number is retyped. Accept and Dispatch create nothing for the next page |
| Transport request to My work | My work counts trips (`area-homes.ts:88`), not form requests. The same is true for form referrals and claims |
| Trip to trip costs | The cost form looks only for trips on the dispatch board (`connect-transport.ts:118`). A trip started on the drawn form is "not found" |
| Refused claim to Appeals | The page waits for Denied or Partially paid (`connect-insurance.ts:85`). The service says Adjudicated, so a working claim appears only after it is appealed |
| Covered, to the cashier | "Record covered" on a form record does not make a cover (`InsuranceRegisterStore.java:138`). The cashier reads covers (`cx/Insurance.tsx`, `coverages`) |
| Approved request to tracking and claim | The form record stays alone. In the shared list the approved amount is the estimate, not the payer's limit (`InsuranceRegisterStore.java:85`) |
| Paid, or write-off approved, to the account | Form steps post nothing to the billing ledger. Only the working screen does (`InsuranceStore.java`, `settleClaim`) |
| New record to the next person | No notification is sent on creation or on a step. Only late reminders exist |

## Settings an administrator must choose

| Setting | Drawn | Install default | Effect today |
|---|---|---|---|
| Chase a payer after | 5 days | 30 days | One reminder to the insurance officer, for form records still Sent |
| A second person approves claims | On | On | Covers every second-person step on the insurance form records |
| Urgent referral answered within | 24 hours | 2 hours | One reminder to the coordinator for a review still waiting. It does not look at urgency |
| Vehicle check needed before dispatch | On | Off | See the hand-offs above before switching it on |
| Emergency transport never waits for payment | Always on | Always on | No payment check was seen in the transport registers |

Built as well: the same one-person choice for referrals and for transport, position age limit, reminder connection, insurers and their terms, and the vehicles.

**To decide:** three defaults differ from the drawing, while the owner's rule says defaults follow the drawing. The reasons are written in `registers/facility-settings.d/drawn-registers-17.json`.

## Built differently, on purpose

- Nothing is sent to an insurer or another hospital. A sending step leaves a message held for approval.
- On working records, one person prepares a referral, another authorises it and another sends it, with a consent proof. The drawing asks for one signature.
- A new insurer is proposed and a second person activates it. In the drawing it starts Active.
- Resolving a delay needs a second person. The drawing does not ask for one.
- The vehicle on an assignment is typed, not chosen from AMB-1 and AMB-2.
- A patient handover on a working trip needs the patient's consent and the receiving hospital's acceptance. The drawn handover asks only for a tick.
- The doctor keeps the pages of the doctor's drawing for Referrals and Follow-ups.
- Steps on a working record that need codes or a proof stay on the working screen. The drawn button is still shown and answers "This record changed", which is misleading (`connect-cases.ts:55`, `RegisterApp.tsx`).

## Not built yet

- Joining the pages, so that one referral, claim or trip goes from start to end without retyping.
- Choosing the patient, visit, bed, vehicle, crew and request from lists. A patient is linked only if the full internal number is typed (`connect-cases.ts:83`).
- Answering an incoming referral inside the system, at the receiving hospital.
- Correct details, on all 20 pages. The button opens and says not connected.
- Attaching a file, on all 20 pages. It works only for the blood bank (`documents.ts:18`).
- Notifications when work arrives, and choosing which ones to receive on this account's page.
- The reason typed when an insurer is suspended or reactivated is not sent (`connect-insurance.ts:38`).
- The payer's amounts on a form record: the drawn steps take a note only.
