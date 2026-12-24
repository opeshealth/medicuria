# What is not built, and what is not proven

State of the code on 24 December 2026. "Built" means it is in the code. "Proven" means somebody ran it and saw it work. Nothing here is a clinical, legal or production approval.

## Not approved

- No module is accepted: 0 of 1,857 points in the acceptance registers are verified.
- The fourteen modules behind [Issue #71](06-quality-and-release.md) wait for an independent clinical review.
- The French texts wait for a native speaker, and the clinical ones for a clinician.

## Not built

| Subject | State |
|---|---|
| FHIR server, partner sign-up, partner keys | Not built |
| Settings chosen in the installer, export and import of a hospital's settings, starting profiles | Not built. Settings are entered on the screens after installation |
| Merge of the services into six programs | Decided, not started. The services run separately |
| Administration of rights in a Java service | Decided on 19 December. Staff accounts have moved, the rights have not |
| A second step at sign-in for administrators | Not decided |
| Who may read a ward's handover, as a setting | Not built. All ward nurses may read it |
| General immunisation register | Child vaccines are recorded with the birth record only |
| Settings without a form | 25 of 700. They are chosen at installation ([configuration](04-configuration.md)) |
| Staff phone app: staying signed in | The person signs in again after 15 minutes |
| Staff phone app: some buttons | No service behind them yet. The button says so ([list](../../apps/workforce-mobile/SERVICE-NEEDS.md)) |
| Alerts to a phone whose app is closed | Not built |
| Saving in the web pages without a connection | Not built. Staff use paper sheets and enter them later |
| Deletion of clinical data after an approved privacy request | Not automatic. The department does it and records the proof |
| Waiting times at reception, laboratory and pharmacy | Not measured |
| Jobs for midwife, chief nursing officer, dentist, physiotherapist | Not among the jobs of the installation |

## Built, waiting for a partner, a machine or content

| Subject | What is missing |
|---|---|
| SMS to patients and staff | A provider |
| Picture archive, laboratory analysers, bedside monitors | The machines and a trial with them |
| Insurers, national network (OHN) | The partner's side and a trial |
| Automatic alerts on vital signs and laboratory values | **The hospital's critical limits. Until they are entered, no alert comes by itself. Telephone** |
| Paying first | A price for every test, scan and medicine |
| Normal ranges, vaccine calendar, diseases to report, emergency blood rules, theatre rooms | The hospital enters them |
| Warning when a medicine matches an allergy | A pharmacist's review of the words used |
| Dialysis, eye and mental health clinics | Clinical approval. They use an ordinary consultation note |

## Built, not proven

- One patient's whole path in one go on the newest version: order, payment, sample, result, medicine, admission, discharge.
- Emergency and admitted patients are never stopped at laboratory, imaging or pharmacy, seen on the screens.
- Work without internet, and with a phone that is offline, from start to end.
- The staff and patient apps on real phones.
- Installing on an empty server.
- Restoring a whole server on a spare machine, and how long it takes.
- Going back after a finished release.
- Failover to a second server.
- Many people at once: a full day at peak, and 72 hours without a stop.
- Printing on the hospital's own printers.

## Target, not reached everywhere

- 945 of the 2,425 operations in the contracts have no described answer ([how counted](02-api.md)). Devices have no contract; specialty packages have one for planned sessions only.
- 240 places cross a module boundary (`registers/module-boundaries-baseline.json`). The list may only get shorter.
- 67 exceptions to the Spring Boot rule (`registers/backend-runtimes-baseline.json`).
- Parity with the drawings, compared as text and not on the screen (`registers/drawing-parity/`, figures in the [handover](../handover/HANDOVER-2026-12-13.md)): some drawn items are not connected or not found.

## Keep this page true

Whoever proves or builds a line takes it out in the same change, and writes the proof in the acceptance register. An open security fault is never written here: the repository is public.
