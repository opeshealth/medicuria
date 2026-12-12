# Programme pages, management views and settings

## Public health and financing programmes

The programme register lists 58 pages. The supplemental design inventory lists 51. The installed browser audit visited each register URL through a normal synthetic programme session. A 200 response measures opening the route. It does not prove the case could be submitted to an external programme or that an authorized reviewer received it. [Runtime receipt](evidence/programme-ui.json) · [Programme source](../../../../registers/health-programmes.json)

| Programme page | Mode in register | Intended treatment | In 51-page design inventory | HTTP |
| --- | --- | --- | --- | ---: |
| MAL-F-P01 Malaria ward and facility overview | query | NEW | yes | 200 |
| MAL-F-P02 Fever screening and risk assessment | command | EXTEND | yes | 200 |
| MAL-F-P03 Malaria test ordering | command | REUSE | yes | 200 |
| MAL-F-P04 Malaria laboratory verification | command | REUSE | yes | 200 |
| MAL-F-P05 Malaria case/episode register | query | NEW | yes | 200 |
| MAL-F-P06 Malaria case classification and correction | command | NEW | yes | 200 |
| MAL-F-P07 Treatment and care plan | command | REUSE | yes | 200 |
| MAL-F-P08 Severe case admission and transfer | command | REUSE | yes | 200 |
| MAL-F-P09 Outcome and follow-up | command | EXTEND | yes | 200 |
| MAL-F-P10 Malaria in pregnancy and prevention | command | EXTEND | yes | 200 |
| MAL-F-P11 Malaria vaccine services | command | NEW | yes | 200 |
| MAL-F-P12 Facility/community intervention delivery | command | NEW | yes | 200 |
| MAL-F-P13 RDT, antimalarial and prevention commodity status | command | REUSE | yes | 200 |
| MAL-F-P14 Facility malaria report and correction | command | NEW | yes | 200 |
| UHC-F-P01 Facility CSU and coverage dashboard | query | EXTEND | yes | 200 |
| UHC-F-P02 Health ID and CSU lookup | query | EXTEND | yes | 200 |
| UHC-F-P03 Assisted enrolment and evidence | command | NEW | yes | 200 |
| UHC-F-P04 Service-date coverage check | command | EXTEND | yes | 200 |
| UHC-F-P05 Benefit estimate and patient explanation | query | EXTEND | yes | 200 |
| UHC-F-P06 Pre-authorisation and entitlement reservation | command | EXTEND | yes | 200 |
| UHC-F-P07 Check-in coverage and exception workflow | command | EXTEND | yes | 200 |
| UHC-F-P08 Covered service consumption | command | NEW | yes | 200 |
| UHC-F-P09 Social support, waiver and subsidy requests | command | NEW | yes | 200 |
| UHC-F-P10 Membership contribution and renewal | command | NEW | yes | 200 |
| UHC-F-P11 Patient coverage complaint or appeal | command | NEW | yes | 200 |
| UHC-F-P12 Facility CSU utilisation and access report | command | NEW | yes | 200 |
| FIN-F-P01 Hospital payer and revenue dashboard | query | EXTEND | yes | 200 |
| FIN-F-P02 Clinical service charge capture | command | REUSE | yes | 200 |
| FIN-F-P03 Estimate, coverage and split allocation | command | REUSE | yes | 200 |
| FIN-F-P04 Invoice and corrected invoice | command | REUSE | yes | 200 |
| FIN-F-P05 Co-payment, receipts and mobile money | command | REUSE | yes | 200 |
| FIN-F-P06 Claim workbench and validation | command | REUSE | yes | 200 |
| FIN-F-P07 Claim status, denial and correction | command | REUSE | yes | 200 |
| FIN-F-P08 Payer receivables and ageing | query | EXTEND | yes | 200 |
| FIN-F-P09 Remittance matching and payment allocation | command | EXTEND | yes | 200 |
| FIN-F-P10 Credit notes, refunds and recoveries | command | REUSE | yes | 200 |
| FIN-F-P11 Hospital cost centres and service costing | command | NEW | yes | 200 |
| FIN-F-P12 Cash session and financial close | command | EXTEND | yes | 200 |
| FIN-F-P13 Facility financing and expenditure reporting | command | NEW | yes | 200 |
| SUR-F-P01 Facility disease surveillance dashboard | query | NEW | no | 404 |
| SUR-F-P02 Automatic and manual case signal inbox | command | NEW | yes | 200 |
| SUR-F-P03 Notifiable case notification | command | NEW | yes | 200 |
| SUR-F-P04 Facility case list and correction | command | NEW | yes | 200 |
| SUR-F-P05 Laboratory notifiable result review | command | EXTEND | no | 404 |
| SUR-F-P06 Community and event-based surveillance | command | NEW | no | 404 |
| SUR-F-P07 Facility investigation and case assignment | command | NEW | no | 404 |
| SUR-F-P08 Contact tracing and exposure worklist | command | NEW | no | 404 |
| SUR-F-P09 Disease outcome, death and referral linkage | command | EXTEND | no | 404 |
| SUR-F-P10 Routine IDSR, zero and missing reporting | command | NEW | yes | 200 |
| SUR-F-P11 District feedback and corrective actions | command | NEW | no | 404 |
| X-F-P01 OHN connection and facility registration | command | NEW | yes | 200 |
| X-F-P02 Data sharing policy and consent status | command | NEW | yes | 200 |
| X-F-P03 Terminology, facility and DHIS2 mappings | command | NEW | yes | 200 |
| X-F-P04 Outbound message queue and receipts | query | NEW | yes | 200 |
| X-F-P05 Exchange errors, quarantine and redrive | command | NEW | yes | 200 |
| X-F-P06 OHN feedback, decisions and policy updates | command | NEW | yes | 200 |
| X-F-P07 Exchange reconciliation and reporting ownership | command | NEW | yes | 200 |
| X-F-P08 Local patient linkage and merge review | command | NEW | yes | 200 |

