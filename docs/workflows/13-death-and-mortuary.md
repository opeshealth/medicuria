# 13. Death and mortuary

**Who:** doctor (confirms the death), nurse (tells the doctor), mortuary attendant, medical records officer (corrections).

```mermaid
flowchart TD
  A[Nurse reports a death] --> B[Doctor examines and signs the death record]
  B --> C[Orders stop, appointments are cancelled, bed is freed]
  B --> D[Mortuary intake] --> E[Storage and custody]
  E --> F[Release asked] --> G[Documents checked, release authorised] --> H[Handover to the family]
  B --> I[Death certificate and civil registry]
```

## Steps

1. The nurse reports the death to the doctor. Only a doctor confirms it.
2. The doctor opens the patient's record, confirms identity and examination, and records the causes, the manner, what the family was told and the witness. The doctor signs.
3. The death certificate is printed from the **Death register** in **Registers and reports**, `/workforce/wards/views/registers`. The civil registry number is added there when it is known.
4. **Mortuary intake**, `/workforce/mortuary/mortuary-intake`: identity evidence, origin, document, belongings.
5. **Storage and custody transfer**, `/workforce/mortuary/storage-and-custody-transfer`: each move with the people who hand over and receive.
6. **Release review**, `/workforce/mortuary/decedent-release-review`: the claimant's document, the certificate, police or court clearance when needed, and the fees.
7. **Handover record**, `/workforce/mortuary/decedent-handover-record`: recipient, belongings and witnesses.

A person brought in dead is recorded as an emergency outcome. A death outside the hospital is recorded in the patient's record.

## What the system does by itself

- Marks the patient as deceased. New visits, appointments and orders are refused; late notes, results and bills are still accepted.
- Stops open medicine orders, and cancels coming appointments and waiting list entries.
- Frees the bed and shows the person to the mortuary.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| No cold place is free | Release or move somebody, or correct the number of places in the settings. |
| A release document is missing | Record it, then ask again. |
| The patient was marked by mistake | The records office corrects the mark with a reason. Medicines and appointments do not come back by themselves: the doctor orders again and reception books again. |

## Settings

| Setting | Default |
| --- | --- |
| `cold_places` | 6 |
| `daily_storage_fee` | set by the hospital |

## Not built

- An electronic link with the civil registry. The declaration is made on paper.

## For developers

`services/operations-core/src/main/java/org/medicuria/operations/mortuary`, `apps/web/components/deaths/DeathRegister.tsx`, `apps/web/components/registry/DeathMark.tsx`.
