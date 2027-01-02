# Surgery and theatre

**Stage: 3 Checked.** The surgeon can book an operation; the team can check readiness, do the safety checks and counts, record the operation and the anaesthesia, and hand the patient over from recovery to a named person who accepts.
**Next step to the following stage:** the head of theatre enters the rooms, operations and checklist and approves them, then a theatre team takes one real operation from booking to the ward without help.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week. Until then an operation is written on paper.

Runs only when its two installation values are set (see [quality and release](../06-quality-and-release.md)). Step by step: [workflow page](../../workflows/11-theatre.md). All modules: [module table](README.md).

## What it is for

Books theatre, runs the pre-operative checks, records the procedure and anaesthesia, and hands the patient over to recovery.

## Who uses it

- Surgeons, anaesthetists, theatre nurses, ward nurses and ward managers.
- Jobs with its pages in their menu: Anaesthetist, Nurse, Surgeon, Theatre nurse, Ward manager.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The surgeon asks for an operation. Theatre gives a room and a time.
- A planned operation waits until the patient has paid (`procedures_wait_for_payment`, on). An emergency never waits.
- The doctor named as surgeon of an operation schedules, starts and cancels it, also without the surgeon's job (`theatre_operating_doctor_runs_case`, on).
- An emergency booking, an emergency call and a caesarean call are told to the theatre staff on shift. When nobody on shift holds one of the theatre rights, everybody who holds that right is told.
- An emergency may take a room held for a planned operation (`theatre_emergency_may_displace`, on).
- The three parts of the WHO safety checklist and the final instrument count are always done. They are not settings. The hospital enters the checklist items; whether every first count comes before the incision is a setting.
- The team records the operation, the anaesthesia, specimens and implants.
- The outcome is recovery, ward, intensive care or death. Recovery hands the patient over.
- After a failed biological test a steriliser starts no cycle and no load of it is released until a passing test is recorded (setting, on as shipped; the database checks it too). Failing or recalling a load stays possible. The page Sterilisers lists the sets of its loads since the last passing test as "To check again", with the operations they were used in; the theatre lead gets a message with the set codes, days and rooms. A set leaves the list when its load is recalled. Until then it is not reserved or issued; in a true emergency the theatre lead issues it with a written reason, shown on the case and in the audit log. Switching the setting off takes two people.
- Instrument sets and steriliser cycles have their own pages. They are read again every 30 seconds, not while a form is open, and every set is listed, also beyond the first hundred.
- A wrong line of the medicines given is corrected once, with a reason, also when the operation is over (V1990). A new medicine is not added then.
- Printed here: operative summary, signed by the responsible surgeon.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Theatre schedule | `/workforce/surgery/theatre-schedule` | Procedure, patient, team, room, readiness and time | Open theatre case |
| Surgical booking | `/workforce/surgery/surgical-booking` | Procedure, laterality, surgeon, resource needs and priority | Submit booking |
| Preoperative readiness | `/workforce/surgery/preoperative-readiness` | Identity, procedure, site, consent, investigations, equipment and required checklist | Confirm readiness review |
| Anesthesia assessment and record | `/workforce/surgery/anesthesia-assessment-and-record` | Assessment, approved monitoring fields, medications, times and clinician | Record anesthesia entry |
| Intraoperative record | `/workforce/surgery/intraoperative-record` | Procedure, team, counts, specimens, events and completion time | Record operative outcome |
| Recovery and handover | `/workforce/surgery/recovery-and-handover` | Recovery observations, approved discharge criteria, destination and receiver | Complete recovery handover |

Other pages in the menus: Instrument sets, Steriliser cycles, Registers and reports, Theatre settings, Sterilisers, Theatre configuration.

## Settings

