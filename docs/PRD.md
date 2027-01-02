# Medicuria: product requirements

What the product is, for whom, and what it has to do. This is the only requirements document. How it is built is in the [specification](spec/README.md), what opens first is in [the goal](GOAL.md), and what is missing or untried is in [not built, not proven](spec/12-not-built-not-proven.md).

**How to read it.** "Must" marks a decision of the owner; the newest decision wins. Everything else describes the intended product, and may be improved without a new decision. Nothing here is a clinical, legal or production approval.

## 1. The problem, and for whom

On paper, each department of a hospital sees only its own part. The laboratory cannot see what was paid, a result waits in another room, medicines are hard to trace, and the director learns the figures late. Connections and power can fail, and few people do many jobs.

Medicuria is a **hospital information system** in English and French. It follows the patient through every department, and carries the money, stock, staff and settings around that path.

- One installation serves **one hospital**, on the hospital's own server. It is not SaaS.
- The first hospital is in Douala, Cameroon. The product must be built for real use, not for show. The same product can be installed at another hospital with its own settings.
- It will come in two forms of the same software, chosen at installation: **Simple** for clinics and small and medium hospitals, **Enterprise** for large ones. Today only the Enterprise form exists ([decision](architecture/decisions/ADR-simple-and-enterprise-2027-01-02.md)).

## 2. The people, and the main thing each must get done

The installation starts with 37 jobs ([jobs and rights](spec/07-jobs-and-rights.md)). In groups:

| Person | Main thing to get done |
|---|---|
| Receptionist | Find or register the patient once, and send them to the right place |
| Cashier | Take the payment, print the receipt, close the day with the drawer agreeing |
| Triage nurse | See who is in danger, record the vital signs, set the priority |
| Doctor, specialist, surgeon | Open the right patient, decide, write, order and prescribe without waiting for anybody |
| Laboratory staff | See what is ordered and paid, and return the right result to the doctor who asked |
| Radiographer, radiologist | Examine the right patient safely, and return the report |
| Pharmacist, pharmacy technician | Hand over the right medicine from a traceable batch |
| Nurse, ward manager | Know every patient of the ward, give each dose once, hand over the shift |
| Theatre and blood bank staff | Have patient, team, room and blood ready, and record what was done |
| Billing, insurance, finance | Bill everything that was done, and collect what is owed |
| Stores, purchasing, maintenance, transport, kitchen, mortuary | Receive a clear request, carry it out, leave a trace |
| Human resources, payroll | Approve accounts, plan the roster, pay correctly |
| Head of department | Set the roster and the tasks, and see how the department is doing |
| Hospital director | See the whole hospital, and decide what waits for a decision |
| IT administrator, privacy officer | Keep the system running and set up; see who did what |
| Patient | Be treated in the right order, pay once, leave with clear papers |

## 3. The patient's path

Each department receives its work from the one before. Nobody types it again.

| Step | Needs from the step before | Passes on |
|---|---|---|
| 1. Reception | The patient, or an announced emergency | Identity, visit, consultation point, how the patient pays |
| 2. Cashier | The visit or the order, with its price | Paid, covered or exempt |
| 3. Triage | An arrival that is paid, or an emergency | Complaint, vital signs, allergies, priority |
| 4. Doctor | The signed triage, in the queue of the right point | Note, diagnosis, orders, prescription, admission or discharge |
| 5. Laboratory, imaging | The order and its reason, and the payment state | Result or report to the doctor; a critical one at once |
| 6. Pharmacy | The signed prescription, allergies, and the payment state | Medicine, label and advice; stock lowered |
| 7. Ward, theatre | The admission or booking, orders, consent and blood where needed | Doses, observations, operation record, handover |
| 8. Discharge | The doctor's signed discharge, and the settled or released bill | Papers for the patient, a free bed, the follow-up |

An outpatient returns to the cashier before step 5 and step 6. An emergency starts at triage or with the doctor, even without a name. Details are in the [workflows](workflows/README.md).

## 4. What the product must do

Each line can be tested by a person at the screen. The full behaviour is in the [module pages](spec/05-modules/README.md).

**Reception and appointments**
- Every patient must have a hospital patient number; its letters are a setting. The national Health ID must come from OHN, the national health network. Medicuria links it and never invents one.
- Sex must be male or female. It may be empty only when an emergency or mass-casualty patient is registered before examination, and is then shown as "Not recorded".
- A patient must be able to check in by QR code without an account.
- A search finds an earlier record before a new one is made. Merging two records loses neither history.

**Triage and emergency**
- An emergency must never wait for payment.
- A triaged patient appears once, in the queue of the right doctor.
- Emergency access to a closed record must exist, and must be reviewed afterwards.

**Consultation**
- One press must open the filled-in form of that patient, and one press must save it.
- A saved note opens again with the same content. A signed note is amended, never overwritten.
- Orders must reach the laboratory, imaging and pharmacy queues directly, with no release step between.

**Laboratory and imaging**
- The queue shows for each order whether it is paid.
- A result goes to the doctor who asked. A critical one alerts at once and stays open until a person confirms it.

**Medicines and pharmacy**
- Allergy, interaction and dose checks must be on by default.
- Approved staff must be able to give medicines at once, before their licence check is recorded.
- Medicines and controlled drugs stay in the pharmacy. The stock office may hold gloves, syringes and dressings, as a setting.
- Drug and stock lists must never be deleted. An administrator changes the status of an entry.

