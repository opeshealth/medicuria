# Database policy findings, 11 December 2026

Source: `python tools/sql_policy_audit.py --full`, a static reading of the SQL files. No database was contacted, so every line below
describes what the migrations say, not what a given server holds. Sections 1 to 3 are for an owner decision and change no SQL.
Section 4 records what the batch 3 files changed and what they left alone.

| Report | Before | After batch 3 |
|---|---|---|
| a. policies without `TO <role>` | 148 of 960 | 43 of 960 |
| b. ENABLE without FORCE row security | 57 | 57 |
| c. policies with USING or WITH CHECK literally true | 22 | 22 |
| d. tables with `patient_id` and no patient-level policy | 72 of 84 | 72 of 84 |
| f. foreign keys without a leading index | 371 of 667 | 6 of 667 |

## 1. ENABLE without FORCE row security (57 tables)

All 57 are M39 cell write fence tables. None holds patient, staff or financial rows. No other table is in this state.

**Documented and allow-listed (38).** `m39_cell_route_fence` and `m39_cell_write_mode` of each of the 19 services listed in
`deploy/synthetic/init/force-rls-allowlist.txt`. The reason is written in the migrations: clinical-core V145 line 33 ("the owner-run
functions below must read these rows ... every other role is denied by default") and the generated fence of the other services
(`tools/m39_cell_write_fence/fence.sql.tmpl`: no policy and no grant, so only the migration owner reaches the rows).
Services: analytics-core, analytics-feed, audit-core, audit-relay, clinical-content-core, clinical-core (in `public`), hr-payroll-core,
insurance-core, integration-management-core, nutrition-core, offline-sync-core, operations-core, pharmacy-core, portal-core,
privacy-core, programmes-core, referrals-core, scheduling-core, specialty-core.

**Same pattern, not documented and not allow-listed (19).** `<service>_fence.m39_cell_fence_receipts` of the same 19 services
(clinical-core: `medicuria_clinical_fence.m39_cell_fence_receipts`, V158; the others from `tools/m39_cell_write_fence/delivery.sql.tmpl`).
ENABLE only, `REVOKE ALL FROM PUBLIC`, no policy, no grant, and a trigger that refuses UPDATE, DELETE and TRUNCATE. No migration says
the missing FORCE is intended. The allow-list file already names this as gap register C36.

Decision needed for the 19: either add them to the allow-list with a written reason, or force them in a new migration. Forcing is
only safe after checking that the functions which write a receipt run as a superuser or BYPASSRLS owner, or after adding an owner
policy, because a forced table with no policy admits no row for a plain owner.

cell-lifecycle-core and reliability-core have no table in this list: their fence tables are forced.

## 2. Policies that are literally true (22)

"Scoped predicate" is what the policy would read if it were limited to one hospital. It is a proposal, not a tested change.

| Service | Table | Policy | For | Role | File | Scoped predicate, or why true is correct |
|---|---|---|---|---|---|---|
| clinical-content-core | `medicuria_content.national_drug_reference` | `ndr_read` | SELECT | `medicuria_content_runtime` | V005 | None possible: national reference list, no cell or facility column. Read-only. Keep. |
| clinical-content-core | `medicuria_content.national_imaging_reference` | `nir_read` | SELECT | `medicuria_content_runtime` | V006 | Same. Keep. |
| clinical-content-core | `medicuria_content.national_lab_reference` | `nlr_read` | SELECT | `medicuria_content_runtime` | V007 | Same. Keep. |
| clinical-content-core | `medicuria_content.national_lab_loinc_candidate` | `nllc_read` | SELECT | `medicuria_content_runtime` | V009 | Same. Keep. |
| clinical-content-core | `medicuria_content.national_operations_reference` | `nor_read` | SELECT | `medicuria_content_runtime` | V009 | Same. Keep. |
| specialty-core | `medicuria_specialty.package_definitions` | `m17_definition_read` | SELECT | `medicuria_specialty_runtime` | V104 | None possible: package definitions are shared, no cell or facility column. Keep. |
| clinical-core | `clinical_outbox` | `outbox_dispatcher_select` | SELECT | `medicuria_outbox_dispatcher` | R006 | `tenant_id = app.tenant_id AND facility_id = app.facility_id`, with the dispatcher naming one facility per transaction. |
| clinical-core | `clinical_outbox` | `outbox_dispatcher_update` | UPDATE | `medicuria_outbox_dispatcher` | R006 | Same predicate in USING and WITH CHECK. |
| clinical-core | `medicuria_triage_secure_outbox_quarantine` | `m03_outbox_dispatcher_select` | SELECT | `medicuria_outbox_dispatcher` | R035 | Same tenant and facility predicate. The table is quarantined, so low priority. |
| clinical-core | `lab_alert_relay_starts` | `lab_alert_start_dispatcher_read` | SELECT | `medicuria_outbox_dispatcher` | R185 | Same tenant and facility predicate. |
| clinical-core | `lab_alert_relay_starts` | `lab_alert_start_dispatcher_write` | INSERT | `medicuria_outbox_dispatcher` | R185 | Same predicate as WITH CHECK. |
| clinical-core | `lab_alert_suppressions` | `lab_alert_suppression_dispatcher_read` | SELECT | `medicuria_outbox_dispatcher` | R185 | Same tenant and facility predicate. |
| clinical-core | `lab_alert_suppressions` | `lab_alert_suppression_dispatcher_write` | INSERT | `medicuria_outbox_dispatcher` | R185 | Same predicate as WITH CHECK. |
| clinical-core | `m07_nutrition_delivery.bindings` | `site_commissioning` | ALL | the role that applied R142 (`TO CURRENT_USER`) | R142 | Owner only, for commissioning. A predicate adds little; confirm on the server which role the policy was stored for. |
| nutrition-core | `medicuria_nutrition.outbox` | `nutrition_dispatcher_select` | SELECT | `medicuria_nutrition_dispatcher` | V002 | `cell_id = medicuria.cell AND facility_id = medicuria.facility`, the dispatcher naming one facility per transaction. |
| nutrition-core | `medicuria_nutrition.outbox` | `nutrition_dispatcher_update` | UPDATE | `medicuria_nutrition_dispatcher` | V002 | Same predicate in USING and WITH CHECK. |
| scheduling-core | `medicuria_schedule.outbox` | `dispatcher_read_outbox` | SELECT | `medicuria_schedule_dispatcher` | V007 | Same cell and facility predicate. |
| scheduling-core | `medicuria_schedule.outbox_dispatch` | `dispatcher_all` | ALL | `medicuria_schedule_dispatcher` | V007 | Same cell and facility predicate in USING and WITH CHECK. |
| operations-core | `medicuria_operations.notification_jobs` | `m37_sweep_owner` | SELECT | the role that applied V194 (`TO CURRENT_USER`) | V194 | Owner only: the definer function `m37_sweep_scopes()` lists which facilities have open messages. It must see every facility, so true is the design. |
| operations-core | `medicuria_operations.notification_provider_allocations` | `m37_account_owner` | SELECT | the role that applied V191 | V191 | Owner only, provider account quota across facilities. True is the design. |
| operations-core | `medicuria_operations.notification_provider_windows` | `m37_account_owner` | ALL | the role that applied V191 | V191 | Owner only; the table has no cell or facility column (one provider account serves all). True is the design. |
| programmes-core | `medicuria_programmes.worker_scopes` | `programmes_worker_scope_list` | SELECT | `medicuria_programmes_runtime` | V001 | The worker reads the list of facilities to visit, so it cannot be limited to one. Narrower option: a definer function that returns only the ids, as M37 does. |

Summary: 6 are shared reference data with nothing to scope by; 4 are owner-only policies; 1 is a worker's facility list; 11 are
outbox dispatchers that work across facilities by design. Scoping the 11 means changing the dispatcher code to bind one facility per
transaction first (the M37 sweep and the M19 relay already work that way). Changing the policy before the code stops event delivery.

## 3. Tables with `patient_id` and no patient-level policy (72, all in clinical-core)

No other service has a `patient_id` column in its migrations (the others use `patient_ref` or similar, which this report does not see).

What the database enforces on these tables today: FORCE row security on all 72, and on 59 of them policies for
`medicuria_clinical_runtime`, limited to the tenant and facility of the transaction (`app.tenant_id`, `app.facility_id`), most
also to the acting staff member on write (`app.actor_id`). So one hospital cannot read another's rows, but inside one hospital the
runtime login can read any patient's row. Which patient a staff member may open is decided in the application (permission grants,
`PatientReadService`, `AuditedPatientAccess`, emergency access), not in the database. I did not trace every endpoint to confirm it.

