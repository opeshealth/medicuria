# The synthetic sandbox

The sandbox is the Medicuria test stack, started on a developer machine or on a GitHub runner. This page says how to start it, how to sign in, how the triage to consultation workflow runs call by call, and what an outside API client cannot do today.

Front page: [README.md](README.md). Reference of every operation: [triage-to-consultation.md](triage-to-consultation.md).

## Read this first

- The stack holds invented patients and invented staff only. Its passwords, keys and certificates are throw-away values made at start. The clinical service of the stack refuses to start without the setting `MEDICURIA_SYNTHETIC_DATA_ACK`, which says the data is synthetic.
- Never point the stack, or anything on this page, at a real hospital database.
- Starting the stack deletes the stack's own database first. Do not run the start command on a machine where people are using a stack, such as the demo machine. The script stops when it finds the file `.pilot-keep` in the `deploy/synthetic` folder, which marks a stack that keeps its data.
- How this page was checked: every command and file named here exists in the repository, and every request and answer body shown here validates against the contract (`python tests/test_api_reference_current.py`). The stack was not started to write this page. The page reports no run results.

## What you can and cannot do today

You can:

- read the contract and the reference, and validate your own request bodies against the contract without any running service;
- start the stack, sign in as a synthetic nurse or doctor in a browser, and follow the workflow on the screens;
- run the scripted journey, which does the whole workflow in a signed-in browser, records the exchanges and checks them against the contract. See "The scripted journey" below;
- drive the web application's own routes from a script with a signed-in session, as the repository's seeding scripts do. See "The web application's routes" below. Those routes are not this API.

You cannot, as an outside API client:

- obtain an access token for the clinical service. There is no API key, no client registration for outside systems and no sign-in that hands a token to a client. "Why there is no token for you" below gives the details;
- reach the clinical service on a published address. The stack publishes the web address and the sign-in address only;
- record your own direct exchanges with a tool from the repository. The only recorder is inside the scripted journey, and it records the web application's routes as the browser sees them.

So today the calls in "The workflow, call by call" can be sent only by the web application's server, which holds the credentials. They are written down so that the sequence, the bodies and the expected answers are exact. They are ready for the day a sandbox token exists.

## Start the stack

You need Docker with Compose, Bash (Git Bash on Windows), Python 3 and Node.js. The script builds and starts more than fifteen containers, so it needs a machine with enough memory. GitHub Actions runs the same script (`.github/workflows/m03-triage-to-consultation.yml` and `.github/workflows/nav-m03-triage-browser.yml`).

The shortest start, with the settings this workflow needs:

```sh
MEDICURIA_SYNTHETIC_PILOT_ROLES=1 MEDICURIA_SYNTHETIC_PATIENT_SCOPE=facility-registered bash deploy/synthetic/e2e/up-e2e.sh
```

The script ends with `STACK READY` or `STACK NOT READY`. Add `--nobuild` to reuse images that are already built.

The two settings are read in `deploy/synthetic/compose.e2e.yaml`:

- `MEDICURIA_SYNTHETIC_PILOT_ROLES=1` gives the synthetic doctor the permission `triage:receive`. Without it the doctor can read the queue but cannot start or complete a consultation.
- `MEDICURIA_SYNTHETIC_PATIENT_SCOPE=facility-registered` lets care staff open a patient who was registered after the stack started. Without it only the patients seeded at start are in their care, and a new patient is answered as not found.

What the stack publishes on the machine, on `127.0.0.1`:

| Address | What |
|---|---|
| `https://web-synthetic.test:13443` | The web application, behind the stack's TLS edge. |
| `https://oidc-synthetic.test` on port 13444 | The synthetic sign-in service. The port is the setting `MEDICURIA_SYNTHETIC_OIDC_PORT`. |

The certificates come from a certificate authority that the stack creates at start. A browser will warn about them.

To stop the stack and delete its data, use the command the workflows use:

