# Audit and provenance

**Stage: 3 Checked.** Work done in the services arrives in one log, where the privacy officer can see who did what and who opened a record.  
**Next step to the following stage:** the privacy officer finds out alone who opened one patient's record on one day, and exports the answer.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week for reading it. The log fills by itself from the first day.

Step by step: [workflow page](../../workflows/21-privacy-and-activity-log.md). All modules: [module table](README.md).

## What it is for

Records who did what, to which record and why, keeps this evidence safe from change, and shows it in the activity log.

## Who uses it

- The privacy and audit officer, IT administrator and directors see everything. Heads of department see their own department.
- Jobs with its pages in their menu: IT administrator, Medical records officer, Privacy and audit officer.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Each service writes its audit record in the same transaction as the change. The relay sends it to the central log.
- The **activity log** (`/workforce/activity-log`) shows the person's name, staff ID, action and time. It can be filtered and exported.
- It answers "who opened this record?" and why they were allowed.
- Two rights decide what is seen: `m34:activity_all` for the whole hospital and `m34:activity_department` for one department.
- Opening a stored file or a bill is also logged.
- Records are sealed in a chain, so a change can be found. Nobody can edit or delete them.
- The hospital picks which jobs review an export, end a hold and review a retention request (`m34.audit.reviewJobs`). A pick that nobody holds is refused. Staff sign-in is asked, because this service has no login to the identity database; when it gives no answer nothing is saved. Everybody who holds the right (the default) can always be chosen. A copy of the pick goes to staff sign-in, so the administrators are told when its last holder leaves. Written 2 January 2027, not checked.
- Printed here: audit export manifest.

## Pages

| Page | Address |
|---|---|
| Audit search | `/workforce/audit/audit-search` |
| Audit event detail | `/workforce/audit/audit-event-detail` |
| Clinical provenance timeline | `/workforce/audit/clinical-provenance-timeline` |
| Audit evidence export | `/workforce/audit/audit-evidence-export` |
| Retention hold and disposal review | `/workforce/audit/retention-hold-and-disposal-review` |

## Settings

4 settings, from the settings register. Chosen at installation: `m34.audit.deliveriesPerSecond`, `m34.audit.localSealing`. The other is changed on a page.

| Setting | Meaning | Default |
|---|---|---|
| `m34.audit.deliveriesPerSecond` | Records sent to the central log per second, at most | `25` |
| `m34.audit.departmentMaxAgeHours` | Hours after which an unconfirmed list of departments no longer opens the log to a head of department | `24` |
| `m34.audit.localSealing` | The hospital seals its own audit records | on |
| `m34.audit.reviewJobs` | Jobs that review exports, holds and retention of the audit record | `BY_RIGHT` |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: audit-core, audit-relay. audit-core asks staff sign-in (`contracts/openapi/medicuria-staff-signin-audit-v1.yaml`, `MEDICURIA_AUDIT_SIGNIN_ORIGIN` and `_SECRET`).
<!-- BEGIN FROM MODULE-MAP -->
- Tables (in the database of audit-core, schema `medicuria_audit`): every table.
- Sends: none (its outbox is bookkeeping).
- Receives: audit rows of every source, from the worker audit-relay.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Every service sends here through the audit relay.
- Privacy cases (M32) and access reviews (M33) read from here.

## Done when

- [ ] The privacy officer finds who opened a given patient's record, with name, staff ID and time.
- [ ] A price, a right and a setting are changed. Each change is found in the log with the person's name.
- [ ] A head of department sees the lines of the own department and no other.
- [ ] Refused, really: a nurse and a cashier opening the activity log.
- [ ] An export is asked for, approved by another person, and its printed list is right.
- [ ] The log is up to date: a change made now is shown within a few minutes.
- [ ] The pages read well in French.

## Not built or not proven

- The relay (audit-relay) does not run on Spring Boot yet.
- The log has no legal approval as evidence.

## Files

| Contracts (`contracts/openapi/`) | `medicuria-m34-audit-v1.yaml` |
|---|---|
| Module number | M34 |
