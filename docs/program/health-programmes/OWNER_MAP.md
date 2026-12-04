# Health programmes: owner map (phase 0)

Source: OPES-MEDICURIA-OHN-NHP-003 v2.0. Machine form: `registers/health-programmes.json`. Check: `python tools/verify_health_programmes.py`.
Nothing here is approved for clinical, financial or legal use. Gates G1 to G8 are open.

## Decisions

1. **One record of truth.** REUSE means the page opens or reads the existing owner. EXTEND means the owner stays and gains something. NEW means no owner exists in Medicuria.
2. **Page routes.** The specification proposes `/app/programmes/...` and `/app/exchange/...`. Medicuria serves staff pages below `/workforce`. Programme pages use `/workforce/programmes/{mal,uhc,fin,sur,exchange}/{page}`. They are not canonical screens, so `/workforce/clinical/{id}` and the 261 screens do not change.
3. **API routes.** The specification proposes `/api/health-programmes/v1/facility/...`. Medicuria services use `/api/v1/{service}`. The service is `programmes-core` at `/api/v1/programmes`. The browser uses `/api/programmes/proxy/...`.
4. **Exchange API.** OHN serves `/api/ohn/v1`, not the `/api/health-exchange/v1` paths of the specification. Medicuria keeps the specification envelope and a destination profile chooses the transport: `disabled`, `ohn_event` (OHN-24) or `health_exchange_v1`. What OHN accepts today and what it must add is in `OHN_CONTRACT.md` and `contracts/openapi/medicuria-ohn-exchange-v1.yaml`.
5. **One case kernel.** SUR owns cases, episodes and report revisions. Malaria is a view and a rule pack over that kernel.
6. **Financial pages.** M19 and M20 stay the only billing, payment and claim records. FIN pages link to them or read them.
7. **Permissions.** Programme permissions are `programmes:{page}:{read|command|approve}`. They give no clinical or billing access.
8. **OHN purpose.** OHN is the national peer. The address, client and keys are facility settings that two people approve. No address is in code, defaults or the chart.

## Map

<!-- generated: tools/verify_health_programmes.py --write -->
### MAL pages

