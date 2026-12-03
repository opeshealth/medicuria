# Facility settings

Screen: M29-S01 Facility hierarchy, the existing administration screen of the facility record. No screen was added.

## What is there

* Hospital profile: name, default currency, default language, date format, time format, address, telephone, email and logo. Table `facility_profile_versions` (migration V195), API `/api/v1/operations/M29/facility-profile`, permission `m29:settings_manage`. Reading is open to any admitted operations staff member, because every screen and print needs these values.
* Every save writes a new version and its audit row in one transaction. The service reads the table on every call, so no restart is needed.
* The time zone stays in `medicuria_schedule.facility_settings` (M02). It is shown, not copied.
* `registers/facility-settings.json` lists the settings tables that exist. Other branches add `registers/facility-settings.d/<suffix>.json`. `tools/build_facility_settings.py` merges them into `apps/web/lib/m29/facility-settings.json`.
* `readFacilityProfile()` in `apps/web/lib/m29/facility-settings.ts` gives any page the profile of the signed-in facility.
* `tools/check_hardcoded_settings.py` fails on a new hardcoded choice.

## Decisions

* Currency: ISO 4217. Language: ISO 639-1, en or fr, as in the UI/UX master. Time zone: IANA. Date format DD/MM/YYYY and the 24 hour clock are the defaults in Cameroon and can be changed.
* No hospital name or currency is assumed. Both are empty until an administrator saves them.
* The logo is PNG or JPEG, 18 KB at most, because the web proxy accepts 32 KB per request. SVG is refused because it can carry scripts.
* The generic operations outbox needs an `items` row. The profile therefore uses its own append-only audit table, which the audit relay reads (`m29.facility-profile`), as procurement policy does.
* Clinical settings can be proposed here but not activated here. The build tool refuses a register entry that tries.
* M13, M20 and M23 had write APIs that their browser proxies refused on purpose. Branch claude/gaps-forms opened them for the settings forms only, with tests that pin each route.

## Settings

