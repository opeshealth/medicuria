# services/clinical-core

The largest service: patients, triage, visits and beds, notes, observations, allergies, prescribing, giving medicines, nursing, laboratory and imaging. Java 25 and Spring Boot, with its own PostgreSQL database.

- Code: `src/main/java/org/medicuria/`, one package per module. Tests: `src/test`, and `src/it` for those with a real database.
- Database: `db/migration` (V files), `db/runtime-authority` (rights of the service's login, R files), `db/undo`. Rules: [how to change](../../docs/spec/10-how-to-change.md).
- Which module owns which package and table: `registers/module-boundaries.d/`, and the [module map](../../docs/architecture/MODULE-MAP.md).
- A new address is connected in both `ProductionCompositionRoot` and `SyntheticTestCompositionRoot`: running installations use the second.
- `PatientReadService` gives the same answer for an unknown patient and for one the person may not see. Its access evidence comes from the server, never from a request body, a header or an unchecked token.

One request through the real files, step by step: [learn the code](../../docs/handover/LEARN-THE-CODE.md).