| Page | Name | Decision | Owner | Existing screen | Existing API, event or table | Missing |
|---|---|---|---|---|---|---|
| MAL-F-P01 | Malaria ward and facility overview | NEW | PROGRAMMES (programmes-core), M28 (analytics-core) | - | `GET /api/v1/programmes/mal/overview`<br>`medicuria_programmes.sur_cases`<br>`medicuria_programmes.sur_signals`<br>`medicuria_programmes.care_links`<br>`medicuria_programmes.episode_outcomes`<br>`medicuria_programmes.code_lists` | Counts of the case kernel and completeness are built. Programme indicators wait for G2-approved definitions and the M28 projection (analytics-core), which is not built: the page shows that instead of a number. |
| MAL-F-P02 | Fever screening and risk assessment | EXTEND | M03 (clinical-core), M05 (clinical-core) | M03-S03 | `/api/v1/triage/patients/{patientId}/cases/{caseId}/intake`<br>`GET /api/v1/programmes/mal/links`<br>`POST /api/v1/programmes/mal/links`<br>`medicuria_triage_cases_quarantine`<br>`medicuria_programmes.care_links` | Links to the M03 triage case and the M05 diagnosis are built (references only). No fever screening rule pack is approved (G2); the reference is not checked against M03/M05 by a service call. |
| MAL-F-P03 | Malaria test ordering | REUSE | M11 (clinical-core) | M11-S01, M11-S02 | `POST /api/v1/clinical/lab/orders`<br>`GET /api/v1/programmes/code-lists`<br>`POST /api/v1/programmes/code-lists`<br>`POST /api/v1/programmes/mal/links`<br>`lab.order.requested`<br>`lab_orders`<br>`lab_order_items`<br>`medicuria_programmes.code_lists`<br>`medicuria_programmes.care_links` | Approved malaria test list (two people) and order links are built; ordering stays on M11-S02. The list ships empty. Order existence is not checked against M11 by a service call. |
| MAL-F-P04 | Malaria laboratory verification | REUSE | M11 (clinical-core) | M11-S07, M11-S09 | `POST /api/v1/clinical/lab/results/{id}/verifications`<br>`POST /api/v1/clinical/lab/results/{id}/amendments`<br>`POST /api/v1/programmes/mal/lab-evidence`<br>`GET /api/v1/programmes/mal/links`<br>`lab.result.verified`<br>`lab.result.amended`<br>`lab_results`<br>`lab_result_verifications`<br>`medicuria_programmes.care_links`<br>`medicuria_programmes.outbox_messages` | Relay endpoint and minimum diagnostic dataset to the outbox are built. The M11 relay that calls it is not built in M11 yet; until it is, nothing arrives. |
| MAL-F-P05 | Malaria case/episode register | NEW | PROGRAMMES (programmes-core), M11 (clinical-core), M05 (clinical-core) | - | `GET /api/v1/clinical/encounters/{encounterId}/diagnoses`<br>`GET /api/v1/programmes/sur/cases`<br>`GET /api/v1/programmes/sur/cases/{id}`<br>`lab.result.verified`<br>`diagnosis.recorded`<br>`encounter_diagnoses`<br>`medicuria_programmes.sur_cases` | Built as a read-only view over the SUR case kernel (programme MAL). Missing: the M11 and M05 relays and an approved malaria condition (G2). |
| MAL-F-P06 | Malaria case classification and correction | NEW | PROGRAMMES (programmes-core), M11 (clinical-core), M05 (clinical-core) | - | `POST /api/v1/programmes/sur/cases/{id}/revision`<br>`lab.result.amended`<br>`diagnosis.superseded`<br>`medicuria_programmes.sur_case_revisions` | Built over the SUR case kernel: classification, correction and retraction with history. Missing: the approved malaria rule pack (G2) and the M11 amendment relay. |
| MAL-F-P07 | Treatment and care plan | REUSE | M08 (clinical-core), M09 (clinical-core), M13 (pharmacy-core) | M08-S01, M09-S01, M13-S01 | `GET /api/v1/medication/patients/{patientId}/orders`<br>`GET /api/v1/pharmacy/orders/{order}/dispenses`<br>`GET /api/v1/programmes/mal/links`<br>`POST /api/v1/programmes/mal/links`<br>`POST /api/v1/programmes/mal/links/{id}/withdraw`<br>`medication.order.changed`<br>`medication.dose.issued`<br>`medicuria_pharmacy.dispenses`<br>`medicuria_programmes.care_links` | References to M08, M09 and M13 records are built. No regimen or dose is shipped; references are not checked against the owners by a service call. |
| MAL-F-P08 | Severe case admission and transfer | REUSE | M04 (clinical-core), M16 (referrals-core) | M04-S03, M16-S01 | `GET /api/v1/clinical/adt/encounters/{encounterId}/outcome`<br>`POST /api/v1/referrals`<br>`GET /api/v1/programmes/mal/links`<br>`POST /api/v1/programmes/mal/links`<br>`encounter.transfer.accept`<br>`medicuria_programmes.care_links` | References to M04 admission or discharge and M16 referral are built; not checked against the owners by a service call. |
| MAL-F-P09 | Outcome and follow-up | EXTEND | M04 (clinical-core), M05 (clinical-core), PROGRAMMES (programmes-core) | M04-S07, M05-S03 | `POST /api/v1/clinical/adt/encounters/{encounterId}/outcome`<br>`GET /api/v1/programmes/mal/cases/{id}/outcomes`<br>`POST /api/v1/programmes/mal/cases/{id}/outcomes`<br>`POST /api/v1/programmes/mal/outcomes/{id}/review`<br>`medicuria_programmes.episode_outcomes` | Outcome revisions with two-person attribution review and correction of a notified case are built. The outcome values are an engineering list pending G2 review. |
| MAL-F-P10 | Malaria in pregnancy and prevention | EXTEND | M17 (specialty-core), M09 (clinical-core) | M17-P01-S03 | `POST /api/v1/specialty/episodes/{id}/followups`<br>`GET /api/v1/programmes/mal/interventions`<br>`POST /api/v1/programmes/mal/interventions`<br>`POST /api/v1/programmes/mal/interventions/{id}/void`<br>`medicuria_programmes.interventions`<br>`medicuria_programmes.code_lists`<br>`medicuria_programmes.care_links` | Prevention delivery linked to the M17 episode reference, approved product list and outbox event are built. No product or dose ships; the M17 episode is not checked by a service call. |
| MAL-F-P11 | Malaria vaccine services | NEW | PROGRAMMES (programmes-core), M17 (specialty-core), M13 (pharmacy-core) | - | `POST /api/v1/specialty/episodes/{id}/assessments` | Fail-closed page. No immunisation register exists in Medicuria; one general immunisation owner must be decided first. |
| MAL-F-P12 | Facility/community intervention delivery | NEW | PROGRAMMES (programmes-core), M22 (operations-core) | - | `GET /api/v1/operations/M22/stores/issue-notes/{referenceCode}`<br>`GET /api/v1/programmes/mal/interventions`<br>`POST /api/v1/programmes/mal/interventions`<br>`medicuria_operations.stock_movements`<br>`medicuria_programmes.interventions`<br>`medicuria_programmes.code_lists` | Campaign round deliveries are built. Campaign and round planning records are not; stock issue stays in M22. |
| MAL-F-P13 | RDT, antimalarial and prevention commodity status | REUSE | M13 (pharmacy-core), M22 (operations-core) | M13-S06, M22-S01 | `GET /api/v1/pharmacy/stock`<br>`GET /api/v1/operations/M22/stores/reports/reorder`<br>`GET /api/v1/programmes/code-lists`<br>`POST /api/v1/programmes/code-lists`<br>`medicuria_pharmacy.stock_balances`<br>`medicuria_operations.stock_balances`<br>`medicuria_programmes.code_lists` | The approved commodity list is built. Balances and their age are not read from M13 or M22 yet: the page sends people to the stock screens. |
| MAL-F-P14 | Facility malaria report and correction | NEW | PROGRAMMES (programmes-core), M28 (analytics-core) | - | `GET /api/v1/programmes/sur/reports`<br>`POST /api/v1/programmes/sur/reports/drafts`<br>`POST /api/v1/programmes/sur/reports/{id}/decision`<br>`report.snapshot.approved.v1`<br>`medicuria_programmes.sur_report_revisions` | Built over the SUR report kernel and the X reporting route. Missing: approved malaria indicator definitions (G2) and the M28 read. |