| Key | Default | Screen | State | Gap |
| --- | --- | --- | --- | --- |
| m01.identityProof.verifiedDays | 90 | M01-S06 | working |  |
| m01.identityProof.provisionalDays | 7 | M01-S06 | working |  |
| m01.identityProof.presentMinutes | 10 | M01-S06 | working |  |
| m01.identityProof.intakeMinutes | 30 | M01-S06 | working |  |
| m01.identityProof.verifiedPurposes | none | M01-S06 | working |  |
| m01.identityProof.evidenceKinds | DEMOGRAPHICS,MRN,DOCUMENT,GUARDIAN,PROVISIONAL_RECORD | M01-S06 | working |  |
| m01.identityProof.documentTypes | NATIONAL_ID, PASSPORT, BIRTH_CERTIFICATE, RESIDENCE_PERMIT, REFUGEE_CARD, DRIVING_LICENCE | M01-S06 | working |  |
| m02.facilityTimeZone | none | M02-S05 | working |  |
| m03.acuityPolicy | none | M03-S03 | gap | The screen reads the policy in force, but no screen can propose or review a version. |
| m06.observationPolicy | none | M06-S03 | working | Versions are read per observation code on the owner screen. |
| m07.safetyConfig | none | M07-S05 | working | One draft is read by its version. The API has no list. |
| m08.ruleAndReleasePolicy | none | M08-S04 | working | Proposed with an evidence reference; used only after another person approves it. |
| m09.administrationPolicy | none | M09-S05 | working | One draft is read by its version. The API has no list. |
| m10.taskPolicies | none | M10-S01 | form_here |  |
| m11.config.ESCALATION_TIMER | none | M11-S01 | form_here |  |
| m11.config.REJECTION_REASON | none | M11-S01 | form_here |  |
| m11.config.REFERENCE_INTERVAL | none | M11-S01 | form_here |  |
| m11.config.CRITICAL_LIMIT | none | M11-S01 | form_here |  |
| m11.config.TEST | none | M11-S01 | form_here |  |
| m12.config.SCHEDULING_RESOURCE | none | M12-S03 | form_here |  |
| m12.config.SCREENING_PROTOCOL | none | M12-S02 | form_here |  |
| m12.config.REPORT_TEMPLATE | none | M12-S06 | form_here |  |
| m12.config.CRITICAL_FINDING_DEFINITION | none | M12-S06 | form_here |  |
| m13.governedConfig | none | M13-S03 | working | The BFF forwards propose, review and retire; the service keeps maker-checker. |
| m14.config | none | M14-S01 | form_here |  |
| m15.compat | none | M15-S03 | working | Proposal, then a second person; approval writes the row (operations V210). |
| m15.screening | none | M15-S02 | working | Proposal, then a second person; approval writes the row (operations V210). |
| m17.packagesAndPathways | none | M17-S01 | working |  |
| m18.portalCodes | none | M18-S07 | form_here |  |
| m19.currencies | none | M19-S01 | working |  |
| m19.tariff-prices | none | M19-S01 | working |  |
| m19.charge-codes | none | M19-S01 | working |  |
| m19.tax-rates | none | M19-S01 | working |  |
| m19.tender-types | none | M19-S01 | working |  |
| m19.ledger-accounts | none | M19-S01 | working |  |
| m19.system-accounts | none | M19-S01 | working |  |
| m19.printTemplates | none | M19-S05 | form_here |  |
| m20.payerRules | none | M20-S01 | working | Rules change only on a suspended payer; another person puts it back in use. |
| m21.procurementPolicy | none | M21-S01 | working |  |
| m21.codeSets | none | M21-S01 | working |  |
| m22.reorderLevels | none | M22-S01 | working |  |
| m23.maintenancePolicy | Safe default per safety class | M23-S03 | working | Proposal and second-person decision on M23-S03; only shorter than the safe default. |
| m24.shiftTemplates | none | M24-S03 | working |  |
| m24.payrollRuleSets | none | M24-S05 | working |  |
| m28.suppressionPolicies | none | M28-S05 | working |  |
| m28.feed.runIntervalSeconds | 30 | M28-S04 | working |  |
| m28.feed.overlapMinutes | 5 | M28-S04 | working |  |
| m28.feed.batchSize | 200 | M28-S04 | working |  |
| m28.feed.maxPages | 100 | M28-S04 | working |  |
| m29.facilityProfile.hospitalName | none | M29-S01 | working |  |
| m29.facilityProfile.defaultCurrency | none | M29-S01 | working |  |
| m29.facilityProfile.defaultLanguage | en | M29-S01 | working |  |
| m29.facilityProfile.dateFormat | DD/MM/YYYY | M29-S01 | working |  |
| m29.facilityProfile.timeFormat | 24H | M29-S01 | working |  |
| m29.facilityProfile.address | none | M29-S01 | working |  |
| m29.facilityProfile.phone | none | M29-S01 | working |  |
| m29.facilityProfile.email | none | M29-S01 | working |  |
| m29.facilityProfile.logoBase64 | none | M29-S01 | working |  |
| m31.templateDefinitions | none | M31-S02 | working |  |
| m31.retentionCatalogue | none | M31-S06 | working | RETENTION_CODE items: draft, independent approval, publication. |
| m32.retentionPolicies | none | M32-S05 | working |  |
| m33.roleProfiles | none | M33-S03 | working |  |
| m36.facilityPolicy | none | M36-S05 | working |  |
| m37.settings | {"ackWindowMinutes": 30, "receiptWaitMinutes": 15, "defaultLocale": "en"} | M37-S03 | working |  |
| m37.templates | none | M37-S03 | working | The API has no list of templates. |
| m37.callbackKeys | none | M37-S03 | working | Shows only whether keys are set and how many; the keys stay in the secret store. |
| m40.backupPolicies | none | M40-S03 | working |  |

The M01 identityProof, M28 feed and M33 role profile rows describe branches claude/dec-identity and claude/dec-provisioning. They answer only after those branches are merged.
`working`: write API and form exist in the owner module. `form_here`: the API existed and the form is now in the settings area. `gap`: something is missing.
The owner APIs do not all report who changed a value and when. The screen then says "Not reported by the service".
A module that is not authorised in the deployment answers "Not available now".

## Environment names

241 distinct names are read under `services/*/src/main` (the task said 103; the count here also includes names in `application.yml` and 10 prefixes). Totals: HOSPITAL CHOICE 13, deployment address 125, deployment identity 7, deployment value 14, prefix 10, release gate 17, secret 39, technical limit 1, test only 15.
The class was assigned by name pattern and the hospital choices were then read in the code.

