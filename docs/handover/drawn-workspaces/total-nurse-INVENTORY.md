# 3-nurse.html: inventory of drawn screens and states

Source: D:\Medicuria-drawings\3-nurse.html served at http://127.0.0.1:4623 (stopped afterwards), Chrome via playwright-core.
Every sidebar page was opened at 1672x941 and 390x844 (`_inv/pages/NN-name-desk.png` / `-phone.png`, with the page text `.txt` and final DOM `.html`).
Then every visible button, link and tab on each page was pressed once from a fresh load (depth 1); each distinct result is one state below, with its screenshot `_inv/shots/NNN.png`.
Workflows deeper than one press were driven by hand-written scripts (`_inv/flows/`). The drawing's own CSS blocks are in `_inv/style-*.css`; computed metrics of the triage screens are in `_inv/drawing-metrics-triage.json`.
Pressing a column head (Patient, Medicine, ...) only sorts; chips only filter: those states are listed but are the same screen.

Status column: **REPLACED** = the nurse now sees the drawn screen built from this inventory (this draft); **NOT DONE** = the nurse still sees the screen merged earlier (exact-nurse / exact-nurse-2), not rebuilt in this pass.

## My work  (NOT DONE)
- `000` My work
- `001` My work > Triage next patient
- `002` My work > Find patient
- `003` My work > Resume
- `004` My work > See readings
- `005` My work > To triage 8
- `006` My work > Doctor's orders 4
- `007` My work > Samples to collect 3
- `008` My work > Inpatients 6
- `009` My work > Triage
- `010` My work > Triage
- `011` My work > Triage
- `012` My work > Triage
- `013` My work > Triage
- `014` My work > Handover 3 notes to accept
- `015` My work > Tasks 4 open for me
- `016` My work > Ward round 6 beds to check

## Triage queue  (REPLACED (this draft))
- `017` Triage queue
- `018` Triage queue > Patient
- `019` Triage queue > Said at reception
- `020` Triage queue > Waiting
- `021` Triage queue > Triage
- `022` Triage queue > Triage

## Vital signs  (NOT DONE)
- `023` Vital signs
- `024` Vital signs > Overdue 1
- `025` Vital signs > Due 2
- `026` Vital signs > Where
- `027` Vital signs > Record
- `028` Vital signs > Record
- `029` Vital signs > Record
- `030` Vital signs > Patient
- `031` Vital signs > Tell doctor
- `032` Vital signs > Tell doctor

## Doctor's orders  (NOT DONE)
- `033` Doctor's orders
- `034` Doctor's orders > Due 3
- `035` Doctor's orders > Repeats hourly 1
- `036` Doctor's orders > Patient
- `037` Doctor's orders > Order
- `038` Doctor's orders > Ordered by
- `039` Doctor's orders > Cannot do
- `040` Doctor's orders > Mark done
- `041` Doctor's orders > Cannot do
- `042` Doctor's orders > Mark done
- `043` Doctor's orders > Cannot do
- `044` Doctor's orders > Record round
- `045` Doctor's orders > Cannot do
- `046` Doctor's orders > Go to bedside
- `047` Doctor's orders > Go to bedside
- `048` Doctor's orders > Go to bedside
- `049` Doctor's orders > Go to bedside
- `050` Doctor's orders > Go to bedside

## Samples  (NOT DONE)
- `051` Samples
- `052` Samples > Requested 2
- `053` Samples > Haemolysed: collect again 1
- `054` Samples > Patient
- `055` Samples > Tests
- `056` Samples > Collect
- `057` Samples > Collect
- `058` Samples > Collect again

## Inpatients  (NOT DONE)
- `059` Inpatients
- `060` Inpatients > 0 1
- `061` Inpatients > 4 1
- `062` Inpatients > No readings 4
- `063` Inpatients > Patient
- `064` Inpatients > In for
- `065` Inpatients > Doctor's orders
- `066` Inpatients > Admission
- `067` Inpatients > Admission
- `068` Inpatients > Admission
- `069` Inpatients > Open
- `070` Inpatients > Admission
- `071` Inpatients > Admission
- `072` Inpatients > Admission
- `073` Inpatients > Published 1
- `074` Inpatients > To review 1
- `075` Inpatients > Draft 1
- `076` Inpatients > Patient
- `077` Inpatients > Problem
- `078` Inpatients > Review
- `079` Inpatients > Open plan
- `080` Inpatients > Open plan
- `081` Inpatients > Open plan