### UHC pages

| Page | Name | Decision | Owner | Existing screen | Existing API, event or table | Missing |
|---|---|---|---|---|---|---|
| UHC-F-P01 | Facility CSU and coverage dashboard | EXTEND | M20 (insurance-core), PROGRAMMES (programmes-core) | M20-S01 | `GET /api/v1/insurance/coverages`<br>`GET /api/v1/programmes/uhc/overview`<br>`medicuria_insurance.coverages`<br>`medicuria_programmes.applications`<br>`medicuria_programmes.inbox_messages` | The request work queue and coverage feedback counts are built. Coverage status is read on M20-S01. |
| UHC-F-P02 | Health ID and CSU lookup | EXTEND | M01 (clinical-core), M20 (insurance-core), PROGRAMMES (programmes-core) | M01-S01, M20-S01 | `GET /api/v1/clinical/patients`<br>`GET /api/v1/insurance/coverages`<br>`GET /api/v1/programmes/identity-links`<br>`POST /api/v1/programmes/health-ids/lookup`<br>`medicuria_insurance.coverages`<br>`medicuria_programmes.identity_links` | Built: patient, OHN Health ID link (X-F-P08) and M20 coverage on one page. Missing: a CSU registry adapter for national eligibility. |
| UHC-F-P03 | Assisted enrolment and evidence | NEW | PROGRAMMES (programmes-core), M01 (clinical-core), M20 (insurance-core) | - | `GET /api/v1/programmes/uhc/applications`<br>`POST /api/v1/programmes/uhc/applications`<br>`POST /api/v1/programmes/uhc/applications/{id}/review`<br>`POST /api/v1/programmes/uhc/applications/{id}/decision`<br>`medicuria_programmes.applications`<br>`medicuria_programmes.application_events` | Enrolment request, evidence references and two-person decision with the authority reference are built. No authority adapter sends the application. |
| UHC-F-P04 | Service-date coverage check | EXTEND | M20 (insurance-core) | M20-S01 | `POST /api/v1/insurance/eligibility`<br>`GET /api/v1/programmes/inbox`<br>`medicuria_insurance.eligibility_checks`<br>`medicuria_programmes.inbox_messages` | Reads M20 coverage and eligibility answers in the OHN inbox. The CSU payer adapter is not built: the answer is unknown and care continues. |
| UHC-F-P05 | Benefit estimate and patient explanation | EXTEND | M20 (insurance-core), M19 (operations-core) | M20-S01 | `GET /api/v1/insurance/payers/{id}/rules`<br>`GET /api/v1/operations/M19/billing/ledger/invoices/{id}/allocations`<br>`medicuria_operations.m19_tariff_prices` | Prints the coverage on record and the explanation. No package or price ships; the amount from the M19 tariff and payer answer is not shown yet. |
| UHC-F-P06 | Pre-authorisation and entitlement reservation | EXTEND | M20 (insurance-core) | M20-S02, M20-S03 | `POST /api/v1/insurance/authorizations`<br>`GET /api/v1/programmes/inbox`<br>`medicuria_programmes.inbox_messages` | Reservation messages from the authority are listed. Pre-authorisation stays in M20-S02/S03. |
| UHC-F-P07 | Check-in coverage and exception workflow | EXTEND | M03 (clinical-core), M19 (operations-core), M20 (insurance-core) | M03-S02 | `POST /api/v1/triage/emergency-intake` | Read-only coverage explanation at check-in; emergency intake (M03-S02) is never blocked. |
| UHC-F-P08 | Covered service consumption | NEW | M19 (operations-core), M20 (insurance-core), PROGRAMMES (programmes-core) | - | `GET /api/v1/operations/M19/billing/ledger/encounters/{encounterRef}/charges`<br>`m19.charge.posted`<br>`medicuria_operations.m19_charges` | Fail-closed page. Consume, release and reverse messages have no agreed outbound dataset in specification section 11. |
| UHC-F-P09 | Social support, waiver and subsidy requests | NEW | PROGRAMMES (programmes-core), M19 (operations-core) | - | `POST /api/v1/operations/M19/billing/charges/{id}/discount`<br>`GET /api/v1/programmes/uhc/applications`<br>`POST /api/v1/programmes/uhc/applications`<br>`POST /api/v1/programmes/uhc/applications/{id}/decision`<br>`POST /api/v1/programmes/uhc/applications/{id}/owner-record`<br>`medicuria_programmes.applications`<br>`medicuria_programmes.application_events` | Subsidy request, committee decision and link to the M19 record that applied it are built. M19 applying the allocation is manual. |
| UHC-F-P10 | Membership contribution and renewal | NEW | M19 (operations-core), PROGRAMMES (programmes-core) | M19-S04 | `POST /api/v1/operations/M19/billing/payments`<br>`GET /api/v1/programmes/uhc/applications`<br>`POST /api/v1/programmes/uhc/applications`<br>`POST /api/v1/programmes/uhc/applications/{id}/owner-record`<br>`medicuria_operations.m19_receipts`<br>`medicuria_programmes.applications`<br>`medicuria_programmes.application_events` | Contribution due, authority confirmation and M19 receipt link are built. No authority adapter. |
| UHC-F-P11 | Patient coverage complaint or appeal | NEW | PROGRAMMES (programmes-core), M20 (insurance-core), M18 (portal-core) | - | `POST /api/v1/insurance/claims/{id}/appeals`<br>`GET /api/v1/programmes/uhc/applications`<br>`POST /api/v1/programmes/uhc/applications`<br>`POST /api/v1/programmes/uhc/applications/{id}/review`<br>`POST /api/v1/programmes/uhc/applications/{id}/decision`<br>`medicuria_programmes.applications`<br>`medicuria_programmes.application_events` | Grievance with independent reviewer is built. Escalation to M18 is not. |
| UHC-F-P12 | Facility CSU utilisation and access report | NEW | PROGRAMMES (programmes-core), M19 (operations-core), M20 (insurance-core), M28 (analytics-core) | - | - | Fail-closed page. Utilisation indicators have no approved definition and no signed service and claims feed. |