| Name | Class | Where it belongs | Service |
| --- | --- | --- | --- |
| MEDICURIA_ANALYTICS_DB_PASSWORD | secret | stays, value or file path from the secret store | analytics-core |
| MEDICURIA_ANALYTICS_DB_RUNTIME_ROLE | deployment address | stays | analytics-core |
| MEDICURIA_ANALYTICS_DB_USERNAME | deployment address | stays | analytics-core |
| MEDICURIA_ANALYTICS_FACILITY_ZONE | HOSPITAL CHOICE | use medicuria_schedule.facility_settings (M02) | analytics-core |
| MEDICURIA_ANALYTICS_FEED_CONFIG | deployment value | stays | analytics-feed |
| MEDICURIA_ANALYTICS_FEED_SOURCES | deployment value | stays | analytics-feed |
| MEDICURIA_ANALYTICS_JDBC_URL | deployment address | stays | analytics-core |
| MEDICURIA_ANALYTICS_OIDC_AUDIENCE | deployment address | stays | analytics-core |
| MEDICURIA_ANALYTICS_OIDC_ISSUER | deployment address | stays | analytics-core |
| MEDICURIA_ANALYTICS_PORT | deployment address | stays | analytics-core |
| MEDICURIA_AUDIT_DB_PASSWORD | secret | stays, value or file path from the secret store | audit-core |
| MEDICURIA_AUDIT_DB_RUNTIME_ROLE | deployment address | stays | audit-core |
| MEDICURIA_AUDIT_DB_USERNAME | deployment address | stays | audit-core |
| MEDICURIA_AUDIT_JDBC_URL | deployment address | stays | audit-core |
| MEDICURIA_AUDIT_OIDC_AUDIENCE | deployment address | stays | audit-core |
| MEDICURIA_AUDIT_OIDC_ISSUER | deployment address | stays | audit-core |
| MEDICURIA_AUDIT_PORT | deployment address | stays | audit-core |
| MEDICURIA_AUDIT_RELAY_CONFIG | deployment value | stays | audit-relay |
| MEDICURIA_AUDIT_RELAY_SOURCES | deployment value | stays | audit-relay |
| MEDICURIA_CARE_SCOPE_PROVIDER | deployment identity | stays, says which cell, facility or service account this process is | clinical-core |
| MEDICURIA_CELL_ID | deployment identity | stays, says which cell, facility or service account this process is | analytics-core, analytics-feed, audit-core, audit-relay, clinical-content-core, clinical-core, hr-payroll-core, insurance-core, integration-management-core, nutrition-core, offline-sync-core, operations-core, pharmacy-core, portal-core, privacy-core, referrals-core, scheduling-core, specialty-core |
| MEDICURIA_CELL_PLACEMENTS | deployment identity | stays, says which cell, facility or service account this process is | analytics-core, analytics-feed, audit-core, audit-relay, clinical-content-core, clinical-core, hr-payroll-core, insurance-core, integration-management-core, nutrition-core, offline-sync-core, operations-core, pharmacy-core, portal-core, privacy-core, referrals-core, scheduling-core, specialty-core |
| MEDICURIA_CELL_TENANT_ID | deployment identity | stays, says which cell, facility or service account this process is | clinical-core |
| MEDICURIA_CLINICAL_BIND | deployment address | stays | clinical-core |
| MEDICURIA_CLINICAL_DB | deployment value | stays | clinical-core |
| MEDICURIA_CLINICAL_PORT | deployment address | stays | clinical-core |
| MEDICURIA_CONTENT_DB_PASSWORD | secret | stays, value or file path from the secret store | clinical-content-core |
| MEDICURIA_CONTENT_DB_RUNTIME_ROLE | deployment address | stays | clinical-content-core |
| MEDICURIA_CONTENT_DB_USERNAME | deployment address | stays | clinical-content-core |
| MEDICURIA_CONTENT_FACILITY_ZONE | HOSPITAL CHOICE | use medicuria_schedule.facility_settings (M02) | clinical-content-core |
| MEDICURIA_CONTENT_JDBC_URL | deployment address | stays | clinical-content-core |
| MEDICURIA_CONTENT_OIDC_AUDIENCE | deployment address | stays | clinical-content-core |
| MEDICURIA_CONTENT_OIDC_ISSUER | deployment address | stays | clinical-content-core |
| MEDICURIA_CONTENT_PORT | deployment address | stays | clinical-content-core |
| MEDICURIA_DEPLOYMENT_PROFILE | deployment address | stays | clinical-core |
| MEDICURIA_ENVIRONMENT | deployment value | stays | clinical-core, operations-core |
| MEDICURIA_FLEET_DB_PASSWORD | secret | stays, value or file path from the secret store | cell-lifecycle-core |
| MEDICURIA_FLEET_DB_RUNTIME_ROLE | deployment address | stays | cell-lifecycle-core |
| MEDICURIA_FLEET_DB_USERNAME | deployment address | stays | cell-lifecycle-core |
| MEDICURIA_FLEET_FACILITY_ZONE | HOSPITAL CHOICE | use medicuria_schedule.facility_settings (M02) | cell-lifecycle-core |
| MEDICURIA_FLEET_JDBC_URL | deployment address | stays | cell-lifecycle-core |
| MEDICURIA_FLEET_OIDC_AUDIENCE | deployment address | stays | cell-lifecycle-core |
| MEDICURIA_FLEET_OIDC_ISSUER | deployment address | stays | cell-lifecycle-core |
| MEDICURIA_FLEET_PORT | deployment address | stays | cell-lifecycle-core |
| MEDICURIA_FLEET_PROCESS_MODE | release gate | stays, set with the deployment approval | cell-lifecycle-core |
| MEDICURIA_FLEET_ROUTING_KEY | secret | stays, value or file path from the secret store | cell-lifecycle-core |
| MEDICURIA_GATE_STORE_PASSWORD | secret | stays, value or file path from the secret store | hr-payroll-core |
| MEDICURIA_HR_DB_PASSWORD | secret | stays, value or file path from the secret store | hr-payroll-core |
| MEDICURIA_HR_DB_RUNTIME_ROLE | deployment address | stays | hr-payroll-core |
| MEDICURIA_HR_DB_USERNAME | deployment address | stays | hr-payroll-core |
| MEDICURIA_HR_FACILITY_ZONE | HOSPITAL CHOICE | use medicuria_schedule.facility_settings (M02) | hr-payroll-core |
| MEDICURIA_HR_JDBC_URL | deployment address | stays | hr-payroll-core |
| MEDICURIA_HR_MIN_REST_HOURS | HOSPITAL CHOICE | M24 roster rules | hr-payroll-core |
| MEDICURIA_HR_OIDC_AUDIENCE | deployment address | stays | hr-payroll-core |
| MEDICURIA_HR_OIDC_ISSUER | deployment address | stays | hr-payroll-core |
| MEDICURIA_HR_PORT | deployment address | stays | hr-payroll-core |
| MEDICURIA_INSURANCE_BILLING_LEDGER_AUDIENCE | deployment address | stays | insurance-core |
| MEDICURIA_INSURANCE_BILLING_LEDGER_BASE_URL | deployment address | stays | insurance-core |
| MEDICURIA_INSURANCE_BILLING_LEDGER_CLIENT_ID | deployment identity | stays, says which cell, facility or service account this process is | insurance-core |
| MEDICURIA_INSURANCE_BILLING_LEDGER_CLIENT_SECRET_FILE | secret | stays, value or file path from the secret store | insurance-core |
| MEDICURIA_INSURANCE_BILLING_LEDGER_TOKEN_ENDPOINT | secret | stays, value or file path from the secret store | insurance-core |
| MEDICURIA_INSURANCE_DB_PASSWORD | secret | stays, value or file path from the secret store | insurance-core |
| MEDICURIA_INSURANCE_DB_RUNTIME_ROLE | deployment address | stays | insurance-core |
| MEDICURIA_INSURANCE_DB_USERNAME | deployment address | stays | insurance-core |
| MEDICURIA_INSURANCE_JDBC_URL | deployment address | stays | insurance-core |
| MEDICURIA_INSURANCE_OIDC_AUDIENCE | deployment address | stays | insurance-core |
| MEDICURIA_INSURANCE_OIDC_ISSUER | deployment address | stays | insurance-core |
| MEDICURIA_INSURANCE_PORT | deployment address | stays | insurance-core |
| MEDICURIA_INTEGRATION_MANAGEMENT_DB_PASSWORD | secret | stays, value or file path from the secret store | integration-management-core |
| MEDICURIA_INTEGRATION_MANAGEMENT_DB_ROLE | deployment address | stays | integration-management-core |
| MEDICURIA_INTEGRATION_MANAGEMENT_DB_USERNAME | deployment address | stays | integration-management-core |
| MEDICURIA_INTEGRATION_MANAGEMENT_JDBC_URL | deployment address | stays | integration-management-core |
| MEDICURIA_INTEGRATION_MANAGEMENT_OIDC_AUDIENCE | deployment address | stays | integration-management-core |
| MEDICURIA_INTEGRATION_MANAGEMENT_OIDC_ISSUER | deployment address | stays | integration-management-core |
| MEDICURIA_INTEGRATION_MANAGEMENT_PORT | deployment address | stays | integration-management-core |
| MEDICURIA_KMS_FINGERPRINT_KEY_ID | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_KMS_LONGITUDINAL_KEY_ID | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_KMS_PATIENT_ATTRIBUTE_KEY_ID | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_KMS_PATIENT_LOOKUP_KEY_ID | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_KMS_PROVIDER | deployment value | stays | clinical-core |
| MEDICURIA_KMS_QUARANTINE_KEY_ID | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_KMS_RETIRED_KEY_IDS | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_KMS_TRIAGE_KEY_ID | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_LOOKUP_INDEXER_DB | deployment value | stays | clinical-core |
| MEDICURIA_LOOKUP_INDEXER_DB_URL | deployment address | stays | clinical-core |
| MEDICURIA_M06_ALERTS_ | prefix | Builds longer names, see below the table | clinical-core |
| MEDICURIA_M06_CONTENT_ | prefix | Builds longer names, see below the table | clinical-core |
| MEDICURIA_M06_DEVICES_ | prefix | Builds longer names, see below the table | clinical-core |
| MEDICURIA_M07_AUTHORIZATION_REF | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M07_ENABLED | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M08_AUTHORIZATION_REF | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M08_CONTENT_ | prefix | Builds longer names, see below the table | clinical-core |
| MEDICURIA_M08_ENABLED | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M09_AUTHORIZATION_REF | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M09_DEVICES_ | prefix | Builds longer names, see below the table | clinical-core |
| MEDICURIA_M09_ENABLED | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M10_AUTHORIZATION_REF | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M10_ENABLED | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M10_ROSTER_ | prefix | Builds longer names, see below the table | clinical-core |
| MEDICURIA_M11_ALERTS_ | prefix | Builds longer names, see below the table | clinical-core |
| MEDICURIA_M11_AUTHORIZATION_REF | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M11_ENABLED | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M12_AUTHORIZATION_REF | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M12_ENABLED | release gate | stays, set with the deployment approval | clinical-core |
| MEDICURIA_M12_PACS_ | prefix | Builds longer names, see below the table | clinical-core |
| MEDICURIA_M12_SCHEDULING_ | prefix | Builds longer names, see below the table | clinical-core |
| MEDICURIA_M13_AUTHORIZATION_REF | release gate | stays, set with the deployment approval | pharmacy-core |
| MEDICURIA_M13_ENABLED | release gate | stays, set with the deployment approval | pharmacy-core |
| MEDICURIA_M13_FEED_RELAY_CONFIG | deployment value | stays | pharmacy-core |
| MEDICURIA_M13_M08_AUDIENCE | deployment address | stays | pharmacy-core |
| MEDICURIA_M13_M08_BASE_URL | deployment address | stays | pharmacy-core |
| MEDICURIA_M13_TOKEN_EXCHANGE_CLIENT_ID | secret | stays, value or file path from the secret store | pharmacy-core |
| MEDICURIA_M13_TOKEN_EXCHANGE_CLIENT_SECRET | secret | stays, value or file path from the secret store | pharmacy-core |
| MEDICURIA_M13_TOKEN_EXCHANGE_ENDPOINT | secret | stays, value or file path from the secret store | pharmacy-core |
| MEDICURIA_M32_AUDIENCE | deployment address | stays | clinical-core |
| MEDICURIA_M32_BASE_URL | deployment address | stays | clinical-core |
| MEDICURIA_M32_CLIENT_ID | deployment identity | stays, says which cell, facility or service account this process is | clinical-core |
| MEDICURIA_M32_CLIENT_SECRET_FILE | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_M32_ENFORCEMENT_ENABLED | release gate | stays, set with the deployment approval | privacy-client |
| MEDICURIA_M32_POLICY_FILE | deployment address | stays | clinical-core |
| MEDICURIA_M32_PROVIDER | deployment value | stays | clinical-core |
| MEDICURIA_M32_TOKEN_ENDPOINT | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_M39_EPOCH_WORKER_CONFIG | deployment value | stays | cell-lifecycle-core |
| MEDICURIA_NONPROD_KMS_ACK | deployment value | stays | clinical-core |
| MEDICURIA_NONPROD_KMS_KEYS | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_NONPROD_KMS_KEYS_FILE | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_NOTE_SIGNING_CODES | HOSPITAL CHOICE | M05, clinical document codes, reviewed before use | clinical-core |
| MEDICURIA_NUTRITION_ALLERGY_MAX_AGE_HOURS | HOSPITAL CHOICE | M26, clinical, reviewed before use | nutrition-core |
| MEDICURIA_NUTRITION_DB_PASSWORD | secret | stays, value or file path from the secret store | nutrition-core |
| MEDICURIA_NUTRITION_DB_RUNTIME_ROLE | deployment address | stays | nutrition-core |
| MEDICURIA_NUTRITION_DB_USERNAME | deployment address | stays | nutrition-core |
| MEDICURIA_NUTRITION_FACILITY_ZONE | HOSPITAL CHOICE | use medicuria_schedule.facility_settings (M02) | nutrition-core |
| MEDICURIA_NUTRITION_JDBC_URL | deployment address | stays | nutrition-core |
| MEDICURIA_NUTRITION_MEAL_WINDOW_MINUTES | HOSPITAL CHOICE | M26, clinical, reviewed before use | nutrition-core |
| MEDICURIA_NUTRITION_OIDC_AUDIENCE | deployment address | stays | nutrition-core |
| MEDICURIA_NUTRITION_OIDC_ISSUER | deployment address | stays | nutrition-core |
| MEDICURIA_NUTRITION_PORT | deployment address | stays | nutrition-core |
| MEDICURIA_NUTRITION_RELAY_ | prefix | Builds longer names, see below the table | clinical-core |
| MEDICURIA_OFFLINE_DB_PASSWORD | secret | stays, value or file path from the secret store | offline-sync-core |
| MEDICURIA_OFFLINE_DB_RUNTIME_ROLE | deployment address | stays | offline-sync-core |
| MEDICURIA_OFFLINE_DB_USERNAME | deployment address | stays | offline-sync-core |
| MEDICURIA_OFFLINE_FACILITY_ZONE | HOSPITAL CHOICE | use medicuria_schedule.facility_settings (M02) | offline-sync-core |
| MEDICURIA_OFFLINE_JDBC_URL | deployment address | stays | offline-sync-core |
| MEDICURIA_OFFLINE_OIDC_AUDIENCE | deployment address | stays | offline-sync-core |
| MEDICURIA_OFFLINE_OIDC_ISSUER | deployment address | stays | offline-sync-core |
| MEDICURIA_OFFLINE_PORT | deployment address | stays | offline-sync-core |
| MEDICURIA_OIDC_AUDIENCE | deployment address | stays | clinical-core |
| MEDICURIA_OIDC_ISSUER | deployment address | stays | clinical-core |
| MEDICURIA_OIDC_JWKS_PINS | deployment address | stays | clinical-core |
| MEDICURIA_OIDC_JWKS_URI | deployment address | stays | clinical-core |
| MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS | technical limit | stays, security ceiling or capacity of the deployment | clinical-core, pharmacy-core |
| MEDICURIA_OPS_DB_PASSWORD | secret | stays, value or file path from the secret store | operations-core |
| MEDICURIA_OPS_DB_RUNTIME_ROLE | deployment address | stays | operations-core |
| MEDICURIA_OPS_DB_USERNAME | deployment address | stays | operations-core |
| MEDICURIA_OPS_EVIDENCE_ISSUER_JDBC_URL | deployment address | stays | operations-core |
| MEDICURIA_OPS_EVIDENCE_ISSUER_PASSWORD | secret | stays, value or file path from the secret store | operations-core |
| MEDICURIA_OPS_EVIDENCE_ISSUER_USERNAME | deployment address | stays | operations-core |
| MEDICURIA_OPS_JDBC_URL | deployment address | stays | operations-core |
| MEDICURIA_OPS_MORTUARY_PATIENT_GATE_MODE | release gate | stays, set with the deployment approval | operations-core |
| MEDICURIA_OPS_OIDC_AUDIENCE | deployment address | stays | operations-core |
| MEDICURIA_OPS_OIDC_ISSUER | deployment address | stays | operations-core |
| MEDICURIA_OPS_PORT | deployment address | stays | operations-core |
| MEDICURIA_OUTBOX_DB | deployment value | stays | clinical-core |
| MEDICURIA_OUTBOX_DB_PASSWORD | secret | stays, value or file path from the secret store | clinical-core |
| MEDICURIA_OUTBOX_DB_URL | deployment address | stays | clinical-core |
| MEDICURIA_OUTBOX_DB_USER | deployment address | stays | clinical-core |
| MEDICURIA_PATIENT_SEARCHES_PER_MINUTE | HOSPITAL CHOICE | M01, inside a fixed privacy ceiling | clinical-core |
| MEDICURIA_PHARMACY_DB_PASSWORD | secret | stays, value or file path from the secret store | pharmacy-core |
| MEDICURIA_PHARMACY_DB_RUNTIME_ROLE | deployment address | stays | pharmacy-core |
| MEDICURIA_PHARMACY_DB_USERNAME | deployment address | stays | pharmacy-core |
| MEDICURIA_PHARMACY_FACILITY_ZONE | HOSPITAL CHOICE | use medicuria_schedule.facility_settings (M02) | pharmacy-core |
| MEDICURIA_PHARMACY_JDBC_URL | deployment address | stays | pharmacy-core |
| MEDICURIA_PHARMACY_OIDC_AUDIENCE | deployment address | stays | pharmacy-core |
| MEDICURIA_PHARMACY_OIDC_ISSUER | deployment address | stays | pharmacy-core |
| MEDICURIA_PHARMACY_PORT | deployment address | stays | pharmacy-core |
| MEDICURIA_PORTAL_DB_PASSWORD | secret | stays, value or file path from the secret store | portal-core |
| MEDICURIA_PORTAL_DB_RUNTIME_ROLE | deployment address | stays | portal-core |
| MEDICURIA_PORTAL_DB_USERNAME | deployment address | stays | portal-core |
| MEDICURIA_PORTAL_JDBC_URL | deployment address | stays | portal-core |
| MEDICURIA_PORTAL_OIDC_AUDIENCE | deployment address | stays | portal-core |
| MEDICURIA_PORTAL_OIDC_ISSUER | deployment address | stays | portal-core |
| MEDICURIA_PORTAL_PORT | deployment address | stays | portal-core |
| MEDICURIA_PRIVACY_AUDIENCE | deployment address | stays | privacy-client |
| MEDICURIA_PRIVACY_BASE_URL | deployment address | stays | privacy-client |
| MEDICURIA_PRIVACY_CLIENT_ID | deployment identity | stays, says which cell, facility or service account this process is | privacy-client |
| MEDICURIA_PRIVACY_CLIENT_SECRET_FILE | secret | stays, value or file path from the secret store | privacy-client |
| MEDICURIA_PRIVACY_DB_PASSWORD | secret | stays, value or file path from the secret store | privacy-core |
| MEDICURIA_PRIVACY_DB_RUNTIME_ROLE | deployment address | stays | privacy-core |
| MEDICURIA_PRIVACY_DB_USERNAME | deployment address | stays | privacy-core |
| MEDICURIA_PRIVACY_JDBC_URL | deployment address | stays | privacy-core |
| MEDICURIA_PRIVACY_OIDC_AUDIENCE | deployment address | stays | privacy-core |
| MEDICURIA_PRIVACY_OIDC_ISSUER | deployment address | stays | privacy-core |
| MEDICURIA_PRIVACY_POLICY_FILE | deployment address | stays | privacy-client |
| MEDICURIA_PRIVACY_PORT | deployment address | stays | privacy-core |
| MEDICURIA_PRIVACY_TOKEN_ENDPOINT | secret | stays, value or file path from the secret store | privacy-client |
| MEDICURIA_PROFILE | deployment address | stays | clinical-core, operations-core |
| MEDICURIA_REFERRAL_DB_PASSWORD | secret | stays, value or file path from the secret store | referrals-core |
| MEDICURIA_REFERRAL_DB_RUNTIME_ROLE | deployment address | stays | referrals-core |
| MEDICURIA_REFERRAL_DB_USERNAME | deployment address | stays | referrals-core |
| MEDICURIA_REFERRAL_JDBC_URL | deployment address | stays | referrals-core |
| MEDICURIA_REFERRAL_OIDC_AUDIENCE | deployment address | stays | referrals-core |
| MEDICURIA_REFERRAL_OIDC_ISSUER | deployment address | stays | referrals-core |
| MEDICURIA_REFERRAL_PORT | deployment address | stays | referrals-core |
| MEDICURIA_RELIABILITY_DB_PASSWORD | secret | stays, value or file path from the secret store | reliability-core |
| MEDICURIA_RELIABILITY_DB_RUNTIME_ROLE | deployment address | stays | reliability-core |
| MEDICURIA_RELIABILITY_DB_USERNAME | deployment address | stays | reliability-core |
| MEDICURIA_RELIABILITY_FACILITY_ZONE | HOSPITAL CHOICE | use medicuria_schedule.facility_settings (M02) | reliability-core |
| MEDICURIA_RELIABILITY_JDBC_URL | deployment address | stays | reliability-core |
| MEDICURIA_RELIABILITY_OIDC_AUDIENCE | deployment address | stays | reliability-core |
| MEDICURIA_RELIABILITY_OIDC_ISSUER | deployment address | stays | reliability-core |
| MEDICURIA_RELIABILITY_PORT | deployment address | stays | reliability-core |
| MEDICURIA_ROSTER_DB | deployment value | stays | clinical-core |
| MEDICURIA_SCHEDULING_DB_PASSWORD | secret | stays, value or file path from the secret store | scheduling-core |
| MEDICURIA_SCHEDULING_DB_ROLE | deployment address | stays | scheduling-core |
| MEDICURIA_SCHEDULING_DB_USERNAME | deployment address | stays | scheduling-core |
| MEDICURIA_SCHEDULING_JDBC_URL | deployment address | stays | scheduling-core |
| MEDICURIA_SCHEDULING_OIDC_AUDIENCE | deployment address | stays | scheduling-core |
| MEDICURIA_SCHEDULING_OIDC_ISSUER | deployment address | stays | scheduling-core |
| MEDICURIA_SCHEDULING_PORT | deployment address | stays | scheduling-core |
| MEDICURIA_SPECIALTY_DB_PASSWORD | secret | stays, value or file path from the secret store | specialty-core |
| MEDICURIA_SPECIALTY_DB_RUNTIME_ROLE | deployment address | stays | specialty-core |
| MEDICURIA_SPECIALTY_DB_USERNAME | deployment address | stays | specialty-core |
| MEDICURIA_SPECIALTY_JDBC_URL | deployment address | stays | specialty-core |
| MEDICURIA_SPECIALTY_OIDC_AUDIENCE | deployment address | stays | specialty-core |
| MEDICURIA_SPECIALTY_OIDC_ISSUER | deployment address | stays | specialty-core |
| MEDICURIA_SPECIALTY_PORT | deployment address | stays | specialty-core |
| MEDICURIA_SYNTHETIC_DATA_ACK | test only | never set in a hospital | clinical-core, operations-core |
| MEDICURIA_TEST_AUDIENCE | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_BIND | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_DATA_KEY_B64 | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_DATA_KEY_ID | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_DB_PASSWORD | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_DB_URL | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_DB_USER | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_DEPLOYMENT | test only | never set in a hospital | clinical-core, operations-core |
| MEDICURIA_TEST_ISSUER | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_ISSUER_JWK_N | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_ISSUER_JWK_THUMBPRINT | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_ISSUER_KID | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_PORT | test only | never set in a hospital | clinical-core |
| MEDICURIA_TEST_ROSTER_FILE | test only | never set in a hospital | clinical-core |

