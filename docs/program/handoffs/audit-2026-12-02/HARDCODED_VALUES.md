# Hardcoded hospital values: inventory and decisions (3 December 2026)

Scope: `services/*/src/main` and `apps/web`, branch `claude/dec-unhardcode`. Every entry has one of three decisions: **moved** (hospital choice, now a per-facility setting with the old value as default), **leave** (security, protocol, workflow or technical limit, with the reason) or **clinical** (left as it is until a clinical review; no value was invented). Modules M01, M02, M03, M05, M06, M08, M09, M12, M19, M24, M26, M28, M30, M31, M36, M37 and M39 are only listed, because other branches change their code. Line numbers are those of this branch.

## 1. Moved to a facility setting

No saved value means the shipped default, so behaviour stays the same until an administrator saves another value. Each change needs a permission, the current version and a reason; it is kept in a permanent history and is used by the next request. The register entry is `registers/facility-settings.d/unhardcode.json`.

| Module | Setting | Default | Bounds | Screen | Permission |
|---|---|---|---|---|---|
| M21 | `return_reasons` | DAMAGED, WRONG_ITEM, EXCESS, QUALITY, OTHER | codes; must keep none | M21-S01 | `m21:configure` |
| M21 | `supplier_document_kinds` | REGISTRATION, TAX, QUALIFICATION, INSURANCE, CONTACT, OTHER | codes; must keep none | M21-S01 | `m21:configure` |
| M22 | `expiry_warning_days` | 30 | 0 to 3650 | M22-S01 | `m22:configure` |
| M22 | `adjustment_reasons` | DAMAGED, EXPIRED_WRITE_OFF, LOST, FOUND, DATA_CORRECTION, COUNT_VARIANCE | codes; must keep COUNT_VARIANCE | M22-S01 | `m22:configure` |
| M23 | `facility_categories` | ELECTRICAL, PLUMBING, HVAC, MEDICAL_GAS, STRUCTURAL, CLEANING, OTHER | codes; must keep none | M23-S01 | `m23:configure` |
| M23 | `disposal_methods` | SCRAP, RECYCLE, DONATE, RETURN_TO_SUPPLIER, TRANSFER | codes; must keep none | M23-S01 | `m23:configure` |
| M23 | `hold_reasons` | MANUFACTURER_RECALL, REGULATOR_NOTICE, INTERNAL_SAFETY_CONCERN, FAILED_SAFETY_TEST, SUSPECTED_FAULT | codes; must keep none | M23-S01 | `m23:configure` |
| M23 | `service_document_kinds` | SUPPLIER_REPORT, ENGINEER_CERTIFICATE, MANUFACTURER_BULLETIN | codes; must keep none | M23-S01 | `m23:configure` |
| M23 | `planner_horizon_days` | 30 | 1 to 365 | M23-S01 | `m23:configure` |
| M23 | `planner_stale_minutes` | 120 | 1 to 1440 | M23-S01 | `m23:configure` |
| M25 | `position_stale_minutes` | 15 | 1 to 1440 | M25-S01 | `m25:configure` |
| M25 | `position_max_age_minutes` | 1440 | 5 to 1440 | M25-S01 | `m25:configure` |
| M25 | `exception_kinds` | DELAY, VEHICLE_ISSUE, CANCELLATION_REQUEST, ESCALATION, OTHER | codes; must keep DELAY, CANCELLATION_REQUEST, ESCALATION | M25-S01 | `m25:configure` |
| M27 | `identity_max_age_seconds` | 15 | 5 to 120 | M27-S01 | `m27:configure` |
| M40 | `signal_freshness_seconds` | 300 | 30 to 3600 | M40-S01 | `m40:policy_manage` |
| M40 | `latency_warn_ms` | 800 | 1 to 60000 | M40-S01 | `m40:policy_manage` |
| M40 | `latency_crit_ms` | 2000 | 1 to 60000 | M40-S01 | `m40:policy_manage` |
| M40 | `error_rate_warn_pct` | 1 | 0 to 100 | M40-S01 | `m40:policy_manage` |
| M40 | `error_rate_crit_pct` | 5 | 0 to 100 | M40-S01 | `m40:policy_manage` |
| M40 | `saturation_warn_pct` | 80 | 1 to 100 | M40-S01 | `m40:policy_manage` |
| M40 | `saturation_crit_pct` | 95 | 1 to 100 | M40-S01 | `m40:policy_manage` |
| M40 | `backlog_warn` | 1000 | 1 to 10000000 | M40-S01 | `m40:policy_manage` |
| M40 | `backlog_crit` | 10000 | 1 to 10000000 | M40-S01 | `m40:policy_manage` |
| M40 | `ack_minutes_sev1` | 5 | 1 to 10080 | M40-S01 | `m40:policy_manage` |
| M40 | `ack_minutes_sev2` | 15 | 1 to 10080 | M40-S01 | `m40:policy_manage` |
| M40 | `ack_minutes_sev3` | 60 | 1 to 10080 | M40-S01 | `m40:policy_manage` |
| M40 | `ack_minutes_sev4` | 240 | 1 to 10080 | M40-S01 | `m40:policy_manage` |
| M38 | `device_stale_minutes` | 60 | 5 to 10080 | M38-S01 | `m38:contract_manage` |
| M38 | `device_session_minutes` | 480 | 5 to 1440 | M38-S01 | `m38:contract_manage` |
| M38 | `conflict_reasons` | CLINICAL_REVIEW, DUPLICATE_ENTRY, SUPERSEDED_BY_NEWER, DATA_ERROR, OTHER | codes; must keep OTHER | M38-S01 | `m38:contract_manage` |
| M35 | `retry_base_seconds` | 30 | 1 to 3600 | M35-S01 | `m35:configure` |
| M35 | `retry_cap_seconds` | 900 | 1 to 21600 | M35-S01 | `m35:configure` |
| M35 | `default_deadline_seconds` | 3600 | 60 to 86400 | M35-S01 | `m35:configure` |
| M35 | `partner_types` | HOSPITAL, LABORATORY, PAYER, GOVERNMENT, VENDOR | codes; must keep none | M35-S01 | `m35:configure` |