```sh
docker compose -f deploy/synthetic/compose.yaml -f deploy/synthetic/compose.e2e.yaml -f deploy/synthetic/compose.staff-signin.yaml --profile tools --profile needs-governed-config --profile handout down -v --remove-orphans
```

### The full preparation, as the journey's workflow does it

A fresh stack has triage stations, but no consultation points, no doctor assigned to a point and no billing set up. The workflow `.github/workflows/m03-triage-to-consultation.yml` prepares all of that. It is the reference: when this page and the workflow differ, the workflow is right. Its steps, in order:

1. It names the two hosts `web-synthetic.test` and `oidc-synthetic.test` on the machine with the address 127.0.0.1, in the hosts file.
2. It sets the settings and starts the stack with the staff sign-in add-on:

   ```sh
   export MEDICURIA_SYNTHETIC_PILOT_ROLES=1
   export MEDICURIA_SYNTHETIC_PATIENT_SCOPE=facility-registered
   export MEDICURIA_SYNTHETIC_EXTRA_COMPOSE=compose.staff-signin.yaml
   export MEDICURIA_SYNTHETIC_STAFF_SIGNIN_URL=https://web-synthetic.test:13443/staff-signin
   export MEDICURIA_SYNTHETIC_OIDC_PORT=443
   export DEMO_WEB_ORIGIN=https://web-synthetic.test:13443
   bash deploy/synthetic/e2e/up-e2e.sh
   ```

   With `MEDICURIA_SYNTHETIC_OIDC_PORT=443` the sign-in service answers on port 443 of the machine, not on 13444. The seeding scripts need that.

3. It builds and starts the staff sign-in service and gives every synthetic person a staff account:

   ```sh
   docker compose -f deploy/synthetic/compose.yaml -f deploy/synthetic/compose.e2e.yaml -f deploy/synthetic/compose.staff-signin.yaml build staff-signin
   docker compose -f deploy/synthetic/compose.yaml -f deploy/synthetic/compose.e2e.yaml -f deploy/synthetic/compose.staff-signin.yaml up -d --no-build --no-deps --wait --wait-timeout 180 staff-signin
   docker compose -f deploy/synthetic/compose.yaml -f deploy/synthetic/compose.e2e.yaml -f deploy/synthetic/compose.staff-signin.yaml run --rm --no-deps -T staff-signin-seed
   ```

4. It creates four consultation points and assigns the synthetic doctors and nurses to them, signed in as the administrator `orgeditor`:

   ```sh
   node deploy/synthetic/e2e/seed-demo-consultation-points.mjs
   ```

5. It sets up the small billing base that a registration payment needs:

   ```sh
   node deploy/synthetic/e2e/seed-demo-registration-payments.mjs
   ```

A routine patient needs a cleared payment before the nurse can call them and before they enter the doctor's queue. Billing is outside this contract. In the journey a synthetic cashier clears the payment on the screens. On a stack with no billing set up, expect the refusals and the held answer described in the steps below. An emergency is never held for payment.

## Sign in as the triage nurse or the doctor

The persons for this workflow are listed in [`deploy/synthetic/PERSONAS.md`](../../deploy/synthetic/PERSONAS.md):

| Person | Name in the stack | Use |
|---|---|---|
| Triage nurse | `triagenurse` | Arrival, triage steps, sign and send. |
| Doctor | `clinician` | Doctor's queue, start, note, finish. Needs the pilot roles setting above and an assignment to a consultation point. |
| Second doctor | `prescriber` | A doctor of another consultation point, to see that a queue is limited to its own doctors. |
| Administrator | `orgeditor` | Creates consultation points and assigns staff. |

To reach the stack by name, start Chrome with the flag the browser tests pass (`tests/nav_m03_triage_browser.cjs`), or name the two hosts in the hosts file as the workflow does:

```text
--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:13443, MAP oidc-synthetic.test 127.0.0.1:13444
```

There are two ways to sign in.

**With a button, no password.** The synthetic sign-in service shows one button for each person.