## Deployment manager

The independent management UI has a 20-step installation wizard and a separate navigation model. Exact string matches below refer to those model declarations. The service tests and isolated browser exercise are recorded in the execution appendix. [Model declarations](../../../../apps/deployment-manager/src/model.ts) · [Execution results](EXECUTION.md)

| Design view | Model entry confirmed |
| --- | --- |
| SEDM-W-welcome Welcome / Bienvenue | yes |
| SEDM-W-discovery Discovery / Découverte | yes |
| SEDM-W-preflight Preflight / Précontrôle | yes |
| SEDM-W-profile Deployment profile / Profil de déploiement | yes |
| SEDM-W-hospital Hospital setup / Configuration hospitalière | yes |
| SEDM-W-network Network / Réseau | yes |
| SEDM-W-nodes Nodes / Nœuds | yes |
| SEDM-W-database Database / Base de données | yes |
| SEDM-W-identity Identity / Identité | yes |
| SEDM-W-keys Keys and secrets / Clés et secrets | yes |
| SEDM-W-storage Storage / Stockage | yes |
| SEDM-W-backups Backups / Sauvegardes | yes |
| SEDM-W-ha High availability / Haute disponibilité | yes |
| SEDM-W-modules Modules / Modules | yes |
| SEDM-W-review Review installation plan / Revue du plan d’installation | yes |
| SEDM-W-execute Execute approved plan / Exécuter le plan approuvé | yes |
| SEDM-W-health Health verification / Vérification de santé | yes |
| SEDM-W-synthetic Synthetic verification / Vérification synthétique | yes |
| SEDM-W-acceptance Acceptance / Acceptation | yes |
| SEDM-W-summary Installation summary / Résumé de l’installation | yes |
| SEDM-O-overview Overview / Vue d’ensemble | yes |
| SEDM-O-installation Installation / Installation | yes |
| SEDM-O-infrastructure Infrastructure / Infrastructure | yes |
| SEDM-O-nodes Nodes / Nœuds | yes |
| SEDM-O-services Services / Services | yes |
| SEDM-O-database Database / Base de données | yes |
| SEDM-O-replication Replication / Réplication | yes |
| SEDM-O-ha High availability / Haute disponibilité | yes |
| SEDM-O-storage Storage / Stockage | yes |
| SEDM-O-backups Backups / Sauvegardes | yes |
| SEDM-O-recovery Recovery / Reprise | yes |
| SEDM-O-network Network / Réseau | yes |
| SEDM-O-security Security / Sécurité | yes |
| SEDM-O-certificates Certificates / Certificats | yes |
| SEDM-O-identity Identity / Identité | yes |
| SEDM-O-keys Keys / Clés | yes |
| SEDM-O-updates Updates / Mises à jour | yes |
| SEDM-O-audit Audit / Audit | yes |
| SEDM-O-alerts Alerts / Alertes | yes |
| SEDM-O-acceptance Acceptance / Acceptation | yes |
| SEDM-O-diagnostics Diagnostics / Diagnostics | yes |
| SEDM-O-settings Settings / Paramètres | yes |

