# Continue the 500-patient import without duplicating work

Base inspected: `662a5119dd492cf4ede0c7d819a98155ae22ca46` on canonical `opeshealth/medicuria` main. The current work is dataset generation and import validation, not a deployment or clinical feature change. Refresh current main before continuing. The owner requested an all-round 500-patient hospital demo visible in the application.

The owner clarified this delivery: they will import into PostgreSQL themselves. No installed-host address or deployment work is required to deliver this package. Continue PR #536; do not fork a duplicate dataset.

## Delivered here

- `generate.py`, `schema.py`, `departments.json`: deterministic, linked data; 500 patients, 100 practitioners and 20 support employees; existing 100 departments reused.
- The v4 archive: 92 typed relational tables, 745 encounters and full JSON/CSV/SQL exports, not just scenario narratives.
- `native-registration.sql`: additive synthetic-only registration of the 500 provisional identities/demographics and 100 unverified practitioner directory entries, with collision refusal. Real PostgreSQL checks apply the actual V001/V003/V005/V023/V046/V177/V211 migrations.
- 79 patient-facing departments each have at least four care journeys, with typed specialty assessments; 21 operational departments have support records. All declared lifecycle statuses have fixtures; dispensing is reconciled to inventory, routine registration payment precedes vitals, and result/report corrections retain originals.
- 42 validation and negative-data tests, 154 PostgreSQL checks, SQL import/readback/replay/rollback tests, fourteen inspection views and per-patient journey coverage.

## Remaining: native workflow import and installed UI verification

The SQL fixture schema is **not** Medicuria's service schema. No native encounters, triage queues, allergy records, prescriptions, dispensing transactions, laboratory results, ADT placements, invoices, payroll or other workflow aggregates have been imported. `IMPORT-COVERAGE.json` is explicit. The 92 fixture tables are not 92 finished native adapters. Preserve this distinction in status reports.

1. Locate the actual installed synthetic stack, its service versions and commissioned personas. Do not use real patient databases. Do not create or infer clinical credential/authority approval from fixture flags. Do not wipe the existing pilot stack.
2. Reuse `deploy/synthetic/init/demo_dataset.py`, `seed.sh`, `seed-demo-clinical.sql`, `seed-clinical.sh` and the owner APIs as references. Their v3 defaults are intentionally bounded at 12 encounters and six inpatients. They also provision the ordinary reference encounters against one synthetic patient. That shortcut is unsuitable for the new dataset: **each encounter must retain its own patient UUID**.
3. Keep new full-hospital import opt-in and separate from the fast CI defaults. Use the stable v4 UUIDs and preserve every parent-child reference. Avoid regenerating fictional data for each module. Make an explicit map from source UUID to service ID where an owner generates its own ID.
4. Configure synthetic care scopes through the existing synthetic deployment mechanism for all intended patients and roles. Do not disable RLS, manufacture consent/professional approval, or accept fixture staff numbers as authenticated bearer identities. Native registry records alone do not grant login, access or signing authority.
5. Import through owner interfaces in dependency order: patient identity and attributes → appointments → triage/check-in → encounter provisioning → observations/notes/allergy review → orders → specimens/results/dispensing → ADT placements/care tasks → billing/payments/claims → operational jobs. Record source, created ID, command ID, revision, receipt and readback for each step. Stop a dependent journey after a refused step; do not skip and report success.
6. Preserve intended endpoint states. A waiting patient gets no consultation; a vitals-only patient gets no signed note; pending results stay pending; admission requests do not occupy beds; discharge-ready patients still occupy beds; completed discharge releases the bed; declined or failed financial/provider actions do not count as settled/delivered.
7. Clinical snapshots in `medicuria_longitudinal_cases_quarantine` are AES-GCM envelopes with immutable audit/outbox chains. `encounter_worklist_index` is written atomically by its owner. **Do not insert projection rows or fake envelopes** to make dashboards appear populated. Existing authoritative paths include `EncounterProvisioningHttpHandler`, `LongitudinalHttpHandler`, `PatientAttributeHttpHandler`, the triage handlers and the separate pharmacy, insurance, operations and HR services.
8. Service command timestamps are server-owned. Historic fixture dates cannot automatically become historical audit timestamps. Use owner-supported event-time fields when available; otherwise explicitly distinguish historical fixture chronology from the time of the import. Never change the server clock or backdate audit evidence to simulate history.
9. Resolve allowed catalogue codes, service contracts and fixture-only policies from the actual test deployment. Keep unsupported dependencies marked unimported. Do not activate the proposed specialty clinics simply because specialty fixture records exist.
10. Verify every imported journey through authorized owner reads and actual UI worklists. Cover the 23 patient cohorts, EN/FR, doctor/nurse/lab/pharmacy/ward/cashier/support roles and missing/denied/expired-scope cases. Compare to `COVERAGE.json`; publish a real import receipt and discrepancy report.

## Exact limitations to retain

- The local installed hospital remains inaccessible from this execution environment. No installed database import or signed-in browser validation occurred.
- Phone numbers are intentionally non-dialable test placeholders. Do not replace them with plausible random subscriber numbers or send real communications.
- Fixture `audit_events` are provenance for generated data, not the application's cryptographic audit chain.
- The native adapter has been tested against the relevant actual migrations in isolation, not the complete running service stack. It creates neither clinician credentials nor runtime grants.
- The complete application/service importer is unfinished. Do not tell the owner that this archive alone populates all running screens.

The earlier styling, specialty and clean-URL work already exists on current main. This handoff does not replace those assignments or authorize rebuilding their components. Preserve `[skip ci]` and the existing Actions policy; no workflow was dispatched for this dataset.