### FIN pages

| Page | Name | Decision | Owner | Existing screen | Existing API, event or table | Missing |
|---|---|---|---|---|---|---|
| FIN-F-P01 | Hospital payer and revenue dashboard | EXTEND | M19 (operations-core), M20 (insurance-core), M28 (analytics-core) | M28-S03 | `GET /api/v1/operations/M19/billing/ledger/trial-balance`<br>`GET /api/v1/insurance/claims`<br>`GET /api/v1/programmes/fin/remittances`<br>`medicuria_operations.m19_journals`<br>`medicuria_programmes.remittance_lines` | Exception view (remittance differences) and owner links are built. M19/M20 balances are read on their own screens. |
| FIN-F-P02 | Clinical service charge capture | REUSE | M19 (operations-core) | M19-S02 | `POST /api/v1/operations/M19/billing/charges`<br>`m19.charge.posted`<br>`medicuria_operations.m19_charges` | Link to M19-S02. |
| FIN-F-P03 | Estimate, coverage and split allocation | REUSE | M19 (operations-core), M20 (insurance-core) | M19-S03 | `POST /api/v1/operations/M19/billing/ledger/invoices/{id}/allocations`<br>`m19.payer_allocation.released`<br>`medicuria_operations.m19_payer_allocations` | Link to M19-S03 and the approved subsidies of UHC-F-P09; the allocation type in M19 is not built. |
| FIN-F-P04 | Invoice and corrected invoice | REUSE | M19 (operations-core) | M19-S03 | `POST /api/v1/operations/M19/billing/accounts/{id}/invoices`<br>`POST /api/v1/operations/M19/billing/invoices/{id}/issue`<br>`m19.invoice.issued`<br>`medicuria_operations.m19_invoices` | Link to M19-S03. |
| FIN-F-P05 | Co-payment, receipts and mobile money | REUSE | M19 (operations-core) | M19-S04, M19-S05 | `POST /api/v1/operations/M19/billing/payments`<br>`POST /api/v1/operations/M19/billing/payments/{id}/lookup`<br>`medicuria_operations.m19_payments`<br>`medicuria_operations.m19_gateway_attempts` | Link to M19-S04/S05. Live money stays off (G4). |
| FIN-F-P06 | Claim workbench and validation | REUSE | M20 (insurance-core) | M20-S04 | `POST /api/v1/insurance/claims`<br>`POST /api/v1/insurance/claims/{id}/submit`<br>`GET /api/v1/programmes/outbox`<br>`medicuria_insurance.claims`<br>`medicuria_programmes.outbox_messages` | Submitted claim messages are listed (no payload). The M20 relay that submits them is not built in M20. |
| FIN-F-P07 | Claim status, denial and correction | REUSE | M20 (insurance-core) | M20-S05, M20-S06 | `GET /api/v1/insurance/claims/{id}/history`<br>`POST /api/v1/insurance/claims/{id}/appeals`<br>`GET /api/v1/programmes/inbox`<br>`medicuria_insurance.claim_versions`<br>`medicuria_programmes.inbox_messages` | Payer decisions in the OHN inbox are listed; a person applies them in M20 and records it on X-F-P06. |
| FIN-F-P08 | Payer receivables and ageing | EXTEND | M19 (operations-core), M20 (insurance-core) | M19-S01 | `GET /api/v1/operations/M19/billing/ledger/accounts/{id}/invoices`<br>`medicuria_operations.m19_invoices` | Link to M19-S01. Payer ageing is not read on this page. |
| FIN-F-P09 | Remittance matching and payment allocation | EXTEND | M19 (operations-core), M20 (insurance-core) | M20-S06 | `POST /api/v1/operations/M19/billing/ledger/claims/{claimRef}/settlements`<br>`POST /api/v1/insurance/claims/{id}/settlement`<br>`GET /api/v1/programmes/fin/remittances`<br>`POST /api/v1/programmes/fin/remittances`<br>`POST /api/v1/programmes/fin/remittance-lines/{id}/proposal`<br>`POST /api/v1/programmes/fin/remittance-lines/{id}/decision`<br>`medicuria_programmes.remittances`<br>`medicuria_programmes.remittance_lines` | Remittance advice, line matching and two-person difference queue are built. Claim references are not checked against M20 by a service call; no inbound remittance dataset exists. |
| FIN-F-P10 | Credit notes, refunds and recoveries | REUSE | M19 (operations-core) | M19-S06 | `POST /api/v1/operations/M19/billing/payments/{id}/refunds`<br>`POST /api/v1/operations/M19/billing/refunds/{id}/decision`<br>`medicuria_operations.m19_refunds` | Link to M19-S06; entitlement reversal waits for UHC-F-P08. |
| FIN-F-P11 | Hospital cost centres and service costing | NEW | PROGRAMMES (programmes-core), M19 (operations-core), M21 (operations-core) | - | `GET /api/v1/operations/M19/billing/ledger/trial-balance`<br>`GET /api/v1/programmes/fin/cost-centres`<br>`POST /api/v1/programmes/fin/cost-centres`<br>`POST /api/v1/programmes/fin/cost-snapshots`<br>`POST /api/v1/programmes/fin/cost-snapshots/{id}/decision`<br>`medicuria_operations.procurement_budgets`<br>`medicuria_programmes.cost_centres`<br>`medicuria_programmes.cost_snapshots` | Cost centres and two-person versioned snapshots are built. Values are entered, not computed from M19/M21; allocation bases need finance approval (G4). |
| FIN-F-P12 | Cash session and financial close | REUSE | M19 (operations-core) | M19-S07 | `POST /api/v1/operations/M19/billing/shifts/{id}/close`<br>`medicuria_operations.m19_shifts` | Link to M19-S07. A monthly close has no owner yet. |
| FIN-F-P13 | Facility financing and expenditure reporting | NEW | PROGRAMMES (programmes-core), M19 (operations-core), M28 (analytics-core) | - | `GET /api/v1/operations/M19/billing/ledger/trial-balance`<br>`GET /api/v1/programmes/code-lists`<br>`POST /api/v1/programmes/code-lists`<br>`medicuria_programmes.code_lists` | The approved SHA crosswalk list is built. The report needs approved definitions and an M19 expenditure feed; no report is produced. |

