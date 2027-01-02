# 5. Laboratory

**Who:** doctor (request), nurse or laboratory staff (sample), laboratory scientist (analysis), laboratory manager (rules, tests and quality).

```mermaid
flowchart TD
  A[Doctor requests a test] --> B{Paid or exempt?}
  B -->|No| C[Cashier] --> B
  B -->|Yes| D[Two identity checks, sample taken]
  D --> E{Sample good?}
  E -->|No| F[Rejected, new sample] --> D
  E -->|Yes| G[Analysis, result entered]
  G --> H[Another person verifies]
  H --> I[Released to the doctor]
  G -->|Critical value| J[Doctor told at once]
```

## Steps

1. The doctor signs the request in the consultation or on the ward. It is accepted automatically.
2. **Samples**, `/workforce/laboratory/laboratory-orders`: call the patient, check two identity details, take the sample and mark it collected.
3. Record the receipt in the laboratory, or reject the sample with a reason.
4. **Worklist**, `/workforce/laboratory/laboratory-bench-worklist`: enter the result and submit it for verification.
5. **Results**, `/workforce/laboratory/results`: another person verifies and releases the result to the doctor.
6. A critical value: follow [the steps below](#critical-value).
7. A wrong released result is corrected or withdrawn with a reason; the earlier version stays on file.

### Critical value

1. The alert goes to the doctor who asked as soon as the value is entered, before it is verified. A result in words is not compared with a limit: press "Mark as critical" and write why.
2. The laboratory telephones the doctor, opens the critical result and records who was reached, how, and what happened: "Record attempt".
3. The doctor reads the result back. Tick "The clinician read the result back correctly", then "Record acknowledgement". This closes the alert.
4. The doctor can also acknowledge it on **Results inbox**, `/workforce/laboratory/critical-result-acknowledgement`: the doctor who asked, or a doctor who treats the patient.
5. If nobody has acknowledged after 30 minutes, the doctors on duty are told and any doctor can acknowledge it. The alert stays open until a person closes it.

Other pages: **Sent out tests** `/workforce/laboratory/sent-out-tests`, **Test Catalog** `/workforce/laboratory/test-catalog`, **Quality Control** `/workforce/laboratory/quality-control`. Requests on paper from outside doctors can be entered too.

## What the system does by itself

- Shows whether each test is paid.
- Warns the doctor when a critical value is entered, and the doctors on duty when nobody confirms in time.
- Stops a test whose quality control failed, by default.
- Shows late tests against the time set for urgent and immediate tests.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Not paid | Send the patient to the cashier, or "Take it unpaid" and write the reason. |
| You entered this result | Another person verifies it, unless the setting allows one person. |
| Not marked as critical although it is | The hospital has no critical limit for this test. Mark it yourself, and ask the laboratory manager to enter the limit. |
| "The clinician must read the result back." | Ask the doctor to repeat the result, then tick the box. |
| Quality control failed | Repeat the control, correct the cause, then go on. |
| The test is not in the list | The laboratory manager adds it to the test catalog. |

## Settings

| Setting | Default |
| --- | --- |
| `orderFlow.labAutoAccept` | on |
| `workflowRules.lab.payment_before_collection` | on |
| `lab.ownResultValidationAllowed` | 0 (no) |
| `lab.validatorJobs` | none picked (by rights) |
| `lab.samePersonMayReceive` | 1 (yes) |
| `lab.managerMayApproveOwnProposal` | 1 (yes) |
| `lab.paperRequestCallSecondPerson` | 0 (no) |
| `lab.criticalEscalationMinutes` | 30 |
| `lab.criticalPhoneAcknowledgement` | on |
| `lab.qcStopOnFail` | on |
| `lab.urgentTurnaroundMinutes`, `lab.statTurnaroundMinutes` | 120, 60 |

## Not built

- No analyser is connected yet. Results are typed in.

## For developers

`services/clinical-core/src/main/java/org/medicuria/laboratory`, `services/clinical-core/src/main/java/org/medicuria/orderflow`.
