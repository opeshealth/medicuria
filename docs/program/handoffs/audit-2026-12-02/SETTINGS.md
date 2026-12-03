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
* M13, M20 and M23 have write APIs that their browser proxies refuse on purpose, with tests that keep it so. They are listed as gaps and were not opened.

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
| m08.ruleAndReleasePolicy | none | M08-S04 | gap | The service can propose and approve. There is no read API and no screen. |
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
| m13.governedConfig | none | M13-S03 | gap | The API works, but the browser proxy deliberately refuses configuration writes (tests/m13_pharmacy_web.test.mjs). No form. |
| m14.config | none | M14-S01 | form_here |  |
| m15.compat | none | M15-S03 | gap | The API reports only how many rules exist. The database owner loads the content. There is no write API or form. |
| m15.screening | none | M15-S02 | gap | The API reports only how many rules exist. The database owner loads the content. There is no write API or form. |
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
| m20.payerRules | none | M20-S01 | gap | The API works, but the browser proxy deliberately refuses payer configuration (tests/m20_insurance_web.test.mjs). No form. |
| m21.procurementPolicy | none | M21-S01 | working |  |
| m21.codeSets | none | M21-S01 | working |  |
| m22.reorderLevels | none | M22-S01 | working |  |
| m23.maintenancePolicy | Safe default per safety class | M23-S03 | gap | The API works and needs a second person, but the browser proxy deliberately refuses this write. No form. |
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
| m31.retentionCatalogue | none | M31-S06 | gap | Read only. There is no write API or form. |
| m32.retentionPolicies | none | M32-S05 | working |  |
| m33.roleProfiles | none | M33-S03 | working |  |
| m36.facilityPolicy | none | M36-S05 | working |  |
| m37.settings | {"ackWindowMinutes": 30, "receiptWaitMinutes": 15, "defaultLocale": "en"} | M37-S03 | working |  |
| m37.templates | none | M37-S03 | working | The API has no list of templates. |
| m37.callbackKeys | none | M37-S04 | gap | No API reports whether it is set. |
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

32 allow-list entries are marked `to_fix`. Branch claude/dec-unhardcode moves them.

