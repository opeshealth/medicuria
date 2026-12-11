## Directed nursing tasks (M10, V496/V497, pilot roles)

| Persona | Permission | What it allows |
| --- | --- | --- |
| `wardmanager` (head of department: ward manager, nurse in charge, matron) | `nursing_task:create`, `nursing_task:assign` | Create a task for a patient or the ward and assign or reassign it to a named nurse on the roster; follow its status (Tasks I assigned) |
| `orgeditor` (hospital administrator) | `nursing_task:ward_assign` | Ward-level tasks only: create, assign, reassign and follow the ones it assigned. No patient task, task list or patient data |
| `wardnurse` (existing) | `nursing_task:perform`, `nursing_handover:*` | Accept the assigned task, record done or not done with a reason; hand over in SBAR with open tasks and doses due; tasks move to the receiving nurse when she acknowledges |
