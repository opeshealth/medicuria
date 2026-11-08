# M06 production completion - typed observation provenance

Branch `work/claude-m06-prod-2026-11-08`, **stacked on the M05 diagnoses PR** (shared clinical-core harness). Engineering evidence only; no clinical acceptance is implied. Not self-merged.

## Implemented
Typed provenance inside the existing encrypted observation aggregate (no new operation, so the 60-operation batch contract is unchanged): `attach_source` accepts `DEVICE_VERIFIED`, `MANUAL_ENTRY` or `PATIENT_REPORTED` (optionally `TYPE:detail`). Rules: a device-verified source needs an attached device (also to request verification); manual and patient-reported values cannot claim a device; provenance is set once and cannot be forged via metadata; corrections carry their own provenance; verification never changes it; untyped legacy text keeps working. `ObservationActions.sourceType(...)` exposes the type to read models.

## Tests actually run (local, PostgreSQL 18.6, Java 25, restricted runtime role)
clinical-core 69/69 (4 new `ObservationSourceTypingPgIntegrationTest`); the repo's 60-operation `ClinicalVerticalBatchTest all` passes; registers 11/11.

## Deliberately NOT implemented (needs clinical review or another module)
* UCUM / code-system validation (M30 terminology service), reference ranges, paediatric and plausibility rules, staleness/quarantine policy, critical-result escalation (with M37). These change what counts as a clinically valid or dangerous value and need a reviewed clinical specification; guessing limits in code would be unsafe.
* Cursor-based observation list endpoint, HTTP boundary tests in CI, charts and screens, EN/FR and browser checks.

Checkpoints verified for M06: 12 of 30 (was 11). 30/30 is not claimed.
