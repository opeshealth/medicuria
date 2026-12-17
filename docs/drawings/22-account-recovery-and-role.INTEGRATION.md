# Integrator pack: 22-account-recovery-and-role

Source of truth: `22-account-recovery-and-role.html`. English and French. Sample data only.

| Screen | Register id | Fields | Rules |
|---|---|---|---|
| Account recovery, step 1 | G-S02 | Staff ID, how to confirm | Same answer whether or not the ID exists. Rate limited |
| Account recovery, step 2 | G-S02 | Code, new PIN or password twice | Code single use, expires. Server enforces PIN policy. Other sessions end. Audited |
| Facility, job and shift | G-S03 | Facility, job, shift | Server lists only permitted choices and checks them again on entry. Skip the screen when there is only one choice |

Expiry time and who issues codes are hospital settings. No second factor is added: sign-in stays staff ID plus PIN or password.

## Checklist
- [ ] Both screens built, English and French
- [ ] Phone width, keyboard and screen reader
- [ ] Wrong or expired code, mismatch and locked account messages
- [ ] Audit record in the same transaction