| File | Line | Kind | Text | Note |
| --- | --- | --- | --- | --- |
| apps/web/app/ui/printables/PrintablePreview.tsx | 56,56,56,56 | currency | XAF | Print label names one currency. It must print the facility default currency from M29 facility-profile. |
| apps/web/app/ui/printables/catalog-fin.json | 37,79 | currency | XAF | Print label names one currency. It must print the facility default currency from M29 facility-profile. |
| apps/web/app/ui/printables/catalog-hr.json | 390 | currency | XAF | Print label names one currency. It must print the facility default currency from M29 facility-profile. |
| apps/web/app/ui/printables/print-profiles.ts | 29,29,29,30,30,31,32,32,33,33,35,35,35,37,37,39 | currency | XAF | Print label names one currency. It must print the facility default currency from M29 facility-profile. |
| apps/web/components/ProcurementExtPanel.tsx | 40 | currency | XAF | Form starts with one currency. It must start with the facility default currency from M29 facility-profile. |
| apps/web/components/ProcurementPanel.tsx | 31 | currency | XAF | Form starts with one currency. It must start with the facility default currency from M29 facility-profile. |
| apps/web/components/StoresControlPanel.tsx | 64 | duration | withinDays=30 | Expiry warning horizon of 30 days is a hospital stores choice. |
| apps/web/components/content/Approvals.tsx | 23 | duration | days:30 | Suggested approval period of 30 days is a hospital governance choice. |
| apps/web/components/hr/Roster.tsx | 14 | duration | minutes:"480 | New shift template starts at 480 minutes; the suggestion belongs to the hospital shift settings. |
| apps/web/components/nutrition/Production.tsx | 18 | duration | 4*3600*1000 | Suggested meal order cutoff four hours ahead is a hospital choice. |
| apps/web/components/offline/DevicePanel.tsx | 75 | duration | minutes:"480 | Suggested offline lease of 480 minutes is a hospital choice. |
| apps/web/components/print-marks/print-fr.json | 3,3,3,3,15,15,35,35,35,35,35,35,35,35,35,35,35,35,35,35,35,35,35,35,35,35,35,35,35,35 | currency | XAF | Print label names one currency. It must print the facility default currency from M29 facility-profile. |
| apps/web/components/transport/TransportBoardPanel.tsx | 72 | duration | staleAfterMinutes=15 | A vehicle shown as out of date after 15 minutes is a hospital transport choice. |
| services/analytics-core/src/main/java/org/medicuria/analytics/Db.java | 40 | time_zone | ${medicuria.analytics.facility-zone:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/analytics-core/src/main/java/org/medicuria/analytics/ReportService.java | 25 | duration | ${medicuria.analytics.export-ttl-hours:24} | How long a report export can be downloaded is a hospital choice and needs a restart today. |
| services/analytics-core/src/main/resources/application.yml | 35 | time_zone | ${MEDICURIA_ANALYTICS_FACILITY_ZONE:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/cell-lifecycle-core/src/main/java/org/medicuria/fleet/Db.java | 40 | time_zone | ${medicuria.fleet.facility-zone:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/cell-lifecycle-core/src/main/resources/application.yml | 35 | time_zone | ${MEDICURIA_FLEET_FACILITY_ZONE:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/clinical-content-core/src/main/java/org/medicuria/content/Db.java | 40 | time_zone | ${medicuria.content.facility-zone:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/clinical-content-core/src/main/resources/application.yml | 35 | time_zone | ${MEDICURIA_CONTENT_FACILITY_ZONE:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/clinical-core/src/main/java/org/medicuria/facility/BedProjectionStatus.java | 19 | duration | Duration.ofSeconds(60) | Accepted bed board delay of 60 seconds is an operational choice of the hospital. |
| services/integration-management-core/src/main/java/org/medicuria/integrationmanagement/IntegrationStore.java | 66 | duration | ${medicuria.integrations.retry.default-deadline-seconds:3600} | Default delivery deadline for partner messages is an integration choice and needs a restart today. |
| services/nutrition-core/src/main/java/org/medicuria/nutrition/Db.java | 46 | time_zone | ${medicuria.nutrition.facility-zone:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/nutrition-core/src/main/resources/application.yml | 32 | time_zone | ${MEDICURIA_NUTRITION_FACILITY_ZONE:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/offline-sync-core/src/main/java/org/medicuria/offline/Db.java | 40 | time_zone | ${medicuria.offline.facility-zone:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/offline-sync-core/src/main/java/org/medicuria/offline/SyncService.java | 495 | duration | Duration.ofMinutes(60) | A device shown as out of date after 60 minutes is a hospital choice. |
| services/offline-sync-core/src/main/resources/application.yml | 35 | time_zone | ${MEDICURIA_OFFLINE_FACILITY_ZONE:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java | 30 | duration | Duration.ofMinutes(15) | Receipt wait and acknowledgement window fallback; duplicates the notification_settings defaults. |
| services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java | 30 | duration | Duration.ofMinutes(30) | Receipt wait and acknowledgement window fallback; duplicates the notification_settings defaults. |
| services/reliability-core/src/main/java/org/medicuria/reliability/Db.java | 40 | time_zone | ${medicuria.reliability.facility-zone:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |
| services/reliability-core/src/main/java/org/medicuria/reliability/domain/Domain.java | 43 | duration | Duration.ofMinutes(5) | How old a health signal may be before it is shown as unknown is an operational choice. |
| services/reliability-core/src/main/resources/application.yml | 35 | time_zone | ${MEDICURIA_RELIABILITY_FACILITY_ZONE:UTC} | Service reads its facility time zone from the environment. It must use the M02 facility time zone setting. |

## Limits

* The guard finds written forms: currency codes, zone names, phone numbers, hospital names, prices and durations with a unit. It does not find bare numbers passed by position, for example the defaults in `MaintenanceRules` or the per-minute rates in `NotificationConfig`.
* Comments, tests and generated files are not scanned.