The prefixes add ORIGIN, ISSUER, AUDIENCE, SERVICE_ACTOR_ID and TOKEN_DIR (addresses and identity), which stay. `MEDICURIA_M09_DEVICES_` also adds PRODUCT_OBSERVATION_CODE and MAX_SCAN_AGE_SECONDS, which are hospital choices with clinical review. `MEDICURIA_M12_PACS_` adds LAUNCH_SECONDS, a security ceiling. `MEDICURIA_NUTRITION_RELAY_` adds database, issuer, cell and facility names, which stay.

## Values still hardcoded

No allow-list entry is marked `to_fix`. Branches claude/dec-unhardcode and claude/dec-unhardcode2 moved them.

* Prints: no label names a currency. The blank specimen shows the currency of the M29 hospital profile, or an empty line. An issued document prints the currency of its own record.
* Time zone: M26, M28 and the M29 profile answer read it live from M02 when the connection is set (`MEDICURIA_NUTRITION_`, `MEDICURIA_ANALYTICS_` or `MEDICURIA_OPERATIONS_` plus `SCHEDULING_BASE_URL`, `_TOKEN_ENDPOINT`, `_CLIENT_ID`, `_CLIENT_SECRET`, `_AUDIENCE`). `MEDICURIA_NUTRITION_FACILITY_ZONE` and `MEDICURIA_ANALYTICS_FACILITY_ZONE` are only the fallback and have no default. M30 and M39 never used their zone, so it was removed.
* Still per deployment, with no default: `MEDICURIA_HR_FACILITY_ZONE` (M24) and `MEDICURIA_PHARMACY_FACILITY_ZONE` (M13).