1. Open `https://web-synthetic.test:13443/api/operations/auth/start`.
2. Accept the certificate warning. Click the button of the person.
3. The browser lands in the staff area. The triage queue screen is at `/workforce/triage/triage-queue`.

**With the staff sign-in form.** This needs the staff sign-in add-on from the full preparation above. It is the hospital's own way to sign in: a staff ID with a password or a PIN.

1. Print the staff IDs and one-time passwords of the synthetic accounts. They exist only inside this stack:

   ```sh
   docker compose -f deploy/synthetic/compose.yaml -f deploy/synthetic/compose.e2e.yaml -f deploy/synthetic/compose.staff-signin.yaml run --rm -T staff-signin-handout
   ```

2. Open `https://web-synthetic.test:13443/login` and choose the staff sign-in.
3. Type the staff ID and the one-time password. At first use the form asks the person to set their own password and PIN.

In both ways the browser holds a session cookie. It never holds an access token for the clinical service: the web application's server keeps that to itself.

## The scripted journey

`tests/m03_triage_to_consultation.browser.cjs` runs the whole workflow on the prepared stack in a signed-in browser: registration, payment, triage, sign and send, the doctor's queue, the wrong-role refusal, call, start, note, finish and sign-out. It signs in through the staff sign-in form with the accounts of the stack.

First check the journey's own tables. This needs no browser and no stack:

```sh
node tests/m03_triage_to_consultation.browser.cjs --self-check
```

The full run needs the prepared stack, Chrome and the browser driver that the workflow installs. The workflow runs it with:

```sh
node tests/m03_triage_to_consultation.browser.cjs
```

The file's header lists its settings. The workflow's header names a local runner, `python tools/local_ci.py --only m03-triage-to-consultation`. It starts containers too, so never run two of them at the same time.

The journey writes two record files into its results folder:

- `http-contract.jsonl`: the exchanges that count for the contract. At its end the journey gives this file to `tools/validate_recorded_http.py` and fails when a line breaks the contract.
- `http-other.jsonl`: every other exchange, each with the reason it does not count.

Know the limits of that record:

- It is taken in the browser, from the web application's routes. A line counts for the contract only when the web route hands the service's answer through unchanged. The table in the journey's file says which routes those are. It does not cover every operation of the contract.
- The browser does not see the service's response headers, so the record carries none and the header rule is not checked.
- It is evidence about the service behind the web application. It is not a call by an outside client.

This page reports no result of a run. Read the results of the workflow's runs on GitHub.

## Why there is no token for you

The reference says every call carries a bearer token. On the test stack such tokens come from three places. None is open to an outside client.

1. The web application's server. After a person signs in, the server exchanges the person's session for a token for the clinical service. The exchange needs the web application's own secret (`client_secret`), which lives only inside the stack. The code is in `apps/web/lib/clinical-cell.mjs` and `deploy/synthetic/oidc-issuer/Issuer.java`.
2. The stack's own probe. `deploy/synthetic/init/probe-clinical.sh` signs a token with the stack's signing key, inside the stack, to prove that the service accepts it. It does not print the token. It is a self-check, not a sign-in.
3. Internal service accounts, for the stack's background workers. Their secrets live only inside the stack.

The sign-in service also registers two phone applications as clients. They may ask for the offline, staff records and portal services only, not for the clinical service (`deploy/synthetic/init/secrets.sh`).

The address is a second obstacle. The clinical service has no published port. Inside the stack the TLS edge sends requests for the name `clinical-api-synthetic.test` to it (`deploy/synthetic/e2e/edge-routes.mjs`). No script exports the stack's certificate authority, and no page documents that name for outside use.

What is missing before an outside client can use the sandbox:

1. A sandbox client at the synthetic sign-in service that may ask for the clinical service, or a documented command that prints a short-lived token for a named synthetic person.
2. A documented address for the clinical service, with the certificate authority exported.
3. A recorder for direct calls, with response headers. The one in the journey records the web application's routes.
4. One command that prepares a patient who is ready for the doctor, without the screens.
5. A smaller stack for this workflow alone.

