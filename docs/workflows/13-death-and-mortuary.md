# 13. Death and mortuary

**Who:** doctor (confirms the death), nurse (tells the doctor), mortuary attendant, head doctor (authorises the release), medical records officer (corrections).

```mermaid
flowchart TD
  A[Nurse reports a death] --> B[Doctor examines and signs the death record]
  B --> C[Orders stop, appointments are cancelled, bed is freed]
  B --> D[Mortuary intake] --> E[Storage and custody]
  E --> F[Release asked] --> G[Documents checked, release authorised] --> H[Handover to the family]
  B --> I[Death certificate and civil registry]
```

## Steps

1. The nurse opens **Inpatients**, writes "Report a death to the doctor" (time found, what was seen) and presses "Call the doctor". Only a doctor confirms a death.
2. The doctor opens **Inpatients**, `/workforce/admissions/encounter-overview`, or the patient's ward record. The doctor ticks identity, examination and no signs of life, and records the causes, the manner, what the family was told and the witness. Tick that the body goes to the mortuary, so that the mortuary sees it. Then "Sign death record". The bed is freed at once, without waiting for the cashier.
3. The death certificate is printed from the **Death register** in **Registers and reports**, `/workforce/wards/views/registers`. The civil registry number is added there when it is known.
4. **Mortuary intake**, `/workforce/mortuary/mortuary-intake`: identity evidence, origin, document, belongings. Then "Receive the body", or refuse with the missing document.
5. **Storage and custody transfer**, `/workforce/mortuary/storage-and-custody-transfer`: each move. A second mortuary attendant confirms that they received the body.
6. **Release review**, `/workforce/mortuary/decedent-release-review`: the claimant's document, the certificate, police or court clearance when needed, and the fees. One person presses "Ask for release". A mortuary attendant presses "Check the documents". Then a doctor who is head of department presses "Authorise release"; this is neither the person who asked nor the one who checked. The doctor finds the page in "All my pages".
7. **Handover record**, `/workforce/mortuary/decedent-handover-record`: the release reference, recipient, belongings and witnesses. Then "Sign the handover".

A person brought in dead is recorded as an emergency outcome. A death outside the hospital is recorded in the patient's record.

## What the system does by itself

- Marks the patient as deceased. New visits, appointments and orders are refused; late notes, results and bills are still accepted.
- Stops open medicine orders, and cancels coming appointments and waiting list entries.
- Frees the bed and shows the person to the mortuary.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| No cold place is free | Release or move somebody, or correct the number of places in the settings. |
| "The death of this patient is already signed" | Do not sign again. The records office corrects the record first. |
| "No authorised release has this reference." | Finish the release review first, then copy its reference. |
| Another person must do this | Call a colleague. The person who wrote a release cannot confirm it. For a move this applies only when the hospital switches `custody_move_second_person` on (from the next release; before it, a move always needs a colleague). |
| No head doctor has the right to authorise | The hospital director authorises, on the same page (`release_by_director`, on). Not the person who asked for the release or checked it, while `body_release_needs_second_person` is on (as shipped). |
| The body is not identified | Record the identification on **Mortuary register**, `/workforce/mortuary/mortuary-register`, before the release. |
| The body was reported to the police | The person who authorises the release checks the police or court clearance on paper first. Without it the body stays. |
| A release document is missing | Record it, then ask again. |
| The patient was marked by mistake | The records office corrects the mark with a reason. Medicines and appointments do not come back by themselves: the doctor orders again and reception books again. |

## Settings

| Setting | Default |
| --- | --- |
| `cold_places` | 6 |
| `daily_storage_fee` | 5000: check it before starting |

## Not built

- An electronic link with the civil registry. The declaration is made on paper.

## For developers

`services/operations-core/src/main/java/org/medicuria/operations/mortuary`, `apps/web/components/deaths/DeathRegister.tsx`, `apps/web/components/registry/DeathMark.tsx`.