## Medication round  (NOT DONE)
- `082` Medication round
- `083` Medication round > Start with the most urgent
- `084` Medication round > Due 3
- `085` Medication round > Too soon 1
- `086` Medication round > Overdue 1
- `087` Medication round > Allergy stop 1
- `088` Medication round > Awaiting pharmacy 1
- `089` Medication round > Patient
- `090` Medication round > Medicine
- `091` Medication round > Amount
- `092` Medication round > Due
- `093` Medication round > State
- `094` Medication round > Give dose
- `095` Medication round > Check
- `096` Medication round > Give dose
- `097` Medication round > Check
- `098` Medication round > Give dose
- `099` Medication round > Check

## Ward round  (NOT DONE)
- `100` Ward round
- `101` Ward round > Use without connection
- `102` Ward round > Patient
- `103` Ward round > In for
- `104` Ward round > To check today
- `105` Ward round > Last entry

## Patients  (NOT DONE)
- `106` Patients
- `107` Patients > Today, 4 Dec 2026 [DIALOG]
- `108` Patients > Patient identity profile
- `109` Patients > Open record
- `110` Patients > Patient
- `111` Patients > Sex and age
- `112` Patients > More [DIALOG]
- `113` Patients > Open record
- `114` Patients > More [DIALOG]
- `115` Patients > Open record
- `116` Patients > More [DIALOG]
- `117` Patients > More [DIALOG]
- `118` Patients > Open record
- `119` Patients > More [DIALOG]
- `120` Patients > Open record
- `121` Patients > More [DIALOG]
- `122` Patients > Next

## Clinical documents  (NOT DONE)
- `123` Clinical documents
- `124` Clinical documents > New nursing note [DIALOG]
- `125` Clinical documents > New care plan [DIALOG]
- `126` Clinical documents > New transfer note [DIALOG]
- `127` Clinical documents > New discharge instructions [DIALOG]
- `128` Clinical documents > Draft (1)
- `129` Clinical documents > Signed (1)
- `130` Clinical documents > Draft 1
- `131` Clinical documents > Signed 1
- `132` Clinical documents > Number
- `133` Clinical documents > Open
- `134` Clinical documents > Open

## My workday  (NOT DONE)
- `135` My workday
- `136` My workday > Ask for leave or a swap

## Tasks  (NOT DONE)
- `137` Tasks
- `138` Tasks > New task
- `139` Tasks > Report incident
- `140` Tasks > To verify
- `141` Tasks > I assigned
- `142` Tasks > Completed
- `143` Tasks > Missed
- `144` Tasks > Assigned 1
- `145` Tasks > Accepted 1
- `146` Tasks > Missed 2
- `147` Tasks > Patient
- `148` Tasks > Task
- `149` Tasks > From / to

## Handover  (NOT DONE)
- `150` Handover
- `151` Handover > Patient
- `152` Handover > Accept
- `153` Handover > Send back
- `154` Handover > Accept
- `155` Handover > Accept
- `156` Handover > Write handover
- `157` Handover > Sent by me (1)
- `158` Handover > Open

## Incidents  (NOT DONE)
- `159` Incidents
- `160` Incidents > Report incident
- `161` Incidents > Task
- `162` Incidents > Open task [DIALOG]
- `163` Incidents > Report
- `164` Incidents > Open task [DIALOG]
- `165` Incidents > Reported by me (2)
- `166` Incidents > Closed (1)
- `167` Incidents > Number
- `168` Incidents > Open
- `169` Incidents > Open

## Team & roster  (NOT DONE)
- `170` Team & roster
- `171` Team & roster > Week roster
- `172` Team & roster > All staff (6)
- `173` Team & roster > Cover & swaps (1)
- `174` Team & roster > Staff
- `175` Team & roster > Area
- `176` Team & roster > Assign task [DIALOG]