**Wards, theatre, blood bank and specialty clinics**
- One bed holds at most one patient. A dose is recorded once, with the reason when it is not given.
- Blood bank and specialty clinics must be part of the product.

**Money**
- Every ordered service must become a charge at the order.
- The hospital director must be able to decide refunds, discounts, credit and exemptions. The administrator can switch this off.
- An unpaid discharge must wait for the cashier, by default.

**Staff and access**
- Staff must sign in with staff ID and password or PIN. Every staff member must see their ID in their profile.
- A person's job must decide what they may do, and the assignment where. Each job must have one home page, and one person may hold two jobs.
- Nobody may see a page, tile or count they have no right to.
- The administrator prepares an account, and Human Resources must be told and approve it, by default.
- Every department must be able to have a head and an assistant head, with its own roster, tasks and results.

**Management, alerts and records**
- The director must be able to read every register and list. A named patient's medical record is not included in advance.
- Urgent alerts must reach the hospital director and the hospital administrator.
- A statistics report must be approved by the hospital director before it leaves the hospital.
- An advanced activity log must show who did what, to which record, and when.
- Images and attachments must be kept on the hospital's own drive or backup server.
- Health programmes (malaria, health coverage, financing, disease surveillance) must take their data from care, so nobody enters it twice.
- All modules must be on by default. An administrator can switch one off, and this is recorded.

## 5. Rules the owner decided

1. **Pay before service.** Outpatients must pay before consultation, laboratory, imaging, medicines and any other service. Emergency and admitted patients must be treated first and pay later.
2. **The doctor has the final say.** No second person and no missing consent may hold up a doctor, unless the hospital switches that on. Consent recorded at reception counts at once; a refusal or withdrawal still counts. The medicine checks and the fixed rules below stay.
3. **Shortest path first.** Extra steps and second persons must be settings, which a hospital switches on or off.
4. **Every rule is a setting.** It must have a default that lets work go on, and be changed in the control panel without new code. The database enforces the same value. Switching off a rule that protects patients or money needs a reason and a second person, and is recorded.
5. **Who approves is a setting.** The default must work in a hospital with few staff.
6. **No frozen accounts.** Wrong passwords or PINs may slow the next try. They must not shut a member of staff out until somebody unlocks the account.
7. **The approved drawings are the screens.** What is drawn must be there, and nothing undrawn is added. The drawings are in [docs/drawings](drawings/).

**Fixed rules, never settings** ([AGENTS.md](../AGENTS.md), section 5):
- Rights are checked on the server. Records stay inside their hospital and facility. Patient consent is enforced.
- Every change writes its audit record in the same step.
- Nobody approves or grants something for themselves: access, pay or leave.
- Emergency access is reviewed afterwards.
- Controlled drugs need a witness.
- Dose records, payments and verified results are only added to, never edited.
- The independent review of the gated modules (Issue #71) stays.

## 6. Qualities

| Quality | Requirement |
|---|---|
| Speed | Pages open without making staff wait, also on a slow service. A page says the truth: slow, empty or refused. No time in seconds is decided yet (section 9) |
| Offline | Work without internet, or hybrid, must be the target, blood bank and specialty clinics included. Until it is proven, paper sheets lie ready and are entered later |
| No double entries | A repeated press or a lost answer never makes a second payment, dose or order |
| Languages | Every visible text must exist in English and French |
| Look | One design system: flat, one font, one list design, words on row buttons, an icon on every menu item, action and document |
| Accessibility | WCAG 2.2 AA; usable by keyboard, on a desktop and at phone width |
| Print | Receipts, results, lists and letters print with the hospital's name and seal, and with icons. The hospital uploads its own seal |
| Privacy | People see only what their job needs. Page addresses must hold no long internal numbers and never a patient's name |
| Time | The hospital's time zone is a setting; the default is Africa/Douala |
| Recovery | A backup every night and before every release, and a tried way to restore it |

## 7. Outside the scope now

- The staff and patient phone apps. Code exists; they are not part of the first opening.
- An online service shared by many hospitals.
- Keycloak or another outside sign-in system, unless the owner asks for it.
- Connections to machines: laboratory analysers, bedside monitors, scanners and a picture archive.
- Clinical decisions taken by artificial intelligence.
- The pages and the receiving side of OHN, which are a separate product.
- Bringing in the full history of an older system.

## 8. What success is

The first success is the one in [the goal](GOAL.md): a patient who walks in is registered, pays, is seen, and leaves with a printed receipt, entered by the hospital's own staff. After that:

- each further department works a full day in Medicuria before the next one opens;
- the cash in the drawer agrees with the system at the end of each day;
- every order reaches its department, and every result reaches the doctor who asked;
- staff change a rule themselves in the control panel, without a developer;
- a restored backup holds the same patients, payments and results.

A feature counts as done only when a member of the hospital's staff did the work with it alone. What comes before that is in [quality and release](spec/06-quality-and-release.md).

## 9. Open decisions of the owner

1. **Speed:** how fast must a page open and a save answer, and with how many people at work at once?
2. **Second step at sign-in for administrators:** required, a setting, or not used?
3. **Clinical starting lists** (dose rules, critical limits, blood compatibility): may the installation offer them as "not approved" for the hospital to approve, or does each hospital start empty?
4. **Dark theme:** wanted at all?
5. **Death certificate:** the general document rules, or its own?
6. **Size and responsibility at each hospital:** visits each month, equipment, power and network; how long records are kept; who leads clinical safety, and who owns the medicine content?

Technical choices still open are in [interfaces](spec/02-api.md) and [architecture](spec/01-architecture.md).