None of this exists today. This page will name the commands when they do.

## The web application's routes

The web application's server offers its screens a set of routes under `/api/clinical/`. A script can call them with a signed-in session. The function `signIn` in `deploy/synthetic/e2e/demo-session.mjs` signs in through the same flow as a browser, with the synthetic person named in `login_hint`. The two seeding scripts above use it. It reads the web address from the setting `DEMO_WEB_ORIGIN` and the sign-in address from `MEDICURIA_SYNTHETIC_ISSUER`.

These routes are not the API described here:

- their paths differ from the contract's paths;
- some bodies carry an extra member that only the web tier understands, and some answers are wrapped in an envelope;
- a changing request must carry the web address as its origin and a token from the session;
- the web tier changes some answers. For example it turns a 403 from the service into a 404.

They have no contract and can change with any release of the screens. Use them to watch the workflow. Do not build an integration on them.

## The workflow, call by call

Each step names the operation and links to its example in the reference. The examples read shell variables. Set them first:

```sh
export MEDICURIA_API="https://hospital.example.invalid/api/v1"   # the address of the clinical service, when you have one
export MEDICURIA_TOKEN="..."                                     # the access token of the person who acts in the step
export PATIENT_ID="..."                                          # a registered patient in the person's care
export CASE_ID="..."                                             # a new lowercase UUID that you choose for this visit
```

Every changing request carries a `commandId`. Choose a new UUID for each step. The identifiers in the examples are the contract's invented ones. Read `expectedRevision` from the previous answer: the numbers in the examples assume the exact sequence below.

### The nurse

Use the triage nurse's token.

