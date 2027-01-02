# Security and privacy

What the platform is designed to do, checked against the code on 28 December 2026. This page is about the design. It says nothing about how one installation is set up, and it is not a security approval. **Never write an open security fault in this repository: it is public.** Tell the owner directly.

## The main rules

1. The service checks the right. A page or a menu protects nothing.
2. A person sees only the records of their hospital and their care team. The database enforces the hospital too.
3. Every change writes its audit record in the same transaction. If the record cannot be written, the change is not saved.
4. No password, key or patient data in code, commits, examples or pictures.

These and the other rules that no hospital can switch off (nobody approves for themselves, emergency access is reviewed, records are only added to) are listed once, in [configuration](04-configuration.md#fixed-rules-never-settings).

## How each part is protected

| Part | Design |
|---|---|
| Sign-in | Staff ID with password or PIN. Both are stored only as argon2id hashes. The first sign-in uses a one-time password. Wrong tries slow the answer |
| Session | The token stays in a secure cookie that page scripts cannot read. The token lives 15 minutes and is renewed while the person works, after a new check of the account. After a sleep of the device it is renewed only within the time without use the hospital set, never behind a locked screen or after a sign-out. A person signs in again after 12 hours at most. The screen locks itself after 5 minutes without use; the PIN opens it. Both limits are settings |
| Browser to web app | HTTPS only. A write is refused when it comes from another site or lacks the page's own token |
| Web app to service | HTTPS. The proxy lets through only listed addresses, limits the size, and passes the person's own token. The service checks it again |
| Service to database | One restricted login for each service. It cannot create roles, cannot own the tables and cannot step around row rules |
| Rows | Row-level security is forced on hospital records: a query without the right hospital returns nothing. The few technical tables without it are listed with their reason |
| Patient identity data | Registration details, emergency intake and the patient search index are sealed with a key kept outside the database |
| Between services | Each relay has its own narrow login. A message carries identifiers, not clinical content |
| Log | audit-core keeps the records of each source in order, each linked to the one before, so a missing or changed record shows |
| Backup | Encrypted before it is written. The passphrase is kept by two people, away from the server |

## The log

- Who may read: the privacy and audit officer, directors and IT see all. A head of department sees that department.
- The page: **Activity log**. How to use it: [privacy and activity log](../workflows/21-privacy-and-activity-log.md).
- New tables with audit rows are added to `services/audit-relay/config/sources.json`. `tools/verify_audit_coverage.py` checks the list in `registers/audit-trail-coverage.json`.

## Privacy

- **Consent for care** is asked at registration and recorded. Whether a missing consent closes the record is a setting (`privacy.careConsentRequired`), off by default.
- Other uses of data need their own consent, checked by more people.
- For a person under 18, a parent or guardian gives consent. The age is a setting.
- The privacy officer can **mark a record**. The reader must then give a reason. Nobody is refused.
- A patient may ask for a copy, a correction or a deletion. The officer answers within the period set by the hospital (30 days by default).
- A **legal hold** stops deletion. Another person than the one who placed it ends it, unless the hospital chose otherwise. A deletion always needs two people. The program does not delete clinical data by itself: the department does it and records the proof.
- The hospital's privacy notice is its own text. Without one, a neutral standard text shows.
- Exports write a log record first. Without it, nothing leaves.

The law, the final notice and the period for keeping data are decisions of the hospital and its lawyer, not of this code.

## When you change something

- Keep the order: right, then rule, then change, then audit record, all in one transaction.
- A new table gets row-level security, forced, in the same migration. `deploy/synthetic/init/force-rls-check.sh` finds tables without it.
- An error message never holds patient data, an SQL text or a file path.
- Use fictional names in tests and pictures.
- A new outside connection is off until its address and login are configured.
