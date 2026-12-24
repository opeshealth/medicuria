# 2. Queue and triage

**Who:** receptionist (arrival and ticket), triage nurse or nurse (first look, call, assessment).

```mermaid
flowchart TD
  A[Arrival recorded, ticket given] --> B{Emergency?}
  B -->|Yes| F[Called at once]
  B -->|No| C{Paid or covered?}
  C -->|No| D[Waiting for payment] --> C
  C -->|Yes| E[First look by the nurse] --> F
  F --> G[Triage assessment and priority] --> H[Nurse signs]
  H --> I[Doctor's queue]
```

## Steps

1. **Arrivals**, `/workforce?desk=arrivals`: choose the visit type and how the patient pays: send to the cashier, insurance card checked, or emergency that pays later (with a reason).
2. The row shows whether the patient is at the cashier or has paid. See [Paying before service](08-paying-before-service.md).
3. **Today's queue**, `/workforce?desk=queue`: reception follows, corrects or removes a ticket, with a reason.
4. **Triage queue**, `/workforce/triage/triage-queue` (in the nurse's side menu; a triage nurse opens it from "All my pages"): the nurse takes a first look at each waiting patient, then calls the ticket.
5. In the triage card, record the complaint, danger signs, allergies, vital signs, pregnancy, weight of a child, and the priority. A sign that cannot be measured is marked so, with the reason.
6. Sign. The patient moves to the doctor's **Patient queue**, which is the same address as the triage queue.
7. A patient who gets worse while waiting: use "Triage again" or "Escalate now".

The **Waiting room screen**, `/workforce?desk=screen`, shows ticket calls. Places where patients check in are on **Check-in points**, `/workforce?desk=points`.

## What the system does by itself

- Moves a danger sign to the emergency priority.
- Never holds an emergency for payment or for the first look.
- Sorts the queue by priority, then by waiting time.
- Keeps an unfinished arrival on the lists over midnight.
- Tells the triage nurses when a waiting patient is due for a new assessment.
- Tells the doctor on duty when an emergency patient arrives.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Waiting for payment at the cashier | The patient pays the consultation fee at the cashier. If the patient is an emergency, record that with the reason. |
| Billing does not answer | A routine patient goes on and the visit is marked, by default. |
| The hospital has not approved its list of priorities | A pharmacist proposes the list and the head pharmacist approves it, at the bottom of **Triage assessment**, `/workforce/triage/triage-assessment`. Until then the priority is only in the triage note and does not reach the doctor's queue: tell the doctor. |
| The consultation fee is not set up | The finance manager sets the fee. Emergencies go on meanwhile. |
| The patient is on hold | Do not call or move the patient until the hold is cleared. |
| A value is not marked as critical | The hospital enters its own critical limits. None are supplied. |

## Settings

| Setting | Default |
| --- | --- |
| `workflowRules.triage.first_look_before_call` | on |
| `workflowRules.triage.payment_before_consultation` | on |
| `workflowRules.triage.triage_before_consultation` | on |
| `workflowRules.triage.signed_assessment_before_consultation` | on |
| `orderFlow.triageSecondCheck` | off |
| `m03.reception.openArrivalHours` | 24 |
| `m03.triage.reassessmentAlert`, `m03.emergency.arrivalAlert` | on |
| `m03.triage.glucoseUnit` | mmol/L |
| `m03.triage.vitalRanges` | empty: the hospital enters them |
| `m03.payment.whenBillingDoesNotAnswer` | go on |

## Not built

- Ticket calls by SMS. No SMS provider is connected.

## For developers

`services/clinical-core/src/main/java/org/medicuria/triage`, `services/clinical-core/src/main/java/org/medicuria/workflowrules`, `apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx`.
