# What is not built, and what is not proven

State of the code on 24 December 2026, faults of 26 December added. This page holds what concerns the whole platform. What is left of one feature is in [the tracker](TRACKER.md), and the order of work is in [the goal](../GOAL.md). Where this page and the tracker differ, the tracker is newer. "Built" means it is in the code. "Proven" means somebody ran it and saw it work. Nothing here is a clinical, legal or production approval.

## Not approved

- No module has clinical approval.
- The fourteen modules behind [Issue #71](06-quality-and-release.md) wait for an independent clinical review.
- The French texts wait for a native speaker, and the clinical ones for a clinician.

## Not built

| Subject | State |
|---|---|
| FHIR server, partner sign-up, partner keys | Not built |
| Settings chosen in the installer, export and import of a hospital's settings, starting profiles | Not built. Settings are entered on the screens after installation |
| Merge of the services into six programs | Decided, not started. The services run separately |
| The choice between Simple (one database) and Enterprise at installation | Decided on 2 January 2027, not started. Every installation today has the Enterprise form ([decision](../architecture/decisions/ADR-simple-and-enterprise-2027-01-02.md)) |
| Administration of rights in a Java service | Decided on 19 December. Staff accounts have moved, the rights have not |
| A second step at sign-in for administrators | Not decided |
| Who may read a ward's handover, as a setting | Not built. All ward nurses may read it |
| General immunisation register | Child vaccines are recorded with the birth record only |
| Settings without a form | 16 of 1,072. They are chosen at installation ([configuration](04-configuration.md)) |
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
- Taking a payment, the hand-over after it, the settled bill, and the bed becoming free after discharge, seen on the screens.
- The second person approving a supplier bill.
- Signing and amending documents. This needs signing keys and an approved list of signers.
- New defaults in a hospital that had saved its own value, or never saved one.

## Known faults

Written down with the version of 26 December. Most were not tried again on a later version. Whoever sees one repaired takes it out.

- **Consult from the patients' queue page:** when the start fails, the chart can open without a message, and "Sign and finish" is missing. Go back and press Consult again.
- **Consult, page left while it is still searching:** the next chart opened within two minutes can show this patient, with the name on it. Read the name before writing.
- **Discharge:** the reason sent with the discharge keeps only the first 500 characters of the summary, and the page does not say so. The plan keeps the text.
- **"Request an admission"** on an existing request overwrites ward and reason and can empty the responsible doctor. Earlier versions are kept.
- **Warning score:** a reading held for a second person already counts in the score on the bed board.
- **Emergency, pay later:** if the arrival cannot be read and triage did not mark an emergency, the visit is held for the cashier.
- **Laboratory:** a passed control of another level puts a stopped machine back in use. With "stop on failed control" switched off, a machine with a failed control and a reported fault still takes results. The dispatch paper can list samples already sent. The sent-out list shows the newest 300. A French cancel question can have two buttons "Annuler".
- **Imaging:** when finance cannot be told of a missing price, only the log says so. After a failed last step, "Book" finishes the first time chosen.
- **Theatre:** operations booked before the version of 26 December may have to be cancelled and booked again before the surgeon can sign the summary.
- **Approvals:** after a lost answer, a second press on a stock disposal answers "already decided". The decision is saved once.
- **Kitchen:** a replacement meal is refused when an allergy is only written in words. This is wanted.
- **Papers:** receipts can show codes instead of the cashier's name.
- **Menus:** some lines open only a refusal (gate attendant: Staff directory; IT administrator: privacy pages, laboratory settings).
- **Undo files:** some delete data, for example insurance U1289 and nutrition U015. Read one before running it, and remove its line from `medicuria_migrator.applied` afterwards.

## Target, not reached everywhere

- 959 of the 2,552 operations in the contracts have no described answer ([how counted](02-api.md)). Devices have no contract; specialty packages have one for planned sessions only.
- 239 places cross a module boundary (`registers/module-boundaries-baseline.json`). The list may only get shorter.
- 67 exceptions to the Spring Boot rule (`registers/backend-runtimes-baseline.json`).
- Parity with the drawings, compared as text and not on the screen (`registers/drawing-parity/`): some drawn items are not connected or not found.

## Keep this page true

Whoever proves or builds a line takes it out in the same change. An open security fault is never written here: the repository is public.