Choices made here, with their basis:
- A removed code stays readable on old records. The database checks the code format and the service checks the facility list, only for a value the command sets.
- Codes that a rule depends on are locked: `COUNT_VARIANCE` (stock count adjustments), `DELAY`, `CANCELLATION_REQUEST`, `ESCALATION` (trip rules), `OTHER` (the conflict note rule).
- The two values that protect identity or tracking data (`identity_max_age_seconds`, `position_max_age_minutes`) cannot go above the ceiling that was already in the code.
- operations-core keeps the audit of a setting in `facility_setting_history` in the same transaction, because its `audit_events` and `outbox` rows need a work item. This follows the M21 policy and M37 settings tables.
- The M23 hold reason list is a list of causes for taking equipment out of use. It does not change who may release a hold.
- Currency, language and dates: `apps/web/lib/facility-profile.ts` reads the M29 profile once per page (`readFacilityProfile()`). The procurement forms start with its currency and stay empty when none is saved. Dates on the screens of M04, M15 to M18, M20, M21 to M23, M25, M32, M34, M35, M38 and M40 follow its date and time format. Its language applies only when the person made no choice.
- The `facility-zone` deployment value of offline-sync-core and reliability-core was read but never used, so it was removed. The facility time zone stays in M02.

## 2. Left in the modules of this branch