| Group | Tables | Database scope | Patient scoping |
|---|---|---|---|
| Registration and identity (M01), 14 | `patient_master_index`, `patient_registration_demographics`, `patient_registration_audit`, `patient_registration_command_claim`, `patient_identity_lookup`, `patient_identity_attributes`, `patient_attribute_events`, `patient_demographic_history`, `patient_identity_events`, `patient_identity_proofs`, `patient_identity_proof_revocations`, `patient_provisional_reasons`, `patient_safety_state`, `clinical_read_audit` | tenant and facility; `medicuria_lookup_indexer` also reads three of them | Application. Registration and search work across all patients of the hospital by nature. |
| Consultation and triage (M03), 6 | `consultation_arrivals`, `consultation_audit`, `consultation_held_requests`, `consultation_queue_calls`, `consultation_queue_entries`, `m03_emergency_intakes` | tenant, facility, actor | Application. Queues list every waiting patient of a point by nature. |
| Admission and wards (M04), 4 | `admission_consents`, `bed_assignments`, `encounter_outcomes`, `public.ward_rounds` | tenant, facility, actor | Application. |
| Documentation (M05), 2 | `encounter_diagnoses`, `note_attachment_refs` | tenant, facility, actor | Application. |
| Allergies and safety (M07), 8 | `allergy_assessments`, `allergy_intolerance_versions`, `allergy_list_state`, `allergy_reconciliations`, `safety_command_audit`, `safety_input_state`, `safety_revision_log`, `observation_quarantine` (M06) | tenant, facility (actor on most) | Application. |
| Medication orders and administration (M08, M09), 10 | `medication_orders`, `medication_order_doses`, `medication_reconciliations`, `medication_release_tickets`, `medication_safety_assessments`, `medication_interaction_screens`, `medication_dose_checks`, `medication_dose_records`, `medication_dose_corrections`, `medication_dose_witness_attestations` | tenant, facility, actor | Application. |
| Nursing (M10), 3 | `nursing_care_plans`, `nursing_handovers`, `nursing_tasks` | tenant, facility, actor | Application. |
| Laboratory (M11), 7 | `lab_orders`, `lab_specimens`, `lab_results`, `lab_reports`, `lab_report_acknowledgements`, `lab_critical_notifications`, `lab_patient_calls` | tenant, facility, actor | Application. Worklists span patients by nature. |
| Imaging (M12), 3 | `imaging_requests`, `imaging_patient_identifiers`, `imaging_viewer_launches` | tenant, facility, actor | Application. |
| Nutrition feed (M07 to M26), 4 | `public.m07_nutrition_feed_events`, `public.m04_nutrition_context_events`, `m07_nutrition_delivery.receipts`, `m07_nutrition_delivery.context_receipts` | tenant and facility; the two receipt tables by the delivery login's binding (`session_user`) | Not applicable: a feed of all in-patients of the hospital. |
| No policy and no grant at all, 11 | `patient_consent_records`, `patient_identifier_tokens`, `patient_registration_review_decisions`, and the quarantine tables `medicuria_appointment_idempotency_quarantine`, `medicuria_appointment_reservations_quarantine`, `medicuria_longitudinal_delivery_quarantine`, `medicuria_longitudinal_inbox_cursor_quarantine`, `medicuria_longitudinal_inbox_quarantine`, `medicuria_triage_cases_quarantine`, `medicuria_triage_events_quarantine`, `medicuria_triage_outbox_quarantine` | Forced with no policy: no role except a superuser or BYPASSRLS owner reads them | Closed. Nothing to scope. Worth confirming that nothing is expected to read `patient_consent_records` and `patient_identifier_tokens`. |

