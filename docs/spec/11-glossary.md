# Glossary

| Word | Meaning here |
|---|---|
| Acceptance register | The list of points to prove for each module. All are still unverified |
| Admission, inpatient | A patient who stays in a bed |
| Assignment | Where and when a person works in a job |
| Audit record | One line that says who did what, when. It is saved together with the change |
| BFF, proxy | The part of the web app that passes a request to a service |
| Break-glass | Emergency access to a record outside the care team |
| Cell | One installation, as the technical code names it |
| Contract | The OpenAPI file that says what a service answers |
| CSU | Universal health coverage in Cameroon |
| Deployable | One program that is installed and started by itself |
| Drawing | The approved picture of a screen, in `docs/drawings/` |
| eMAR | The record of doses given on a ward |
| Encounter, stay | One visit or one hospital stay of a patient |
| Facility | One hospital inside an installation |
| Gate, Issue #71 | A module that stays closed until two installation values are set |
| GHCR | The place at GitHub where finished images are kept |
| Health ID | The national patient number. Only OHN gives it. Medicuria stores it |
| Idempotency key | A number sent with a write, so that trying again makes no second record |
| Issuer, OIDC | The program that gives a signed token after sign-in |
| M01 to M40 | Codes of the modules. Never shown to staff. Names: [module table](05-modules/README.md) |
| Migration | A numbered file that adds something to a database |
| Module | One subject of the hospital, for example laboratory |
| NEWS2 | A score from vital signs that warns of a worsening patient |
| OHN | The national health network, a separate product |
| Outbox | A table of messages to send, saved together with the change |
| PACS | The archive of X-ray and scan pictures |
| Patient number | The hospital's own number, for example SPH-0000123 |
| Persona | A test account of the demonstration installation |
| Quarantine (in table names) | An old name. These tables hold the real work |
| Rehearsal | A release tried on a copy of the data first |
| Relay | A worker that sends what is in an outbox |
| Right, permission | One thing a person may do, for example `lab:verify` |
| Row-level security | The database itself hides rows of another hospital |
| Runtime role | The restricted database login of a service |
| Stamp | A setting's value written on the row it applied to |
| Swap | The new copy of a service starts beside the old one, then takes over |
| Synthetic | Fictional. In folder and container names it is only an old name |
| Tenant | The organisation that owns one or more hospitals |
| Workflow | In `docs/workflows`: how people work. In `.github/workflows`: an automatic check |