| Module | File and line | Value | Decision |
|---|---|---|---|
| M35 | `services/integration-management-core/src/main/java/org/medicuria/integrationmanagement/IntegrationStore.java:38` | 3 delivery attempts | leave: the database (V005) enforces the same limit |
| M35 | `services/integration-management-core/src/main/java/org/medicuria/integrationmanagement/IntegrationStore.java:51` | 24-hour deadline ceiling | leave: upper bound of the new setting |
| M35 | `services/integration-management-core/src/main/java/org/medicuria/integrationmanagement/FhirR4HttpOutboundAdapter.java:53` | 10 s connection timeout | leave: technical |
| M38 | `services/offline-sync-core/src/main/java/org/medicuria/offline/SyncService.java:87` | 15-minute enrolment code | leave: security limit |
| M38 | `services/offline-sync-core/src/main/java/org/medicuria/offline/SyncService.java:95` | 5 enrolment attempts | leave: security limit |
| M38 | `services/offline-sync-core/src/main/java/org/medicuria/offline/SyncService.java:19` | 50 commands in a batch | leave: protocol limit |
| M38 | `services/offline-sync-core/src/main/java/org/medicuria/offline/domain/Domain.java:52` | 5-minute clock difference | leave: protocol limit |
| M40 | `services/reliability-core/src/main/java/org/medicuria/reliability/domain/Domain.java:154` | recovery steps, validation items and backup checks | leave: safety procedure, not a preference |
| M13 | `services/pharmacy-core/src/main/resources/application.yml:30` | facility time zone from the deployment, no default | **still fixed per deployment**: the time zone belongs to M02, and pharmacy-core has no M02 client yet |
| M13 | `services/pharmacy-core/src/main/java/org/medicuria/pharmacy/ConfigService.java:19` | movement reasons, checks and release timing | already facility settings (`config_values`) |
| M13 | `services/pharmacy-core/src/main/java/org/medicuria/pharmacy/FeedRelay.java:40` | 20 items in a relay pass | leave: technical |
| M22 | `services/operations-core/src/main/java/org/medicuria/operations/StockControlService.java:420` | conditions of returned goods | leave: the quarantine rule depends on each code |
| M21 | `services/operations-core/src/main/java/org/medicuria/operations/ProcurementService.java:22` | conditions of received goods | leave: the receipt quantity rule depends on each code |
| M23 | `services/operations-core/src/main/java/org/medicuria/operations/domain/MaintenanceRules.java:18` | safety classes, severities, service types | leave: maintenance rules depend on each code; intervals are already facility policies |
| M23 | `services/operations-core/src/main/java/org/medicuria/operations/MaintenanceService.java:635` | hold kinds | leave: safety workflow |
| M25 | `services/operations-core/src/main/java/org/medicuria/operations/TransportTrackingService.java:21` | 2-minute future clock difference | leave: protocol limit |
| M27 | `services/operations-core/src/main/java/org/medicuria/operations/mortuary/MortuaryStore.java:56` | 2-minute ceiling on the identity age | leave: security ceiling |
| M29 | `services/operations-core/src/main/java/org/medicuria/operations/M29HierarchyService.java:30` | 500 nodes in a hierarchy read | leave: technical |
| M14 | `services/operations-core/src/main/java/org/medicuria/operations/M14Service.java:31` | surgery phases, laterality, priority | clinical: rooms, procedures, checklist and criteria are already facility configuration |
| M10 | `services/clinical-core/src/main/java/org/medicuria/nursing/NursingTaskJdbc.java:27` | task priority (FHIR value set) | clinical |
| M10 | `services/clinical-core/src/main/java/org/medicuria/nursing/ShiftAuthority.java:28` | 5-minute age of the shift list | leave: authorization limit |
| M11 | `services/clinical-core/src/main/java/org/medicuria/laboratory/LabOrderService.java:27` | order priority (FHIR value set) | clinical: tests, intervals, limits, rejection reasons and timers are already facility configuration |
| M11 | `services/clinical-core/src/main/java/org/medicuria/laboratory/LabNotificationRelay.java:35` | 5 s to 2 min delivery retry | leave: technical; escalation timers are already facility settings |
| M04 | `services/clinical-core/src/main/java/org/medicuria/facility/AdtWorkflowJdbc.java:21` | discharge outcomes, privileges, decisions | leave: workflow meaning and authorization |
| M04 | `services/clinical-core/src/main/java/org/medicuria/facility/BedOccupancyJdbc.java:23` | bed release reasons | leave: each reason drives a bed transition |
| M04 | `services/clinical-core/src/main/java/org/medicuria/facility/BedProjectionStatus.java:19` | 60 s bed board delay warning | leave: technical freshness of the projection |
| M07 | `services/clinical-core/src/main/java/org/medicuria/allergy/AllergyModel.java:21` | allergy sources, states and dispositions | clinical |
| M20 | `services/insurance-core/src/main/java/org/medicuria/insurance/HttpBillingLedgerAdapter.java:38` | 10 s billing timeout | leave: technical; coverage rules are already facility data |
| M16 | `services/referrals-core/src/main/java/org/medicuria/referrals/ReferralStore.java:194` | referral urgency and states | clinical and workflow |
| M17 | `services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyStore.java:37` | specialty packages | leave: canonical screens; activation is already per facility |
| M33 | `services/clinical-core/src/main/java/org/medicuria/security/OidcPinnedKeyset.java:7` | 24-hour key set validity | leave: security limit |
| M33 | `services/clinical-core/src/main/java/org/medicuria/security/OidcTemporalFence.java:10` | 300 s recent sign-in | leave: security limit |
| M33 | `services/clinical-core/src/main/java/org/medicuria/security/OidcTokenReplayFence.java:8` | 15-minute token ceiling | leave: security ceiling |
| M33 | `services/clinical-core/src/main/java/org/medicuria/security/OidcSecurityBurstFence.java:7` | 1-hour burst window ceiling | leave: security limit |
| M33 | `services/clinical-core/src/main/java/org/medicuria/production/PinnedJwksVerifier.java:28` | 6-hour signing key validity | leave: security limit |
| M34 | `services/audit-relay/src/main/java/org/medicuria/auditrelay/Relay.java:17` | 2 s to 5 min audit relay retry | leave: technical |
| M07 | `services/clinical-core/src/main/java/org/medicuria/longitudinal/LongitudinalInboxClockFence.java:8` | 2 minutes ahead, 7 days old | leave: protocol limit |
| M07 | `services/clinical-core/src/main/java/org/medicuria/longitudinal/LongitudinalInboxSafety.java:22` | 12 attempts, 5-minute retry | leave: technical |
| M07 | `services/clinical-core/src/main/java/org/medicuria/longitudinal/LongitudinalOutboxDelivery.java:20` | 30 s lease, 5-minute retry | leave: technical |
| M07 | `services/clinical-core/src/main/java/org/medicuria/longitudinal/inboxops/InboxEscalationWindow.java:15` | 10 s to 60 min bounds of a configured window | leave: bounds, the value is supplied |
| M07 | `services/clinical-core/src/main/java/org/medicuria/longitudinal/inboxops/InboxEvidenceRetentionFence.java:15` | 30 to 3650 day bounds of a configured retention | leave: bounds, the value is supplied |
| M07 | `services/clinical-core/src/main/java/org/medicuria/longitudinal/inboxops/InboxIncidentApprovalQuorum.java:17` | 1-hour approval validity | leave: second-person rule |
| P03 | `services/clinical-core/src/main/java/org/medicuria/testdeployment/SyntheticTestCompositionRoot.java:80` | 31-day synthetic window | leave: test deployment only |