### SUR pages

| Page | Name | Decision | Owner | Existing screen | Existing API, event or table | Missing |
|---|---|---|---|---|---|---|
| SUR-F-P01 | Facility disease surveillance dashboard | NEW | PROGRAMMES (programmes-core) | - | - | Surveillance projection and deadlines. |
| SUR-F-P02 | Automatic and manual case signal inbox | NEW | PROGRAMMES (programmes-core), M11 (clinical-core), M05 (clinical-core) | - | `GET /api/v1/programmes/sur/signals`<br>`POST /api/v1/programmes/sur/signals`<br>`POST /api/v1/programmes/sur/signals/{id}/review`<br>`GET /api/v1/programmes/sur/conditions`<br>`POST /api/v1/programmes/sur/conditions`<br>`POST /api/v1/programmes/sur/conditions/{id}/decision`<br>`lab.result.verified`<br>`diagnosis.recorded`<br>`medicuria_programmes.sur_signals`<br>`medicuria_programmes.sur_conditions` | Built: signals, two-person conditions, routing to one open episode. Missing: the M11 and M05 relays that raise signals from approved rules; ships with no rule. |
| SUR-F-P03 | Notifiable case notification | NEW | PROGRAMMES (programmes-core), M01 (clinical-core), M05 (clinical-core), M11 (clinical-core) | - | `POST /api/v1/programmes/sur/cases/{id}/notification`<br>`surveillance.case.revised.v1`<br>`medicuria_programmes.sur_cases`<br>`medicuria_programmes.outbox_messages` | Built: notification through the X outbox in the same transaction, deadline and fallback reference. Missing: approved national condition pack (G2). |
| SUR-F-P04 | Facility case list and correction | NEW | PROGRAMMES (programmes-core) | - | `GET /api/v1/programmes/sur/cases`<br>`GET /api/v1/programmes/sur/cases/{id}`<br>`POST /api/v1/programmes/sur/cases/{id}/revision`<br>`surveillance.case.revised.v1`<br>`lab.result.amended`<br>`medicuria_programmes.sur_cases`<br>`medicuria_programmes.sur_case_revisions` | Built: one case owner, immutable revisions, correction and retraction sent at once. Missing: the M11 amendment relay. |
| SUR-F-P05 | Laboratory notifiable result review | EXTEND | M11 (clinical-core), PROGRAMMES (programmes-core), M37 (operations-core) | M11-S08 | `GET /api/v1/clinical/lab/critical/open`<br>`lab.result.verified`<br>`lab.result.amended`<br>`lab_results` | A mapping from verified results to approved disease rules. Critical alerts stay in M11 and M37. |
| SUR-F-P06 | Community and event-based surveillance | NEW | PROGRAMMES (programmes-core) | - | - | Event and community signals with protected reporter. |
| SUR-F-P07 | Facility investigation and case assignment | NEW | PROGRAMMES (programmes-core), M37 (operations-core) | - | - | Investigation tasks received through the X inbox. |
| SUR-F-P08 | Contact tracing and exposure worklist | NEW | PROGRAMMES (programmes-core) | - | - | Contact follow-up with assignment scope and retention. |
| SUR-F-P09 | Disease outcome, death and referral linkage | EXTEND | M04 (clinical-core), M16 (referrals-core), PROGRAMMES (programmes-core) | M04-S07, M16-S05 | `GET /api/v1/clinical/adt/encounters/{encounterId}/outcome`<br>`GET /api/v1/referrals/{id}` | Outcome link and reviewed attribution on the case. |
| SUR-F-P10 | Routine IDSR, zero and missing reporting | NEW | PROGRAMMES (programmes-core), M28 (analytics-core) | - | `GET /api/v1/programmes/sur/reports`<br>`POST /api/v1/programmes/sur/reports/roster`<br>`POST /api/v1/programmes/sur/reports/drafts`<br>`POST /api/v1/programmes/sur/reports/{id}/decision`<br>`report.snapshot.approved.v1`<br>`medicuria_programmes.sur_report_roster`<br>`medicuria_programmes.sur_report_revisions` | Built: roster, explicit zero, completeness, two-person submission, superseding revisions. Missing: calendar generation and the M28 indicator read. |
| SUR-F-P11 | District feedback and corrective actions | NEW | PROGRAMMES (programmes-core), M37 (operations-core) | - | - | Data quality tasks received through the X inbox. |

