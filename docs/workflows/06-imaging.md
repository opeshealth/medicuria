# 6. Imaging

**Who:** doctor (request), radiographer (check-in and scan), radiologist (screening review and report).

```mermaid
flowchart TD
  A[Doctor requests an examination and answers the safety questions] --> B{Risk?}
  B -->|Yes| C[Screening review by the radiologist]
  B -->|No| D[Appointment or walk-in]
  C --> D
  D --> E{Paid, covered or emergency?}
  E -->|No| F[Cashier] --> E
  E -->|Yes| G[Check in] --> H[Scan] --> I[Report] --> J[Verification] --> K[Released to the doctor]
  I -->|Critical finding| L[Doctor told at once]
```

## Steps

1. The doctor signs the request with the safety questions (pregnancy, implants, contrast).
2. **Request queue**, `/workforce/radiology/request-queue`: the request is accepted. A request with a risk goes to **Screening review**, `/workforce/radiology/screening-review`.
3. **Arrival queue**, `/workforce/radiology/arrival-queue`: check the patient in. An appointment is not needed by default. Appointments are on **Schedule**, `/workforce/radiology/schedule`.
4. **Scanning queue**, `/workforce/radiology/scanning-queue`: confirm the identity, make the images, record the examination and the dose.
5. **Reporting queue**, `/workforce/radiology/reporting-queue`: write the report.
6. **Verification queue**, `/workforce/radiology/verification-queue`: verify it. A radiologist may verify their own report by default.
7. **Critical findings**, `/workforce/radiology/critical-findings`: telephone the doctor and record it.
8. **Results to release**, `/workforce/radiology/results-to-release`: release the report.

## What the system does by itself

- Reads the payment state. Imaging never takes money and never holds an emergency.
- Tells the doctor about a critical finding and repeats it to others when nobody confirms.
- Lists a patient for scanning only after check-in.
- Keeps the dose log and the list of repeated images.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Not paid | Send the patient to the cashier. An emergency goes on. |
| No examination can be chosen | The imaging head enters and offers the examinations and rooms in the settings, `/workforce/radiology/settings`. |
| Screening waits | The radiologist decides on Screening review. |

## Settings

| Setting | Default |
| --- | --- |
| `orderFlow.imagingWalkIn` | on |
| `m12.workflow.paymentBeforeScan` | on |
| `m12.workflow.scanAfterArrival` | on |
| `m12.workflow.arrivalQuestionsRequired` | off |
| `m12.workflow.riskyScreeningSecondPerson` | off |
| `m12.workflow.onlyOrderingDoctorAcknowledges` | off |
| `m12.workflow.sonographerPreliminaryReports` | on |
| `workflowRules.imaging.report_second_reader` | off |

## Not built

- No image archive (PACS) and no scanner is connected yet. The settings for the link exist.

## For developers

`services/clinical-core/src/main/java/org/medicuria/imaging`, `apps/web/components/imaging-drawn`.