## Auxiliary surfaces

| Design surface | Scope examined |
| --- | --- |
| AUX-01 Public landing and sign-in | Public login, shared redirects and published role cards. |
| AUX-02 Patient identity and profile | M01, M04 and patient/encounter disclosure checks. Patient identity was never recorded in these receipts. |
| AUX-03 Staff gate and workday | M24 and the staff-self-service menu. No proof of physical visitor gate processing. |
| AUX-04 Staff badge and printing | M24 badge and print registry checks. Physical scanners and badge printers remain unverified. |
| AUX-05 Staff mobile app | Mobile shell, session and privacy checks. A deployed staff handset was unavailable. |
| AUX-06 Patient mobile app | Patient build configuration, OIDC and privacy regressions. The secure-window plugin lacked registration. |
| AUX-07 Facility policy settings | M29, facility member boundaries and the governed settings mapping below. |
| AUX-08 Ward and ADT administration | M04 bed and admission service tests and registered screens. |
| AUX-09 Billing and payer setup | M19 and M20 roles, service cases and the independent refund workflow. |
| AUX-10 Clinical configuration panels | Clinical service settings, M30 content checks and the 182-key mapping below. |
| AUX-11 Operational report governance | M28 role-specific browser routes, including the hydrated reporting screen. |
| AUX-12 Platform configuration and posture | M39/M40 metadata, service suites, backups and restore procedures. |
| AUX-13 Documents, print and template catalogue | Printed preview registries, source tests and installed template results. |
| AUX-14 UI catalog and workflow references | Canonical routes, dispatch, home-link coverage and 64 design workflow references. |
| AUX-15 OHN and health programmes entry | 58 registered programme routes and the programme service suite. |
| AUX-16 Enterprise deployment manager | Separate management server, UI build, navigation model and isolated tests. |
| AUX-17 Integration registry, consent and device governance | M32, M35 and M36 service and route receipts. External service or hardware validation remains open. |
| AUX-18 Clinical document signing and practitioner registry | M05 and M31 service test cases. Institutional signing providers and paper acceptance remain open. |
| AUX-19 Platform/workforce entry and existing aliases | 186 role-card home paths, shared login and lock behavior, and canonical screen navigation. |

## Governed settings

Of 182 declared settings, 182 keys appeared literally in the scanned application, deployment or service files. Generated catalogues and dynamic translation can affect these counts. A destination opened in the browser is evidence for the page only. A settings change still requires an authorized proposal, independent review where required, a durable effect at its owner and audit evidence. The audit made no setting changes on the shared demo. [Source references by key](evidence/settings-source-map.json)