### X pages

| Page | Name | Decision | Owner | Existing screen | Existing API, event or table | Missing |
|---|---|---|---|---|---|---|
| X-F-P01 | OHN connection and facility registration | NEW | PROGRAMMES (programmes-core), M35 (integration-management-core) | M35-S01 | `POST /api/v1/programmes/connection`<br>`programmes.connection.activated`<br>`medicuria_programmes.connections` | M35 governs other partners. The OHN connection has its own keys, epoch and receipts, so it is not a second M35 partner record. |
| X-F-P02 | Data sharing policy and consent status | NEW | PROGRAMMES (programmes-core), M32 (privacy-core) | M32-S01 | `POST /api/v1/programmes/policies`<br>`programmes.sharing_policy.activated`<br>`medicuria_programmes.sharing_policies` | Patient consent stays in M32. This page holds dataset policy and the M32 reference. |
| X-F-P03 | Terminology, facility and DHIS2 mappings | NEW | PROGRAMMES (programmes-core), M35 (integration-management-core) | M35-S05 | `POST /api/v1/programmes/mappings`<br>`programmes.mapping.activated`<br>`medicuria_programmes.mapping_versions` | M35 holds mapping metadata without codes. Here are the code lines for OHN and DHIS2. |
| X-F-P04 | Outbound message queue and receipts | NEW | PROGRAMMES (programmes-core) | - | `GET /api/v1/programmes/outbox`<br>`programmes.message.applied`<br>`medicuria_programmes.outbox_messages` | Built. |
| X-F-P05 | Exchange errors, quarantine and redrive | NEW | PROGRAMMES (programmes-core) | - | `POST /api/v1/programmes/exceptions/{id}/resolution`<br>`programmes.exception.resolved`<br>`medicuria_programmes.exchange_exceptions` | Built. |
| X-F-P06 | OHN feedback, decisions and policy updates | NEW | PROGRAMMES (programmes-core), M37 (operations-core) | - | `POST /api/v1/programmes/inbox/{id}/decision`<br>`programmes.feedback.applied`<br>`medicuria_programmes.inbox_messages` | Built. Local owners read routed feedback; nothing is written to a chart or a ledger. |
| X-F-P07 | Exchange reconciliation and reporting ownership | NEW | PROGRAMMES (programmes-core) | - | `POST /api/v1/programmes/reconciliations`<br>`programmes.reconciliation.reconciled`<br>`medicuria_programmes.reconciliation_runs`<br>`medicuria_programmes.report_routes` | Built. |
| X-F-P08 | Local patient linkage and merge review | NEW | PROGRAMMES (programmes-core), M01 (clinical-core) | M01-S05, M01-S06 | `POST /api/v1/programmes/identity-links`<br>`POST /api/v1/programmes/health-ids/lookup`<br>`POST /api/v1/programmes/health-ids/match`<br>`POST /api/v1/programmes/health-ids/links`<br>`POST /api/v1/programmes/health-ids/requests`<br>`programmes.identity_link.linked`<br>`medicuria_programmes.identity_links`<br>`medicuria_programmes.health_id_requests` | OHN Health ID (issuer OHN, OHN-02/03): search by Health ID or demographics, two-person link, request when none exists; off by default. Missing: following M01 merges and reversals to OHN and applying OHN merge notices from the feedback inbox (OHN-04). Local merges stay in M01. |

