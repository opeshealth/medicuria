# M14 recovery handover with a named, accountable receiver

Engineering evidence only. M14 stays dark behind the Issue #71 gate, and hospital release remains with independent reviewers.

## How it works

1. The case reaches recovery only after the WHO checklist sign-out phase is complete (V083, unchanged).
2. A person with `m14:handover` picks a receiver from the staff on shift and writes the four SBAR parts. The case stays in recovery.
3. The receiver sees the handover on M14-S06 with `m14:receive` alone. The theatre record stays closed to ward staff.
4. The receiver checks identity, types a read-back and accepts. The receipt, audit event, outbox event and case completion commit together.
5. If the receiver becomes unavailable, M14-S06 shows it. Anyone with `m14:handover` can reassign with a reason of 8 to 500 characters. Earlier requests are kept and can no longer be accepted.

## Choices and the standard behind each

| Choice | Standard |
|---|---|
| Sign-out completes before recovery handover | WHO Surgical Safety Checklist, sign-out |
| Four required SBAR parts; the system writes none of the text | SBAR; the same limits as the M10 nursing handover |
| Identity check, time for questions and read-back recorded on the receipt | Joint Commission NPSG.02.05.01 (now PC.02.02.01) and NPSG.01.01.01 |
| One named receiver. No current or earlier sender of the case's handover can receive it, unless the hospital set `recovery_handover_needs_second_person` to 0 | Segregation of duties, accountable receiver |
| Separate `m14:receive` permission | Least privilege |
| Reassignment needs a reason and is appended, never edited | Audit integrity |

## Who can be named

`workforce_grants` is the only source. The receiver needs an active, unexpired row in this cell and facility, a current shift and `m14:receive`.
Where the hospital set `recovery_handover_needs_second_person` to 0, the sender may name themselves: their `m14:handover` right and current shift are enough (V1790).
PostgreSQL checks this when the request is made and again at receipt. The runtime role can read the roster and cannot change it.
The roster holds no staff names, so the sender chooses the identifier and types the name.

## Notification

The request writes `m14.handover_requested` or `m14.handover_reassigned` to `m14_outbox` with the request and receiver identifiers.
In the same transaction it queues one M37 internal message to the receiver. Neither carries patient or clinical text. A replay sends nothing more.

M37 needs the active template `M14_HANDOVER_REQUEST` (EN and FR) and a delivery provider before that message leaves the queue.
Without them it follows the normal M37 dead-letter and retry rules. The M14-S06 list works without either.
A message for a replaced request stays in M37, because M37 has no withdrawal state. The old request itself is refused.

## For the hospital to set up

* Give `m14:receive` to receiving ward and intensive care staff, and `m14:handover` to more than one person per shift.
* Approve the M37 template text and decide the acknowledgement window in M37 settings.

## Tests

`M14SurgeryPgTest` runs on PostgreSQL 18.6 with the restricted runtime role. It covers roster refusals, withdrawn grants, another facility, forged writes by the runtime role,
replay, idempotency collision, concurrent receipts, and receipt against reassignment.
