# Spec: Emergency access (break-glass) — V1

Status: approved by the owner on 10 December 2026 with the recommended choices (identity confirmed again; proposed reason categories; chart read plus the person's own existing powers; doctor and nurse may ask, access administrator and privacy officer review)

## Objective

A named clinician who is not on a patient's care team can open that one patient's record in an emergency, for a short fixed time, after stating a reason. Every use is recorded and a different person reviews it afterwards. The owner decided on 9 December 2026 that this must exist before go-live.

Sources: Architecture v2.1 lines 187, 189 and 431 (section 23.1); UI/UX v1.1 G-S09 and M33-S07; UI/UX v2.4 G-S09, M33-S07 and workflow W48.

## What exists today

- **Identity database** (`services/identity/db/break_glass_v1.sql`): grants (30 minutes unless two administrators approved another length on the settings page, 5 minutes to 24 hours; reason required, cannot be extended or deleted), use log, hash-chained audit, revoke, review by a different person after the grant ends, a review queue with "overdue by the next staffed shift". Tested by `tests/break_glass_postgres.test.mjs`.
- **Access administrators' screen M33-S07**: request, revoke, review, audit read, through the web server.
- **Not connected:** clinical-core never asks whether a grant exists, so a grant opens nothing. The clinician's screen G-S09 is a static page saying it is not switched on. The demo does not install the identity break-glass file. `EmergencyAccessPolicy.java` is an unused reference with a different time limit (600 seconds).

V1 connects these. It adds no second grant store.

## Behaviour

1. **Who may ask.** Only a person the hospital has listed as allowed to request (`bg_authorities.can_request`), for permissions the hospital has listed as eligible (`bg_eligible_permissions`). Both lists are hospital settings managed in the admin panel (M33 commissioning). Nothing is seeded for a real hospital. With empty lists every request is refused.
2. **Asking (G-S09).** From a patient the clinician cannot open, the clinician chooses "Request emergency access", picks a reason category, types a reason of at least 10 characters, ticks an acknowledgement that the access is recorded and reviewed, and confirms their identity again (fresh sign-in, see Open question 1). The grant is for that one patient at that facility.
3. **Effect.** For the set time (30 minutes by default) the patient counts as inside the clinician's care scope in clinical-core, for the eligible read permissions only. The clinician's other permissions do not change: emergency access never adds a capability the person does not already hold for their own patients.
4. **Visible indication.** While the grant is active the patient header shows a fixed banner: "Emergency access. Ends at HH:MM. Every action is recorded and will be reviewed." with an "End now" action. Stable id `emergency-access-banner`.
5. **Recording.** While the clinician is working under a grant, one use record is written per grant per minute of activity, through `record_break_glass_use`. The exact records read are in the clinical read audit, which names the person and the patient. If the use cannot be recorded the patient is not opened. (Changed during build, 10 December 2026: the service admits a request before it knows which patient is being opened, so per-request recording would have logged unrelated activity. A denied attempt after the grant ends is an ordinary refusal and is not written as a break-glass use.)
6. **End.** The grant ends when its time is over (30 minutes by default; the length it started with is stamped on it), when the clinician ends it, or when a reviewer revokes it. It cannot be extended. A new one needs a new request and reason.
7. **Review (M33-S07).** A different person with review authority accepts or escalates each ended grant; escalation needs a note. The office dashboard already shows overdue reviews.
8. **Failing safe.** If clinical-core cannot reach the identity database, emergency grants give no access and normal care-scope access is unaffected.
9. **Offline.** Requesting needs the hospital's own server (identity database), not the internet. It works on the hospital network with the internet down. It is not available on a device that cannot reach the hospital server (see Deferred).

## Design

| Piece | Change |
| --- | --- |
| Identity database | New file `break_glass_care_scope_v1.sql`: a definer function `break_glass_admit_patients(cell, facility, actor, correlation)` that returns the patient of each active grant carrying the permission `clinical:emergency-patient-access` with `resource_ref` `patient:<uuid>`, and records the activity. Execute is granted to the role the clinical roster already uses. No change to `break_glass_v1.sql`. Built. |
| clinical-core | `WorkforceGrantRoster.forVerifiedIdentity` adds the emergency patient to the permitted set; permissions are untouched; any failure opens nothing. Built. The unused `EmergencyAccessPolicy` reference class is still to be removed. |
| Web | G-S09 becomes a working request form calling the existing M33 break-glass route with the patient reference; patient header banner; "End now". EN and FR. |
| Demo | `db-init` applies the identity break-glass files; demo seed lists two personas as allowed to request and one as reviewer, clearly synthetic. |
| Production chart | Documents the new identity file in the DBA list; no default authorities. |

## Commands

- Database: `node --test tests/break_glass_postgres.test.mjs` (extended) with disposable PostgreSQL 18.6.
- clinical-core: `mvn -o -B -ntp test -Dtest=EmergencyAccessPgIntegrationTest` (new), Java 25.
- Web: `node --test tests/emergency_access_request.test.mjs` (new); browser check on the demo.

## Testing strategy and success criteria

Each is a test that must pass on disposable PostgreSQL 18.6 with restricted roles:

1. A clinician outside the care team gets 403 for the patient; after a valid request gets 200; a use record exists for the read.
2. The same clinician still gets 403 for a second patient.
3. When the time is over and after "End now" the next read is 403 and a denied use is recorded.
4. A person not on the allowed list, an empty reason, a non-eligible permission, or no acknowledgement: refused, nothing granted.
5. Emergency access does not add a capability: a clinician without prescribing rights cannot prescribe for the emergency patient.
6. The requester cannot review their own grant; review is refused while the grant is active.
7. Identity database down: emergency patient 403, own patients still 200.
8. Audit chain verifies after the scenario.
9. Browser: request from G-S09, banner visible with end time, "End now" removes access, reviewer sees it in M33-S07. EN and FR, 375 px and desktop, keyboard only.

## Boundaries

- Always: fail closed; one patient per grant; record every use; hospital lists are settings, never hardcoded.
- Ask first: any change to the default of 30 minutes, to who reviews, or to which permissions are eligible by default in the demo.
- Never: a shared account or password; extending a grant; emergency access to write or sign anything the person could not already do; bypassing Issue #71 clinical gates; switching off the review.

## Out of scope (deferred)

- A second person approving at request time (specs ask for review afterwards, not approval before).
- Notifying the patient's care team or the privacy officer when a grant is made.
- Emergency access on a device that cannot reach the hospital server.
- Emergency access in operations, pharmacy or other services' own patient checks (V1 covers clinical-core, which holds the chart).
- Patient-portal disclosure of emergency accesses.

## Open questions for the owner

1. **Confirming identity at request time.** Options: (a) password or PIN again through staff sign-in, (b) acknowledgement only in V1. Recommended: (a).
2. **Reason categories.** Proposed: immediate threat to life; unidentified or unconscious patient; urgent cover for an absent colleague; other (text required). A hospital setting.
3. **What an emergency grant opens.** Proposed: read of the whole chart, plus whatever the clinician may already do for their own patients (for example record vitals, prescribe if they are a prescriber). Alternative: read only.
4. **Demo defaults.** Proposed: doctor and nurse personas may request; the access administrator and the privacy officer review.