### Workflows

| Workflow | Facility pages | Network pages (OHN) | State | Note |
|---|---|---|---|---|
| W-M01 Routine malaria encounter to national report | MAL-F-P02, MAL-F-P03, MAL-F-P04, MAL-F-P06, MAL-F-P07, MAL-F-P09, SUR-F-P03, X-F-P04 | SUR-N-P03, MAL-N-P01 | not-built | Facility pages listed; network steps belong to OHN. |
| W-M02 Amended lab result and corrected count | MAL-F-P04, MAL-F-P06, SUR-F-P04, X-F-P04 | SUR-N-P04, MAL-N-P11 | not-built | Facility pages listed; network steps belong to OHN. |
| W-M03 Severe case and referral follow-up | MAL-F-P02, MAL-F-P08, MAL-F-P09, SUR-F-P09 | - | not-built | Facility pages listed; network steps belong to OHN. |
| W-M04 Prevention campaign and commodity flow | MAL-F-P12, MAL-F-P13 | MAL-N-P06, MAL-N-P07, MAL-N-P08 | not-built | Facility pages listed; network steps belong to OHN. |
| W-M05 Pregnancy and immunisation programme | MAL-F-P10, MAL-F-P11, MAL-F-P14 | MAL-N-P11 | not-built | Facility pages listed; network steps belong to OHN. |
| W-M06 Efficacy, resistance and programme budgeting | - | MAL-N-P09, MAL-N-P10, FIN-N-P04, FIN-N-P13 | ohn-only | No facility page. OHN only. |
| W-U01 CSU beneficiary enrolment and eligibility | UHC-F-P02, UHC-F-P03, UHC-F-P04 | UHC-N-P04, UHC-N-P05 | not-built | Facility pages listed; network steps belong to OHN. |
| W-U02 Covered/partial service and shared cap | UHC-F-P04, UHC-F-P05, UHC-F-P06, UHC-F-P07, UHC-F-P08, FIN-F-P06 | UHC-N-P06 | not-built | Facility pages listed; network steps belong to OHN. |
| W-U03 Contributions, renewal and subsidy | UHC-F-P09, UHC-F-P10 | UHC-N-P08, UHC-N-P09, UHC-N-P05 | not-built | Facility pages listed; network steps belong to OHN. |
| W-U04 Complaint and appeal | UHC-F-P11, FIN-F-P07 | UHC-N-P10, UHC-N-P05 | not-built | Facility pages listed; network steps belong to OHN. |
| W-U05 National equity and service coverage | UHC-F-P12 | UHC-N-P11, UHC-N-P12 | not-built | Facility pages listed; network steps belong to OHN. |
| W-F01 Hospital invoice, payer claim and remittance | FIN-F-P02, FIN-F-P03, FIN-F-P04, FIN-F-P05, FIN-F-P06, FIN-F-P09 | FIN-N-P07, FIN-N-P08, FIN-N-P10, FIN-N-P11 | not-built | Facility pages listed; network steps belong to OHN. |
| W-F02 Refund, reversal and recovery | FIN-F-P10, FIN-F-P09 | FIN-N-P11, FIN-N-P12 | not-built | Facility pages listed; network steps belong to OHN. |
| W-F03 Fund revenue, appropriation and grant restrictions | - | FIN-N-P02, FIN-N-P03, FIN-N-P04, FIN-N-P13, FIN-N-P12 | ohn-only | No facility page. OHN only. |
| W-F04 Provider contracting, capitation and purchasing | - | FIN-N-P05, FIN-N-P06, FIN-N-P08, FIN-N-P09, FIN-N-P10, FIN-N-P11 | ohn-only | No facility page. OHN only. |
| W-F05 Facility close and national health accounts | FIN-F-P12, FIN-F-P11, FIN-F-P13 | FIN-N-P14, FIN-N-P16 | not-built | Facility pages listed; network steps belong to OHN. |
| W-S01 Immediate notifiable event | SUR-F-P02, SUR-F-P03, X-F-P04 | SUR-N-P03, SUR-N-P06 | not-built | Facility pages listed; network steps belong to OHN. |
| W-S02 Outbreak incident and response | SUR-F-P07 | SUR-N-P06, SUR-N-P07, SUR-N-P08, SUR-N-P11, SUR-N-P13 | not-built | Facility pages listed; network steps belong to OHN. |
| W-S03 Community and One Health signals/contact follow-up | SUR-F-P06, SUR-F-P08 | SUR-N-P10, SUR-N-P09 | not-built | Facility pages listed; network steps belong to OHN. |
| W-S04 Weekly/periodic zero, missing and revised reports | SUR-F-P10, SUR-F-P11 | SUR-N-P05, SUR-N-P12, SUR-N-P13 | not-built | Facility pages listed; network steps belong to OHN. |
| W-X01 Facility onboarding and policy distribution | X-F-P01, X-F-P02, X-F-P03 | X-N-P01, X-N-P02, X-N-P03 | facility-side-built | X-F-P01 to X-F-P03 are built. The OHN side does not exist yet. |
| W-X02 Durable delivery, retry and reconciliation | X-F-P04, X-F-P05, X-F-P06, X-F-P07 | X-N-P04, X-N-P05, X-N-P07 | facility-side-built | Facility side built and tested with an in-test peer. |
| W-X03 Identity and authority cutover | X-F-P08, X-F-P07 | X-N-P02, X-N-P07 | facility-side-built | Identity links and route epoch built. The OHN cutover is not. |
| W-X04 Privacy request and incident handling | X-F-P02, X-F-P05 | X-N-P08, X-N-P07 | facility-side-partial | Facility side: policy withdrawal stops sending. Privacy requests stay in M32. |