1. Record the arrival: [`recordTriageArrival`, request `walkIn`](triage-to-consultation.md#ex-recordtriagearrival-request-walkin). Expect HTTP 201 and revision 1. The case is at stage `ARRIVED`.
2. Record the first look: [`sendTriageCommand`, request `firstLook`](triage-to-consultation.md#ex-sendtriagecommand-request-firstlook). Expect HTTP 200. Each accepted step raises the revision by one.
3. Put the patient in a triage station's queue: [request `addToQueue`](triage-to-consultation.md#ex-sendtriagecommand-request-addtoqueue). The case moves to `WAITING`.
4. Record the payment state. The contract has no example for this step, so one is given here:

   <!-- example: request sendTriageCommand -->
   ```sh
   curl -sS -X POST "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/commands" \
     -H "Authorization: Bearer $MEDICURIA_TOKEN" \
     -H "Accept: application/json" \
     -H "Content-Type: application/json" \
     -d '{"commandId":"00000000-0000-4000-8000-00000000f004","expectedRevision":3,"action":"PAYMENT_CHECK"}'
   ```

5. Call the patient to the triage station:

   <!-- example: request sendTriageCommand -->
   ```sh
   curl -sS -X POST "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/commands" \
     -H "Authorization: Bearer $MEDICURIA_TOKEN" \
     -H "Accept: application/json" \
     -H "Content-Type: application/json" \
     -d '{"commandId":"00000000-0000-4000-8000-00000000f005","expectedRevision":4,"action":"QUEUE_CALL"}'
   ```

   The case moves to `CALLED`. A routine patient whose payment is not cleared is refused here with HTTP 409 and a code such as `payment_not_cleared` or `payment_policy_not_configured`. That refusal is the payment rule working, not a fault.

6. Begin the assessment:

   <!-- example: request sendTriageCommand -->
   ```sh
   curl -sS -X POST "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/commands" \
     -H "Authorization: Bearer $MEDICURIA_TOKEN" \
     -H "Accept: application/json" \
     -H "Content-Type: application/json" \
     -d '{"commandId":"00000000-0000-4000-8000-00000000f006","expectedRevision":5,"action":"ASSESSMENT_BEGIN"}'
   ```

   The case moves to `ASSESSING`.

7. Record a vital sign: [request `recordVital`](triage-to-consultation.md#ex-sendtriagecommand-request-recordvital). One request for each measurement. Its time must not be before the arrival and not in the future, so replace the example's time with the current time.
8. Find the consultation point: [`listConsultationPoints`](triage-to-consultation.md#ex-listconsultationpoints-call). Take the `pointId` of an active point.
9. Sign and send: [request `signAndSend`](triage-to-consultation.md#ex-sendtriagecommand-request-signandsend), with your point in `reference`. The case moves to `ASSESSED`. The answer carries `handoff`:
   - [`QUEUED`](triage-to-consultation.md#ex-sendtriagecommand-response-200-signedandqueued): the patient is in the doctor's queue.
   - [`HELD`](triage-to-consultation.md#ex-sendtriagecommand-response-200-signedandheld): the patient waits, for example for payment, and enters the queue when the reason clears.

If a reply is lost, send the identical request again. The answer then has `replay` set to true.

### The doctor

Use the doctor's token. The doctor must be assigned to the consultation point.

1. Read the queue: [`listConsultationQueue`](triage-to-consultation.md#ex-listconsultationqueue-call). The patient appears once, as in the [expected answer](triage-to-consultation.md#ex-listconsultationqueue-response-200-onewaiting). A patient has one live ticket in the facility, so the patient is in no other doctor's queue. Take the `entryId` and the `revision` of the ticket and set them:

   ```sh
   export ENTRY_ID="..."      # entryId of the ticket
   ```

2. Read what triage recorded: [`readTriageForTicket`](triage-to-consultation.md#ex-readtriageforticket-call). Read the patient: [`readPatientForTicket`](triage-to-consultation.md#ex-readpatientforticket-call).
3. Call the patient. The contract has no example for this action, so one is given here. Use the revision you just read:

   <!-- example: request actOnConsultationTicket -->
   ```sh
   curl -sS -X POST "$MEDICURIA_API/triage/consultation-queue/$ENTRY_ID" \
     -H "Authorization: Bearer $MEDICURIA_TOKEN" \
     -H "Accept: application/json" \
     -H "Content-Type: application/json" \
     -d '{"action":"CALL","expectedRevision":1,"commandId":"00000000-0000-4000-8000-00000000f009"}'
   ```

   The ticket moves to `CALLED`.

4. Start the consultation: [request `start`](triage-to-consultation.md#ex-actonconsultationticket-request-start). The ticket moves to `IN_CONSULTATION` and the [answer](triage-to-consultation.md#ex-actonconsultationticket-response-200-started) carries `encounterId`: the visit is open. Set it:

   ```sh
   export ENCOUNTER_ID="..."  # encounterId from the answer to START
   ```

   Send the same request again with the same `commandId`. The [answer](triage-to-consultation.md#ex-actonconsultationticket-response-200-startrepeated) is the first one with `replay` set to true, and nothing is started twice.

5. Read the visit to learn its revision: [`readEncounterSummary`](triage-to-consultation.md#ex-readencountersummary-call).
6. Write the note: [request `createDraft`](triage-to-consultation.md#ex-sendencounternotecommand-request-createdraft), then [request `setSection`](triage-to-consultation.md#ex-sendencounternotecommand-request-setsection) for each section. Use the visit's revision as `expectedRevision`, then the revision of each receipt.
7. Read the note back: [`listEncounterNotes`](triage-to-consultation.md#ex-listencounternotes-call), then [`readEncounterNote`](triage-to-consultation.md#ex-readencounternote-call) with the note's identifier in the variable `NOTE_ID`.
8. After a reload of the screen, the doctor's own open consultations are found with this call:

   <!-- example: call listConsultationQueue -->
   ```sh
   curl -sS -X GET "$MEDICURIA_API/triage/consultation-queue?scope=mine-in-consultation" \
     -H "Authorization: Bearer $MEDICURIA_TOKEN" \
     -H "Accept: application/json"
   ```

9. Finish the consultation. Use the ticket's current revision:

   <!-- example: request actOnConsultationTicket -->
   ```sh
   curl -sS -X POST "$MEDICURIA_API/triage/consultation-queue/$ENTRY_ID" \
     -H "Authorization: Bearer $MEDICURIA_TOKEN" \
     -H "Accept: application/json" \
     -H "Content-Type: application/json" \
     -d '{"action":"COMPLETE","expectedRevision":3,"commandId":"00000000-0000-4000-8000-00000000f011"}'
   ```

   Expected answer:

   <!-- example: response actOnConsultationTicket 200 -->
   ```json
   {
     "entryId": "00000000-0000-4000-8000-0000000000e1",
     "state": "COMPLETED",
     "revision": 4,
     "encounterId": "00000000-0000-4000-8000-0000000000d1",
     "replay": false
   }
   ```

   The ticket leaves the queue. The visit is not closed by this step, and no signed note is required.

## See a refusal for the wrong role

Starting a consultation is the doctor's act. It needs `triage:receive` and an assignment to the ticket's consultation point. The triage nurse holds `triage:queue` and not `triage:receive`.

Send the [request `start`](triage-to-consultation.md#ex-actonconsultationticket-request-start) with the triage nurse's token. The service answers HTTP 403:

<!-- example: response actOnConsultationTicket 403 -->
```json
{
  "status": 403,
  "code": "permission_denied"
}
```

Nothing is recorded, and the ticket keeps its state.

Two more refusals are worth seeing:

- Send any request with no token. The answer is HTTP 401 with code `authentication_required`.
- Ask for a patient outside the caller's care. The answer is HTTP 404 with code `not_found`. The service does not say whether the patient exists.

Through the web application the same attempt does not show as 403, because the web tier turns a 403 from the service into 404 before the browser sees it. The scripted journey tries it there as the nurse, the cashier and the second doctor. It accepts either status and checks that the ticket did not change.

## Check a recorded exchange against the contract

`tools/validate_recorded_http.py` reads a file with one JSON object on each line, one for each request made to the service. It needs the Python package `jsonschema`, version 4.18 or later.

First check the tool itself:

```sh
python tools/validate_recorded_http.py --self-test
```

A recording looks like this. The first line is an accepted start. The second is the wrong-role refusal:

<!-- example: record -->
```text
{"method":"POST","path":"/api/v1/triage/consultation-queue/00000000-0000-4000-8000-0000000000e1","status":200,"requestBody":{"action":"START","expectedRevision":2,"commandId":"00000000-0000-4000-8000-00000000f010"},"responseBody":{"entryId":"00000000-0000-4000-8000-0000000000e1","state":"IN_CONSULTATION","revision":3,"encounterId":"00000000-0000-4000-8000-0000000000d1","replay":false},"responseHeaders":{"X-Request-ID":"00000000-0000-4000-8000-00000000aa01"}}
{"method":"POST","path":"/api/v1/triage/consultation-queue/00000000-0000-4000-8000-0000000000e1","status":403,"requestBody":{"action":"START","expectedRevision":2},"responseBody":{"status":403,"code":"permission_denied"},"responseHeaders":{"X-Request-ID":"00000000-0000-4000-8000-00000000aa02"}}
```

Save your lines in a file, for example `recorded.jsonl`, and run:

```sh
python tools/validate_recorded_http.py contracts/openapi/medicuria-triage-to-consultation-v1.json recorded.jsonl --coverage
```

The tool lists every line that breaks the contract: an unknown path, an undocumented status or code, a missing or unknown member, a missing `X-Request-ID` header. With `--coverage` it also lists the documented answers that no line exercised. It exits with 0 only when every line conforms.

Be clear about what this proves. A file typed by hand, like the two lines above, proves only that those lines match the contract. A recording proves something about the service only when a program wrote it from real exchanges with a running service. Today the scripted journey is the only such program, with the limits named in "The scripted journey".
