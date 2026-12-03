# M31 and M14: internal signatures, settings and prints P08, P13 (3 December 2026)

Decisions 15, 20 and 23. Engineering record. Requirements stay `unverified` and Issue #71 stays open.

## What it does
- **Keys (V181).** A signer requests an Ed25519 key pair. Another person with `m31:approve` activates it. The private half is stored only AES-256-GCM wrapped under a key mounted from the secret store.
- **Signature.** The server recomputes SHA-256 of the stored bytes. It checks the version, the recorded review, the active key and a current M05 privilege in the transaction that stores the signature.
- **Countersignature, verification, revocation.** A second person countersigns the version in force. Each read verifies again. The evidence can be checked with any Ed25519 tool. Revocation is one way.
- **Operative summary (V182, print P13).** The server writes the text from the recorded case. Only the responsible surgeon signs. A correction is a new version that needs its own signature.
- **Settings (V183).** Per facility, versioned, audited, with an optimistic lock. An approved change applies to the next command without a restart.

## Settings (screen M31-S05, "Signing and print settings", permission `m31:approve`)
| Key | Default | Bounds |
| --- | --- | --- |
| `nativeProvider`, `externalProvider` | true, true | true or false |
| `keyDaysMax` | 365 | 1 to 365 |
| `operativePrivileges` | empty: nobody signs | 20 codes |
| `documentRules[]`: `authorPrivileges`, `countersignPrivileges`, `countersignatures`, per template or for all others | empty, empty, 0 | 100 rules, 0 to 5 countersignatures |
| `reopenMinutes`: time in which a recorded print can be shown again (one person) | 10 | 1 to 60 |
| `branding` (one person): `nameEn`, `nameFr`, `address`, `contact`, `footerEn`, `footerFr` | empty | 300 characters each |

Countersignatures are checked at every counted print. A print keeps the branding in force when it was released. The screen shows only whether the keys are mounted.

## Choices and their basis
- **Ed25519 (RFC 8032) and AES-256-GCM from the JDK.** Established algorithms, no own cryptography.
- **M05 attestation of at most 60 seconds**, because the two services do not share a database. A privilege revoked less than 60 seconds before a signature may therefore still be accepted. The limit is a security ceiling, not a setting.
- **Clock difference above 5 seconds stops signing.** Also a security ceiling. Both clocks need the hospital's time source.
- **Second person for keys, at most 365 days.** Four eyes. Authorised people only, as in 21 CFR 11.100 and 11.300.
- **An ordinary key revocation keeps earlier signatures; `KEY_COMPROMISE` invalidates them.** Same distinction as RFC 5280.
- **Letterhead stands outside the signed bytes**, so a change of branding never changes a signed text.
- **Empty privilege lists.** No privilege code is invented for a hospital.
- **Second person for settings.** Every change of signers, countersignatures, providers or key validity is a proposal. It counts only when a different `m31:approve` holder approves that exact version. The database enforces this with a foreign key to the proposer and a check. Only the latest proposal can be approved. Branding and the reopening window need one person.

## Prints
P01, P02, P08 and P13 keep PREVIEW, NOT VALID. P08 lists open laboratory orders with the ordering clinician as owner, and the medicines of the confirmed reconciliation. An unreadable or full list is never shown as none. P13 shows a signature only for the current version, verified at that read, from the responsible surgeon.

## Limits
- No logo upload. The letterhead is text.
- P01 has no CR80 layout and P02 has no approved preparation source: scheduling-core holds none.
- Follow-up owner on P08 has no structured source beyond laboratory orders.
- The hospital's accredited external provider stays optional and is not connected.
