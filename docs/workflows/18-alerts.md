# 18. Alerts, and who is told

**Who:** everyone who receives an alert. The IT administrator chooses who is told.

```mermaid
flowchart TD
  A[Critical value, finding or event] --> B{Somebody on duty in the roster?}
  B -->|Yes| C[Doctor on duty]
  B -->|No| D[Everyone who holds the chosen jobs]
  A --> E[Copy to the jobs that receive every urgent alert]
  C --> F{Confirmed in time?}
  D --> F
  F -->|Yes| G[Closed, with name and time]
  F -->|No| H[Told again, and more jobs are told]
```

## What starts an alert

| Event | Told first |
| --- | --- |
| Critical laboratory value, as soon as it is entered | the doctor who asked; after 30 minutes, the doctors on duty |
| Critical imaging finding | the doctor who asked |
| Vital sign outside the critical limits | the doctor on duty |
| Emergency arrival, ambulance announced | the doctor on duty and the emergency team |
| Warning in labour, after birth or in pregnancy | the doctor |
| Dose not given, reaction to a medicine or blood | the doctor |
| Nursing task soon due | the nurse who has the task |

## Steps

1. The alert appears in **Notifications**, `/workforce/notifications/notification-inbox`, and on the pages of the patient.
2. Open it, act, and confirm. A note is asked for a critical alert.
3. IT chooses who is told on **Message templates and routing**, `/workforce/notifications/communication-template-and-routing`.
   IT opens this page from "All my pages".
4. IT follows what could not be delivered on **Delivery failures**, `/workforce/notifications/delivery-failures-and-escalation`, and sends it again.

## What the system does by itself

- Reads the published roster to find who is on duty.
- Repeats an open alert and tells more people when nobody confirms.
- Holds an alert that finds nobody and tries again.
- Warns on the routing page when a rule names nobody.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Nobody is on duty in the roster | The chosen jobs are told instead. Publish the roster on `/workforce/human-resources/staff-roster`. |
| A role names nobody | Give the job to somebody, or choose another job on the routing page. |
| A critical laboratory result stays open | A doctor acknowledges it on **Results inbox**, or the laboratory records the telephone call. See [Laboratory](05-laboratory.md#critical-value). |
| The alert was not delivered | Telephone. Then IT sends it again. |

An alert on the screen never replaces the telephone in an emergency.

## Settings

| Setting | Default |
| --- | --- |
| `m37.doctorOnDutyRole`, `m37.emergencyAlertRole` | doctor, emergency nurse |
| `m37.urgentAlertJobs` | hospital director, IT administrator |
| `m37.escalationJobs` | doctor, medical director |
| `m37.doctorAlertJobs` | doctor, specialist doctor |
| `m37.criticalAcknowledgementNote` | asked where the page offers it |
| `m06.reminderMinutes` | 15 |
| `lab.criticalEscalationMinutes` | 30 |
| `m10.tasks.reminderLeadMinutes` | 15 |

## Not built

- Alerts to a phone whose app is closed.

## For developers

`services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java`, `services/operations-core/src/main/java/org/medicuria/operations/OnDutyRoster.java`, `services/operations-core/src/main/java/org/medicuria/operations/RecipientDirectory.java`.