### Earlier audit findings

| Finding | Priority | Applies to | What Medicuria must do | Domain |
|---|---|---|---|---|
| A01 | None | ohn | Same rule applies to the SUR and MAL matching built later: test, organism, method and specimen together. | SUR |
| A02 | None | both | Case kernel must retract on correction. The X outbox carries correct and retract operations already. | SUR |
| A03 | None | both | Episode rule comes from an approved pack. Never distinct patients per week. | SUR |
| A04 | None | both | X reconciliation refuses a final result when counts or watermarks differ. Report kernel must block incomplete sources. | X,SUR |
| A05 | None | both | Recompute on policy, area and correction changes. | SUR |
| A06 | None | both | Ships empty. The exchange refuses a synthetic policy in real mode. | X |
| A07 | None | ohn | Programme catalogue on the OHN side. | - |
| A08 | None | both | Own permissions per page and resource; no programme bypass of clinical access. | X,MAL,SUR |
| A09 | None | both | Mapping versions and one publisher per dataset are built. No DHIS2 adapter exists (G6). | X |
| A10 | None | ohn | Suppression is needed in Medicuria for exported aggregates; M28 policies are the owner. | UHC,SUR |
| A11 | None | both | M20 must keep unknown, not covered and pending apart. | UHC |
| A12 | None | both | M19 and M20 settlement stay separate from a payer decision. | FIN |
| A13 | None | both | M19 payment adapters are reused, not rebuilt. | FIN |
| A14 | None | both | M20 is the one benefit decision record and M19 the one payment record. | UHC,FIN |
| A15 | None | both | M13 and M22 stay the stock ledgers. | MAL |
| A16 | None | both | Keys by reference, real mode off, gates open. | X |
| A17 | None | both | Intervention facts need one owner; see MAL-F-P11. | MAL |
| A18 | None | both | This register is the symbol and module inventory. | X |
| A19 | None | medicuria | Emergency intake M03 never asks for coverage or payment. | UHC |
| A20 | None | both | Test evidence is recorded with the commit. Nothing is accepted. | X |

### Controls

| Control | State | Note |
|---|---|---|
| C01 Single authority and deployment composition | facility-foundation | capability binding: local service starts and works without OHN |
| C02 Identity and geographic scope | facility-foundation | issuer-qualified links, two people, no automatic merge |
| C03 Clinical safety and governed policies | not-built | for MAL and SUR packs |
| C04 Revision-aware cases and reporting | facility-foundation | operation, aggregate version and supersedes in the envelope; stale versions refused |
| C05 Reporting completeness and publication | facility-foundation | reconciliation refuses unequal counts; explicit states |
| C06 Access, consent and privacy | facility-foundation | own permissions, forced row security, policy check at send and receive, field allow-list |
| C07 Retention, rights and incident response | partial | retention reference on each policy; erasure replay not built |
| C08 Offline and downtime | facility-foundation | queue survives restart; no remote action offline |
| C09 Durable exchange and reconciliation | facility-foundation | outbox, inbox, receipts, backoff, quarantine, redrive, reconciliation |
| C10 Reporting route and cutover | facility-foundation | one route per dataset, recipient, unit and period with epoch |
| C11 UHC policy and concurrent entitlement | not-built | for UHC |
| C12 Care access and emergency | partial | no care path calls this service |
| C13 Accounting and payment separation | not-built | for FIN |
| C14 Budget and financial controls | not-built | for FIN |
| C15 Operational performance and recovery | not-built | not measured |
| C16 Release gating and regression | facility-foundation | real mode needs signed gate evidence and is off; validator in CI |
<!-- end generated -->

## Gate evidence still needed

G1 needs the architecture owner to accept this map and the OHN side. G2 to G8 need the owners named in section 18 of the specification. This file closes none of them.