Also left in these modules: M04 bed report windows (viewer filter, 1 to 90 days), M32 privacy categories (legal basis), HTTP timeouts, body sizes and list limits in every service. Prices: no price is fixed in code; M13 and M20 prices are facility data.

## 3. Listed only: modules changed by other branches

| Module | File and line | Value | Decision |
|---|---|---|---|
| M01 | `services/clinical-core/src/main/java/org/medicuria/registration/ReviewDecisionAuthority.java:24` | 10-minute review decision | leave: authorization limit |
| M01 | `services/clinical-core/src/main/java/org/medicuria/registration/ReviewFreshnessWindow.java:5` | 15 s review freshness | leave: security limit |
| M02 | `services/clinical-core/src/main/java/org/medicuria/scheduling/AppointmentWindow.java:11` | 24-hour longest appointment | hospital choice for M02 |
| M02 | `services/clinical-core/src/main/java/org/medicuria/scheduling/BookingHoldFence.java:5` | 15-minute booking hold ceiling | hospital choice for M02 below the ceiling |
| M03 | `services/clinical-core/src/main/java/org/medicuria/triage/TriageIntakeService.java:12` | arrival channels | hospital choice for M03, after review |
| M08/M09 | `services/clinical-core/src/main/java/org/medicuria/doseadministration/DoseAdministrationModel.java:18` | not-given kinds | clinical; reasons are already data |
| M09 | `services/clinical-core/src/main/java/org/medicuria/doseadministration/M36BedsideVerification.java:27` | 15-minute bedside check ceiling | leave: safety ceiling |
| M06 | `services/clinical-core/src/main/java/org/medicuria/longitudinal/ObservationActions.java:66` | observation sources | clinical |
| M12 | `services/clinical-core/src/main/java/org/medicuria/imaging/ImagingJdbc.java:30` | imaging priority (FHIR value set) | clinical; protocols and resources are already facility configuration |
| M19 | `services/operations-core/src/main/java/org/medicuria/operations/billing/RelayService.java:42` | 8 attempts and relay timings from the deployment | technical |
| M19/M31 | `apps/web/app/ui/printables/print-profiles.ts:29` | XAF on print examples | hospital choice: facility currency |
| M19/M31 | `apps/web/app/ui/printables/catalog-fin.json:37` | XAF in finance print fields | hospital choice: facility currency |
| M24/M31 | `apps/web/app/ui/printables/catalog-hr.json:390` | XAF in payroll print fields | hospital choice: facility currency |
| M31 | `apps/web/app/ui/printables/PrintablePreview.tsx:56` | XAF in the preview | hospital choice: facility currency |
| M31 | `apps/web/components/print-marks/print-fr.json:3` | XAF in the French print text | hospital choice: facility currency |
| M31 | `services/operations-core/src/main/java/org/medicuria/operations/M31DocumentRenderer.java:100` | A4 paper, margins and print text | hospital choice for M31 |
| M24 | `apps/web/components/hr/Preparation.tsx:8` | XAF example | hospital choice: facility currency |
| M24 | `apps/web/components/hr/Roster.tsx:14` | 480-minute shift suggestion | hospital choice |
| M26 | `apps/web/components/nutrition/Production.tsx:18` | meal cutoff suggested four hours ahead | hospital choice |
| M26 | `services/nutrition-core/src/main/resources/application.yml:32` | facility time zone from the deployment | hospital choice: M02 time zone |
| M28 | `services/analytics-core/src/main/java/org/medicuria/analytics/ReportService.java:25` | 24-hour export download | hospital choice |
| M30 | `apps/web/components/content/Approvals.tsx:23` | 30-day approval suggestion | hospital choice |
| M39 | `services/cell-lifecycle-core/src/main/resources/application.yml:35` | facility time zone from the deployment | hospital choice: M02 time zone |
| M24 | `services/hr-payroll-core/src/main/resources/application.yml:37` | facility time zone and rest hours from the deployment | hospital choice |
| M26 | `services/nutrition-core/src/main/resources/application.yml:30` | allergy age and meal windows from the deployment | clinical (allergy age), hospital choice (meal windows) |
| M28 | `services/analytics-core/src/main/resources/application.yml:35` | facility time zone, export lifetime | hospital choice |
| M28 | `services/analytics-feed/src/main/java/org/medicuria/analyticsfeed/FeedMain.java:54` | 5-minute feed interval | technical |
| M30 | `services/clinical-content-core/src/main/resources/application.yml:35` | facility time zone | hospital choice |
| M36/M37 | `services/operations-core/src/main/java/org/medicuria/operations/OperationsConnectorService.java:154` | 24-hour and 90-day connector limits | hospital choice or protocol limit, for that branch |
| M37 | `services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java:30` | 15-minute receipt and 30-minute acknowledgement waits | already facility settings (V016) |
| M37 | `services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java:31` | 2-minute back pressure, 10-minute configuration wait | technical |
| M37 | `services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java:267` | 30-day scheduling limit | hospital choice for M37 |
| M37 | `services/operations-core/src/main/java/org/medicuria/operations/NotificationRetryPolicy.java:15` | 30 s to 30 min retry | hospital choice or technical, for that branch |
| M37 | `services/operations-core/src/main/java/org/medicuria/operations/NotificationConfig.java:43` | 5-minute provider signature and the rate limits | security limit; the rates are a hospital choice |
| M39 | `services/cell-lifecycle-core/src/main/java/org/medicuria/fleet/domain/Domain.java:80` | 300 s cell health age | leave: fencing protocol |
| M39 | `services/cell-lifecycle-core/src/main/java/org/medicuria/fleet/FleetService.java:18` | cell tiers, isolation, residency | leave: platform definitions |