| Owner | Setting | Destination | First literal source match |
| --- | --- | --- | --- |
| M01 | m01.identityProof.verifiedDays | M01-S06 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M01 | m01.identityProof.provisionalDays | M01-S06 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M01 | m01.identityProof.presentMinutes | M01-S06 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M01 | m01.identityProof.intakeMinutes | M01-S06 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M01 | m01.identityProof.verifiedPurposes | M01-S06 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M01 | m01.identityProof.evidenceKinds | M01-S06 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M01 | m01.identityProof.documentTypes | M01-S06 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M02 | m02.facilityTimeZone | M02-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M02 | m02.staffResourceMap | M02-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M03 | m03.acuityPolicy | M03-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M06 | m06.observationPolicy | M06-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M06 | m06.onDutyRole | M06-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M06 | m06.alertTemplate | M06-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M06 | m06.reminderMinutes | M06-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M06 | m06.retryMaxSeconds | M06-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M07 | m07.safetyConfig | M07-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M08 | m08.ruleAndReleasePolicy | M08-S04 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M09 | m09.administrationPolicy | M09-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M09 | m09.scanMaxAgeSeconds | M06-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M10 | m10.taskPolicies | M10-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M11 | m11.config.ESCALATION_TIMER | M11-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M11 | m11.config.REJECTION_REASON | M11-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M11 | m11.config.REFERENCE_INTERVAL | M11-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M11 | m11.config.CRITICAL_LIMIT | M11-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M11 | m11.config.TEST | M11-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.config.SCHEDULING_RESOURCE | M12-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.config.SCREENING_PROTOCOL | M12-S02 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.config.REPORT_TEMPLATE | M12-S06 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.config.CRITICAL_FINDING_DEFINITION | M12-S06 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.pacs.worklistStationAeTitles | M12-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.pacs.viewerUrl | M12-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.pacs.dicomwebUrl | M12-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.pacs.patientIdIssuer | M12-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.pacs.launchSeconds | M12-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.pacs.sessionSeconds | M12-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.pacs.worklistUrl | M12-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M12 | m12.pacs.worklistZone | M12-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M13 | m13.governedConfig | M13-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M13 | m13.facilityTimeZone | M02-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M14 | m14.config | M14-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M15 | m15.compat | M15-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M15 | m15.screening | M15-S02 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M15 | m15.storage | M15-S02 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M16 | m16.evidence.issuers | M16-S02 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M16 | m16.evidence.maxValidityDays | M16-S02 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M17 | m17.packagesAndPathways | M17-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M18 | m18.portalCodes | M18-S07 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M18 | m18.facilityTimeZone | M02-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.currencies | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.tariff-prices | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.charge-codes | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.tax-rates | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.tender-types | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.ledger-accounts | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.system-accounts | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.printTemplates | M19-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.clearancePolicy.routineCheck | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.clearancePolicy.acceptInsurance | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.clearancePolicy.acceptCredit | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.clearancePolicy.acceptExemption | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.clearancePolicy.maxCoverageDays | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.clearancePolicy.creditCurrency | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M19 | m19.clearancePolicy.maxCreditMinor | M19-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M20 | m20.payerRules | M20-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M21 | m21.procurementPolicy | M21-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M21 | m21.codeSets | M21-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M21 | return_reasons | M21-S01 | [apps/web/components/ProcurementExtPanel.tsx](../../../../apps/web/components/ProcurementExtPanel.tsx) |
| M21 | supplier_document_kinds | M21-S01 | [apps/web/components/ProcurementExtPanel.tsx](../../../../apps/web/components/ProcurementExtPanel.tsx) |
| M22 | m22.reorderLevels | M22-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M22 | expiry_warning_days | M22-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M22 | adjustment_reasons | M22-S01 | [apps/web/components/StoresControlPanel.tsx](../../../../apps/web/components/StoresControlPanel.tsx) |
| M23 | m23.maintenancePolicy | M23-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M23 | facility_categories | M23-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M23 | disposal_methods | M23-S01 | [apps/web/components/maintenance/AssetDetailScreens.tsx](../../../../apps/web/components/maintenance/AssetDetailScreens.tsx) |
| M23 | hold_reasons | M23-S01 | [apps/web/components/maintenance/AssetDetailScreens.tsx](../../../../apps/web/components/maintenance/AssetDetailScreens.tsx) |
| M23 | service_document_kinds | M23-S01 | [apps/web/components/maintenance/AssetDetailScreens.tsx](../../../../apps/web/components/maintenance/AssetDetailScreens.tsx) |
| M23 | planner_horizon_days | M23-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M23 | planner_stale_minutes | M23-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M24 | m24.shiftTemplates | M24-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M24 | m24.payrollRuleSets | M24-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M24 | m24.facilityTimeZone | M02-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M24 | min_rest_hours | M24-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M24 | shift_template_minutes | M24-S03 | [apps/web/components/hr/Roster.tsx](../../../../apps/web/components/hr/Roster.tsx) |
| M25 | position_stale_minutes | M25-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M25 | position_max_age_minutes | M25-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M25 | exception_kinds | M25-S01 | [apps/web/components/transport/TransportActionsPanel.tsx](../../../../apps/web/components/transport/TransportActionsPanel.tsx) |
| M26 | allergy_max_age_hours | M26-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M26 | meal_window_minutes | M26-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M26 | meal_cutoff_hours | M26-S03 | [apps/web/components/nutrition/Production.tsx](../../../../apps/web/components/nutrition/Production.tsx) |
| M27 | m27.evidence.issuers | M27-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M27 | m27.evidence.maxValidityDays | M27-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M27 | identity_max_age_seconds | M27-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M28 | m28.suppressionPolicies | M28-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M28 | m28.feed.runIntervalSeconds | M28-S04 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M28 | m28.feed.overlapMinutes | M28-S04 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M28 | m28.feed.batchSize | M28-S04 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M28 | m28.feed.maxPages | M28-S04 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M28 | export_ttl_hours | M28-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M29 | m29.facilityProfile.hospitalName | M29-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M29 | m29.facilityProfile.defaultCurrency | M29-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M29 | m29.facilityProfile.defaultLanguage | M29-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M29 | m29.facilityProfile.dateFormat | M29-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M29 | m29.facilityProfile.timeFormat | M29-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M29 | m29.facilityProfile.address | M29-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M29 | m29.facilityProfile.phone | M29-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M29 | m29.facilityProfile.email | M29-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M29 | m29.facilityProfile.logoBase64 | M29-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M30 | m30.governance.approvalMaxDays | M30-S04 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M30 | m30.governance.competencyMaxDays | M30-S04 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.templateDefinitions | M31-S02 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.retentionCatalogue | M31-S06 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.keyRevocationReasons | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.signatureRevocationReasons | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.dischargeSummaryTitles | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.nativeProvider | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.externalProvider | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.keyDaysMax | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.operativePrivileges | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.documentRules | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.branding.nameEn | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.branding.nameFr | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.branding.address | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.branding.contact | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.branding.footerEn | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.branding.footerFr | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M31 | m31.printReopenMinutes | M31-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M32 | m32.retentionPolicies | M32-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M32 | m32.evidence.issuers | M32-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M32 | m32.evidence.maxValidityDays | M32-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M33 | m33.roleProfiles | M33-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M35 | retry_base_seconds | M35-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M35 | retry_cap_seconds | M35-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M35 | default_deadline_seconds | M35-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M35 | partner_types | M35-S01 | [apps/web/components/integrations/IntegrationWorkbench.tsx](../../../../apps/web/components/integrations/IntegrationWorkbench.tsx) |
| M36 | m36.facilityPolicy | M36-S05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M37 | m37.settings | M37-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M37 | m37.templates | M37-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M37 | m37.callbackKeys | M37-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M37 | m37.reservePercent | M37-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M37 | m37.facilityPerMinute | M37-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M37 | m37.recipientPerMinute | M37-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M37 | m37.routineSeverities | M37-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M37 | m37.providerShare | M37-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M37 | m37.roleRecipients | M37-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M37 | m37.roleEscalationTarget | M37-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M38 | device_stale_minutes | M38-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M38 | device_session_minutes | M38-S01 | [apps/web/components/offline/DevicePanel.tsx](../../../../apps/web/components/offline/DevicePanel.tsx) |
| M38 | conflict_reasons | M38-S01 | [apps/web/components/offline/Conflicts.tsx](../../../../apps/web/components/offline/Conflicts.tsx) |
| M40 | m40.backupPolicies | M40-S03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | signal_freshness_seconds | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | latency_warn_ms | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | latency_crit_ms | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | error_rate_warn_pct | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | error_rate_crit_pct | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | saturation_warn_pct | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | saturation_crit_pct | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | backlog_warn | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | backlog_crit | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | ack_minutes_sev1 | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | ack_minutes_sev2 | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | ack_minutes_sev3 | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | ack_minutes_sev4 | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | backup_retention_days | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| M40 | backup_full_interval_hours | M40-S01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.send_interval_seconds | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.feedback_interval_seconds | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.reconcile_interval_hours | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.retry_base_seconds | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.retry_max_seconds | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.max_attempts | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.max_redrives | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.request_timeout_ms | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.receipt_overdue_minutes | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.circuit_failures | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.circuit_open_seconds | X-F-P01 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.health_id_link | X-F-P08 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.uhc_registry_adapter | UHC-F-P02 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.uhc_authority_adapter | UHC-F-P03 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.uhc_eligibility_adapter | UHC-F-P04 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.uhc_tariff_adapter | UHC-F-P05 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.commodity_stale_minutes | MAL-F-P13 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
| PROGRAMMES | programmes.ageing_bucket_days | FIN-F-P08 | [apps/web/lib/m29/facility-settings.json](../../../../apps/web/lib/m29/facility-settings.json) |