24 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `cssd_daily_test_required` | A steriliser needs today's passing daily test before a cycle starts (1 = yes, 0 = no) | `1` | on a page |
| `cssd_failed_biological_test_stops_steriliser` | A steriliser whose last biological test failed starts no cycle and releases no load until a test passes (1 = yes, 0 = only warned) | `1` | on a page |
| `cssd_programmes` | Steriliser programmes offered when a cycle is started | `["PREVAC_134", "PREVAC_121", "GRAVITY_121"]` | on a page |
| `cssd_release_needs_second_person` | A steriliser load is released by another person than the one who started the cycle (1 = yes, 0 = no) | `1` | on a page |
| `cssd_set_max_pieces` | Most pieces an instrument set may hold | `500` | on a page |
| `cssd_sterile_shelf_life_days` | Days a wrapped set stays usable after its cycle is released | `30` | on a page |
| `emergency_exception_decision_jobs` | Jobs that confirm an emergency exception in theatre | `BY_RIGHT` | on a page |
| `m14.config` | Theatre procedures, rooms, checklist and criteria | none (the hospital enters it) | on a page |
| `m14_consent_valid_days` | Days a recorded consent stays valid | `30` | on a page |
| `recovery_handover_needs_second_person` | The patient is received from recovery by another person than the one who hands over (1 = yes, 0 = no) | `1` | on a page |
| `settings_second_person` | Theatre settings change only after a second person approves (1 = yes, 0 = no) | `0` | on a page |
| `theatre_consent_exception_confirm_hours` | Hours within which a second person confirms an emergency consent exception | `24` | on a page |
| `theatre_operating_doctor_runs_case` | The doctor named as surgeon of an operation may schedule, start and cancel it without the surgeon's job (1 = yes, 0 = no) | `1` | on a page |
| `theatre_emergency_may_displace` | An emergency may take a theatre room that a planned operation holds (1 = yes, 0 = no) | `1` | on a page |
| `theatre_exception_before_confirmation` | In an emergency, theatre goes on before a second person confirms the consent exception (1 = yes, 0 = no) | `1` | on a page |
| `theatre_first_count_before_incision` | Every count item must have a first count before the incision (1 = yes, 0 = no) | `1` | on a page |
| `theatre_incident_kinds` | Kinds of incident offered when one is reported on a theatre case | `["WRONG_COUNT", "EQUIPMENT_FAILURE", "BURN_OR_PRESSURE_IN...` | on a page |
| `theatre_list_start_minutes` | Minutes after midnight at which theatre lists start | `450` | on a page |
| `theatre_medicine_allergy_tick` | A medicine given in theatre needs the allergies-checked tick (1 = yes, 0 = no) | `1` | on a page |
| `theatre_readiness_check` | The readiness check must be done before a patient goes to theatre (1 = yes, 0 = no) | `1` | on a page |
| `theatre_recovery_score_to_leave` | Aldrete score (0 to 10) needed to leave recovery | `9` | on a page |
| `theatre_team_before_entry` | The case team must be named before the operation starts (1 = yes, 0 = no) | `1` | on a page |
| `theatre_team_roles` | Roles offered when the case team is named | `[{"code": "SCRUB_NURSE", "en": "Scrub nurse", "fr": "Inst...` | on a page |
| `theatre_turnover_minutes` | Minutes kept free in a room between two cases | `30` | on a page |
| `theatre_ward_manager_menu` | Ward manager sees the theatre menu | `SHOWN` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 7 files, 60 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (32, in the database of operations-core, schema `medicuria_operations`): `m14_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: caesarean calls from M10. Answers M10 which operations were moved, postponed or cancelled (`ward-changes`). M10 reads on from where it last read, also after a long interruption. Every message says when the change was made; one whose operation time has passed says that it is late news.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Patient and bed come from M04. A caesarean decided in maternity (M10) arrives as a request.
- Billing (M19) says whether the operation is paid.

## Done when

- [ ] The surgeon books an operation with side, room and time, and theatre sees it on the schedule, without help.
- [ ] A planned operation waits until the cashier has taken the payment. An emergency goes on at once.
- [ ] With the consent missing, the patient cannot be made ready and the page says what is missing.
- [ ] The team does the three safety checks and the counts. With a final count that does not match, the operation cannot be closed.
- [ ] The anaesthetist's chart, the medicines given and the operation note are still there after the page is opened again.
- [ ] The operative summary is signed by the surgeon and printed with the right hospital, patient, operation and side.
- [ ] Recovery hands over to a named ward nurse. The patient leaves theatre's list only when that nurse accepts.
- [ ] A receptionist who opens the address of the operation record is refused. The same work is done once in French, and the readiness check once on a phone.

## Not built or not proven

- The hospital must enter its theatre rooms and procedure list. Theatre refuses to book until then.
- The operative summary has no contract yet.
- No readings come from the anaesthesia machine; they are typed.
- Written on 2 January 2027 and not yet checked on the demo: reading the changes after an interruption (clinical V1680), the correction after the operation (V1990), all instrument sets in the lists, the stop after a failed biological test and the sets to check again (V1991).
- The emergency issue of a set to check again is on the web pages only; the phone refuses it and says who can do it.
- A whole operation day is not proven in hospital use.
- Automatic tests on GitHub use fictional data; they are not hospital approval.

## In the code

| Item | Values |
|---|---|
| Module ID | M14 |
| File stem | surgery-and-theatre |
| Installation values | `MEDICURIA_M14_ENABLED` and `MEDICURIA_M14_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m14-case-records-v1.json`, `medicuria-m14-cases-list-v1.json`, `medicuria-m14-cssd-v1.json`, `medicuria-m14-drawn-rules-v1.json`, `medicuria-m14-periop-v1.json`, `medicuria-m14-recovery-handover-v1.json`, `medicuria-m14-ward-links-v1.json` |
