# 3. Emergency and mass casualty

**Who:** triage nurse, nurse, doctor, ward manager. Hospital director or medical director lowers or ends a mass casualty alert.

```mermaid
flowchart TD
  A[Ambulance call or walk-in] --> B[New arrival, name not needed]
  B --> C[Triage and priority]
  C --> D{Where?}
  D --> E[Resuscitation]
  D --> F[Observation bed]
  E --> G[Outcome]
  F --> G
  G --> H[Home]
  G --> I[Admission]
  G --> J[Other hospital]
  G --> K[Death]
  G --> L[Left early]
```

## Steps

1. **New arrival**, `/workforce/emergency?view=arrival`: record the patient. The name, the age and the sex may be completed later. An ambulance on its way can be announced here.
2. **Emergency patients**, `/workforce/emergency?view=patients`: priority, state and place of each patient.
3. **Resuscitation**, `/workforce/emergency?view=resus`, and **Observation beds**, `/workforce/emergency?view=obs`: care and reviews.
4. **Leaving the department**, `/workforce/emergency?view=leaving`: record the outcome: home, admitted, other hospital, died, brought in dead, against advice, left before being seen, or left without telling anyone. A police case can be marked.
5. **Shift handover**, `/workforce/emergency?view=handover`: hand the patients to the next team.
6. Complete the identity when it is known. See [Registration](01-registration-and-consent.md).

### Mass casualty

1. **Mass casualty**, `/workforce/emergency?view=mass`: a doctor, a specialist doctor or the ward manager starts the alert, or raises its level, with the kind of event, the place and the number expected.
2. Doctors, nurses and triage nurses record each casualty with a colour: red, yellow, green, blue or black. No name is needed.
3. The hospital director or the medical director lowers the level and ends the alert.

## What the system does by itself

- Tells the doctor on duty and the emergency team when an ambulance is announced or an emergency patient arrives.
- Lets the patient be treated before paying.
- Reminds the team when an observation patient is due for a review.
- Keeps each change of the mass casualty level with its author and reason.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| You cannot lower or end the alert | Only the hospital director, the medical director or the person the hospital names can. Call them. |
| The alert was changed by somebody else | Read the page again, then repeat the change. |
| No free observation bed | The hospital lists its observation beds in the settings. Send the patient to a ward bed, or free one. |

## Settings

| Setting | Default |
| --- | --- |
| `m03.emergency.paysLaterHours` | 72 |
| `m03.reception.emergencyVisitBypassesPayment` | on |
| `workflowRules.triage.emergency_handover_same_person` | on |
| `workflowRules.emergency.outcome_second_person` | off |
| `emergency.observation_beds`, `emergency.arrival_modes`, `emergency.common_concerns` | hospital's own lists |
| `emergency.observation_review_minutes` | 60 |
| `emergency.pre_alert_max_minutes` | 600 |
| `emergency.settings_two_person` | on |

## Not built

- Live readings from bedside monitors.
- Alerts to a phone whose app is closed. Use the telephone as well.

## For developers

`services/operations-core/src/main/java/org/medicuria/operations/EmergencyStatus.java`, `services/operations-core/src/main/java/org/medicuria/operations/CasualtyBoard.java`, `services/clinical-core/src/main/java/org/medicuria/triage`.
