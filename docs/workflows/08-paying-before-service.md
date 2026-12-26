# 8. Paying before service, and the exceptions

**Who:** cashier. The person who gives the service records an exception. The hospital director or the finance manager lets a patient leave who cannot pay.

```mermaid
flowchart TD
  A[Service is requested] --> B{Admitted, emergency or urgent?}
  B -->|Yes| G[Service is given, bill is paid later]
  B -->|No| C{Paid, insured or exempt?}
  C -->|Yes| G
  C -->|No| D[Cashier]
  D --> E{Can pay?}
  E -->|Yes| C
  E -->|No| F[Credit, discount or a written reason] --> G
```

## The rule

An outpatient pays first. An admitted patient and an emergency patient are treated first.
So are a woman whose labour is open and her newborn, also before they have a bed.

| Service | Waits for payment |
| --- | --- |
| Triage and consultation | yes |
| Laboratory test | yes, before the sample |
| Imaging | yes, before the check-in |
| Medicine | yes, before the handover |
| Planned operation or procedure | yes |
| Blood | yes, before it leaves the blood bank |
| Planned ambulance trip | yes |
| Antenatal visit, planned birth, clinic session | only where the hospital switches it on, one switch each; otherwise charged when recorded. On: charged at the arrival or when planned, and the start waits. A labour or a birth under way never waits, and a finding is always recorded |
| Mortuary | no: charged when recorded |

A transfer or mobile payment counts as soon as the cashier has recorded it. A second person checks it afterwards. For triage and consultation the hospital can choose to wait for that check. A payment the operator has not confirmed, or a part of the bill, does not count.

**Exceptions:** an admitted patient, an emergency (for the hours set), an urgent order, the newborn of an admitted mother, a patient with accepted insurance, credit or exemption, and a reason written by the member of staff.

## Steps

1. The service is requested. The charge is created with the approved price.
2. **Cashier desk**, `/workforce/billing/cashier-payment`: the cashier finds the patient and takes the payment.
3. The service page shows that the patient has paid. The service is given.
4. If the patient cannot pay, ask for a discount, credit or an exemption. See [Cashier, billing and insurance](14-cashier-billing-and-insurance.md).
5. At discharge, the bed waits for the cashier. By day the hospital director or the finance manager can release a patient who cannot pay: "Release without payment", with the reason. At night the ward does it. See [Inpatient stay](09-inpatient-stay.md#leaving-without-payment).

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Waiting for payment, but the patient paid | Refresh. If it stays, the cashier checks that the payment covers this service. |
| The insurer's share was entered, but the patient still waits | Enter the share with its claim reference. Without it, the share is not counted. |
| The service has no price | Finance sets the price. A consultation without a fee does not hold the patient, by default. |
| "Waiting for the bill, or no price yet" | Try again in a minute, or ask the cashier. |
| Billing does not answer | The service goes on and is marked, so that it can be billed later. |
| Real emergency without the mark | Record the exception with its reason. Care comes first. |

## Settings

| Setting | Default |
| --- | --- |
| `workflowRules.triage.payment_before_consultation` | on |
| `workflowRules.lab.payment_before_collection` | on |
| `m12.workflow.paymentBeforeScan` | on |
| `m13.dispensing.medicinesWaitForPayment` | on |
| `procedures_wait_for_payment`, `transfusions_wait_for_payment`, `trips_wait_for_payment` | 1 (yes) |
| `workflowRules.maternity.payment_before_visit`, `workflowRules.maternity.payment_before_planned_birth` | off |
| `specialty_sessions_wait_for_payment` | 0 (no) |
| `workflowRules.discharge.payment_before_bed_release` | on |
| `discharge_release_jobs` | hospital director, finance manager |
| `discharge_night_release` | 1 (yes) |
| `discharge_night_release_from_hour`, `discharge_night_release_until_hour` | 20, 7 |
| `m03.emergency.paysLaterHours` | 72 |
| `consultation_fee_charge_point` | reception |
| `missing_consultation_fee_holds_patient` | 0 (no) |
| `consultation_accepts_unverified_transfer` | 1 (yes) |
| `m19.clearancePolicy.acceptInsurance`, `m19.clearancePolicy.acceptCredit`, `m19.clearancePolicy.acceptExemption` | on |

## Not built

- Payment in instalments with a plan of dates.
- An automatic answer from a mobile money operator. The cashier checks the payment by hand.

## For developers

`services/operations-core/src/main/java/org/medicuria/operations/billing`, `services/clinical-core/src/main/java/org/medicuria/workflowrules`.
