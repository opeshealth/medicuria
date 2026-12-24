# 7. Prescription, payment and pharmacy

**Who:** doctor (prescribes), cashier (payment), pharmacist or pharmacy technician (prepares and hands over).

```mermaid
flowchart TD
  A[Doctor signs the prescription] --> B[Prescription queue]
  A --> C[Medicine is on the bill] --> D[Patient pays]
  B --> E[Pharmacy checks]
  E -->|Question| F[Ask the doctor] --> E
  E --> G[Reserve stock and mark ready]
  G --> H{Controlled medicine?}
  H -->|Yes| I[Second check and witness] --> J
  H -->|No| J{Paid or exempt?}
  D --> J
  J -->|Yes| K[Hand over, label, advice]
  J -->|No| D
```

## Steps

1. The doctor signs. The pharmacy sees it at once; there is no approval step between them.
2. The patient pays at the cashier. See [Paying before service](08-paying-before-service.md).
3. **Prescription Queue**, `/workforce/pharmacy/dispensing-queue`: open the prescription and check it.
4. If something is not clear, use "Ask the doctor". A medicine can be changed with a reason.
5. **Dispensing**, `/workforce/pharmacy/dispensing-workbench`: choose the lot, then "Reserve stock and mark ready".
6. "Hand over and print label". Name the person who collects when it is asked.
7. **Counselling**, `/workforce/pharmacy/dispensing-handover`: record the advice given.
8. Not supplied: choose the reason (bought outside, no money, refused, out of stock, not collected).
9. A batch is recalled: see [below](#recalled-batch).
10. A medicine brought back: **Returns & Waste**, `/workforce/pharmacy/medication-receipt-return-and-adjustment`.

### Recalled batch

1. A pharmacist or pharmacy technician opens the batch in the pharmacy stock, writes the reason and presses "Recall". From then on nobody can hand it over, even when it was already prepared for a patient.
2. A recall in the pharmacy cannot be undone. When you are not sure yet, press "Quarantine": it can be released later.
3. Move the batch to a quarantine place, away from the shelves.
4. Look for the patients who already received it, and tell the doctor. The system does not call them.
5. The stock office has its own recall for gloves, syringes and dressings: see [Stock and purchasing](15-stock-and-purchasing.md). One does not start the other.

## What the system does by itself

- Checks allergy, interaction and dose when the doctor signs.
- Puts the medicine on the bill when the prescription reaches the pharmacy.
- Refuses expired and recalled lots.
- Lowers the stock at the handover and writes the controlled medicine register.
- Lists orders that did not reach the pharmacy as not received.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| "Waiting for payment: send the patient to the cashier." | The patient pays. An admitted or emergency patient goes on; another case needs a reason. |
| Awaiting second check | Another person checks the controlled medicine. |
| A witness is needed | The witness enters their own PIN. |
| The doctor must reassess this prescription first | Ask the doctor to look at it again, then go on. |
| "This batch was recalled. Do not hand it over." | Record it as not handed over under Exceptions, then prepare another batch. |
| Not enough stock | Give a part with a reason, change the medicine, or mark it not supplied. |
| Reserved but not collected | Release the reserved stock. |
| Given in error | Record "Given in error" with the reason; nothing is erased. |

## Settings

| Setting | Default |
| --- | --- |
| `m13.dispensing.medicinesWaitForPayment` | on |
| `medicine_charged_when_prepared` | 2: when the prescription reaches the pharmacy |
| `m13.dispensing.secondCheckScope` | controlled medicines |
| `m13.dispensing.technicianMayDispense` | on |
| `m13.dispensing.substitutionSecondPerson` | only when the change is not an approved substitute |
| `m13.dispensing.recipientNameRequired` | controlled medicines |
| `m13.dispensing.partialReasonRequired` | on |
| `m13.dispensing.returnDefault` | destroy |
| `m13.counselling.requiredFor`, `m13.counselling.blocksHandover` | new and controlled medicines, does not block |
| `m13.handover.witnessJobs` | hospital's list of jobs |

A controlled medicine always needs a witness. This is not a setting.

## Not built

- Sending a prescription electronically to a pharmacy outside the hospital. Print it.

## For developers

`services/pharmacy-core`, `services/clinical-core/src/main/java/org/medicuria/medication`.