## Reports  (NOT DONE)
- `177` Reports
- `178` Reports > Medicines
- `179` Reports > Ward
- `180` Reports > Orders and samples
- `181` Reports > Document
- `182` Reports > Paper
- `183` Reports > In platform
- `184` Reports > Next

## Help  (NOT DONE)
- `185` Help
- `186` Help > Back
- `187` Help > Triage the next patient
- `188` Help > Collect and send a sample
- `189` Help > Give a dose safely
- `190` Help > Hand over at the end of a shift
- `191` Help > Work without a connection

## Stock requests  (NOT DONE)
- `192` Stock requests
- `193` Stock requests > Triage next patient
- `194` Stock requests > Find patient
- `195` Stock requests > Resume
- `196` Stock requests > See readings
- `197` Stock requests > To triage 8
- `198` Stock requests > Doctor's orders 4
- `199` Stock requests > Samples to collect 3
- `200` Stock requests > Inpatients 6
- `201` Stock requests > Triage
- `202` Stock requests > Triage
- `203` Stock requests > Triage
- `204` Stock requests > Triage
- `205` Stock requests > Triage
- `206` Stock requests > Tasks 4 open for me
- `207` Stock requests > Ward round 6 beds to check

## Triage workflow (scripted, `_inv/flows/`)
- `triage-form` Triage queue > Triage: head "Triage · {name} · waiting n min"; patient card (name, sex · age · MRN · place, allergy pill); one card: Arrived; Main complaint, Since when; Danger signs, Allergies, Pregnant?, Weight (kg); Temperature, BP top, BP bottom, Pulse, Breathing, SpO₂, Pain; Notes; Priority, Send to; Cancel, Sign triage. desk + phone.
- `triage-form-err1` Sign triage with nothing chosen: toast "Record the danger signs, or None" (the drawn order of checks: complaint, danger signs, allergies, pregnancy, child weight, each vital sign, BP order, pain range, priority, danger sign means Emergency, abnormal readings never Routine).
- `triage-form-abnormal` readings outside the range: red pill "Outside normal range: Temperature 39.2, Pulse 110, Breathing 22" under the vital signs.
- `triage-after-sign` signed: toast "Triage signed. Patient is in the doctor's queue."; the row leaves the list; "Triaged today (1)" with Patient | Complaint | Triaged | Priority | Sent to | Action "Triage again"; the charts update.

## Other workflows read from the drawing source (not yet rebuilt; see FILES.md)
- Vital signs > Record: "Record vital signs · name · place", patient card, the six vital signs + Pain, Weight, Comment, Cancel / Save readings; abnormal readings are flagged and added to "Getting worse"; Tell doctor records who was told.
- Doctor's orders: Mark done / Record round (repeating orders) / Give dose (to the medication round) / Cannot do > Why not? (Patient refused, Patient absent, Item not available, Unsafe for the patient) + Details > Tell the doctor.
- Samples > Collect: tube pill, two checks (identity said and matches; labelled at the bedside), Time collected, Comment, Cancel / Print label / Send to laboratory; "Sent to laboratory (n)".
- Medication round > Give dose / Check: "Give medicines · name · place"; patient card (ward, bed, DOB, MRN, weight), allergy pill or "Allergies not asked yet" with Save; identity: "Name and date of birth match" / "Scan wristband"; per dose card: Due, Last given, For, Ordered by; Give: Amount given, Time given, Batch number, Expiry, Site and Rate (injections), Pain score (when needed), late reason, controlled medicine witness (staff ID + PIN, amount thrown away), Comment; Not given > reason (try again later / not given, doctor told); Allergy stop > Tell the doctor and hold; Awaiting pharmacy > Ask pharmacy; Too soon > Ask the doctor; given record: Effect after 30 minutes, Add a correction note.
- Handover, Tasks, Incidents, Team & roster, Reports, Help, Clinical documents, Patients, Inpatients, Ward round, My workday: the states listed above.