## Limits

* The guard finds written forms: currency codes, zone names, phone numbers, hospital names, prices and durations with a unit. It does not find bare numbers passed by position, for example the defaults in `MaintenanceRules` or the per-minute rates in `NotificationConfig`.
* Comments, tests and generated files are not scanned.

## Settings forms added on 3 December (branch claude/gaps-forms)

Each form sits on the module's existing screen. Every change needs a permission, carries the version it changes, is audited in the same transaction by the owner service, and is shown in English and French.

| Module | Screen | What changes | Second person | Audit |
| --- | --- | --- | --- | --- |
| M08 | M08-S04 | Rule package and authorization ticket policy | Approver is not the proposer (clinical-core) | `medication_governed_config` versions |
| M13 | M13-S03 | Product control, movement reasons, recipient and preparation checks, release timing | Reviewer is not the proposer | pharmacy audit in the same command |
| M15 | M15-S02, M15-S03 | Storage locations, screening rules, compatibility rules, and their removal | Decider is not the proposer (database check) | `blood_policy_proposals` (V210), permanent |
| M20 | M20-S01 | Payers and payer rules | Rules change only on a suspended payer; whoever changed them cannot put it back in use | insurance audit and outbox |
| M23 | M23-S03 | Maintenance intervals per safety class | Approver is not the proposer | maintenance policy ledger |
| M31 | M31-S06 | Retention codes and periods | Approval is independent; the catalogue refuses a publisher who created the code | item history |
| M37 | M37-S03 | Nothing: shows whether receipt keys are set | not applicable | not applicable |