The 12 tables that do have a patient-level policy show the pattern a database-level patient scope would follow: the longitudinal and
triage quarantine tables and three worklist indexes (clinical-core R002 and later) compare `patient_id` with a transaction setting
`app.patient_id`. Extending that to the 61 open tables is a design decision, not a mechanical change: worklists, queues, search and
the ward board read many patients in one statement, so each read path would have to be split into "one named patient" and "a list I am
entitled to". Recommended order if the owner wants it: single-patient chart reads first (medication, laboratory results, allergies,
diagnoses), list screens last.

## 4. What batch 3 changed, and what it left alone

**Policies given a role list (105).** `ALTER POLICY ... TO` in one new file per service: audit-core V006 (9), insurance-core V135 (17),
integration-management-core V401 (14), portal-core V118 (12), privacy-core R002 (12), referrals-core R002 (13), scheduling-core V016 (16),
operations-core R003 (1). The 11 specialty-core policies were left without a role list: the typed-record installation runs as a restricted owner that relies on them (TypedRecordPgIntegrationTest). Each policy names the roles that hold a grant on its table in that service's SQL.
Each file refuses to apply, changing nothing, if a named role is missing, if a table owner is subject to row security, or if a role
the file does not name holds a privilege on one of the tables in the live catalogue.

**Policies left without TO (43), with the reason.**

