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
6. A critical value is also told by voice. Record who was told.
7. A wrong released result is corrected or withdrawn with a reason; the earlier version stays on file.

Other pages: **Sent out tests** `/workforce/laboratory/sent-out-tests`, **Test catalog** `/workforce/laboratory/test-catalog`, **Quality control** `/workforce/laboratory/quality-control`. Requests on paper from outside doctors can be entered too.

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
| Quality control failed | Repeat the control, correct the cause, then go on. |
| The test is not in the list | The laboratory manager adds it to the test catalog. |

## Settings

| Setting | Default |
| --- | --- |
| `orderFlow.labAutoAccept` | on |
| `workflowRules.lab.payment_before_collection` | on |
| `lab.ownResultValidationAllowed` | 0 (no) |
| `lab.samePersonMayReceive` | 1 (yes) |
| `lab.managerMayApproveOwnProposal` | 1 (yes) |
| `lab.paperRequestCallSecondPerson` | 0 (no) |
| `lab.criticalEscalationMinutes` | 30 |
| `lab.qcStopOnFail` | on |
| `lab.urgentTurnaroundMinutes`, `lab.statTurnaroundMinutes` | 120, 60 |

## Not built

- No analyser is connected yet. Results are typed in.

## For developers

`services/clinical-core/src/main/java/org/medicuria/laboratory`, `services/clinical-core/src/main/java/org/medicuria/orderflow`.