Decisions, with their basis:
* M03 triage clearance: M03 keeps no policy of its own. M19 owns the clearance policy (M19-S01, `m19_clearance_policies`, already a facility setting with a second person) and M03 asks M19 for the live answer. A second copy in M03 could disagree with billing. An emergency never waits for clearance; that rule is not a setting.
* M15: the runtime could only read the authority tables. V210 lets it insert an approved row and set `revoked_at`, nothing else; the proposal table records who proposed, who decided and when, and cannot be changed or deleted afterwards. The bounds are the column formats of V090 and a validity window of at most about ten years. No test, result, group or crossmatch rule is suggested.
* M20: payer rules are financial. Payer activation already needed a second person; a rule change on a payer in use could not be checked by anyone. Rule changes now need a suspended payer, and the person who changed rules since the last activation cannot activate it again.
* M23: the policy list now also returns the proposal waiting for approval, so the reviewer sees what they approve.
* Time zone: pharmacy-core and hr-payroll-core read the facility time zone from M02 (`FacilityZones`, as nutrition-core and analytics-core). `MEDICURIA_PHARMACY_FACILITY_ZONE` and `MEDICURIA_HR_FACILITY_ZONE` are only the fallback when M02 is not connected (`MEDICURIA_PHARMACY_SCHEDULING_*`, `MEDICURIA_HR_SCHEDULING_*`). Work that needs a zone stops when none is known; none is guessed.
* Screens that showed the browser clock now use `showTime` with the facility zone: gate attendance, document print and signing, practitioner registry, signing settings, clinical read workspace, workspace overview, bed board, M36 devices. The patient portal (M18) still shows the browser clock because the patient session cannot read the staff facility profile.

Migration versions used: operations-core V210 only. No clinical-core migration.