- identity, 26 (`m33_cell_scope`, `m33_facility_scope`, `m33_bg_cell_scope`, `m33s_cell_scope`). The runtime roles hold SELECT only;
  every write goes through SECURITY DEFINER functions owned by a non-superuser owner whose name is chosen per deployment
  (`MEDICURIA_IDENTITY_OWNER_ROLE`). That owner passes through these policies today and cannot be named in a file. A new identity file
  also needs a `MANIFEST.sha256` entry. A safe version would be applied in an "owner" session and name `CURRENT_USER` beside the runtime role.
- staff-signin, 4 (`signin_cell`). The grants are made by the init script, not by the migrations; the owner (`medicuria_signin_owner`)
  is subject to row security; and the service's own `RowSecurityPgTest` applies every migration and then works as a differently named
  role that relies on the PUBLIC policy.
- clinical-core, 3 (`own_binding`, `assigned_hospital` twice, schema `m07_nutrition_delivery`). The only grantee,
  `medicuria_nutrition_delivery`, is optional and is created after the overlays run; its grants are in the commissioning files. The
  role list belongs in those files.
- specialty-core, 10. `scope` on `episodes`: the typed-record writer is given column SELECT on it by commissioning, outside the
  migrations. The other 9 (`issuer_self`, `commission`, `record_issue`, `m17_compiled_install_scope`, `m17_typed_install_definition_read`,
  `m17_typed_binding_read`, `m17_typed_binding_insert`, `m17_typed_record_read`, `m17_typed_record_insert`) name their login inside the
  predicate (`current_user = ...`, `session_user`, the table owner), and those logins are commissioned per deployment with no grant in the SQL.

**Foreign-key indexes (365 keys covered by 364 indexes).** One new migration per service, 19 files. Not indexed, on purpose (6, clinical-core):
keys made only of the tenant, facility or cell columns (`allergy_list_state`, `patient_consent_records`,
`patient_registration_demographics`, `safety_revision_log` to `hospital_facilities`; `hospital_facilities` to `hospital_tenants`;
`hospital_tenants` to `hospital_cells`). In a one-hospital database every row has the same value, so the index would never be chosen
and would only slow writes.
