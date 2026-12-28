# MEDICURIA–OHN | Integrated national health programmes
**OPES-MEDICURIA-OHN-NHP-003 · v2.0 · 3 December 2026**
**Implementation specification — synthetic-data development only until release gates pass.**

## 1. Objective and decisions
Capture once in routine care; share authorised minimum data through durable exchange; receive business receipts and feedback. Hospitals remain operational offline. Four independent product editions and native OHN deployment share canonical owners and business logic.

- OHN-63 to 66 provisional; use OHN-56 as shared case authority and 66 as extension/facade.
- Malaria is a programme pack of surveillance engine, not a second notification ledger.
- MEDICURIA repository lookup returned 404/no indexed results; proposed facility routes/IDs must be reconciled with code.
- No repo writes, live tests, certification or clinical/financial authorisation performed.
- Baseline and second-pass audit preserved; design coverage is not closure.

## 2. Inventory
| Domain | Facility pages | Network pages | Cross-product workflows |
|---|---:|---:|---:|
| MAL — Malaria control and monitoring | 14 | 12 | 6 |
| UHC — Universal Health Coverage / CSU | 12 | 12 | 5 |
| FIN — Universal / national health financing | 13 | 16 | 5 |
| SUR — Integrated disease surveillance and response (IDSR) | 11 | 13 | 4 |
| X — Shared interoperability and control plane | 8 | 8 | 4 |
| Total | 58 | 61 | 24 |

119 page forms; 915 form-field specifications; 468 specified acceptance scenarios (not executed); 32 earlier second-pass amendments.

## 3. Architecture and authority
```mermaid
flowchart TD
  A[MEDICURIA EMR / LIS / Pharmacy / Billing] --> B[Local programme workspaces + transactional outbox]
  B <-->|Signed minimum datasets + receipts| C[OHN exchange / inbox]
  C --> D[Shared surveillance and malaria programme]
  C --> E[UHC and entitlement authority]
  C --> F[Financing and claims integration]
  D --> G[Approved national reporting recipient]
  E --> H[Designated CSU / payer authority]
  F --> I[Authorised treasury / bank]
```

### Deployment modes
Facility: existing MEDICURIA on-premise; Java command services, existing query architecture, PostgreSQL event/store, existing Kong/Keycloak, local outbox. OHN integrated: native Java modules and existing gateway/UI, no duplicate domain authority. Standalone: identical domain kernel and API with local trust/policy/registry adapters, PostgreSQL, independent UI; remote services optional unless explicitly required for an authority-dependent action. Third-party mode: certified FHIR R4/HL7 v2/DHIS2/CSU/payer/LMIS adapters. Use current repository-pinned dependency versions, do not upgrade blindly.

### MAL — Malaria control and monitoring
**Native OHN:** OHN-63 (provisional programme composition). Reuse OHN-55, OHN-56, OHN-29, OHN-11, OHN-12, OHN-50, OHN-58.
**Authoritative ownership:** Shared disease/case engine (OHN-56/66), clinical care owner (MEDICURIA or external EMR), programme pack/campaign owner (63); do not create separate malaria case truth.
**Standalone composition:** Disease programme service plus shared surveillance kernel, minimal identity/facility/terminology, approved case policies, source adapters and reporting. National surveillance and local delivery profiles optional by authorisation.

### UHC — Universal Health Coverage / CSU
**Native OHN:** OHN-64 (provisional). Reuse OHN-02, OHN-03, OHN-05, OHN-30, OHN-51, OHN-58.
**Authoritative ownership:** Designated scheme/CSU authority owns membership, package and reservations; OHN-30 eligibility and OHN-51 claims reused; facility retains source encounter/bill.
**Standalone composition:** Scheme service, approved external/local membership authority, eligibility and reservation engine, claim interface, identity/registry, policy and audit; contribution/settlement adapter optional.

### FIN — Universal / national health financing
**Native OHN:** OHN-65 (provisional). Reuse OHN-30, OHN-51, OHN-58, OHN-29, OHN-23.
**Authoritative ownership:** Finance authority owns fund/budget/obligation/subledger; designated licensed PSP/bank/treasury owns settlement; hospital accounting owns facility books; claims owner remains OHN-51 or payer.
**Standalone composition:** Fund and accounting service, provider registry, claims adapter, identity only where claims require it, budget/subledger, audit, bank/treasury adapter; no direct payout if unapproved.

### SUR — Integrated disease surveillance and response (IDSR)
**Native OHN:** OHN-66 (provisional extension/facade; OHN-56 remains surveillance owner). Reuse OHN-56, OHN-29, OHN-55, OHN-11, OHN-24, OHN-15.
**Authoritative ownership:** OHN-56 or explicitly designated standalone surveillance authority owns case/signal/incident records and projections; OHN-66 adds incident, calendar, contact and cross-source orchestration, not a competing case table.
**Standalone composition:** Shared surveillance kernel with case/incident/correction engine, approved disease packs, source adapters, geographic registry, reporting, authorisation and local identity only when permitted.

### X — Shared interoperability and control plane
**Native OHN:** Extend OHN-21/23/24/29/45/46; not a new competing national HIE. Reuse OHN-01, OHN-03, OHN-15, OHN-16, OHN-18, OHN-20, OHN-21, OHN-23, OHN-24, OHN-29, OHN-45, OHN-46.
**Authoritative ownership:** Source owner retains authoritative records; exchange stores immutable receipts, mapping versions, policy and minimal projections only.
**Standalone composition:** Every deployable includes local security, policy and audit, transactional outbox/inbox, trust, mappings, reporting ownership, minimal registry adapter; remote OHN optional.

### Ports
| Port | Operations | Facility | Standalone | Native OHN |
|---|---|---|---|---|
| IdentityPort | Resolve/link/merge/unmerge and verified delegated access | Local MEDICURIA identity + optional OHN-02/03/04 link | Standalone approved MPI/local namespace | OHN-02/03/04 or external authority |
| ClinicalEvidencePort | Read signed encounter, diagnosis, result, vaccination, treatment and outcome revisions | MEDICURIA EMR/LIS/RADIS/pharmacy ports | Authorised FHIR/HL7 v2 import or local case evidence form | OHN-09/10/11/12/50 via approved HIE purpose |
| SurveillancePort | Classify, link episode, revise, notify, aggregate, incident tasks | Local kernel and authorised exchange | Shared surveillance kernel | OHN-56/66 canonical |
| ProgrammePort | Version packs, campaign rounds and interventions | Local delivery + signed policy cache | Shared programme service | OHN-55/63 |
| CoveragePort | Check, reserve, consume, release, reverse | Remote authority + cache for read only | Delegated scheme authority or external payer | OHN-30/64 or CSU authority |
| ClaimsPort | Submit, status, adjudication, appeal, remittance | MEDICURIA billing owns provider submission | Standalone existing payer connector or claims kernel | OHN-51 or authorised payer |
| FinancePort | Invoice link, fund allocation, obligation, payment instructions, postings | MEDICURIA accounting/PSP adapter | Standalone finance and ledger with approved treasury | OHN-65 and designated treasury |
| ReportingPort | Prepare, approve, deliver, revise, receipt | Local reporting with route registry | Approved DHIS2/HMIS adapter | OHN-29 with certified transport |
| PolicyTrustPort | Authorise, terminology, signature, privacy and audit | Local security, signed remote policy | Local identity/approval/audit | OHN-15/16/18/20/23/45/46 |
| InventoryPort | Stock snapshot, units, requisition, recall | Existing MEDICURIA pharmacy/stock | External LMIS/MEDICATRA adapter | OHN-58 stock projection and approved supply chain |

### Embedded hospital workflow and automation hooks
Capture once in routine MEDICURIA care. Authorised deterministic sharing is automatic after source verification and approved policy. Human review is required only where mandated, for ambiguity or exceptions; a dedicated programme screen must never force routine data re-entry.
| Trigger | Existing source | Automatic action | Safety rule |
|---|---|---|---|
| Patient registered or identity linked | Registration/MPI | Resolve issuer-scoped identity locally; stage permitted identity link if authorised. | No new registration form in programme module; weak match review only. |
| Triage assessment signed | Triage/encounter | Evaluate approved symptom/danger-sign screening and notifiable candidate rules; create clinician task when required. | No automatic diagnosis or emergency payment dependency. |
| Laboratory result verified or corrected | LIS | Create signed evidence revision and evaluate approved disease/test-specific rules; update case projection and outbox when reporting policy permits. | Review ambiguous evidence; correction invalidates prior contribution; clinician acknowledgement separate. |
| Diagnosis or disposition signed | EMR/encounter | Link effective diagnosis/outcome/referral to episode; generate permitted case notification and revised aggregates. | Only verified source and approved legal/policy basis; no repeat entry. |
| Prescription dispensed or intervention delivered | Pharmacy/ANC/immunisation | Link actual dispense, administration or campaign delivery to programme, preserving distinct facts and unit/lot. | Never count ordered but not delivered service. |
| Check-in or covered service proposed | Registration/clinical/billing | Request service-date CSU/payer eligibility and reservation; prefill quote and approved patient share. | Stale/unknown coverage explicit; emergency care immediately. |
| Service performed or invoice posted | Clinical/billing | Capture charge from signed service; generate claim draft and allowed line mapping; auto-submit only if approved rules and required reviewer completed. | No duplicate manual billing entry; payer adjudication independent. |
| Payer decision or verified settlement received | OHN/payer/treasury | Route decision to billing queue, update claim/obligation projection; match verified remittance and post authorised accounting event. | No payment status inferred from transport or release; mismatch queued for finance review. |
| Reporting period due or approved correction recorded | Reporting scheduler | Compute versioned dataset from source events and expected roster; auto-prepare/validate and auto-submit only if authority explicitly allows; otherwise one review click. | Missing vs zero distinguished; select single route; accepted receipt reconciled. |
| Connectivity restored | Exchange worker | Drain durable outbox in per-aggregate order under current policy; apply receipts and feedback; reconcile source/receiver watermarks. | Backoff, version checks, no duplicate effect; unresolved records visible to responsible staff. |

## 4. Mandatory engineering and safety controls
### C01 — Single authority and deployment composition
For each jurisdiction, tenant, scheme, facility and dataset maintain owner, adapter, purpose, epoch and effective interval. The same clinical/programme rules library runs in local and standalone deployment; native OHN uses existing owner through ports. No direct cross-schema writes or remote requirement for local clinical care. Bind exactly one authority per capability. Standalone needs local identity, facility registry, terminology, policy, audit, database, outbox/inbox and role authentication; optionally authorised external registry/payer/LMIS/DHIS2. National publishing, cross-facility cap reservations and live transfers disabled when authority absent.
**Acceptance (C01-T):** Test boot with OHN unreachable; local clinical source writes and local reports continue; remote-only actions show unconfigured.

### C02 — Identity and geographic scope
Local MEDICURIA patient UUID is local; OHN Health ID is issuer-qualified reference. Maintain provisional subjects, duplicate candidate review, merge/unmerge history, guardian/delegation validity and restricted unknown patients. Never auto-merge on weak demographic match; emergency care allowed with provisional identity. Store service location, residence, exposure/origin and reporting jurisdiction separately; effective-dated boundary and population denominator versions.
**Acceptance (C02-T):** Two facilities use same local patient number; distinct source namespaces; review merge and unmerge recomputes affected case projections.

### C03 — Clinical safety and governed policies
Clinical source of truth remains signed EMR/LIS. Rule packs include authority, version, source guideline, jurisdiction, effective interval, test-code/organism/specimen/method/status, allowed classifications, episode rules, approval receipts and signature. Draft -> validated -> approved -> staged -> active -> retired/revoked. No default national case definitions, schedules, doses, payment policy or benefit prices. Invalid/expired/synthetic pack must not drive production decisions. Clinical review mandatory for ambiguous or conflicting evidence; never auto-prescribe from surveillance or claims.
**Acceptance (C03-T):** Positive unrelated lab plus malaria-negative result cannot be counted; expired pack does not activate; emergency care remains available.

### C04 — Revision-aware cases and reporting
Keep immutable source versions, evidence status, event/clinical timestamps and supersession links. Episode identity is governed by approved recurrence, transfer and patient-linkage rule. A corrected result or diagnosis can remove a previous contribution; recompute both old and new period/geography and review alerts. Store separate observation, patient, case episode and notification counts. Case counts use confirmed episode policy, not arbitrary distinct patients/week.
**Acceptance (C04-T):** Positive v1 -> corrected negative v2 -> delayed replay v1: effective confirmed count decreases exactly once, old record and correction receipt remain.

### C05 — Reporting completeness and publication
Roster + effective period + dataset defines expected reports. Zero is explicit attested complete no-case report; missing, incomplete, late, withheld, not-applicable and zero distinct. Store source watermarks and completeness. A truncated fetch never reports complete. Freeze approved snapshot; correction increments revision, supersedes, revalidates and republishes to approved recipient. Distinct transport, accepted and applied/published statuses.
**Acceptance (C05-T):** Missing facility feed or pagination cap triggers incomplete and blocks final publication; late correction creates new revision.

### C06 — Access, consent and privacy
Deny by default on resource/action/purpose/role/controller/tenant/jurisdiction/facility/patient/case/fund and delegated relationship. Separate treatment, legal public-health obligation, coverage/claims, consent-based exchange, research and analytics. Consent withdrawal affects consent-based disclosure; mandatory reporting follows documented lawful authority, minimum fields and audit. No default access to complete records. Named cases/contact data only assigned authorised workers. Aggregates use approved small-cell, complementary and differencing controls; export minimum scope. Encrypt at rest/in transit; key custody/rotation; no PHI in logs, broad events or operational monitoring.
**Acceptance (C06-T):** Cross-tenant direct API call, unauthorised analyst line list, withdrawn consent replay and differencing query denied/withheld; approved statutory notice processed only in scope.

### C07 — Retention, rights and incident response
Classify clinical evidence, surveillance case, contact, membership, financial, aggregate, audit and exchange metadata; approve controller/processor, legal basis, retention trigger/duration, storage location, permitted recipients and deletion/hold policy per jurisdiction. Correct source via owner; export or erase/pseudonymise where lawful; preserve statutory clinical/accounting and legal holds. Propagate approved erasure and cache purge; on restore reapply tombstone/hold ledger. Incident containment, revocation, notification and evidence preservation per authority.
**Acceptance (C07-T):** Legal hold prevents deletion; permitted erasure purges caches and restores do not resurrect revoked data; audit proof without gratuitous PHI.

### C08 — Offline and downtime
On-premise MEDICURIA uses durable local PostgreSQL/event store and local sign-in. Field devices encrypted per-user vault, enrolled keys, scoped offline roles, configurable max offline age, signed device sequence/nonces, clock skew review and revocation on reconnect. Offline local documentation allowed; cached eligibility is historical evidence unless explicit limited guarantee approved. No national approvals or settlement offline. Queue minimal exchange; retry on reconnect; conflict routed to source owner, no last-write-wins. Provide approved alternative immediate notification channel for time-critical cases.
**Acceptance (C08-T):** Disconnect for 72h synthetic test; care continues, queues persist restart, stale eligibility marked unknown, revocation and duplicate event handled on reconnect.

### C09 — Durable exchange and reconciliation
Source transaction commits domain mutation + outbox atomically (event store append + outbox in one transactional boundary). At-least-once transport, exactly-once business effect using receiver inbox unique namespace+event_id and revision. Bind authenticated sender to issuer/tenant. Receiver transaction commits inbox+projection/command+receipt; transport response alone not completion. Retry same id/digest with bounded exponential backoff + jitter, circuit breaker, dead-letter and manual redrive, sequence gap and stale version checks. Never edit payload to redrive. Recheck policy at send and receive; suppress prohibited replay; verify signatures on canonical payload. Reconcile counts, accepted IDs, revisions and watermarks daily and before period close.
**Acceptance (C09-T):** Lost response after receiver commit -> resend same id returns receipt, one effect. Reordered or same id changed digest quarantines; no silent data loss.

### C10 — Reporting route and cutover
For each dataset/recipient/org unit/period one publisher: MEDICURIA direct, OHN proxy or existing HMIS (authorised). Record report owner and logical report key, revision and DHIS2 data-element/organisation-unit/category-option/period mapping versions. No dual submission. Cutover: inventory, dry-run mapping, freeze old writer, export/checksum plus delta, reconcile state and outbox watermark, signed approval, increment fencing epoch, switch; older epoch refused. Rollback by reconcile and replay post-cutover delta with new epoch, never drop real schema.
**Acceptance (C10-T):** Simultaneous direct and OHN route denied; old writer rejected after cutover; rollback preserves post-cutover transactions and receipts.

### C11 — UHC policy and concurrent entitlement
Evaluate eligibility at date of service against approved package, provider participation, membership, cap, waiting period and overlap ordering. Return covered/partial/not-covered/unknown with reason and freshness; not an implicit payment. Authoritative reserve/consume/release/reverse with serializable/row-lock transaction, unique line+reservation key, expiry and capacity checks. Distinct actual service and financial entitlement. Renewals follow authoritative coverage decision. Independent grievances with remedy and proof of communication.
**Acceptance (C11-T):** Two facilities race for last unit; one reserved, one denied/partial; duplicate consumption and reversal cannot inflate entitlement.

### C12 — Care access and emergency
Existing MEDICURIA routine payment gate preserved unless approved hospital policy changes it. Emergency safety assessment overrides financial/identity gates; clinical staff may continue stabilisation while admin reconciles. Routine eligible coverage must have approved payment/guarantee/payer-allocation rule; partial coverage requires approved split; unknown cannot be misrepresented as uninsured; hardship exception only by authorised decision; disputes and refunds do not automatically create patient debt.
**Acceptance (C12-T):** Emergency patient without ID, funds or OHN must enter clinical queue immediately; payer timeout stays unknown; no balance-billing inferred from claim denial.

### C13 — Accounting and payment separation
Separate charge, invoice, claim, adjudication, obligation, budget reservation, instruction, external confirmation, settlement, reconciliation, refund/reversal and recovery. Currency explicit, integer minor units, exact decimal/rational calculations, approved rounding and FX source/date; split sums reconcile. Only designated treasury/bank/PSP authoritative settlement or verified cash counts as received. Release is not paid. Dual control for payees/instructions/batches/refunds and conflict of interest; independently verify changed destination. On timeout query original reference before retry; no operator PIN stored. Existing OHN-51 historical paid-after-release -> legacy released-unverified until reconciled, do not blindly rewrite.
**Acceptance (C13-T):** Duplicate callback, partial/wrong currency, pending timeout, reversal and changed payee test: exactly one settled amount, no premature paid state, balanced journals.

### C14 — Budget and financial controls
Approved fiscal basis and chart mappings, fund restriction, effective budgets and available appropriation = allocation + approved revisions − consumed − live reservations; atomic reservation and release. Separate pledge, cash, commitment, payable, expense and final consumption. Journals balanced within currency and accounting entity; unique event/posting template, immutable posted entry, compensating reversal, close/carry-forward/controlled prior period. SHA accounts classify by function, provider, financing scheme, revenue and other approved dimensions; eliminate intra-perimeter transfers. Fraud signals routed to independent investigation, not automatic denial.
**Acceptance (C14-T):** Concurrent expenditure exceeds remaining budget -> one blocked; all journal debits equal credits; internal transfer eliminated in consolidation; no double donor charge.

### C15 — Operational performance and recovery
Proposed engineering targets, not demonstrated: baseline 4 hospitals/1,000 patients, then benchmark 4,000 facilities and 30 million potential people; test 100 facility clinical commands/s locally and national 500 messages/s sustained, 2,000/s burst for 15min synthetic mix; p95 local read <500ms, local commit <1s excluding upstream, p95 receiver durable receipt <2s under baseline; local care unaffected by national downtime. National availability target 99.9% monthly, RPO <=15min/RTO <=4h for disaster unless stricter authority, encrypted backup restore test quarterly; protect committed local outbox with WAL and backups. Capacity sizing, storage growth, cost, seasonal malaria peaks and queue backlog measured before rollout.
**Acceptance (C15-T):** Load/soak/failure test with realistic data, outage, disk full, worker crash, restore and replay; no unaccounted committed events; report measured SLO and exceptions.

### C16 — Release gating and regression
Pin source commits, map MEDICURIA routes and aggregates before coding; retain existing Java architecture and compatibility, no legacy regression. Synthetic environment isolated; real-data and real-money feature flags disabled by default and cannot enable without signed owner evidence. Test every page, command, transition, field boundary, denied role, correction, offline, external adapter, migration and regression. Trace each requirement to actual executed test at commit, environment and evidence.
**Acceptance (C16-T):** CI fails if P0/P1 lacks linked executable test or required approval; run all existing EMR/OHN regression tests, no production approval based on documents.

## 5. Role and purpose matrix
No role label alone authorises a command. The actor must be scoped to resource and purpose; separate maker/checker, original decision vs appeal, clinician vs billing; patient self/delegated only. National analyst aggregate-only. Each page specifies permitted actors and stages; verify exact API grants against existing auth implementation.
| Role code | Role | Purpose | Scope |
|---|---|---|---|
| CL | Clinician | `care_delivery` | assigned patient and active care relationship |
| NU | Nurse/triage officer | `care_delivery` | assigned patient and ward |
| LA | Laboratory verifier | `diagnostics` | assigned order and facility laboratory |
| PH | Pharmacist/logistics officer | `medicine_supply` | assigned inventory location and medication authorisation |
| MW | Midwife | `maternal_care` | assigned maternal encounter |
| SO | Surveillance officer | `public_health_reporting` | approved condition, geography and statutory purpose; named cases only when authorised |
| PO | Programme officer | `programme_management` | assigned programme and geography |
| CH | Community health worker | `community_reporting` | assigned catchment/task, minimum fields |
| FA | Facility administrator | `facility_oversight` | own facility aggregates and designated approval queue; no default clinical chart access |
| RG | Registration officer | `identity_enrolment` | own facility patient identity fields only |
| EL | Eligibility officer | `coverage_verification` | own encounter or assigned membership case |
| BI | Billing/claims officer | `billing_claims` | own provider financial case; minimum clinical evidence |
| SW | Social support officer | `subsidy_assistance` | assigned benefit application |
| CA | Cashier | `collection` | own cashier session and invoice balance |
| FO | Finance officer | `finance_management` | assigned provider, fund, account and financial period |
| PT | Patient/representative | `patient_access` | self or verified delegation |
| DO | District surveillance officer | `district_response` | assigned geography and incident |
| MO | Ministry programme authority | `national_programme_oversight` | approved jurisdiction and programme; aggregate by default |
| AN | Analyst | `approved_analytics` | approved aggregates/controlled survey workspace only |
| PA | Policy administrator | `policy_configuration` | assigned jurisdiction and configuration scope; cannot approve own change |
| MR | Independent reviewer | `independent_approval` | assigned review queue; never own submission |
| RE | Research officer | `approved_research` | approved protocol and minimum data; no clinical authority |
| UA | UHC administrator | `coverage_administration` | delegated scheme, membership and provider scope |
| AR | Independent appeals reviewer | `appeals` | assigned appeal; not original decision maker |
| AD | Claims adjudicator | `claims_adjudication` | assigned payer claim; medical decisions require qualified medical reviewer |
| TR | Treasury/settlement officer | `settlement` | assigned fund/bank instruction; separate maker and checker |
| AU | Auditor | `audit_oversight` | read-only scoped evidence except assigned governance disposition; no ledger edit |
| IT | Integration administrator | `integration_operations` | approved connection and metadata; no blanket PHI access |
| PR | Privacy officer | `privacy_governance` | assigned controller, policy or rights case |

## 6. Field types and common validation
All page routes are proposed, not existing MEDICURIA routes. Reference fields select authoritative records; clinical fields already captured in EMR/LIS must be prefilled read-only, not retyped. Common write envelope: actor-derived tenant/jurisdiction/facility, source namespace and version, correlation, purpose, policy version, expected_version, Idempotency-Key. Strict validation on server; errors mapped to form fields. Code fields require approved field-specific value sets. Nested contracts are minimum proposed schemas; freeze exact OpenAPI and JSON Schema before implementation.
| Type | Constraint |
|---|---|
| `ref` | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `refs` | Deduplicate; references checked independently; large selections use approved batch resource. |
| `code` | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `codes` | Unique governed codes; validate each with designated value set. |
| `period` | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `date` | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `instant` | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `decimal` | Exact decimal, unit and domain range validated; negative only where explicit correction/accounting policy permits. |
| `int` | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `money` | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `bool` | Explicit true/false; null or absent not equivalent to false. |
| `text` | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `uri` | HTTPS, allowlisted recipient endpoint, DNS/IP egress restrictions; no private-network target unless explicitly approved; no credentials in URI. |
| `json` | Strict schema chosen by governed record type; reject unknown keys; nested arrays bounded; never accept arbitrary JSON as executable policy. |

## 7.1 Malaria control and monitoring — detailed screen, form and workflow inventory

### Facility workspace

#### MAL-F-P01 — Malaria ward and facility overview
**Route:** `/app/programmes/mal/facility/dashboard` · **Roles:** CL, SO, PO · **Record/projection:** MalariaProjection · **Form:** MAL-F-F01
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Select period and permitted wards
2. Load locally computed case/test/treatment indicators
3. Show incomplete feeds, overdue tasks and drilldown

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `department` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `age_group` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `case_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/facility/mal/dashboard` — `mal-f-dashboard-read`.
**Failure behavior:** Unverified or missing data shown separately, never zero
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** MAL-F-P01-T1, MAL-F-P01-T2, MAL-F-P01-T3.

#### MAL-F-P02 — Fever screening and risk assessment
**Route:** `/app/programmes/mal/facility/screening` · **Roles:** NU, CL · **Record/projection:** MalariaAssessment · **Form:** MAL-F-F02
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Open existing triage/encounter
2. Record approved assessment fields once
3. Escalate danger signs to clinician and link test decision

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `symptom_onset` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `temperature` | `decimal` | Conditional/optional | Exact decimal, unit and domain range validated; negative only where explicit correction/accounting policy permits. |
| `temperature_unit` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `pregnancy_status` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `travel_history` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `danger_signs` | `codes` | Conditional/optional | Unique governed codes; validate each with designated value set. |
| `assessment` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/screening` — `mal-f-screening-record-assessment-context`.
- Record assessment: `POST /api/health-programmes/v1/facility/mal/screening/commands/record-assessment` — `mal-f-screening-record-assessment`.
**Failure behavior:** No automatic diagnosis; emergency pathway overrides admin gates
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P02-T1, MAL-F-P02-T2, MAL-F-P02-T3.

#### MAL-F-P03 — Malaria test ordering
**Route:** `/app/programmes/mal/facility/orders` · **Roles:** CL · **Record/projection:** DiagnosticOrder · **Form:** MAL-F-F03
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Choose approved RDT/microscopy or other permitted test
2. Create existing LIS order
3. Track accession and result status

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `test_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `specimen_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `priority` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `clinical_reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `order_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/orders` — `mal-f-orders-request-test-context`.
- Request test: `POST /api/health-programmes/v1/facility/mal/orders/commands/request-test` — `mal-f-orders-request-test`.
**Failure behavior:** Missing catalogue blocks electronic order only; clinical care continues through downtime SOP
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P03-T1, MAL-F-P03-T2, MAL-F-P03-T3.

#### MAL-F-P04 — Malaria laboratory verification
**Route:** `/app/programmes/mal/facility/results` · **Roles:** LA · **Record/projection:** DiagnosticEvidence · **Form:** MAL-F-F04
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Accession and test in LIS
2. Verify result with authorised laboratory signature
3. Publish diagnostic revision and responsible clinician task

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `order` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `specimen` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `test_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `method` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `organism` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `interpretation` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `result_value` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `result_unit` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `result_status` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `observed_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `verified_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `source_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `supersedes` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `correction_reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/results` — `mal-f-results-verify-result-context`.
- Verify result: `POST /api/health-programmes/v1/facility/mal/results/commands/verify-result` — `mal-f-results-verify-result`.
**Failure behavior:** Unrelated positive result excluded; amended negative invalidates derived eligibility/classification, not clinical history
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P04-T1, MAL-F-P04-T2, MAL-F-P04-T3.

#### MAL-F-P05 — Malaria case/episode register
**Route:** `/app/programmes/mal/facility/cases` · **Roles:** CL, SO · **Record/projection:** MalariaEpisode · **Form:** MAL-F-F05
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. List permitted suspected/confirmed/discarded records
2. Inspect linked encounter and evidence
3. Open reconciliation or case review

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `facility` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `case_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `review_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `test_status` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/facility/mal/cases` — `mal-f-cases-read`.
**Failure behavior:** Duplicate candidates held, missing identity not invented
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** MAL-F-P05-T1, MAL-F-P05-T2, MAL-F-P05-T3.

#### MAL-F-P06 — Malaria case classification and correction
**Route:** `/app/programmes/mal/facility/case-review` · **Roles:** CL, SO · **Record/projection:** MalariaEpisode · **Form:** MAL-F-F06
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Inspect test and encounter evidence
2. Apply approved classification with clinical review
3. Commit version and surveillance notification once

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `episode` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `patient` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `encounter` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `case_definition_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `classification` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `severity` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `episode_onset` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `review_reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/case-review` — `mal-f-case-review-classify-context`.
- Classify: `POST /api/health-programmes/v1/facility/mal/case-review/commands/classify` — `mal-f-case-review-classify`.
**Failure behavior:** Conflicting tests or unknown code quarantined; clinician override requires documented authority and reason
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P06-T1, MAL-F-P06-T2, MAL-F-P06-T3.

#### MAL-F-P07 — Treatment and care plan
**Route:** `/app/programmes/mal/facility/care` · **Roles:** CL, PH · **Record/projection:** MalariaCareLink · **Form:** MAL-F-F07
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Open existing prescription and clinical plan
2. Check approved clinical content and warnings
3. Record prescribed/dispensed/administered facts separately and follow-up task

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `episode` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `prescription` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `protocol_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `treatment_status` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `medication_refs` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `followup_due` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/care` — `mal-f-care-record-care-plan-context`.
- Record care plan: `POST /api/health-programmes/v1/facility/mal/care/commands/record-care-plan` — `mal-f-care-record-care-plan`.
**Failure behavior:** No software-generated regimen without approved rules; unavailable stock routes to clinician
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P07-T1, MAL-F-P07-T2, MAL-F-P07-T3.

#### MAL-F-P08 — Severe case admission and transfer
**Route:** `/app/programmes/mal/facility/admission` · **Roles:** CL, NU · **Record/projection:** MalariaCareLink · **Form:** MAL-F-F08
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Admit or create referral in existing workflow
2. Link severe case and responsible team
3. Track receipt, treatment or non-treatment feedback

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `episode` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `admission` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `referral` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `receiving_facility` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `disposition` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `responsible_clinician` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `handover_at` | `instant` | Conditional/optional | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/admission` — `mal-f-admission-link-disposition-context`.
- Link disposition: `POST /api/health-programmes/v1/facility/mal/admission/commands/link-disposition` — `mal-f-admission-link-disposition`.
**Failure behavior:** Transfer does not imply receipt; escalate missing acknowledgement without withholding care
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P08-T1, MAL-F-P08-T2, MAL-F-P08-T3.

#### MAL-F-P09 — Outcome and follow-up
**Route:** `/app/programmes/mal/facility/outcomes` · **Roles:** CL, NU · **Record/projection:** MalariaEpisode · **Form:** MAL-F-F09
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review course and follow-up
2. Record documented outcome or unknown
3. Verify malaria-attributed death under approved rule and emit revision

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `episode` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `followup_encounter` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `outcome` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `outcome_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `death_record` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `followup_due` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/outcomes` — `mal-f-outcomes-record-outcome-context`.
- Record outcome: `POST /api/health-programmes/v1/facility/mal/outcomes/commands/record-outcome` — `mal-f-outcomes-record-outcome`.
**Failure behavior:** Unknown outcome stays unknown; death attribution requires authorised review
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P09-T1, MAL-F-P09-T2, MAL-F-P09-T3.

#### MAL-F-P10 — Malaria in pregnancy and prevention
**Route:** `/app/programmes/mal/facility/maternal` · **Roles:** MW, CL · **Record/projection:** InterventionDelivery · **Form:** MAL-F-F10
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read ANC record
2. Assess approved preventive service eligibility
3. Record administered/refused/deferred intervention once

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `anc_encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `pregnancy_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `gestational_age` | `decimal` | Conditional/optional | Exact decimal, unit and domain range validated; negative only where explicit correction/accounting policy permits. |
| `intervention_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `administered_at` | `instant` | Conditional/optional | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `medication_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `eligibility_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/maternal` — `mal-f-maternal-record-prevention-context`.
- Record prevention: `POST /api/health-programmes/v1/facility/mal/maternal/commands/record-prevention` — `mal-f-maternal-record-prevention`.
**Failure behavior:** Missing approved schedule prevents recommendation, not ANC care
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P10-T1, MAL-F-P10-T2, MAL-F-P10-T3.

#### MAL-F-P11 — Malaria vaccine services
**Route:** `/app/programmes/mal/facility/vaccination` · **Roles:** NU, MW · **Record/projection:** InterventionDelivery · **Form:** MAL-F-F11
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Use existing immunisation record
2. Check current approved schedule and cold-chain/stock evidence
3. Link vaccination and report coverage

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `immunization_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `product_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `dose_sequence` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `lot` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `administered_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `facility` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `schedule_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `adverse_event` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/vaccination` — `mal-f-vaccination-link-immunization-context`.
- Link immunization: `POST /api/health-programmes/v1/facility/mal/vaccination/commands/link-immunization` — `mal-f-vaccination-link-immunization`.
**Failure behavior:** Duplicate dose prompts review; do not invent vaccine schedules
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P11-T1, MAL-F-P11-T2, MAL-F-P11-T3.

#### MAL-F-P12 — Facility/community intervention delivery
**Route:** `/app/programmes/mal/facility/campaigns` · **Roles:** PO, CH · **Record/projection:** InterventionDelivery · **Form:** MAL-F-F12
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Load approved campaign and target
2. Record delivery or refusal with minimal recipient identity
3. Reconcile issued, returned and wasted stock

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `campaign` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `round` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `recipient_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `household_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `intervention_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `quantity` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `unit` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `delivered_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `lot` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `refusal_reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/campaigns` — `mal-f-campaigns-record-delivery-context`.
- Record delivery: `POST /api/health-programmes/v1/facility/mal/campaigns/commands/record-delivery` — `mal-f-campaigns-record-delivery`.
**Failure behavior:** No duplicate recipient-round service without approved exception; anonymous reporting where authorised
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P12-T1, MAL-F-P12-T2, MAL-F-P12-T3.

#### MAL-F-P13 — RDT, antimalarial and prevention commodity status
**Route:** `/app/programmes/mal/facility/stock` · **Roles:** PH, PO · **Record/projection:** CommoditySnapshot · **Form:** MAL-F-F13
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read pharmacy/LMIS balance
2. Validate units and freshness
3. Flag stockout and submit requisition/redistribution request

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `stock_location` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `product_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `lot` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `expiry` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `unit` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `on_hand` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `snapshot_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `source_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `requisition` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/stock` — `mal-f-stock-submit-stock-snapshot-context`.
- Submit stock snapshot: `POST /api/health-programmes/v1/facility/mal/stock/commands/submit-stock-snapshot` — `mal-f-stock-submit-stock-snapshot`.
**Failure behavior:** No invented stock; stale balance labelled; inventory writes only in inventory service
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P13-T1, MAL-F-P13-T2, MAL-F-P13-T3.

#### MAL-F-P14 — Facility malaria report and correction
**Route:** `/app/programmes/mal/facility/report` · **Roles:** SO, PO, FA · **Record/projection:** ReportRevision · **Form:** MAL-F-F14
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Generate from clinical and campaign projections
2. Resolve exceptions/zero vs missing
3. Authorised reviewer approves and queues report

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `report_period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `org_unit` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_watermark` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `completeness` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `revision` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/mal/report` — `mal-f-report-submit-report-context`.
- Submit report: `POST /api/health-programmes/v1/facility/mal/report/commands/submit-report` — `mal-f-report-submit-report`.
**Failure behavior:** Partial report labelled and final submission blocked unless approved partial-report policy
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-F-P14-T1, MAL-F-P14-T2, MAL-F-P14-T3.

### Network workspace

#### MAL-N-P01 — National malaria dashboard
**Route:** `/app/programmes/mal/network/dashboard` · **Roles:** MO, DO, AN · **Record/projection:** MalariaProjection · **Form:** MAL-N-F01
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Load approved national projection
2. Compare incidence, testing, positivity, outcomes and coverage
3. Drill to authorised aggregates

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `region` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `district` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `age_group` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `sex` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `definition_version` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/network/mal/dashboard` — `mal-n-dashboard-read`.
**Failure behavior:** No incompatible denominator/version mixing; suppression and completeness visible
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** MAL-N-P01-T1, MAL-N-P01-T2, MAL-N-P01-T3.

#### MAL-N-P02 — Malaria programme and case-policy packs
**Route:** `/app/programmes/mal/network/programme-packs` · **Roles:** PA, MR · **Record/projection:** ProgrammePack · **Form:** MAL-N-F02
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Draft versioned malaria policy
2. Run clinical/reporting fixture tests
3. Independent authorised reviewer activates and distributes signed pack

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `jurisdiction` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `pack_version` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `effective_to` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `clinical_approval` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `reporting_approval` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `case_definitions` | `json` | Yes | array of condition definition {condition_code, terminology_version, eligible_diagnosis_codes, test_codes, specimen_codes, method_codes, organism_codes, accepted_statuses, interpretations, classification_rule_ref, episode_rule_ref, effective_from, approval_ref}; only approved value sets |
| `terminology_set` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `indicator_set` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/programme-packs` — `mal-n-programme-packs-activate-pack-context`.
- Activate pack: `POST /api/health-programmes/v1/network/mal/programme-packs/commands/activate-pack` — `mal-n-programme-packs-activate-pack`.
**Failure behavior:** Unsigned, obsolete or synthetic pack refused for production
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P02-T1, MAL-N-P02-T2, MAL-N-P02-T3.

#### MAL-N-P03 — Cross-facility malaria case reconciliation
**Route:** `/app/programmes/mal/network/case-review` · **Roles:** SO, DO · **Record/projection:** MalariaEpisode · **Form:** MAL-N-F03
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Inspect restricted linked evidence
2. Review possible duplicate or transfer
3. Publish episode projection revision and notify origin

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `case_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `linkage_decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `classification` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/case-review` — `mal-n-case-review-reconcile-episode-context`.
- Reconcile episode: `POST /api/health-programmes/v1/network/mal/case-review/commands/reconcile-episode` — `mal-n-case-review-reconcile-episode`.
**Failure behavior:** No weak patient merges; no unauthorized line list
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P03-T1, MAL-N-P03-T2, MAL-N-P03-T3.

#### MAL-N-P04 — Geographical attribution and denominators
**Route:** `/app/programmes/mal/network/geo` · **Roles:** PA, AN · **Record/projection:** GeographyVersion · **Form:** MAL-N-F04
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Map reporting location and residence separately
2. Load governed denominator and boundary versions
3. Approve effective mapping

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `boundary_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `org_unit` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `parent_org` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `residence_area` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `population` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `denominator_source` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/geo` — `mal-n-geo-approve-denominator-context`.
- Approve denominator: `POST /api/health-programmes/v1/network/mal/geo/commands/approve-denominator` — `mal-n-geo-approve-denominator`.
**Failure behavior:** Unmapped/displaced/imported separately; never silently remap past snapshots
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P04-T1, MAL-N-P04-T2, MAL-N-P04-T3.

#### MAL-N-P05 — Malaria signal review and response links
**Route:** `/app/programmes/mal/network/alerts` · **Roles:** SO, DO, MO · **Record/projection:** SurveillanceAlert · **Form:** MAL-N-F05
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review signal completeness and epidemiological evidence
2. Assign or link shared surveillance incident
3. Track tasks and closure

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `alert` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `condition` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `severity` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `incident_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `assignee` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/alerts` — `mal-n-alerts-review-alert-context`.
- Review alert: `POST /api/health-programmes/v1/network/mal/alerts/commands/review-alert` — `mal-n-alerts-review-alert`.
**Failure behavior:** Threshold crossing is not confirmed outbreak; no duplicate outbreak engine
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P05-T1, MAL-N-P05-T2, MAL-N-P05-T3.

#### MAL-N-P06 — Intervention planning and targets
**Route:** `/app/programmes/mal/network/campaign-plan` · **Roles:** PO, MO · **Record/projection:** CampaignPlan · **Form:** MAL-N-F06
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Define targets/rounds and eligibility package
2. Estimate supply and resource need
3. Approve and publish plans to facilities

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `campaign_name` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `intervention_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `target_population` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `org_units` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `rounds` | `json` | Yes | array {round_ref, start, end, target_ref, intervention_code, eligibility_rule_ref, stock_plan_ref} |
| `start` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `end` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `budget_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/campaign-plan` — `mal-n-campaign-plan-publish-campaign-context`.
- Publish campaign: `POST /api/health-programmes/v1/network/mal/campaign-plan/commands/publish-campaign` — `mal-n-campaign-plan-publish-campaign`.
**Failure behavior:** No launch without approved policy and budget/stock evidence where required
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P06-T1, MAL-N-P06-T2, MAL-N-P06-T3.

#### MAL-N-P07 — Campaign coverage and reconciliation
**Route:** `/app/programmes/mal/network/campaign-monitor` · **Roles:** PO, DO, AN · **Record/projection:** CampaignProjection · **Form:** MAL-N-F07
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Compare delivery data to versioned targets
2. Resolve duplicate or inconsistent distribution records
3. Approve campaign snapshot

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `campaign` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `round` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `org_unit` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `delivery_count` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `stock_issued` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `stock_returned` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `wastage` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `unit` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `exception_reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/campaign-monitor` — `mal-n-campaign-monitor-reconcile-campaign-context`.
- Reconcile campaign: `POST /api/health-programmes/v1/network/mal/campaign-monitor/commands/reconcile-campaign` — `mal-n-campaign-monitor-reconcile-campaign`.
**Failure behavior:** Coverage over target flagged, not capped silently
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P07-T1, MAL-N-P07-T2, MAL-N-P07-T3.

#### MAL-N-P08 — National malaria commodity monitoring
**Route:** `/app/programmes/mal/network/commodities` · **Roles:** PH, PO, MO · **Record/projection:** CommodityAction · **Form:** MAL-N-F08
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read authorised LMIS and facility snapshots
2. Identify shortages/stale feeds
3. Route authorised redistribution to inventory owner

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `product_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `org_unit` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `stock_snapshot_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `requisition` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `redistribution_from` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `redistribution_to` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `quantity` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `unit` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/commodities` — `mal-n-commodities-request-redistribution-context`.
- Request redistribution: `POST /api/health-programmes/v1/network/mal/commodities/commands/request-redistribution` — `mal-n-commodities-request-redistribution`.
**Failure behavior:** No ledger mutations in analytics; expired/recalled product excluded from usable stock
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P08-T1, MAL-N-P08-T2, MAL-N-P08-T3.

#### MAL-N-P09 — Drug efficacy and vector surveillance
**Route:** `/app/programmes/mal/network/resistance` · **Roles:** RE, PO, MR · **Record/projection:** StudyMeasure · **Form:** MAL-N-F09
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Import approved study or vector dataset
2. Validate sampling and method metadata
3. Publish reviewed aggregate only

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `study_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `site` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `method_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `measure` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `sample_count` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `value` | `decimal` | Conditional/optional | Exact decimal, unit and domain range validated; negative only where explicit correction/accounting policy permits. |
| `unit` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `uncertainty` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `observed_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/resistance` — `mal-n-resistance-publish-study-result-context`.
- Publish study result: `POST /api/health-programmes/v1/network/mal/resistance/commands/publish-study-result` — `mal-n-resistance-publish-study-result`.
**Failure behavior:** No patient research data in programme channel without separate authority
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P09-T1, MAL-N-P09-T2, MAL-N-P09-T3.

#### MAL-N-P10 — Programme targets, costs and funding
**Route:** `/app/programmes/mal/network/planning` · **Roles:** PO, FO, MO · **Record/projection:** ProgrammePlan · **Form:** MAL-N-F10
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Create or revise plan and indicators
2. Link restricted financing allocations
3. Review cost and target variance

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `programme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `activity` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `target` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `estimated_cost` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `fund_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `plan_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/planning` — `mal-n-planning-approve-plan-context`.
- Approve plan: `POST /api/health-programmes/v1/network/mal/planning/commands/approve-plan` — `mal-n-planning-approve-plan`.
**Failure behavior:** Budget authority remains financing service; no double expenditure
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P10-T1, MAL-N-P10-T2, MAL-N-P10-T3.

#### MAL-N-P11 — National malaria reports and DHIS2 submission
**Route:** `/app/programmes/mal/network/reports` · **Roles:** MO, AN, MR · **Record/projection:** ReportRevision · **Form:** MAL-N-F11
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Assemble approved aggregates, quality checks and privacy suppression
2. Approve snapshot
3. Submit and reconcile receiver acknowledgement

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `org_units` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `indicator_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `recipient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `report_revision` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/reports` — `mal-n-reports-publish-report-context`.
- Publish report: `POST /api/health-programmes/v1/network/mal/reports/commands/publish-report` — `mal-n-reports-publish-report`.
**Failure behavior:** Rejected/late reports corrected as new revision, not overwritten
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P11-T1, MAL-N-P11-T2, MAL-N-P11-T3.

#### MAL-N-P12 — Malaria data quality and feedback
**Route:** `/app/programmes/mal/network/quality` · **Roles:** SO, DO, AN · **Record/projection:** DataQualityIssue · **Form:** MAL-N-F12
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Identify unexpected values or missing feeds
2. Send source correction task
3. Verify revised evidence and close

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `org_unit` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `issue_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `source_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `assignee` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `deadline` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `feedback` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `resolution` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/mal/quality` — `mal-n-quality-assign-feedback-context`.
- Assign feedback: `POST /api/health-programmes/v1/network/mal/quality/commands/assign-feedback` — `mal-n-quality-assign-feedback`.
**Failure behavior:** Do not silently edit originating clinical records
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** MAL-N-P12-T1, MAL-N-P12-T2, MAL-N-P12-T3.


## 7.2 Universal Health Coverage / CSU — detailed screen, form and workflow inventory

### Facility workspace

#### UHC-F-P01 — Facility CSU and coverage dashboard
**Route:** `/app/programmes/uhc/facility/dashboard` · **Roles:** EL, BI, FA · **Record/projection:** CoverageProjection · **Form:** UHC-F-F01
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read membership and financial work queues
2. Show unknown/expired/covered status
3. Drill into approved cases

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `scheme` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `eligibility_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `department` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/facility/uhc/dashboard` — `uhc-f-dashboard-read`.
**Failure behavior:** Do not present network outage as uninsured
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** UHC-F-P01-T1, UHC-F-P01-T2, UHC-F-P01-T3.

#### UHC-F-P02 — Health ID and CSU lookup
**Route:** `/app/programmes/uhc/facility/beneficiary-search` · **Roles:** EL, RG · **Record/projection:** BeneficiaryView · **Form:** UHC-F-F02
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Resolve existing patient locally
2. Query authorised CSU/payer registry
3. Display match assurance, validity and source

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `patient` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `issuer` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `identifier` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_date` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/facility/uhc/beneficiary-search` — `uhc-f-beneficiary-search-read`.
**Failure behavior:** Uncertain match -> review; do not auto-enrol or duplicate ID
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** UHC-F-P02-T1, UHC-F-P02-T2, UHC-F-P02-T3.

#### UHC-F-P03 — Assisted enrolment and evidence
**Route:** `/app/programmes/uhc/facility/enrolment` · **Roles:** EL, RG · **Record/projection:** MembershipApplication · **Form:** UHC-F-F03
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Check designated authority and eligibility to enrol
2. Capture minimal evidence and send application
3. Display pending/approved/declined with receipt

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `application` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `identity_evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `representative` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `household_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `category` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `legal_basis` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `consent_receipt` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `effective_from` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/uhc/enrolment` — `uhc-f-enrolment-submit-application-context`.
- Submit application: `POST /api/health-programmes/v1/facility/uhc/enrolment/commands/submit-application` — `uhc-f-enrolment-submit-application`.
**Failure behavior:** No national membership ID generated locally unless delegated authority; provisional applicant distinct
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-F-P03-T1, UHC-F-P03-T2, UHC-F-P03-T3.

#### UHC-F-P04 — Service-date coverage check
**Route:** `/app/programmes/uhc/facility/eligibility` · **Roles:** EL, BI, CL · **Record/projection:** EligibilityInquiry · **Form:** UHC-F-F04
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Check approved payer and provider participation
2. Evaluate service date, exclusions and remaining benefits
3. Return covered/partial/not-covered/unknown with expiry and explanation

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `provider` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_codes` | `codes` | Yes | Unique governed codes; validate each with designated value set. |
| `service_date` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `policy_version` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `proof_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/uhc/eligibility` — `uhc-f-eligibility-check-eligibility-context`.
- Check eligibility: `POST /api/health-programmes/v1/facility/uhc/eligibility/commands/check-eligibility` — `uhc-f-eligibility-check-eligibility`.
**Failure behavior:** Timeout -> unknown; stale offline proof nonbinding unless approved guarantee
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-F-P04-T1, UHC-F-P04-T2, UHC-F-P04-T3.

#### UHC-F-P05 — Benefit estimate and patient explanation
**Route:** `/app/programmes/uhc/facility/benefits` · **Roles:** EL, BI · **Record/projection:** BenefitQuote · **Form:** UHC-F-F05
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read payer quote, tariffs and exclusions
2. Display patient, payer and sponsor expected shares
3. Print minimum-data explanation

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `eligibility_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_codes` | `codes` | Yes | Unique governed codes; validate each with designated value set. |
| `tariff_version` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `quantity` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `service_date` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/facility/uhc/benefits` — `uhc-f-benefits-read`.
**Failure behavior:** Estimate not settlement; no invented price/guarantee
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** UHC-F-P05-T1, UHC-F-P05-T2, UHC-F-P05-T3.

#### UHC-F-P06 — Pre-authorisation and entitlement reservation
**Route:** `/app/programmes/uhc/facility/preauthorization` · **Roles:** CL, BI · **Record/projection:** BenefitReservation · **Form:** UHC-F-F06
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Submit approved medical justification
2. Reserve benefit through authority
3. Track approved, partial, denied or pending

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `eligibility_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `quantity` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `estimated_amount` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/uhc/preauthorization` — `uhc-f-preauthorization-request-preauthorization-context`.
- Request preauthorization: `POST /api/health-programmes/v1/facility/uhc/preauthorization/commands/request-preauthorization` — `uhc-f-preauthorization-request-preauthorization`.
**Failure behavior:** Concurrent last benefit reserved atomically; emergencies bypass wait
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-F-P06-T1, UHC-F-P06-T2, UHC-F-P06-T3.

#### UHC-F-P07 — Check-in coverage and exception workflow
**Route:** `/app/programmes/uhc/facility/care-access` · **Roles:** NU, BI, CL · **Record/projection:** CareAccessDecision · **Form:** UHC-F-F07
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Perform emergency safety screening first
2. Apply existing hospital routine payment/guarantee policy
3. Record access decision and financing follow-up separately

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `triage_acuity` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `eligibility_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `payment_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `guarantee_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `exception_code` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `approved_by` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/uhc/care-access` — `uhc-f-care-access-record-access-decision-context`.
- Record access decision: `POST /api/health-programmes/v1/facility/uhc/care-access/commands/record-access-decision` — `uhc-f-care-access-record-access-decision`.
**Failure behavior:** Emergency care not delayed by payment or coverage; no automatic liability from unknown eligibility
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-F-P07-T1, UHC-F-P07-T2, UHC-F-P07-T3.

#### UHC-F-P08 — Covered service consumption
**Route:** `/app/programmes/uhc/facility/consumption` · **Roles:** BI, CL · **Record/projection:** BenefitConsumption · **Form:** UHC-F-F08
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Link actual delivered service
2. Consume reserved quantity through authoritative payer
3. Release unused amounts on cancellation

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_line` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `reservation` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `eligibility_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_date` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `quantity` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `service_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/uhc/consumption` — `uhc-f-consumption-consume-benefit-context`.
- Consume benefit: `POST /api/health-programmes/v1/facility/uhc/consumption/commands/consume-benefit` — `uhc-f-consumption-consume-benefit`.
**Failure behavior:** No double consumption; reversals require evidence and exact original reference
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-F-P08-T1, UHC-F-P08-T2, UHC-F-P08-T3.

#### UHC-F-P09 — Social support, waiver and subsidy requests
**Route:** `/app/programmes/uhc/facility/subsidy` · **Roles:** SW, EL · **Record/projection:** SubsidyApplication · **Form:** UHC-F-F09
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Record authorised hardship/subsidy application
2. Submit to decision authority
3. Apply only approved effective subsidy

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `encounter` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `category` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `requested_amount` | `money` | Conditional/optional | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Conditional/optional | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/uhc/subsidy` — `uhc-f-subsidy-request-subsidy-context`.
- Request subsidy: `POST /api/health-programmes/v1/facility/uhc/subsidy/commands/request-subsidy` — `uhc-f-subsidy-request-subsidy`.
**Failure behavior:** No sensitive category disclosure to unnecessary staff; no promise while pending
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-F-P09-T1, UHC-F-P09-T2, UHC-F-P09-T3.

#### UHC-F-P10 — Membership contribution and renewal
**Route:** `/app/programmes/uhc/facility/contributions` · **Roles:** EL, CA · **Record/projection:** Contribution · **Form:** UHC-F-F10
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read contribution due from payer
2. Collect through authorised cashier/operator workflow
3. Submit verified receipt and wait for membership update

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `member_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `amount` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `payment_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `renewal_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `receipt_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/uhc/contributions` — `uhc-f-contributions-record-contribution-context`.
- Record contribution: `POST /api/health-programmes/v1/facility/uhc/contributions/commands/record-contribution` — `uhc-f-contributions-record-contribution`.
**Failure behavior:** Payment success not proof of current coverage until authority confirms
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-F-P10-T1, UHC-F-P10-T2, UHC-F-P10-T3.

#### UHC-F-P11 — Patient coverage complaint or appeal
**Route:** `/app/programmes/uhc/facility/grievances` · **Roles:** EL, SW, PT · **Record/projection:** Grievance · **Form:** UHC-F-F11
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Explain decision and rights
2. Register complaint with minimal evidence
3. Track independent reviewer and communicate outcome

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `decision_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `complaint_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `description` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `preferred_channel` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `received_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/uhc/grievances` — `uhc-f-grievances-submit-grievance-context`.
- Submit grievance: `POST /api/health-programmes/v1/facility/uhc/grievances/commands/submit-grievance` — `uhc-f-grievances-submit-grievance`.
**Failure behavior:** No retaliation or clinical exclusion; restricted evidence protected
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-F-P11-T1, UHC-F-P11-T2, UHC-F-P11-T3.

#### UHC-F-P12 — Facility CSU utilisation and access report
**Route:** `/app/programmes/uhc/facility/reports` · **Roles:** FA, EL, BI · **Record/projection:** ReportRevision · **Form:** UHC-F-F12
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Derive services from signed encounters/claims
2. Reconcile eligibility and financial exceptions
3. Approve and transmit permitted aggregate

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `org_unit` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `source_watermark` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `revision` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/uhc/reports` — `uhc-f-reports-submit-report-context`.
- Submit report: `POST /api/health-programmes/v1/facility/uhc/reports/commands/submit-report` — `uhc-f-reports-submit-report`.
**Failure behavior:** Unknown beneficiaries and unpaid balances separated, missing data not zero
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-F-P12-T1, UHC-F-P12-T2, UHC-F-P12-T3.

### Network workspace

#### UHC-N-P01 — National UHC coverage and equity dashboard
**Route:** `/app/programmes/uhc/network/dashboard` · **Roles:** MO, AN, UA · **Record/projection:** UhcProjection · **Form:** UHC-N-F01
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Load governed coverage indicators and readiness
2. Compare geographic/equity breakdowns with source completeness
3. Review trends and unmet needs

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `scheme` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `region` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `age_group` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `sex` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `indicator_version` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/network/uhc/dashboard` — `uhc-n-dashboard-read`.
**Failure behavior:** No official service coverage or financial hardship estimate from claims alone
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** UHC-N-P01-T1, UHC-N-P01-T2, UHC-N-P01-T3.

#### UHC-N-P02 — Scheme and delegated authority administration
**Route:** `/app/programmes/uhc/network/schemes` · **Roles:** UA, MR · **Record/projection:** SchemeVersion · **Form:** UHC-N-F02
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Register scheme and designated beneficiary/payer authority
2. Review permitted scope
3. Activate version and publish to facility adapters

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `scheme_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `issuer` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `jurisdiction` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `authority_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `effective_to` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `provider_scope` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/schemes` — `uhc-n-schemes-activate-scheme-context`.
- Activate scheme: `POST /api/health-programmes/v1/network/uhc/schemes/commands/activate-scheme` — `uhc-n-schemes-activate-scheme`.
**Failure behavior:** Prevent overlapping write authority; no unapproved substitute CSU registry
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P02-T1, UHC-N-P02-T2, UHC-N-P02-T3.

#### UHC-N-P03 — Benefit packages and rule versions
**Route:** `/app/programmes/uhc/network/packages` · **Roles:** UA, MR · **Record/projection:** BenefitPackage · **Form:** UHC-N-F03
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Draft benefit rules and overlap/cap policy
2. Test service-date fixtures
3. Independent approval and signed release

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `package_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `version` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `service_rules` | `json` | Yes | array {service_code, provider_scope_ref, covered, requires_preauth, unit, quantity_cap, cap_period_rule_ref, eligibility_rule_ref} |
| `tariff_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `co_payment_rules` | `json` | Yes | array {service_code, calculation_method_code, amount_minor or rate_decimal, currency, rounding_rule_ref, effective_from} |
| `exclusions` | `json` | Conditional/optional | array {service_code, reason_code, effective_from, approved_exception_rule_ref} |
| `cap_rules` | `json` | Conditional/optional | array {cap_code, unit, limit, period_rule_ref, overlap_rule_ref, reservation_expiry_rule_ref} |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/packages` — `uhc-n-packages-activate-package-context`.
- Activate package: `POST /api/health-programmes/v1/network/uhc/packages/commands/activate-package` — `uhc-n-packages-activate-package`.
**Failure behavior:** Retroactive changes require controlled re-evaluation; no unsupported coverage
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P03-T1, UHC-N-P03-T2, UHC-N-P03-T3.

#### UHC-N-P04 — Beneficiary application review
**Route:** `/app/programmes/uhc/network/applications` · **Roles:** UA, EL · **Record/projection:** MembershipApplication · **Form:** UHC-N-F04
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Verify delegated authority and identity
2. Review required evidence and duplicate cases
3. Issue decision and receipt

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `application` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `effective_from` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/applications` — `uhc-n-applications-decide-application-context`.
- Decide application: `POST /api/health-programmes/v1/network/uhc/applications/commands/decide-application` — `uhc-n-applications-decide-application`.
**Failure behavior:** Unknown/duplicate identity held for review; no automatic adverse action
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P04-T1, UHC-N-P04-T2, UHC-N-P04-T3.

#### UHC-N-P05 — Membership lifecycle and duplicate review
**Route:** `/app/programmes/uhc/network/membership` · **Roles:** UA, EL · **Record/projection:** Membership · **Form:** UHC-N-F05
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review active, suspended, expired, deceased or disputed membership
2. Resolve overlap with authoritative registry
3. Apply approved transition and notify facility

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `membership` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `transition` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `effective_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/membership` — `uhc-n-membership-transition-membership-context`.
- Transition membership: `POST /api/health-programmes/v1/network/uhc/membership/commands/transition-membership` — `uhc-n-membership-transition-membership`.
**Failure behavior:** Preserve history and review rights; never rewrite clinical patient ID
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P05-T1, UHC-N-P05-T2, UHC-N-P05-T3.

#### UHC-N-P06 — Entitlement caps and concurrent reservations
**Route:** `/app/programmes/uhc/network/entitlements` · **Roles:** UA, PA · **Record/projection:** BenefitReservation · **Form:** UHC-N-F06
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Inspect active reservations and consumption
2. Approve permitted release/reversal/expiry
3. Recompute available cap under lock

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `membership` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `reservation` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `quantity` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/entitlements` — `uhc-n-entitlements-resolve-reservation-context`.
- Resolve reservation: `POST /api/health-programmes/v1/network/uhc/entitlements/commands/resolve-reservation` — `uhc-n-entitlements-resolve-reservation`.
**Failure behavior:** No negative available amount or duplicate release; no bypass by another facility
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P06-T1, UHC-N-P06-T2, UHC-N-P06-T3.

#### UHC-N-P07 — Provider participation and service access
**Route:** `/app/programmes/uhc/network/provider-contracts` · **Roles:** UA, FO · **Record/projection:** ProviderParticipation · **Form:** UHC-N-F07
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Verify facility identity, licensing/contract and allowed services
2. Approve participation
3. Distribute effective provider roster

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `provider` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `contract_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_codes` | `codes` | Yes | Unique governed codes; validate each with designated value set. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `effective_to` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/provider-contracts` — `uhc-n-provider-contracts-approve-participation-context`.
- Approve participation: `POST /api/health-programmes/v1/network/uhc/provider-contracts/commands/approve-participation` — `uhc-n-provider-contracts-approve-participation`.
**Failure behavior:** Suspension not a retroactive claim deletion; emergency care protected
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P07-T1, UHC-N-P07-T2, UHC-N-P07-T3.

#### UHC-N-P08 — Subsidy eligibility and sponsor allocations
**Route:** `/app/programmes/uhc/network/subsidies` · **Roles:** UA, SW, FO · **Record/projection:** SubsidyDecision · **Form:** UHC-N-F08
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review authorised vulnerability criteria
2. Check financing reservation
3. Approve or decline and notify applicant

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `application` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `programme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `eligibility_rule` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `sponsor` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `allocation_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approved_amount` | `money` | Conditional/optional | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Conditional/optional | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/subsidies` — `uhc-n-subsidies-decide-subsidy-context`.
- Decide subsidy: `POST /api/health-programmes/v1/network/uhc/subsidies/commands/decide-subsidy` — `uhc-n-subsidies-decide-subsidy`.
**Failure behavior:** Funding source verified; no proxy discrimination or hidden eligibility logic
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P08-T1, UHC-N-P08-T2, UHC-N-P08-T3.

#### UHC-N-P09 — Contribution, sponsor share and renewal reconciliation
**Route:** `/app/programmes/uhc/network/renewals` · **Roles:** UA, FO · **Record/projection:** Contribution · **Form:** UHC-N-F09
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Match receipts to member and period
2. Check waivers/refunds and sponsorship
3. Update effective membership if authorised

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `membership` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `receipt_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `sponsor_share` | `money` | Conditional/optional | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Conditional/optional | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/renewals` — `uhc-n-renewals-reconcile-renewal-context`.
- Reconcile renewal: `POST /api/health-programmes/v1/network/uhc/renewals/commands/reconcile-renewal` — `uhc-n-renewals-reconcile-renewal`.
**Failure behavior:** Unmatched or reversed payment goes to exception queue, not false coverage
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P09-T1, UHC-N-P09-T2, UHC-N-P09-T3.

#### UHC-N-P10 — Independent grievance and appeals desk
**Route:** `/app/programmes/uhc/network/appeals` · **Roles:** AR, UA · **Record/projection:** Grievance · **Form:** UHC-N-F10
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Assign independent reviewer
2. Review original policy and evidence
3. Record reasoned decision, remedy and delivery receipt

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `grievance` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `decision_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `review_outcome` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `remedy` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `deadline` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/appeals` — `uhc-n-appeals-decide-appeal-context`.
- Decide appeal: `POST /api/health-programmes/v1/network/uhc/appeals/commands/decide-appeal` — `uhc-n-appeals-decide-appeal`.
**Failure behavior:** Original decision maker cannot decide own appeal; enforcement tracked
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P10-T1, UHC-N-P10-T2, UHC-N-P10-T3.

#### UHC-N-P11 — UHC indicators and survey data
**Route:** `/app/programmes/uhc/network/indicators` · **Roles:** AN, MR · **Record/projection:** IndicatorSeries · **Form:** UHC-N-F11
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Import official service and household survey data
2. Validate definitions, weights, uncertainty and missingness
3. Approve comparable series

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `indicator_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `method_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `source_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `sample_design` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `weights_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `denominator_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `quality_status` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/indicators` — `uhc-n-indicators-approve-series-context`.
- Approve series: `POST /api/health-programmes/v1/network/uhc/indicators/commands/approve-series` — `uhc-n-indicators-approve-series`.
**Failure behavior:** No unauthorised extrapolation or mixing methods; household data restricted
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P11-T1, UHC-N-P11-T2, UHC-N-P11-T3.

#### UHC-N-P12 — UHC programme oversight and publication
**Route:** `/app/programmes/uhc/network/reports` · **Roles:** MO, AN, MR · **Record/projection:** ReportRevision · **Form:** UHC-N-F12
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Compile service utilisation, coverage, exclusions and financial protection reports
2. Apply disclosure review
3. Publish versioned results

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `indicator_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `recipient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/uhc/reports` — `uhc-n-reports-publish-report-context`.
- Publish report: `POST /api/health-programmes/v1/network/uhc/reports/commands/publish-report` — `uhc-n-reports-publish-report`.
**Failure behavior:** Small-cell and differencing checks; all publication receipts auditable
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** UHC-N-P12-T1, UHC-N-P12-T2, UHC-N-P12-T3.


## 7.3 Universal / national health financing — detailed screen, form and workflow inventory

### Facility workspace

#### FIN-F-P01 — Hospital payer and revenue dashboard
**Route:** `/app/programmes/fin/facility/dashboard` · **Roles:** BI, FO, FA · **Record/projection:** FacilityFinanceProjection · **Form:** FIN-F-F01
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read hospital invoice, receivable and reconciliation projections
2. Show payer ageing and mismatches
3. Open exception work queue

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `payer` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `department` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `claim_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `settlement_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/facility/fin/dashboard` — `fin-f-dashboard-read`.
**Failure behavior:** Do not classify unverified released claims as settled
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** FIN-F-P01-T1, FIN-F-P01-T2, FIN-F-P01-T3.

#### FIN-F-P02 — Clinical service charge capture
**Route:** `/app/programmes/fin/facility/charge-capture` · **Roles:** BI, CL · **Record/projection:** Charge · **Form:** FIN-F-F02
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read performed service from clinical module
2. Validate tariff at service date and avoid duplicates
3. Create charge in existing hospital billing

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_line` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `quantity` | `decimal` | Yes | Exact decimal, unit and domain range validated; negative only where explicit correction/accounting policy permits. |
| `performed_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `tariff_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/charge-capture` — `fin-f-charge-capture-capture-charge-context`.
- Capture charge: `POST /api/health-programmes/v1/facility/fin/charge-capture/commands/capture-charge` — `fin-f-charge-capture-capture-charge`.
**Failure behavior:** Cancelled/unperformed service not billed; clinical records never changed by billing
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P02-T1, FIN-F-P02-T2, FIN-F-P02-T3.

#### FIN-F-P03 — Estimate, coverage and split allocation
**Route:** `/app/programmes/fin/facility/cost-estimate` · **Roles:** BI · **Record/projection:** PayerAllocation · **Form:** FIN-F-F03
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Compute approved payer, subsidy and patient split
2. Show estimate vs actual
3. Record allocation version

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `charge_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `eligibility_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `payer_refs` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `quote_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `tariff_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/cost-estimate` — `fin-f-cost-estimate-allocate-cost-context`.
- Allocate cost: `POST /api/health-programmes/v1/facility/fin/cost-estimate/commands/allocate-cost` — `fin-f-cost-estimate-allocate-cost`.
**Failure behavior:** Sum of shares must equal charges; unknown payer kept unresolved
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P03-T1, FIN-F-P03-T2, FIN-F-P03-T3.

#### FIN-F-P04 — Invoice and corrected invoice
**Route:** `/app/programmes/fin/facility/invoice` · **Roles:** BI, FO · **Record/projection:** Invoice · **Form:** FIN-F-F04
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Create itemised invoice from authorised charges
2. Post through hospital accounting
3. Correct by credit/debit note, not overwriting

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `charge_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `allocation_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `invoice_date` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `supersedes` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/invoice` — `fin-f-invoice-issue-invoice-context`.
- Issue invoice: `POST /api/health-programmes/v1/facility/fin/invoice/commands/issue-invoice` — `fin-f-invoice-issue-invoice`.
**Failure behavior:** Duplicate issue refused; closed-period adjustment through approved accounting policy
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P04-T1, FIN-F-P04-T2, FIN-F-P04-T3.

#### FIN-F-P05 — Co-payment, receipts and mobile money
**Route:** `/app/programmes/fin/facility/cashier` · **Roles:** CA · **Record/projection:** Collection · **Form:** FIN-F-F05
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Collect cash under cashier session or request authorised mobile collection
2. Record confirmed receipt and allocation
3. Issue patient receipt

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `invoice` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `amount` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `method` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `operator_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `cash_session` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `receipt_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/cashier` — `fin-f-cashier-collect-payment-context`.
- Collect payment: `POST /api/health-programmes/v1/facility/fin/cashier/commands/collect-payment` — `fin-f-cashier-collect-payment`.
**Failure behavior:** Unknown operator status -> pending; no manual success for live mobile payment
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P05-T1, FIN-F-P05-T2, FIN-F-P05-T3.

#### FIN-F-P06 — Claim workbench and validation
**Route:** `/app/programmes/fin/facility/claims` · **Roles:** BI · **Record/projection:** ProviderClaim · **Form:** FIN-F-F06
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Generate claim from actual covered lines
2. Validate service dates, tariff and attachments
3. Submit to OHN-51/designated payer with idempotency

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `invoice` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `payer` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `eligibility_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `preauth_refs` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `claim_lines` | `json` | Yes | array {line_ref, service_code, code_system, quantity, unit, unit_price_minor, amount_minor, currency, service_date, eligibility_ref, preauth_ref, evidence_refs} |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `claim_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/claims` — `fin-f-claims-submit-claim-context`.
- Submit claim: `POST /api/health-programmes/v1/facility/fin/claims/commands/submit-claim` — `fin-f-claims-submit-claim`.
**Failure behavior:** Invalid line/expired policy flagged before submission; no duplicate claims
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P06-T1, FIN-F-P06-T2, FIN-F-P06-T3.

#### FIN-F-P07 — Claim status, denial and correction
**Route:** `/app/programmes/fin/facility/claim-detail` · **Roles:** BI · **Record/projection:** ProviderClaim · **Form:** FIN-F-F07
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read payer status and line decisions
2. Correct or appeal with evidence
3. Track new claim revision/decision

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `claim` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `decision_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `action` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `line_refs` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `correction_reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/claim-detail` — `fin-f-claim-detail-respond-to-claim-context`.
- Respond to claim: `POST /api/health-programmes/v1/facility/fin/claim-detail/commands/respond-to-claim` — `fin-f-claim-detail-respond-to-claim`.
**Failure behavior:** No edits to payer adjudication; disputed balance not automatic patient debt
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P07-T1, FIN-F-P07-T2, FIN-F-P07-T3.

#### FIN-F-P08 — Payer receivables and ageing
**Route:** `/app/programmes/fin/facility/receivables` · **Roles:** FO, BI · **Record/projection:** ReceivableProjection · **Form:** FIN-F-F08
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read posted receivables, payments, reversals and credits
2. Reconcile claim references
3. Flag unmatched and overdue amounts

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `payer` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `invoice` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `age_bucket` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `settlement_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/facility/fin/receivables` — `fin-f-receivables-read`.
**Failure behavior:** Receivables distinct from cash and commitments
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** FIN-F-P08-T1, FIN-F-P08-T2, FIN-F-P08-T3.

#### FIN-F-P09 — Remittance matching and payment allocation
**Route:** `/app/programmes/fin/facility/remittance` · **Roles:** FO · **Record/projection:** SettlementMatch · **Form:** FIN-F-F09
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Match payer remittance to verified bank/cash settlement
2. Allocate by claim line
3. Post receipt or queue difference

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `remittance` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `bank_txn` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `claim_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `amount` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `settled_at` | `instant` | Conditional/optional | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `match_decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/remittance` — `fin-f-remittance-reconcile-remittance-context`.
- Reconcile remittance: `POST /api/health-programmes/v1/facility/fin/remittance/commands/reconcile-remittance` — `fin-f-remittance-reconcile-remittance`.
**Failure behavior:** Partial/duplicate/wrong-currency payments not auto-cleared
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P09-T1, FIN-F-P09-T2, FIN-F-P09-T3.

#### FIN-F-P10 — Credit notes, refunds and recoveries
**Route:** `/app/programmes/fin/facility/refunds` · **Roles:** FO, CA, FA · **Record/projection:** Refund · **Form:** FIN-F-F10
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Check refundable balance and entitlement impacts
2. Independent reviewer authorises
3. Execute via permitted channel and reconcile

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `original_txn` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `invoice` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `amount` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `payee_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/refunds` — `fin-f-refunds-request-refund-context`.
- Request refund: `POST /api/health-programmes/v1/facility/fin/refunds/commands/request-refund` — `fin-f-refunds-request-refund`.
**Failure behavior:** Never refund more than net paid; no cash refund from unknown settlement
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P10-T1, FIN-F-P10-T2, FIN-F-P10-T3.

#### FIN-F-P11 — Hospital cost centres and service costing
**Route:** `/app/programmes/fin/facility/cost-centres` · **Roles:** FO, FA · **Record/projection:** CostSnapshot · **Form:** FIN-F-F11
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read ledger/costing inputs
2. Map service cost and overhead basis
3. Approve versioned facility cost report

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `cost_centre` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `ledger_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `cost_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `allocation_basis` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `amount` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/cost-centres` — `fin-f-cost-centres-approve-costing-context`.
- Approve costing: `POST /api/health-programmes/v1/facility/fin/cost-centres/commands/approve-costing` — `fin-f-cost-centres-approve-costing`.
**Failure behavior:** No duplicate overhead allocation or expenditure double count
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P11-T1, FIN-F-P11-T2, FIN-F-P11-T3.

#### FIN-F-P12 — Cash session and financial close
**Route:** `/app/programmes/fin/facility/cash-close` · **Roles:** CA, FO · **Record/projection:** CashSession · **Form:** FIN-F-F12
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Count cash and match receipts
2. Review variance independently
3. Close session and post adjustment via ledger

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `session` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `opening_balance` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `closing_count` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `receipt_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `variance_reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/cash-close` — `fin-f-cash-close-close-session-context`.
- Close session: `POST /api/health-programmes/v1/facility/fin/cash-close/commands/close-session` — `fin-f-cash-close-close-session`.
**Failure behavior:** Closed session immutable; reopened corrections through audit process
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P12-T1, FIN-F-P12-T2, FIN-F-P12-T3.

#### FIN-F-P13 — Facility financing and expenditure reporting
**Route:** `/app/programmes/fin/facility/report` · **Roles:** FO, FA · **Record/projection:** ReportRevision · **Form:** FIN-F-F13
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Derive revenue/expenditure from authoritative accounting and claim projections
2. Check balancing and SHA crosswalk
3. Approve minimum-data exchange

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `org_unit` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `account_mapping` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_watermark` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/fin/report` — `fin-f-report-submit-report-context`.
- Submit report: `POST /api/health-programmes/v1/facility/fin/report/commands/submit-report` — `fin-f-report-submit-report`.
**Failure behavior:** No detailed bank or unrelated payroll/clinical data sent to OHN
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-F-P13-T1, FIN-F-P13-T2, FIN-F-P13-T3.

### Network workspace

#### FIN-N-P01 — National health financing dashboard
**Route:** `/app/programmes/fin/network/dashboard` · **Roles:** MO, FO, AN · **Record/projection:** FinanceProjection · **Form:** FIN-N-F01
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read funds, commitments, expenditure and settlement projections
2. Compare budget vs actual
3. Investigate mismatches

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `fund` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scheme` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `region` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `currency` | `currency` | Conditional/optional | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/network/fin/dashboard` — `fin-n-dashboard-read`.
**Failure behavior:** Never sum different currencies or cash/accrual measures without approved mapping
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** FIN-N-P01-T1, FIN-N-P01-T2, FIN-N-P01-T3.

#### FIN-N-P02 — Funds, donors and restrictions
**Route:** `/app/programmes/fin/network/funds` · **Roles:** FO, MR · **Record/projection:** Fund · **Form:** FIN-N-F02
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Create restricted fund and owner
2. Validate grant or statute
3. Independent approval activates spend controls

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `fund_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `fund_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `authority_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `restriction_rules` | `json` | Yes | array {purpose_code, programme_ref, eligible_cost_codes, geography_scope_ref, effective_from, cap_amount_minor, currency, approval_ref} |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/funds` — `fin-n-funds-activate-fund-context`.
- Activate fund: `POST /api/health-programmes/v1/network/fin/funds/commands/activate-fund` — `fin-n-funds-activate-fund`.
**Failure behavior:** No fund pooling across restricted purposes without approved transfer
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P02-T1, FIN-N-P02-T2, FIN-N-P02-T3.

#### FIN-N-P03 — Revenue, contributions and grant receipts
**Route:** `/app/programmes/fin/network/revenue` · **Roles:** FO · **Record/projection:** FundReceipt · **Form:** FIN-N-F03
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Register commitment separately from actual cash
2. Match confirmed receipt
3. Post approved accounting template

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `fund` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `source_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `amount` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `receipt_date` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `bank_txn` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/revenue` — `fin-n-revenue-post-revenue-context`.
- Post revenue: `POST /api/health-programmes/v1/network/fin/revenue/commands/post-revenue` — `fin-n-revenue-post-revenue`.
**Failure behavior:** Unconfirmed pledge not cash; duplicate bank reference flagged
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P03-T1, FIN-N-P03-T2, FIN-N-P03-T3.

#### FIN-N-P04 — Budget preparation, allocation and amendments
**Route:** `/app/programmes/fin/network/budgets` · **Roles:** FO, MR · **Record/projection:** BudgetAllocation · **Form:** FIN-N-F04
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Prepare allocations and commitments
2. Validate appropriation and restrictions
3. Independent approve amendments and effective version

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `fund` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `fiscal_period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `budget_line` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `programme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `org_unit` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `amount` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/budgets` — `fin-n-budgets-approve-budget-context`.
- Approve budget: `POST /api/health-programmes/v1/network/fin/budgets/commands/approve-budget` — `fin-n-budgets-approve-budget`.
**Failure behavior:** Atomic available budget control; no overspend except explicit approved rule
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P04-T1, FIN-N-P04-T2, FIN-N-P04-T3.

#### FIN-N-P05 — Strategic purchasing and provider contracts
**Route:** `/app/programmes/fin/network/contracts` · **Roles:** FO, UA, MR · **Record/projection:** PurchasingContract · **Form:** FIN-N-F05
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Verify provider and authorised purchasing policy
2. Review service/rates/quality obligations
3. Activate contract and publish roster

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `provider` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scheme` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `fund` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `contract_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `rate_schedule` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `service_scope` | `codes` | Yes | Unique governed codes; validate each with designated value set. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `effective_to` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/contracts` — `fin-n-contracts-activate-contract-context`.
- Activate contract: `POST /api/health-programmes/v1/network/fin/contracts/commands/activate-contract` — `fin-n-contracts-activate-contract`.
**Failure behavior:** No conflicting active rates; historic service-date contract retained
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P05-T1, FIN-N-P05-T2, FIN-N-P05-T3.

#### FIN-N-P06 — Capitation and case-based payment calculation
**Route:** `/app/programmes/fin/network/capitation` · **Roles:** FO, UA · **Record/projection:** ProviderObligation · **Form:** FIN-N-F06
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Freeze eligible roster and effective rates
2. Calculate approved formula with exact decimals
3. Review and generate obligation once

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `contract` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `attribution_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `rate_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `risk_model` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `population_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/capitation` — `fin-n-capitation-calculate-obligation-context`.
- Calculate obligation: `POST /api/health-programmes/v1/network/fin/capitation/commands/calculate-obligation` — `fin-n-capitation-calculate-obligation`.
**Failure behavior:** No duplicate person-period attribution; corrections produce adjustment
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P06-T1, FIN-N-P06-T2, FIN-N-P06-T3.

#### FIN-N-P07 — Payer claims adjudication and appeals link
**Route:** `/app/programmes/fin/network/claims` · **Roles:** AD, MR · **Record/projection:** ClaimDecision · **Form:** FIN-N-F07
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read OHN-51 claim and eligibility
2. Review each line under approved tariffs and role separation
3. Publish decision and payable reference

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `claim` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `line_decisions` | `json` | Yes | array {line_ref, outcome_code, allowed_amount_minor, currency, reason_code, reviewer_ref, policy_version} |
| `policy_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `reason_codes` | `codes` | Yes | Unique governed codes; validate each with designated value set. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/claims` — `fin-n-claims-adjudicate-via-owner-context`.
- Adjudicate via owner: `POST /api/health-programmes/v1/network/fin/claims/commands/adjudicate-via-owner` — `fin-n-claims-adjudicate-via-owner`.
**Failure behavior:** No competing claims adjudication engine; medical review where required
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P07-T1, FIN-N-P07-T2, FIN-N-P07-T3.

#### FIN-N-P08 — Provider payables and budget reservations
**Route:** `/app/programmes/fin/network/obligations` · **Roles:** FO · **Record/projection:** ProviderObligation · **Form:** FIN-N-F08
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Link adjudicated claims or contract-derived obligation
2. Reserve/consume budget atomically
3. Create payable without implying settlement

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `claim_decision` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `contract` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `fund` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `budget_line` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `amount` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `obligation_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/obligations` — `fin-n-obligations-approve-obligation-context`.
- Approve obligation: `POST /api/health-programmes/v1/network/fin/obligations/commands/approve-obligation` — `fin-n-obligations-approve-obligation`.
**Failure behavior:** No duplicate obligation for claim line/contract-period
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P08-T1, FIN-N-P08-T2, FIN-N-P08-T3.

#### FIN-N-P09 — Verified payee and bank destination management
**Route:** `/app/programmes/fin/network/payees` · **Roles:** FO, MR · **Record/projection:** PayeeVersion · **Form:** FIN-N-F09
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Verify authorised provider and destination out-of-band
2. Independent approval of effective-dated change
3. Freeze destination per instruction

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `provider` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `destination_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `verification_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `change_reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/payees` — `fin-n-payees-approve-payee-context`.
- Approve payee: `POST /api/health-programmes/v1/network/fin/payees/commands/approve-payee` — `fin-n-payees-approve-payee`.
**Failure behavior:** Never expose account secrets or permit same maker/checker
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P09-T1, FIN-N-P09-T2, FIN-N-P09-T3.

#### FIN-N-P10 — Payment batch, approval and release
**Route:** `/app/programmes/fin/network/disbursements` · **Roles:** FO, TR · **Record/projection:** PaymentInstruction · **Form:** FIN-N-F10
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Prepare batch and lock obligations
2. Independent approver checks budget/contract/destination
3. Release instruction to licensed provider/treasury

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `fund` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `obligation_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `payee_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `batch_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/disbursements` — `fin-n-disbursements-release-instruction-context`.
- Release instruction: `POST /api/health-programmes/v1/network/fin/disbursements/commands/release-instruction` — `fin-n-disbursements-release-instruction`.
**Failure behavior:** Release != paid; uncertain network response status-check before retry
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P10-T1, FIN-N-P10-T2, FIN-N-P10-T3.

#### FIN-N-P11 — Bank, treasury and operator reconciliation
**Route:** `/app/programmes/fin/network/settlement` · **Roles:** TR, FO · **Record/projection:** Settlement · **Form:** FIN-N-F11
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Verify authoritative settlement evidence
2. Match exact amount/currency/reference
3. Post settlement and remittance or exception

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `instruction` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `external_txn` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `statement_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `amount` | `money` | Yes | Nonnegative integer in ISO 4217 minor units, currency mandatory; signed postings represented as separate debit/credit; exact decimal intermediate, bounded overflow checks. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `value_date` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `status` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `match_decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/settlement` — `fin-n-settlement-reconcile-settlement-context`.
- Reconcile settlement: `POST /api/health-programmes/v1/network/fin/settlement/commands/reconcile-settlement` — `fin-n-settlement-reconcile-settlement`.
**Failure behavior:** Mismatch/reversal creates controlled adjustment; no invented success
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P11-T1, FIN-N-P11-T2, FIN-N-P11-T3.

#### FIN-N-P12 — Subledger, journal and fiscal close
**Route:** `/app/programmes/fin/network/ledger` · **Roles:** FO, AU · **Record/projection:** JournalEntry · **Form:** FIN-N-F12
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Create balanced journal from authorised business event
2. Validate account/fund/currency and unique key
3. Post or reverse via approved close policy

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `fiscal_period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `posting_template` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_txn` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `journal_lines` | `json` | Yes | array {account_ref, fund_ref, cost_centre_ref, debit_minor, credit_minor, currency, source_ref}; exactly one side >0; balanced total |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `reversal_of` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/ledger` — `fin-n-ledger-post-journal-context`.
- Post journal: `POST /api/health-programmes/v1/network/fin/ledger/commands/post-journal` — `fin-n-ledger-post-journal`.
**Failure behavior:** No destructive edit to posted entry; closed period controlled adjustment
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P12-T1, FIN-N-P12-T2, FIN-N-P12-T3.

#### FIN-N-P13 — Grant expenditure, restrictions and milestones
**Route:** `/app/programmes/fin/network/grants` · **Roles:** FO, PO, MR · **Record/projection:** GrantReport · **Form:** FIN-N-F13
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Link eligible costs and grant restrictions
2. Review milestones and variance
3. Produce donor-approved expense report

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `grant_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `activity` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `fund` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `expenditure_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `milestone_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/grants` — `fin-n-grants-approve-grant-report-context`.
- Approve grant report: `POST /api/health-programmes/v1/network/fin/grants/commands/approve-grant-report` — `fin-n-grants-approve-grant-report`.
**Failure behavior:** Restricted grant costs cannot be charged twice across donors
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P13-T1, FIN-N-P13-T2, FIN-N-P13-T3.

#### FIN-N-P14 — SHA 2011 mapping and consolidation
**Route:** `/app/programmes/fin/network/health-accounts` · **Roles:** AN, FO, MR · **Record/projection:** HealthAccountSnapshot · **Form:** FIN-N-F14
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Map expenditure by function/provider/financing scheme and other approved dimensions
2. Eliminate internal transfers
3. Approve reconciled version with residuals

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `mapping_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `perimeter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `elimination_refs` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `unmapped_reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/health-accounts` — `fin-n-health-accounts-approve-health-account-context`.
- Approve health account: `POST /api/health-programmes/v1/network/fin/health-accounts/commands/approve-health-account` — `fin-n-health-accounts-approve-health-account`.
**Failure behavior:** No conversion of gross transfers into final consumption; unknown classification visible
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P14-T1, FIN-N-P14-T2, FIN-N-P14-T3.

#### FIN-N-P15 — Financial anomaly, audit and appeals
**Route:** `/app/programmes/fin/network/integrity` · **Roles:** AU, AR, FO · **Record/projection:** FinanceInvestigation · **Form:** FIN-N-F15
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review anomaly and conflicts
2. Independent investigator documents decision
3. Resolve or escalate under legal procedure

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `signal` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `rule_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `assignee` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `remedy` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/integrity` — `fin-n-integrity-decide-investigation-context`.
- Decide investigation: `POST /api/health-programmes/v1/network/fin/integrity/commands/decide-investigation` — `fin-n-integrity-decide-investigation`.
**Failure behavior:** No automatic fraud finding or denial of medically necessary care
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P15-T1, FIN-N-P15-T2, FIN-N-P15-T3.

#### FIN-N-P16 — National budget, settlement and expenditure reports
**Route:** `/app/programmes/fin/network/reports` · **Roles:** MO, FO, AN, MR · **Record/projection:** ReportRevision · **Form:** FIN-N-F16
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Assemble balanced versioned datasets
2. Validate disclosure and accounting scope
3. Publish approved recipient report and track receipt

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `fund` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scheme` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `currency` | `currency` | Yes | Approved ISO 4217 code and exponent; XAF exponent 0; no implicit FX. |
| `recipient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/fin/reports` — `fin-n-reports-publish-report-context`.
- Publish report: `POST /api/health-programmes/v1/network/fin/reports/commands/publish-report` — `fin-n-reports-publish-report`.
**Failure behavior:** Reject incompatible currency or unbalanced total; no unauthorised detailed ledger disclosure
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** FIN-N-P16-T1, FIN-N-P16-T2, FIN-N-P16-T3.


## 7.4 Integrated disease surveillance and response (IDSR) — detailed screen, form and workflow inventory

### Facility workspace

#### SUR-F-P01 — Facility disease surveillance dashboard
**Route:** `/app/programmes/sur/facility/dashboard` · **Roles:** SO, FA, CL · **Record/projection:** SurveillanceProjection · **Form:** SUR-F-F01
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read active signals, case notifications, report deadlines and overdue acknowledgements
2. Drill authorised work items
3. Review gaps

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `condition` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `report_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `department` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/facility/sur/dashboard` — `sur-f-dashboard-read`.
**Failure behavior:** Missing source not zero; no dashboard dependence for urgent clinical action
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** SUR-F-P01-T1, SUR-F-P01-T2, SUR-F-P01-T3.

#### SUR-F-P02 — Automatic and manual case signal inbox
**Route:** `/app/programmes/sur/facility/signals` · **Roles:** SO, CL · **Record/projection:** SurveillanceSignal · **Form:** SUR-F-F02
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Generate candidate from approved diagnoses, lab or event rules
2. Officer/clinician review suspected notification
3. Route valid case to shared case engine

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `source_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `condition` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `patient` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `encounter` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `observed_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `signal_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `review_decision` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/sur/signals` — `sur-f-signals-review-signal-context`.
- Review signal: `POST /api/health-programmes/v1/facility/sur/signals/commands/review-signal` — `sur-f-signals-review-signal`.
**Failure behavior:** Unrelated result or unsigned rule not valid; no duplicate malaria case
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-F-P02-T1, SUR-F-P02-T2, SUR-F-P02-T3.

#### SUR-F-P03 — Notifiable case notification
**Route:** `/app/programmes/sur/facility/notification` · **Roles:** SO, CL · **Record/projection:** CaseNotification · **Form:** SUR-F-F03
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Populate from existing encounter/test
2. Validate mandatory minimum case fields and due time
3. Submit immediately or queue and invoke approved urgent fallback

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `case_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `condition` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `classification` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `case_definition_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `onset_date` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `reporting_facility` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `residence_area` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `exposure_area` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `notification_reason` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `legal_basis` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/sur/notification` — `sur-f-notification-notify-case-context`.
- Notify case: `POST /api/health-programmes/v1/facility/sur/notification/commands/notify-case` — `sur-f-notification-notify-case`.
**Failure behavior:** No extra full-chart transfer; reporting independent from financial gate
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-F-P03-T1, SUR-F-P03-T2, SUR-F-P03-T3.

#### SUR-F-P04 — Facility case list and correction
**Route:** `/app/programmes/sur/facility/line-list` · **Roles:** SO, CL · **Record/projection:** CaseNotification · **Form:** SUR-F-F04
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review case version and source evidence
2. Request source correction if needed
3. Publish corrected/retracted notification

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `case_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `action` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `correction_reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/sur/line-list` — `sur-f-line-list-revise-notification-context`.
- Revise notification: `POST /api/health-programmes/v1/facility/sur/line-list/commands/revise-notification` — `sur-f-line-list-revise-notification`.
**Failure behavior:** Never delete history; correction cascades to aggregate and responsible clinician
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-F-P04-T1, SUR-F-P04-T2, SUR-F-P04-T3.

#### SUR-F-P05 — Laboratory notifiable result review
**Route:** `/app/programmes/sur/facility/lab-alerts` · **Roles:** LA, SO · **Record/projection:** DiagnosticEvidence · **Form:** SUR-F-F05
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Verify LIS result once
2. Map approved disease rule
3. Notify clinical team and surveillance without duplicate lab entry

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `result_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `test_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `organism` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `specimen_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `method` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `interpretation` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `verified_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `supersedes` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `case_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/sur/lab-alerts` — `sur-f-lab-alerts-link-lab-signal-context`.
- Link lab signal: `POST /api/health-programmes/v1/facility/sur/lab-alerts/commands/link-lab-signal` — `sur-f-lab-alerts-link-lab-signal`.
**Failure behavior:** Amended result must retract obsolete signal and reopen acknowledgement task
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-F-P05-T1, SUR-F-P05-T2, SUR-F-P05-T3.

#### SUR-F-P06 — Community and event-based surveillance
**Route:** `/app/programmes/sur/facility/community` · **Roles:** CH, SO · **Record/projection:** EventSignal · **Form:** SUR-F-F06
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Record community signal or unusual event with minimum data
2. Officer verifies and categorises
3. Escalate credible signal

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `event_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `observed_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `area_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `signal_description` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `reporter_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `verification_state` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `contact_channel` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/sur/community` — `sur-f-community-submit-event-signal-context`.
- Submit event signal: `POST /api/health-programmes/v1/facility/sur/community/commands/submit-event-signal` — `sur-f-community-submit-event-signal`.
**Failure behavior:** Unverified rumour not counted as confirmed case; reporter confidentiality
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-F-P06-T1, SUR-F-P06-T2, SUR-F-P06-T3.

#### SUR-F-P07 — Facility investigation and case assignment
**Route:** `/app/programmes/sur/facility/investigation` · **Roles:** SO, CL · **Record/projection:** InvestigationTask · **Form:** SUR-F-F07
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Receive authorised district task
2. Collect approved evidence and contact follow-up if allowed
3. Submit findings with receipt

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `incident_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `case_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `assigned_to` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `task_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `due_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `decision` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/sur/investigation` — `sur-f-investigation-submit-investigation-context`.
- Submit investigation: `POST /api/health-programmes/v1/facility/sur/investigation/commands/submit-investigation` — `sur-f-investigation-submit-investigation`.
**Failure behavior:** Restrict line-list/contact access by assignment; urgent task uses approved fallback
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-F-P07-T1, SUR-F-P07-T2, SUR-F-P07-T3.

#### SUR-F-P08 — Contact tracing and exposure worklist
**Route:** `/app/programmes/sur/facility/contacts` · **Roles:** SO, CH · **Record/projection:** ContactFollowup · **Form:** SUR-F-F08
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Create permitted contact record from approved protocol
2. Schedule follow-up
3. Report monitored status to responsible officer

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `incident_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `contact_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `exposure_date` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `exposure_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `followup_due` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `status` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/sur/contacts` — `sur-f-contacts-update-contact-context`.
- Update contact: `POST /api/health-programmes/v1/facility/sur/contacts/commands/update-contact` — `sur-f-contacts-update-contact`.
**Failure behavior:** No mass contact list sharing; retention and purpose restricted
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-F-P08-T1, SUR-F-P08-T2, SUR-F-P08-T3.

#### SUR-F-P09 — Disease outcome, death and referral linkage
**Route:** `/app/programmes/sur/facility/outcomes` · **Roles:** CL, SO · **Record/projection:** SurveillanceCase · **Form:** SUR-F-F09
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Link discharge/transfer/death source
2. Verify disease attribution
3. Send updated case status and follow-up tasks

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `case_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `encounter` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `outcome` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `observed_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `death_record` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `referral` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/sur/outcomes` — `sur-f-outcomes-record-outcome-context`.
- Record outcome: `POST /api/health-programmes/v1/facility/sur/outcomes/commands/record-outcome` — `sur-f-outcomes-record-outcome`.
**Failure behavior:** Outcome unknown stays unknown; referral receipt is not treatment
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-F-P09-T1, SUR-F-P09-T2, SUR-F-P09-T3.

#### SUR-F-P10 — Routine IDSR, zero and missing reporting
**Route:** `/app/programmes/sur/facility/zero-report` · **Roles:** SO, FA · **Record/projection:** ReportRevision · **Form:** SUR-F-F10
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Generate report from expected feeds and definitions
2. Validate explicit zero or incomplete/missing
3. Reviewer submits and records receipt

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `org_unit` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `completeness` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `source_watermark` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `zero_attestation` | `bool` | Conditional/optional | Explicit true/false; null or absent not equivalent to false. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/sur/zero-report` — `sur-f-zero-report-submit-report-context`.
- Submit report: `POST /api/health-programmes/v1/facility/sur/zero-report/commands/submit-report` — `sur-f-zero-report-submit-report`.
**Failure behavior:** No zero if missing source or truncated scan; late report creates revision
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-F-P10-T1, SUR-F-P10-T2, SUR-F-P10-T3.

#### SUR-F-P11 — District feedback and corrective actions
**Route:** `/app/programmes/sur/facility/feedback` · **Roles:** SO, FA · **Record/projection:** DataQualityIssue · **Form:** SUR-F-F11
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Receive OHN data-quality/response feedback
2. Fix authoritative local records or provide explanation
3. Resubmit revision and acknowledge task

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `issue_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `response` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `resolution` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/sur/feedback` — `sur-f-feedback-resolve-feedback-context`.
- Resolve feedback: `POST /api/health-programmes/v1/facility/sur/feedback/commands/resolve-feedback` — `sur-f-feedback-resolve-feedback`.
**Failure behavior:** No unauthorised remote rewrite of hospital chart
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-F-P11-T1, SUR-F-P11-T2, SUR-F-P11-T3.

### Network workspace

#### SUR-N-P01 — National IDSR and early warning dashboard
**Route:** `/app/programmes/sur/network/dashboard` · **Roles:** MO, DO, AN · **Record/projection:** SurveillanceProjection · **Form:** SUR-N-F01
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read authorised case/aggregate streams and expected reporters
2. Compare trends and signal priority
3. Drill by permitted geographic scope

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `condition` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `region` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `classification` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `signal_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/network/sur/dashboard` — `sur-n-dashboard-read`.
**Failure behavior:** Do not present incomplete areas as disease-free; maps suppress small cells
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** SUR-N-P01-T1, SUR-N-P01-T2, SUR-N-P01-T3.

#### SUR-N-P02 — Notifiable conditions and reporting policy
**Route:** `/app/programmes/sur/network/policies` · **Roles:** PA, MR · **Record/projection:** SurveillancePolicy · **Form:** SUR-N-F02
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Draft versioned clinical/epidemiology rule and deadlines
2. Test positive/negative/correction fixtures
3. Independent approval and signed release

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `jurisdiction` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `condition` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `case_definition` | `json` | Yes | condition definition same as case_definitions single record; reviewed rule reference not executable free text |
| `terminology_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `reporting_deadlines` | `json` | Yes | array {condition_code, reporting_type, trigger_event, due_rule_ref, calendar_ref, fallback_channel_ref} |
| `threshold_rule` | `json` | Yes | {condition_code, baseline_method_ref, threshold_method_ref, minimum_completeness_rule_ref, review_role, escalation_rule_ref} |
| `legal_basis` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/policies` — `sur-n-policies-activate-policy-context`.
- Activate policy: `POST /api/health-programmes/v1/network/sur/policies/commands/activate-policy` — `sur-n-policies-activate-policy`.
**Failure behavior:** No generic positive lab report = disease; no synthetic policy active in real deployment
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P02-T1, SUR-N-P02-T2, SUR-N-P02-T3.

#### SUR-N-P03 — Notification receipt and quarantine
**Route:** `/app/programmes/sur/network/intake` · **Roles:** SO, DO · **Record/projection:** InboundMessage · **Form:** SUR-N-F03
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Validate issuer, legal scope, schema, version and identity
2. Route accepted notification or quarantine
3. Return business receipt to facility

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `message_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `mapped_case_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/intake` — `sur-n-intake-resolve-intake-context`.
- Resolve intake: `POST /api/health-programmes/v1/network/sur/intake/commands/resolve-intake` — `sur-n-intake-resolve-intake`.
**Failure behavior:** Duplicate key same payload replay; changed payload conflict; missing dependencies retry
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P03-T1, SUR-N-P03-T2, SUR-N-P03-T3.

#### SUR-N-P04 — National episode and duplicate review
**Route:** `/app/programmes/sur/network/case-reconciliation` · **Roles:** SO, DO · **Record/projection:** SurveillanceCase · **Form:** SUR-N-F04
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Compare linked lab/diagnosis/transfer revisions
2. Resolve duplicate or recurrence under approved episode rule
3. Recalculate affected aggregates

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `case_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `episode_policy` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `linkage_decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `classification` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/case-reconciliation` — `sur-n-case-reconciliation-reconcile-case-context`.
- Reconcile case: `POST /api/health-programmes/v1/network/sur/case-reconciliation/commands/reconcile-case` — `sur-n-case-reconciliation-reconcile-case`.
**Failure behavior:** Cross-border cases and ambiguous identity kept distinct; reversible merge review
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P04-T1, SUR-N-P04-T2, SUR-N-P04-T3.

#### SUR-N-P05 — Expected reporters, geography and deadlines
**Route:** `/app/programmes/sur/network/reporting-calendar` · **Roles:** PA, DO · **Record/projection:** ReportingCalendar · **Form:** SUR-N-F05
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Load effective facility roster and boundary mapping
2. Configure immediate and periodic reporting obligations
3. Approve calendar and distribute

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `org_units` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `calendar_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period_rule` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `deadline_rule` | `json` | Yes | {calendar_ref, period_type, deadline_rule_ref, time_zone, escalation_rule_ref} |
| `boundary_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/reporting-calendar` — `sur-n-reporting-calendar-activate-calendar-context`.
- Activate calendar: `POST /api/health-programmes/v1/network/sur/reporting-calendar/commands/activate-calendar` — `sur-n-reporting-calendar-activate-calendar`.
**Failure behavior:** Facility closure/reopening effective-dated; no false missing report
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P05-T1, SUR-N-P05-T2, SUR-N-P05-T3.

#### SUR-N-P06 — Signal thresholds and triage queue
**Route:** `/app/programmes/sur/network/alerts` · **Roles:** SO, DO · **Record/projection:** SurveillanceAlert · **Form:** SUR-N-F06
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review threshold, baseline and source quality
2. Classify data-quality vs suspected event
3. Assign incident or dismiss with evidence

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `alert_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `rule_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `severity` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `assignee` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/alerts` — `sur-n-alerts-triage-alert-context`.
- Triage alert: `POST /api/health-programmes/v1/network/sur/alerts/commands/triage-alert` — `sur-n-alerts-triage-alert`.
**Failure behavior:** No automated confirmed outbreak or public notice
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P06-T1, SUR-N-P06-T2, SUR-N-P06-T3.

#### SUR-N-P07 — Outbreak command and incident response
**Route:** `/app/programmes/sur/network/incidents` · **Roles:** DO, MO, SO · **Record/projection:** OutbreakIncident · **Form:** SUR-N-F07
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Verify alert and declare incident only through authorised authority
2. Assign response plan and resources
3. Track updates, closure and reopening

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `incident_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `condition` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `area_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `alert_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `incident_state` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `lead` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `response_plan` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `decision_reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/incidents` — `sur-n-incidents-transition-incident-context`.
- Transition incident: `POST /api/health-programmes/v1/network/sur/incidents/commands/transition-incident` — `sur-n-incidents-transition-incident`.
**Failure behavior:** No self-declared national emergency by system; official authority required
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P07-T1, SUR-N-P07-T2, SUR-N-P07-T3.

#### SUR-N-P08 — District investigation and sample chain
**Route:** `/app/programmes/sur/network/investigations` · **Roles:** DO, SO, LA · **Record/projection:** InvestigationTask · **Form:** SUR-N-F08
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Assign investigation and samples to authorised facility/lab
2. Track receipt and findings
3. Review task completion

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `incident_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `case_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `task_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `sample_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `chain_evidence` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |
| `assigned_to` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `deadline` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `status` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `findings` | `refs` | Conditional/optional | Deduplicate; references checked independently; large selections use approved batch resource. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/investigations` — `sur-n-investigations-manage-investigation-context`.
- Manage investigation: `POST /api/health-programmes/v1/network/sur/investigations/commands/manage-investigation` — `sur-n-investigations-manage-investigation`.
**Failure behavior:** Sample/result mismatch quarantined; chain of custody retained
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P08-T1, SUR-N-P08-T2, SUR-N-P08-T3.

#### SUR-N-P09 — Contact tracing oversight
**Route:** `/app/programmes/sur/network/contacts` · **Roles:** SO, DO · **Record/projection:** ContactFollowup · **Form:** SUR-N-F09
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Assign contacts to responsible teams where approved
2. Monitor completion, transfer and escalation
3. Close under protocol

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `incident_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scope_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `contact_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `task_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `status` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `deadline` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/contacts` — `sur-n-contacts-assign-contact-context`.
- Assign contact: `POST /api/health-programmes/v1/network/sur/contacts/commands/assign-contact` — `sur-n-contacts-assign-contact`.
**Failure behavior:** No broad contact download; prohibit reuse for unrelated purpose
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P09-T1, SUR-N-P09-T2, SUR-N-P09-T3.

#### SUR-N-P10 — Event-based and One Health signals
**Route:** `/app/programmes/sur/network/one-health` · **Roles:** DO, SO, MO · **Record/projection:** EventSignal · **Form:** SUR-N-F10
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review community, animal, environmental or laboratory signals from authorised sources
2. Verify and triage
3. Route to competent authority

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `signal_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `origin_sector` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `area_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `event_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `observed_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `verification_state` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/one-health` — `sur-n-one-health-review-event-signal-context`.
- Review event signal: `POST /api/health-programmes/v1/network/sur/one-health/commands/review-event-signal` — `sur-n-one-health-review-event-signal`.
**Failure behavior:** No patient linkage inferred from area alone; intersector data-sharing agreement required
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P10-T1, SUR-N-P10-T2, SUR-N-P10-T3.

#### SUR-N-P11 — Response resources and public communications
**Route:** `/app/programmes/sur/network/response` · **Roles:** MO, DO, MR · **Record/projection:** ResponseAction · **Form:** SUR-N-F11
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Assign intervention and resource requests
2. Track task verification and approved communication
3. Close with after-action evidence

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `incident_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `task_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `resource_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `assigned_to` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `due_at` | `instant` | Yes | RFC3339 offset required, store UTC and preserve source offset; clock skew flagged; no fabricated time. |
| `communication_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/response` — `sur-n-response-approve-response-action-context`.
- Approve response action: `POST /api/health-programmes/v1/network/sur/response/commands/approve-response-action` — `sur-n-response-approve-response-action`.
**Failure behavior:** Public communication requires designated authority and disclosure approval
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P11-T1, SUR-N-P11-T2, SUR-N-P11-T3.

#### SUR-N-P12 — National IDSR reports and DHIS2 exchange
**Route:** `/app/programmes/sur/network/reporting` · **Roles:** MO, AN, MR · **Record/projection:** ReportRevision · **Form:** SUR-N-F12
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Validate expected roster and data completeness
2. Approve privacy-checked report
3. Submit, receive acceptance/rejection and reconcile

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `org_units` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `report_revision` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `recipient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/reporting` — `sur-n-reporting-publish-report-context`.
- Publish report: `POST /api/health-programmes/v1/network/sur/reporting/commands/publish-report` — `sur-n-reporting-publish-report`.
**Failure behavior:** No dual upload of same data set from MEDICURIA and OHN; late corrections new revision
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P12-T1, SUR-N-P12-T2, SUR-N-P12-T3.

#### SUR-N-P13 — Data quality, missing feeds and feedback
**Route:** `/app/programmes/sur/network/quality` · **Roles:** DO, AN, SO · **Record/projection:** DataQualityIssue · **Form:** SUR-N-F13
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Detect outliers, missing feeds, truncation or stale policy
2. Send feedback to reporting owner
3. Verify source revision and close

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `org_unit` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `issue_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `source_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `assignee` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `deadline` | `date` | Conditional/optional | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `feedback` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/sur/quality` — `sur-n-quality-assign-feedback-context`.
- Assign feedback: `POST /api/health-programmes/v1/network/sur/quality/commands/assign-feedback` — `sur-n-quality-assign-feedback`.
**Failure behavior:** Flag incomplete national publication; no source-record editing
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** SUR-N-P13-T1, SUR-N-P13-T2, SUR-N-P13-T3.


## 7.5 Shared interoperability and control plane — detailed screen, form and workflow inventory

### Facility workspace

#### X-F-P01 — OHN connection and facility registration
**Route:** `/app/exchange/x/facility/connection` · **Roles:** IT, FA · **Record/projection:** ExchangeConnection · **Form:** X-F-F01
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Verify tenant/facility binding and trust
2. Register approved sender
3. Test synthetic handshake and capability exchange

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `facility` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `issuer` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `jurisdiction` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `endpoint` | `uri` | Yes | HTTPS, allowlisted recipient endpoint, DNS/IP egress restrictions; no private-network target unless explicitly approved; no credentials in URI. |
| `client_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `certificate_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `authority_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `dataset_scope` | `codes` | Yes | Unique governed codes; validate each with designated value set. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/x/connection` — `x-f-connection-activate-connection-context`.
- Activate connection: `POST /api/health-programmes/v1/facility/x/connection/commands/activate-connection` — `x-f-connection-activate-connection`.
**Failure behavior:** No real-data connection without approved agreement/certificates
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-F-P01-T1, X-F-P01-T2, X-F-P01-T3.

#### X-F-P02 — Data sharing policy and consent status
**Route:** `/app/exchange/x/facility/policy` · **Roles:** PR, FA · **Record/projection:** SharingPolicy · **Form:** X-F-F02
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review statutory vs consent-authorised processing
2. Configure minimum dataset and recipient
3. Approve scoped policy and test enforcement

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `purpose` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `legal_basis` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `recipient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `field_allowlist` | `codes` | Yes | Unique governed codes; validate each with designated value set. |
| `retention_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/x/policy` — `x-f-policy-activate-sharing-policy-context`.
- Activate sharing policy: `POST /api/health-programmes/v1/facility/x/policy/commands/activate-sharing-policy` — `x-f-policy-activate-sharing-policy`.
**Failure behavior:** No blanket sharing; consent revocation stops consent-based exchange, not lawful mandatory reporting
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-F-P02-T1, X-F-P02-T2, X-F-P02-T3.

#### X-F-P03 — Terminology, facility and DHIS2 mappings
**Route:** `/app/exchange/x/facility/mapping` · **Roles:** IT, SO, MR · **Record/projection:** MappingVersion · **Form:** X-F-F03
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Map source code and org unit to approved target
2. Test fixtures including unknown codes
3. Review and activate signed map

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `source_system` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `source_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `target_system` | `uri` | Yes | HTTPS, allowlisted recipient endpoint, DNS/IP egress restrictions; no private-network target unless explicitly approved; no credentials in URI. |
| `target_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `mapping_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/x/mapping` — `x-f-mapping-activate-mapping-context`.
- Activate mapping: `POST /api/health-programmes/v1/facility/x/mapping/commands/activate-mapping` — `x-f-mapping-activate-mapping`.
**Failure behavior:** Unknown or ambiguous mapping quarantined, not guessed
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-F-P03-T1, X-F-P03-T2, X-F-P03-T3.

#### X-F-P04 — Outbound message queue and receipts
**Route:** `/app/exchange/x/facility/outbox` · **Roles:** IT, SO, BI · **Record/projection:** OutboundMessage · **Form:** X-F-F04
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Read locally committed events and delivery status
2. Inspect permitted receipt and correlation metadata
3. Escalate failed or overdue acknowledgements

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `dataset` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `message_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `correlation_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/facility/x/outbox` — `x-f-outbox-read`.
**Failure behavior:** Redact clinical payload in operational logs; no success on transport alone
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** X-F-P04-T1, X-F-P04-T2, X-F-P04-T3.

#### X-F-P05 — Exchange errors, quarantine and redrive
**Route:** `/app/exchange/x/facility/exceptions` · **Roles:** IT, SO, BI · **Record/projection:** ExchangeException · **Form:** X-F-F05
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Inspect error in authorised scope
2. Repair mapping or request source revision
3. Redrive same ID if unchanged or send new revision

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `message_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `failure_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `resolution` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `corrected_source_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `expected_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/x/exceptions` — `x-f-exceptions-resolve-message-context`.
- Resolve message: `POST /api/health-programmes/v1/facility/x/exceptions/commands/resolve-message` — `x-f-exceptions-resolve-message`.
**Failure behavior:** Cannot edit signed payload; no infinite retry; consent checked again on replay
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-F-P05-T1, X-F-P05-T2, X-F-P05-T3.

#### X-F-P06 — OHN feedback, decisions and policy updates
**Route:** `/app/exchange/x/facility/inbox` · **Roles:** IT, SO, EL, BI · **Record/projection:** InboundMessage · **Form:** X-F-F06
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Verify sender and sequence
2. Route feedback to appropriate local owner or stage signed policy
3. Acknowledge applied or refused

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `message_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `source_version` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `receipt_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/x/inbox` — `x-f-inbox-apply-feedback-context`.
- Apply feedback: `POST /api/health-programmes/v1/facility/x/inbox/commands/apply-feedback` — `x-f-inbox-apply-feedback`.
**Failure behavior:** External message cannot overwrite clinical source or post money without workflow
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-F-P06-T1, X-F-P06-T2, X-F-P06-T3.

#### X-F-P07 — Exchange reconciliation and reporting ownership
**Route:** `/app/exchange/x/facility/reconciliation` · **Roles:** IT, FA, SO · **Record/projection:** ReconciliationRun · **Form:** X-F-F07
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Compare local events and receiver accepted versions
2. Resolve missing/duplicate data
3. Approve report owner per recipient and period

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `local_watermark` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `remote_receipt` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `report_owner` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `mismatch_reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/x/reconciliation` — `x-f-reconciliation-reconcile-exchange-context`.
- Reconcile exchange: `POST /api/health-programmes/v1/facility/x/reconciliation/commands/reconcile-exchange` — `x-f-reconciliation-reconcile-exchange`.
**Failure behavior:** No same dataset direct and via OHN; mismatched watermark prevents final reconciliation
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-F-P07-T1, X-F-P07-T2, X-F-P07-T3.

#### X-F-P08 — Local patient linkage and merge review
**Route:** `/app/exchange/x/facility/identity` · **Roles:** RG, PR · **Record/projection:** IdentityLink · **Form:** X-F-F08
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Resolve or create provisional local record
2. Review authorised national identifier match
3. Link through OHN MPI or approved issuer with merge/unmerge receipt

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `patient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `issuer` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `external_identifier` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `assurance` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `candidate_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/facility/x/identity` — `x-f-identity-resolve-identity-context`.
- Resolve identity: `POST /api/health-programmes/v1/facility/x/identity/commands/resolve-identity` — `x-f-identity-resolve-identity`.
**Failure behavior:** No weak auto-merge or national ID invented; care not blocked for unknown emergency patient
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-F-P08-T1, X-F-P08-T2, X-F-P08-T3.

### Network workspace

#### X-N-P01 — Source-system and facility trust registry
**Route:** `/app/exchange/x/network/registry` · **Roles:** IT, PA · **Record/projection:** ExchangeConnection · **Form:** X-N-F01
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Verify source and permitted scopes
2. Approve certificate and service identity
3. Publish capability/endpoint registration

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `sender` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `facility` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `jurisdiction` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `issuer` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `key_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `dataset_scope` | `codes` | Yes | Unique governed codes; validate each with designated value set. |
| `authority_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/x/registry` — `x-n-registry-activate-sender-context`.
- Activate sender: `POST /api/health-programmes/v1/network/x/registry/commands/activate-sender` — `x-n-registry-activate-sender`.
**Failure behavior:** Revoked credential denied and audited; never wildcard jurisdiction
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-N-P01-T1, X-N-P01-T2, X-N-P01-T3.

#### X-N-P02 — Data authority and reporting route registry
**Route:** `/app/exchange/x/network/authority` · **Roles:** PA, PR, MR · **Record/projection:** AuthorityBinding · **Form:** X-N-F02
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Register one owner for dataset/authority and reporting path
2. Run migration/fencing tests
3. Approve effective route and cutover

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `scope_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `owner_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `authority_epoch` | `int` | Yes | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |
| `recipient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `route_mode` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/x/authority` — `x-n-authority-activate-authority-context`.
- Activate authority: `POST /api/health-programmes/v1/network/x/authority/commands/activate-authority` — `x-n-authority-activate-authority`.
**Failure behavior:** No dual writer, old epoch rejected; cutover requires reconciliation
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-N-P02-T1, X-N-P02-T2, X-N-P02-T3.

#### X-N-P03 — Signed country policy publication
**Route:** `/app/exchange/x/network/policies` · **Roles:** PA, MR, PR · **Record/projection:** PolicyDistribution · **Form:** X-N-F03
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Validate approvals and semantic versions
2. Sign and release to authorised facilities
3. Track receipt, staging and activation

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `pack_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `version` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `effective_from` | `date` | Yes | ISO date, valid calendar day; business effective date vs recorded date distinct. |
| `approval_refs` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `signature_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `rollout_scope` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/x/policies` — `x-n-policies-publish-policy-context`.
- Publish policy: `POST /api/health-programmes/v1/network/x/policies/commands/publish-policy` — `x-n-policies-publish-policy`.
**Failure behavior:** Expired, unsigned, synthetic or incompatible pack cannot activate
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-N-P03-T1, X-N-P03-T2, X-N-P03-T3.

#### X-N-P04 — National ingestion and receipt monitor
**Route:** `/app/exchange/x/network/inbound` · **Roles:** IT, SO, FO · **Record/projection:** InboundMessage · **Form:** X-N-F04
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Filter toolbar and server-paginated table; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. View committed ingestion metadata
2. Inspect version/watermark and receiver receipt
3. Assign exception without exposing payload

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `sender` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `dataset` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `receipt_state` | `code` | Conditional/optional | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `correlation_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Load / filter / drill down: `GET /api/health-programmes/v1/network/x/inbound` — `x-n-inbound-read`.
**Failure behavior:** Accepted transport distinct from applied record and published aggregate
**Offline:** Cached local projection only, show age; no implied remote availability.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, rate_limited, offline_read.
**Tests:** X-N-P04-T1, X-N-P04-T2, X-N-P04-T3.

#### X-N-P05 — National data mapping and replay review
**Route:** `/app/exchange/x/network/quarantine` · **Roles:** IT, SO, FO · **Record/projection:** ExchangeException · **Form:** X-N-F05
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review missing prerequisite or invalid contract
2. Obtain mapping/authorised correction
3. Redrive safely and issue final receipt

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `message_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `failure_code` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `resolution` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `expected_version` | `int` | Conditional/optional | Nonnegative integer, version/quantity/sequence must be >=1 when semantically required; zero explicitly allowed for counts. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/x/quarantine` — `x-n-quarantine-resolve-message-context`.
- Resolve message: `POST /api/health-programmes/v1/network/x/quarantine/commands/resolve-message` — `x-n-quarantine-resolve-message`.
**Failure behavior:** Poison messages remain quarantined; no bypass of tenant/purpose validation
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-N-P05-T1, X-N-P05-T2, X-N-P05-T3.

#### X-N-P06 — DHIS2, CSU, payer and treasury integration
**Route:** `/app/exchange/x/network/reporting-adapters` · **Roles:** IT, PA, MR · **Record/projection:** RecipientAdapter · **Form:** X-N-F06
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Configure certified recipient and mapping
2. Run contract and failure tests
3. Activate permitted route only

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `recipient` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `adapter_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `endpoint` | `uri` | Yes | HTTPS, allowlisted recipient endpoint, DNS/IP egress restrictions; no private-network target unless explicitly approved; no credentials in URI. |
| `credential_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `mapping_version` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `certification_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `dataset_scope` | `codes` | Yes | Unique governed codes; validate each with designated value set. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/x/reporting-adapters` — `x-n-reporting-adapters-activate-adapter-context`.
- Activate adapter: `POST /api/health-programmes/v1/network/x/reporting-adapters/commands/activate-adapter` — `x-n-reporting-adapters-activate-adapter`.
**Failure behavior:** Missing certification or policy blocks real exchange; credentials never in UI/logs
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-N-P06-T1, X-N-P06-T2, X-N-P06-T3.

#### X-N-P07 — Network reconciliation and source completeness
**Route:** `/app/exchange/x/network/reconciliation` · **Roles:** IT, DO, FO · **Record/projection:** ReconciliationRun · **Form:** X-N-F07
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Compare source/receiver accepted IDs and revisions
2. Detect gaps and request replay
3. Confirm matching watermark and issue reconciliation receipt

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `sender` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `dataset` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `period` | `period` | Yes | Half-open [start,end) in approved calendar/time zone; start precedes end; fiscal and epidemiological calendars are distinct. |
| `source_watermark` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `receiver_watermark` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `resolution` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Conditional/optional | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/x/reconciliation` — `x-n-reconciliation-reconcile-exchange-context`.
- Reconcile exchange: `POST /api/health-programmes/v1/network/x/reconciliation/commands/reconcile-exchange` — `x-n-reconciliation-reconcile-exchange`.
**Failure behavior:** Gap or source truncation keeps data incomplete; no silent finalisation
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-N-P07-T1, X-N-P07-T2, X-N-P07-T3.

#### X-N-P08 — Disclosure, access, retention and incident audit
**Route:** `/app/exchange/x/network/privacy-audit` · **Roles:** PR, AU · **Record/projection:** GovernanceCase · **Form:** X-N-F08
**UI:** Page header with scoped breadcrumbs and source freshness; Permission-scoped summary and evidence references; Form / review panel with required-field markers; Status, version, origin and audit/receipt timeline; Action menu / quick actions before analytics; EN/FR labels.
**Workflow:**
1. Review access/disclosure, rights or security incident
2. Apply authorised retention/hold/correction workflow
3. Record decision and downstream cache/backup handling

| Field | Type | Required | Validation/source |
|---|---|---|---|
| `audit_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `scope_ref` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `request_type` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `legal_basis` | `ref` | Yes | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |
| `evidence` | `refs` | Yes | Deduplicate; references checked independently; large selections use approved batch resource. |
| `decision` | `code` | Yes | Field-specific, versioned, approved terminology or workflow code; reject unknown values on commands; preserve unrecognised inbound code in quarantine. |
| `reason` | `text` | Yes | Plain text, trim, no executable markup; prohibit sensitive data in free text unless approved field classification; sanitize export. |
| `approval_ref` | `ref` | Conditional/optional | Opaque resource reference; resolve owner/issuer, existence, scope, effective version; external IDs use issuer-qualified mapping, not arbitrary UUID creation. |

**Actions / proposed API:**
- Open source / review: `GET /api/health-programmes/v1/network/x/privacy-audit` — `x-n-privacy-audit-resolve-governance-request-context`.
- Resolve governance request: `POST /api/health-programmes/v1/network/x/privacy-audit/commands/resolve-governance-request` — `x-n-privacy-audit-resolve-governance-request`.
**Failure behavior:** Do not delete statutory records or expose identifiable analytics; independent review
**Offline:** May queue local evidence only if policy permits; no offline remote entitlement approval, settlement, national publication or policy activation. Recheck authority and policy version at reconnect.
**States:** loading, empty, ready, unauthenticated, denied, unavailable, stale, partial, unconfigured, validation_error, conflict, rate_limited, offline_read, offline_pending, committed_local, queued, received, applied, rejected, quarantined, reconciled.
**Tests:** X-N-P08-T1, X-N-P08-T2, X-N-P08-T3.

## 8. Cross-module workflow specifications
### W-M01 — Routine malaria encounter to national report
**Page sequence:** MAL-F-P02 → MAL-F-P03 → MAL-F-P04 → MAL-F-P06 → MAL-F-P07 → MAL-F-P09 → SUR-F-P03 → X-F-P04 → SUR-N-P03 → MAL-N-P01
Clinician assesses, LIS verifies, clinician reviews case; local outbox commits with source; national surveillance owner accepts authorised minimum record and programme projection updates.
**Exceptions/compensation:** Network outage queues locally; urgent clinical/reporting fallback not dependent on OHN. Never infer diagnosis from fever or unrelated positive test.
**Acceptance:** W-M01-T

### W-M02 — Amended lab result and corrected count
**Page sequence:** MAL-F-P04 → MAL-F-P06 → SUR-F-P04 → X-F-P04 → SUR-N-P04 → MAL-N-P11
Lab signs new source revision and supersedes old; clinician sees correction task; case classification reassessed; retract previous contribution and recalculate period; publish correction if already submitted.
**Exceptions/compensation:** Old result stays immutable; out-of-order revision waits or fetches missing predecessor; accepted final report superseded by approved new revision.
**Acceptance:** W-M02-T

### W-M03 — Severe case and referral follow-up
**Page sequence:** MAL-F-P02 → MAL-F-P08 → MAL-F-P09 → SUR-F-P09
Danger signs trigger urgent clinician action; admission/referral owner sends minimum transfer; receiving facility acknowledges receipt and outcome separately; originating clinician follows up.
**Exceptions/compensation:** Missing acknowledgement escalates; payment or exchange cannot block emergency stabilisation; unknown outcome retained.
**Acceptance:** W-M03-T

### W-M04 — Prevention campaign and commodity flow
**Page sequence:** MAL-N-P06 → MAL-F-P12 → MAL-F-P13 → MAL-N-P07 → MAL-N-P08
Programme authority publishes approved round; local worker records actual delivery and stock source; verify recipient/round and quantity; national reconciles targets and supply.
**Exceptions/compensation:** No duplicate intervention, incompatible units or expired products counted; adverse event uses clinical referral.
**Acceptance:** W-M04-T

### W-M05 — Pregnancy and immunisation programme
**Page sequence:** MAL-F-P10 → MAL-F-P11 → MAL-F-P14 → MAL-N-P11
Existing ANC/immunisation record creates linked intervention; record eligibility, delivery, refusal/defer and adverse events; report approved aggregate.
**Exceptions/compensation:** Country-approved schedules only; no algorithmic dose recommendation from incomplete record.
**Acceptance:** W-M05-T

### W-M06 — Efficacy, resistance and programme budgeting
**Page sequence:** MAL-N-P09 → MAL-N-P10 → FIN-N-P04 → FIN-N-P13
Import authorised research/entomology measures; approve lineage; link programme targets and financing authority allocation; evaluate variance.
**Exceptions/compensation:** Keep operational and research purposes separate; projections carry uncertainty; no invented causal result.
**Acceptance:** W-M06-T

### W-U01 — CSU beneficiary enrolment and eligibility
**Page sequence:** UHC-F-P02 → UHC-F-P03 → UHC-N-P04 → UHC-N-P05 → UHC-F-P04
Reuse local patient identity; query national scheme; submit assisted application only where delegated; authoritative decision returned; evaluate on service date.
**Exceptions/compensation:** Existing national registry wins; provisional identity or pending application is not active membership.
**Acceptance:** W-U01-T

### W-U02 — Covered/partial service and shared cap
**Page sequence:** UHC-F-P04 → UHC-F-P05 → UHC-F-P06 → UHC-F-P07 → UHC-F-P08 → UHC-N-P06 → FIN-F-P06
Coverage check -> approved quote -> atomic payer reservation -> local care -> actual service consumption -> claim line; release unused quantities.
**Exceptions/compensation:** Concurrent last benefit cannot be consumed twice; timeout unknown; emergency bypass; no automatic liability reallocation.
**Acceptance:** W-U02-T

### W-U03 — Contributions, renewal and subsidy
**Page sequence:** UHC-F-P09 → UHC-N-P08 → UHC-F-P10 → UHC-N-P09 → UHC-N-P05
Apply approved subsidy decision and sponsor allocation; collect authorised contribution; reconcile confirmed receipt; authority updates effective membership.
**Exceptions/compensation:** Pending/failed/reversed receipt not valid renewal; correct payment and coverage separately.
**Acceptance:** W-U03-T

### W-U04 — Complaint and appeal
**Page sequence:** UHC-F-P11 → UHC-N-P10 → UHC-N-P05 → FIN-F-P07
Explain decision, log complaint; independent review uses service-date policy; issue remedy and notification; verify implementation.
**Exceptions/compensation:** No retaliation or care denial; original maker cannot decide own appeal; keep prior decision history.
**Acceptance:** W-U04-T

### W-U05 — National equity and service coverage
**Page sequence:** UHC-F-P12 → UHC-N-P11 → UHC-N-P12
Combine approved routine service, readiness and representative survey data; run defined methodology; publish disaggregated approved series.
**Exceptions/compensation:** Claims-only figures labelled operational proxy; never claim SDG 3.8.1 or 3.8.2 from enrolment or invoices alone.
**Acceptance:** W-U05-T

### W-F01 — Hospital invoice, payer claim and remittance
**Page sequence:** FIN-F-P02 → FIN-F-P03 → FIN-F-P04 → FIN-F-P05 → FIN-F-P06 → FIN-N-P07 → FIN-N-P08 → FIN-N-P10 → FIN-N-P11 → FIN-F-P09
Actual service generates one charge, invoice and split; submit claim; payer adjudicates; finance creates obligation and independent release; bank confirms settlement; facility posts matched receipt.
**Exceptions/compensation:** Denied/disputed/partially paid separate; instruction release never equals payment; timeout status query before retry.
**Acceptance:** W-F01-T

### W-F02 — Refund, reversal and recovery
**Page sequence:** FIN-F-P10 → FIN-N-P11 → FIN-N-P12 → FIN-F-P09
Check net settled balance and original allocation; approve reversal/refund; await operator confirmation; post compensating journals and adjust entitlement through owner.
**Exceptions/compensation:** Cannot refund pending or overpaid amount beyond authorised net; bank reversal reopens payable; no destructive edits.
**Acceptance:** W-F02-T

### W-F03 — Fund revenue, appropriation and grant restrictions
**Page sequence:** FIN-N-P02 → FIN-N-P03 → FIN-N-P04 → FIN-N-P13 → FIN-N-P12
Approve fund restrictions; distinguish pledge vs receipt; allocate appropriation, reserve/commit and expense; post journals; reconcile grant milestone and restrictions.
**Exceptions/compensation:** Concurrent reservation cannot overspend budget; no duplicate donor charging; fiscal basis and chart approved before posting.
**Acceptance:** W-F03-T

### W-F04 — Provider contracting, capitation and purchasing
**Page sequence:** FIN-N-P05 → FIN-N-P06 → FIN-N-P08 → FIN-N-P09 → FIN-N-P10 → FIN-N-P11
Activate effective provider contract, freeze attributed roster/rates, calculate approved obligation, verify destination and release independently, reconcile treasury evidence.
**Exceptions/compensation:** New bank destination cannot change existing instruction; capitation duplicate person-period caught; no unapproved risk formula.
**Acceptance:** W-F04-T

### W-F05 — Facility close and national health accounts
**Page sequence:** FIN-F-P12 → FIN-F-P11 → FIN-F-P13 → FIN-N-P14 → FIN-N-P16
Close cash session and reconcile accounting; map eligible expenditures; apply SHA 2011 classification and perimeter eliminations; publish reviewed totals.
**Exceptions/compensation:** No double counting transfers, cash/accrual, currency or capital/current expenditure; unknown codes quarantined.
**Acceptance:** W-F05-T

### W-S01 — Immediate notifiable event
**Page sequence:** SUR-F-P02 → SUR-F-P03 → X-F-P04 → SUR-N-P03 → SUR-N-P06
Approved code/test/event triggers local task; verify minimum case notification; transmit under approved reporting purpose; receipt and national alert review.
**Exceptions/compensation:** Unknown legal route/policy requires approved fallback and escalation; never silently suppress statutory reporting or expose full chart.
**Acceptance:** W-S01-T

### W-S02 — Outbreak incident and response
**Page sequence:** SUR-N-P06 → SUR-N-P07 → SUR-N-P08 → SUR-F-P07 → SUR-N-P11 → SUR-N-P13
Officer reviews alert, competent authority verifies/declares; assigns district/facility tasks; tracks samples, resources, communication and after-action closure.
**Exceptions/compensation:** Alert is not outbreak; response deadlines escalate; only designated authority declares/releases public message.
**Acceptance:** W-S02-T

### W-S03 — Community and One Health signals/contact follow-up
**Page sequence:** SUR-F-P06 → SUR-N-P10 → SUR-N-P09 → SUR-F-P08
Receive minimal unverified signal; verify and assign incident; approve contact monitoring scope; close or transfer authorised contact task.
**Exceptions/compensation:** No patient linkage inferred from area; rumours and verified cases separate; restricted contact access and purge policy.
**Acceptance:** W-S03-T

### W-S04 — Weekly/periodic zero, missing and revised reports
**Page sequence:** SUR-N-P05 → SUR-F-P10 → SUR-N-P12 → SUR-N-P13 → SUR-F-P11
Expected roster and deadlines; produce explicit zero only from complete validated source; approve report; receiver acknowledges; correct late data as new version.
**Exceptions/compensation:** Missing/truncated feed is partial or missing not zero; single reporting route per recipient and dataset.
**Acceptance:** W-S04-T

### W-X01 — Facility onboarding and policy distribution
**Page sequence:** X-N-P01 → X-N-P02 → X-N-P03 → X-F-P01 → X-F-P02 → X-F-P03
Confirm authorised source and recipient, signing trust, approved policy/mapping; run synthetic contract test; stage signed package and activate by effective date.
**Exceptions/compensation:** Invalid credential, unapproved purpose, mapping or incompatible pack prevents exchange only, not local care.
**Acceptance:** W-X01-T

### W-X02 — Durable delivery, retry and reconciliation
**Page sequence:** X-F-P04 → X-N-P04 → X-N-P05 → X-F-P05 → X-F-P06 → X-N-P07 → X-F-P07
Commit source + outbox atomically; sender retries same immutable ID; receiver commits inbox + effect + receipt; sender acknowledges; reconcile watermark/receipts.
**Exceptions/compensation:** Duplicate replay no effect, changed digest conflict, sequence gap quarantine, expired consent recheck; receiver outage leaves queued.
**Acceptance:** W-X02-T

### W-X03 — Identity and authority cutover
**Page sequence:** X-F-P08 → X-N-P02 → X-N-P07 → X-F-P07
Review identity evidence, map namespace; freeze old writer, checkpoint, transfer verified delta, reconcile, increase epoch, route writes to new authority.
**Exceptions/compensation:** Never dual write; rollback requires post-cutover delta reconciliation and higher fencing epoch; merge/unmerge reprojects cases and benefits.
**Acceptance:** W-X03-T

### W-X04 — Privacy request and incident handling
**Page sequence:** X-F-P02 → X-N-P08 → X-F-P05 → X-N-P07
Review legal basis and purpose; block unauthorised disclosure; manage request, retention/hold or incident; notify authorised controller and downstream as required.
**Exceptions/compensation:** Statutory/legal retention protected; backup restore re-applies tombstones and holds; no unbounded PHI logging.
**Acceptance:** W-X04-T

## 9. Lifecycle and state transition rules
### ClinicalEvidence
Initial: `draft`
- draft -> verified [authorised laboratory/clinician]
- verified -> superseded [signed new revision]
- verified -> entered_in_error [authorised correction]
**Invariant:** Only effective verified evidence contributes; retain history and responsible clinician acknowledgement.

### CaseEpisode
Initial: `candidate`
- candidate -> under_review
- under_review -> suspected|confirmed|discarded|indeterminate [approved policy and review]
- suspected|confirmed|discarded|indeterminate -> under_review [new evidence]
- any effective -> superseded [revision or reviewed merge]
**Invariant:** These are engineering state labels; national case classification and recurrence policy comes from approved pack.

### Notification
Initial: `draft`
- draft -> validated -> queued -> received -> applied
- received -> rejected|quarantined
- applied -> superseded [new notification version]
**Invariant:** Immediate legal reporting uses approved fallback if unavailable.

### Alert
Initial: `open`
- open -> acknowledged -> investigating
- investigating -> dismissed|escalated
- escalated -> linked_incident
- linked_incident -> closed [review]
- closed -> investigating [new evidence]
**Invariant:** Alert does not establish an outbreak.

### Incident
Initial: `suspected`
- suspected -> verified|dismissed
- verified -> declared [competent authority]
- declared -> responding -> monitoring -> closed [independent closure]
- closed -> responding [authorised reopening]
**Invariant:** State and official declaration policy explicitly approved; task evidence mandatory.

### Report
Initial: `draft`
- draft -> validated -> approved -> queued -> received -> accepted
- received -> rejected
- accepted -> superseded [approved revised report]
**Invariant:** Completeness orthogonal: missing/partial/complete/explicit_zero/withheld/not_applicable; no final complete for truncated source.

### Membership
Initial: `application_pending`
- application_pending -> under_review -> approved|declined
- approved -> active [effective date and authority]
- active -> suspended|expired|deceased|disputed
- suspended|expired|disputed -> active [approved review/renewal]
- declined -> under_review [appeal]
**Invariant:** Eligibility based on effective status; no local manufacture of official membership.

### Eligibility
Initial: `pending`
- pending -> covered|partial|not_covered|unknown
- covered|partial|not_covered -> expired [freshness]
- unknown|expired -> pending [requery]
**Invariant:** No eligibility answer means unknown, not denied; historical proof distinct.

### Reservation
Initial: `requested`
- requested -> reserved|denied|unknown
- reserved -> consumed|released|expired
- consumed -> partially_reversed|reversed [verified original line]
- partially_reversed -> reversed [remaining balance]
**Invariant:** Lock cap, remaining balance nonnegative; no duplicate release or consumption.

### Claim
Initial: `draft`
- draft -> submitted -> acknowledged -> under_review
- under_review -> pended|adjudicated|denied
- pended -> under_review
- adjudicated|denied -> appealed
- appealed -> upheld|overturned
- overturned -> under_review [new round]
**Invariant:** Reuse existing payer contract states via compatibility mapping. Claim decision and settlement separate.

### PaymentInstruction
Initial: `prepared`
- prepared -> approved -> released
- released -> pending|unknown|confirmed|failed
- unknown|pending -> confirmed|failed [status query]
- confirmed -> partially_settled|settled [verified amount]
- partially_settled -> settled|reversed
- settled -> reversed [verified operator reversal]
- settled|reversed -> reconciled [ledger/statement]
**Invariant:** Independent approval and verified provider evidence; preserve separate reconciliation and settlement status in storage.

### Journal
Initial: `draft`
- draft -> validated -> approved -> posted
- posted -> reversed [compensating entry]
**Invariant:** Balanced immutable debit/credit, unique business posting ID, period and fund restrictions.

### Exchange
Initial: `committed_local`
- committed_local -> queued -> transmitting -> received
- transmitting -> retry_scheduled|unknown
- received -> applied|rejected|quarantined
- retry_scheduled|unknown -> transmitting
- quarantined -> queued [approved redrive]
- applied -> reconciled
**Invariant:** No transport-only completion; immutable ID+digest, monotonic revision, ack and watermark.

## 10. Canonical data model and storage constraints
Every record has scoped opaque reference, owner namespace, version, effective/recorded timestamps, provenance, retention classification and audit receipt. Existing owner aggregate storage remains authoritative. New migrations additive, no destructive rollback. Detailed ERD/Flyway DDL generated only after repository reconciliation.
| Entity | Authority | Unique key | Core fields | Invariants |
|---|---|---|---|---|
| SourceEvidence | MEDICURIA signed EMR/LIS; external source | source_namespace + source_record_ref + source_version unique | patient/encounter, test code/system/method/specimen, result/verification status, clinical time, signature, supersedes | Immutable revisions; effective pointer only |
| CaseEpisode | shared surveillance authority | jurisdiction+condition+episode_ref; source evidence link unique per version | patient linkage/provisional subject, policy version, onset, classification, geography, outcome | Versioned classification; recompute projections; no duplicate source/episode truth |
| ReportRevision | designated report publisher | recipient+dataset+org unit+period+revision | watermark, indicator/mapping versions, cells, completeness, approval, receipt | Immutable snapshot, previous revision superseded |
| ProgrammePack | approved authority | jurisdiction+programme+version | rule refs, case definitions, clinical approvals, effective interval, signature | One effective version per scope and interval; no synthetic in production |
| InterventionDelivery | local delivery owner | campaign+round+recipient key+intervention+approved exception | quantity/unit, lot, delivery status, service source, eligibility | Verified event; reconcile stock, duplicate review |
| Membership | CSU/designated scheme | issuer+membership ID; effective membership scope uniqueness | person link, category, interval, status, application/decision/evidence | No fabricated national ID; history preserved |
| BenefitReservation | payer entitlement authority | reservation ref; unique service line/cap/operation | cap scope, reserved/consumed/released/reversed, expiry, currency or unit, version | Atomic lock, no negative or double consumption |
| Claim | OHN-51/designated payer; facility draft owner | provider+payer+provider claim ref+revision; fingerprint duplicate guard | line items, service dates, policy/eligibility/preauth, decision and appeal | No competing adjudication; settlement separate |
| Fund/Budget | designated financing authority | fund+fiscal period+budget line+version | restriction, allocated, reserved, consumed, revisions, currency | Atomic nonnegative remaining appropriation |
| PaymentInstruction | finance/treasury | instruction ref and unique external provider reference | obligation refs, payee version, amount, currency, state, approval, status query | Maker/checker, no resubmit unknown before query |
| Settlement | licensed provider/treasury + reconciliation owner | provider+external transaction ID+revision | instruction, amount, currency, value date, status, evidence, reversal of | Immutable financial facts; reconciliation and settlement separate |
| JournalEntry | hospital ledger or fund ledger by entity | entity+source transaction+posting template+version | period, balanced debit/credit lines, currency, fund, reverses, approval | No cross-ledger direct writes; compensating entry only |
| OutbreakIncident | authorised surveillance authority | incident ref and unique linked alert decision | condition, geography, severity, authority, state, tasks, evidence | Official declaration/closure not automatic |
| ExchangeMessage/Receipt | sender outbox, receiver inbox | sender namespace+event_id; digest match; per aggregate version fence | policy, purpose, authority epoch, timestamps, outcome, watermarks | At least once delivery; exactly once business effect, immutable payload |

## 11. Exchange contracts and reporting
### Envelope and receipt
```json
{
  "schema_version": "1.0.0",
  "event_id": "UUID, immutable",
  "event_type": "governed versioned type",
  "source_system": "issuer-qualified namespace",
  "source_record_ref": "opaque source ref",
  "aggregate_type": "governed code",
  "aggregate_ref": "opaque scoped ID",
  "aggregate_version": "positive monotonic integer",
  "supersedes_event_id": "optional original event UUID",
  "operation": "upsert|correct|retract",
  "tenant_ref": "UUID from sender registration",
  "jurisdiction_ref": "UUID",
  "facility_ref": "UUID where applicable",
  "authority_epoch": "positive integer",
  "purpose": "approved processing code",
  "legal_basis_ref": "approved policy reference",
  "policy_version": "approved pack reference",
  "observed_at": "RFC3339 offset",
  "recorded_at": "RFC3339 offset",
  "correlation_id": "UUID",
  "causation_id": "optional UUID",
  "payload_digest": "SHA-256 canonical payload digest",
  "signature_ref": "key id or signed detached signature metadata",
  "payload": "strict dataset-specific minimum schema, not unrestricted chart"
}
```
```json
{
  "event_id": "UUID",
  "source_namespace": "string",
  "digest": "sha256",
  "receipt_id": "UUID",
  "receiver": "registered recipient",
  "status": "received|applied|duplicate|rejected|quarantined|reconciled",
  "applied_version": "positive integer or null",
  "reason_code": "governed failure code or null",
  "retryable": "boolean",
  "received_at": "RFC3339",
  "applied_at": "RFC3339 or null",
  "receiver_watermark": "opaque",
  "correlation_id": "UUID"
}
```
### Proposed exchange APIs
- `POST /api/health-exchange/v1/events` — Submit validated single envelope or bounded approved batch; 202 durable receipt; receiver inbox unique sender/event_id.
- `GET /api/health-exchange/v1/receipts/{event_id}` — Authenticated sender polls business status.
- `GET /api/health-exchange/v1/feedback` — Scope-filtered cursor stream of decisions/tasks/corrections and signed policy updates.
- `POST /api/health-exchange/v1/feedback/{message_id}/ack` — Idempotent applied/refused receipt, not clinical acceptance.
- `POST /api/health-exchange/v1/reconciliation` — Compare scoped dataset/period source and receiver watermarks, IDs and versions; sign reconciliation result.

### Errors
- 400: malformed
- 401: unauthenticated
- 403: denied
- 404: not found or concealed foreign scope
- 409: version_conflict|idempotency_conflict|authority_epoch_conflict|sequence_gap
- 422: invalid_field|unknown_code|policy_not_configured
- 429: rate_limited with Retry-After
- 503: dependency_unavailable|provider_unavailable; retry only permitted operations

### Dataset event contracts
**clinical.diagnostic.verified.v1 / corrected.v1** — source: MEDICURIA LIS; minimum fields: result_ref, result_version, order_ref, patient_link_ref if authorised, facility_ref, test code/system/version, method, specimen, organism, interpretation, status, observed_at, supersedes. Destination: Clinician task, surveillance engine; FHIR Observation/DiagnosticReport with Provenance; no unrestricted report text.

**surveillance.case.revised.v1** — source: Shared case authority; minimum fields: case_ref, episode_ref, classification, condition_code, definition_version, evidence_refs, onset_at, reporting_area, residence/exposure if permitted, old/new aggregate attribution, supersedes. Destination: OHN-56/66 and malaria programme projection; approved FHIR Condition/Observation or approved IDSR schema.

**programme.intervention.recorded.v1** — source: MEDICURIA ANC/immunisation/campaign; minimum fields: intervention_ref, programme, campaign_round, recipient_ref if authorised, product code, quantity/unit, lot if required, delivery status/time, policy version. Destination: OHN-63; FHIR Immunization/Procedure as applicable.

**report.snapshot.approved.v1 / revised.v1** — source: Reporting owner; minimum fields: dataset, org_unit, period, report_key, revision, indicator definitions, cells numerator/denominator/value, completeness, suppression, watermark, approval_ref. Destination: OHN-29 or direct approved DHIS2/HMIS path; aggregate-only default.

**coverage.eligibility.decided.v1** — source: CSU/payer via OHN-30/64; minimum fields: inquiry_ref, scheme_ref, member_ref, service date, package version, decision, service line restrictions, expiry, reason codes. Destination: MEDICURIA eligibility/financial worklist; FHIR CoverageEligibilityResponse.

**coverage.reservation.changed.v1** — source: Entitlement owner; minimum fields: reservation_ref, service_line_ref, quantity, state, expiry, version, reversal_ref. Destination: MEDICURIA payer allocation; no independent local national cap update.

**claims.claim.submitted.v1 / adjudicated.v1** — source: Provider then OHN-51/payer; minimum fields: claim_ref, revision, provider, payer, service date, line refs/code/quantity/amount, currency, eligibility/preauth references, decision/reason, approved amount. Destination: Claim/ClaimResponse, scoped attachments only.

**finance.settlement.confirmed.v1 / reversed.v1** — source: Authorised finance/treasury; minimum fields: instruction_ref, external_txn_ref, claim/obligation refs, settled amount, currency, value date, status, remittance_ref, reversal_of. Destination: MEDICURIA accounting reconciliation; FHIR PaymentReconciliation/PaymentNotice as applicable, no bank credentials.

**surveillance.task.assigned.v1 / feedback.v1** — source: District/national authority; minimum fields: task_ref, condition, incident_ref, assigned org, due_at, purpose, minimum evidence ref, action code. Destination: MEDICURIA responsible worklist; FHIR Task where governed.

**policy.pack.published.v1** — source: Approved policy authority; minimum fields: pack_ref, version, effective_from/to, jurisdiction, signature_ref, approval_refs, compatibility_range, digest. Destination: Facility policy staging; never activate unsigned or synthetic in production.

## 12. Financial accounting and care gate
Examples use an illustrative accrual approach. Approval of actual chart, SYSCOHADA/public-finance requirements, scheme/treasury policy and cash/accrual basis is mandatory; no accounting advice or asserted certification.
| Event | Illustrative posting | Condition |
|---|---|---|
| Provider service invoiced | DR payer/patient receivables (allocated); CR healthcare service revenue | Actual invoiced service; approved accrual basis only; no cash implied. |
| Verified patient receipt | DR cash/bank/PSP clearing as appropriate; CR patient receivable | Verified collection and allocation; pending not cash. |
| Payer allowed amount differs | DR/CR approved contractual adjustment account; offset payer receivable | Adjust only with approved contract/accounting rules; no automatic patient liability. |
| Payer settlement received | DR bank/clearing; CR payer receivable | Verified statement plus remittance; partial leaves remainder. |
| Fund receives contribution or grant cash | DR bank; CR contribution/grant revenue or restricted liability per approved basis | Pledge tracked separately; classification determined by accounting authority. |
| Fund recognises approved provider obligation | DR covered service expense; CR provider payable | Budget reservation consumed separately; one obligation per claim/contract key. |
| Fund confirms disbursement | DR provider payable; CR bank/clearing | Confirmed settlement, not batch release; reconcile statement. |
| Refund or bank reversal | Compensating entry against original posting and applicable receivable/payable/clearing | Independent approval and confirmed reversal; no destructive edit. |
| Intra-fund/provider transfer in consolidation | Eliminate reciprocal internal transfer entries in consolidation projection | Not final health consumption; preserve underlying books and elimination evidence. |

### Access decision table
| Situation | Clinical decision | Financial action |
|---|---|---|
| Emergency / uncertain identity | Immediate stabilisation | Record provisional identity and financial follow-up separately |
| Routine paid | Existing approved check-in rule | Confirm receipt and allocation |
| Routine covered | Follow approved guarantee/payer-allocation policy | Record coverage proof and reserve if required |
| Partial coverage | Approved policy; never delay emergency | Show authorised split; resolve unpaid remainder |
| Unknown/offline payer | Safety screening; apply approved downtime/hardship exception | Mark unknown, queue requery; no automatic uninsured or debt |
| Denial/dispute/refund | Clinical necessity handled separately | Review appeal, liability and approved remedy |

## 13. Indicators and report catalogue
Every report carries dataset, version, period, organisation/geography, numerator/denominator source, completeness, provenance, approval and recipient receipt. Exports CSV/PDF where authorised, formula injection guard, safe disclosure. No missing = zero.
| Domain | Indicator/report | Definition | Guardrail |
|---|---|---|---|
| MAL | Confirmed episodes | Count effective confirmed episode IDs under approved case definition and recurrence policy. | Episode owner; definition version, period, age, sex and geography; separate facility vs residence. |
| MAL | Suspected cases tested | Eligible suspected cases receiving qualifying test / eligible suspected cases x 100. | Approved indicator inclusion and eligible test method; denominator zero -> N/A. |
| MAL | Test positivity | Qualifying positive tests / qualifying tests with valid result x100, separate RDT and microscopy if approved. | Do not confuse tests with cases; amended/retracted results recompute. |
| MAL | Incidence | Confirmed episodes / approved population at risk x approved scaling factor (e.g. 1,000). | Versioned population denominator; no inferred catchment from patients seen. |
| MAL | Malaria mortality and case fatality | Verified malaria-attributed deaths; case fatality denominator governed by same case cohort. | Attribution clinician/authority validated; unknown deaths separate. |
| MAL | Prevention coverage | Verified eligible delivered interventions / approved target population or doses due. | By round, method and target version; do not silently cap at 100%. |
| MAL | Stockout days | Days out of usable stock for approved product/location in complete stock series. | Lot, expiry, pack size, snapshot age; missing stock not zero. |
| SUR | Notification timeliness | Notifications received before configured deadline / notifications due. | Record onset, event observation, recorded and received times; missing due explicitly. |
| SUR | Reporting completeness | Reports meeting approved completeness criteria / expected reporting facility-periods. | Effective roster and calendar; zero complete differs from missing. |
| SUR | Outbreak response performance | Investigations and response tasks completed within approved target / due tasks; time-to-acknowledgement. | Suspected signal and declared incident separate; missing timestamps excluded/flagged. |
| UHC | Operational enrolment/coverage | Active authoritative memberships / approved population denominator, as of effective date. | Not SDG 3.8.1; de-duplicate across scheme if permitted. |
| UHC | Service utilisation / denial | Covered services delivered and denied/partial/unknown eligibility and claims by approved denominator. | Service, access and financial decision distinct; report equity only safely. |
| UHC | SDG 3.8.1 service coverage index | Use official current methodology and approved tracer data, not enrolment or claims alone. | Official methodology, population data, completeness and independent validation. |
| UHC | SDG 3.8.2 financial hardship | Use revised official definition, household survey and weights (2025 framework), not patient invoices alone. | Pin methodology and test vectors; historical series explicitly versioned; privacy-protected survey workspace. |
| FIN | Budget execution | Approved consumed appropriation / effective available allocation, separate commitments and cash. | Same currency, fiscal period, fund, accounting basis. |
| FIN | Reimbursement turnaround | Time from accepted claim to verified settlement; report median, p90, outstanding and partial. | Do not use release timestamp as paid; denominators and censoring defined. |
| FIN | Out-of-pocket spending | Verified household/patient paid amounts within approved SHA boundary; adjusted refunds. | Facility operational proxy distinct from nationally representative hardship. |
| FIN | Health expenditure by SHA | Approved classified final expenditure by HC/HP/HF and other dimensions; consolidate and eliminate transfers. | Map period/basis/currency, residuals and revision; independently reviewed. |

## 14. Previous audit findings carried forward
These findings remain implementation-open; no fix is claimed by writing a specification.
### A01 — OHN-56 (P0)
Condition matching uses reportType and interpretation; does not match pathogen/test identifiers in the inspected sync method.
**Required fix:** Implement approved analyte/method/specimen and diagnosis-code-system/value-set matching; reject unrelated positive tests and retain classification version.

### A02 — OHN-56 (P0)
Report-group conflict-ignore insert prevents duplicate additions but no retraction of old positive contribution is visible in sync when a corrected result is negative.
**Required fix:** Append immutable evidence revisions with supersession/retraction; rebuild affected episode, area, time bucket and alert; corrections propagate to reports.

### A03 — OHN-56 (P0)
Distinct patient per condition, area and week is the current count; this is not a validated incident episode definition.
**Required fix:** Adopt programme-specific episode window and dedup rules; maintain unique patient, episode and test count separately; do not infer recurrence from timing alone.

### A04 — OHN-56 (P0)
Page cap increments pages_truncated and the run can be recorded completed; refused diagnoses are skipped and counted.
**Required fix:** Make completeness and denominator coverage explicit; resume from durable watermark; never publish final national counts from incomplete/denied input without authorised exception and disclosure.

### A05 — OHN-56 (P1)
Alert updates are triggered by newly inserted cases; policy/area edits and correction-only changes require explicit recomputation.
**Required fix:** Introduce reproducible calculation runs, configuration versions and correction-aware alert history; retain investigation and acknowledgement.

### A06 — OHN-56 (P0)
DEMO-MAL B54 and synthetic threshold are not a validated malaria definition.
**Required fix:** Production activation blocks demo records; require approved case definition, geography, validity and test rules.

### A07 — OHN-55 (P1)
Java programme codes fixed to hypertension, diabetes, HIV and TB.
**Required fix:** Generalise catalogue using additive migration and policy-bound profiles; preserve existing code compatibility and HIV/TB protections.

### A08 — OHN-55/56 (P0)
HIV/TB care programmes and registries are segmented; a reusable engine could accidentally broaden access.
**Required fix:** Keep sensitivity on each programme/resource and server-enforced legal purpose, care-team and jurisdiction rules; no generic bypass.

### A09 — OHN-29 (P0)
Six dependency interfaces exist; documented live integration is unverified and older reference lacks DHIS2 transport. Java ports cannot prove live submission.
**Required fix:** Implement version-pinned DHIS2 adapter and governed indicator calculation, mapping, validation, receipt and correction; execute conformance against test endpoint.

### A10 — OHN-29/56 (P1)
Disclosure controls use suppression; older reporting runbook notes differencing risks and incomplete automated scheduling.
**Required fix:** Review secondary suppression, intersecting filters and release cohorts; add report scheduler, reviewer queue and controlled exports.

### A11 — OHN-30 (P0)
Coverage is an eligibility exchange, not national enrolment or benefit adjudication authority; field encryption and payer credentials required.
**Required fix:** Implement UHC scheme adapter as authoritative source where delegated; preserve unknown vs ineligible vs pending; separate identity and coverage.

### A12 — OHN-51 (P0)
Payment batch release with a reference marks claims paid; evidence of independent settlement is not required in the documented state model.
**Required fix:** Preserve approved amounts but add release/settlement/reconciliation distinction with operator/treasury evidence and reversal handling; no invented payment confirmations.

### A13 — OHN-58 (P0)
Older module doc says mobile money sandbox only; Java runbook now describes MTN and Orange live adapters with enablement and reconciliation controls.
**Required fix:** Do not rebuild adapters; inspect and certify Java implementation with merchant/processor, test callback verification and settlement; no production mode override.

### A14 — OHN-30/51/58 (P1)
Mutuelle eligibility is exposed by OHN-58; older doc records missing linkage to claims through OHN-30.
**Required fix:** Verify current route and add source adapter if missing. One benefit decision and one payment owner per scheme.

### A15 — OHN-58 (P1)
Pharmacy stock snapshots and authenticity checks are not national commodity logistics; stock feed freshness matters.
**Required fix:** Integrate LMIS, procurement and MEDICATRA batch/recall references; distinguish facility stock from national distribution; no replacement of warehouse ledger.

### A16 — OHN-20/55/56/58 (P0)
Real-patient, legal and operational authorisations remain separate; service credentials still reference development keys in runbooks.
**Required fix:** Production identity, key custody, privacy assessment, legal basis and country policy sign-off; remove synthetic paths and dev credentials.

### A17 — OHN-55/56/29 (P1)
Clinical programmes, public-health counts and aggregate reporting are separate; no reviewed national programme master definition was found.
**Required fix:** Add programme master and intervention domain; version indicator semantics; bridge existing systems rather than cloning clinical records.

### A18 — OHN-30/51/58 (P1)
Dedicated UHC beneficiary administration, national fund allocation and SHA accounts were not found in targeted searches.
**Required fix:** Add scheme and financial programme domains; verify repository-wide symbol/module inventory before naming/creating modules.

### A19 — OHN-61 (P0)
Triage payment gating must not confuse coverage or claim approval with cash settlement or block emergency care.
**Required fix:** Eligibility and benefit guarantee may satisfy a configured non-emergency payment gate only with explicit signed policy and receipt; emergency bypass always works.

### A20 — All (P1)
Source and runbooks are not evidence of production health, browser acceptance or successful tests run in this audit.
**Required fix:** Run CI, authenticated staging flows, live-adapter contract checks and restore/replay; label all evidence by commit, environment and test result.

## 15. Second-pass gap amendment traceability
### GAP-01 — Architecture (P0)
Standalone composition is described but not enumerated per product. Local or external adapters are alternatives, not an executable dependency graph.
**Amendment:** Define mandatory/optional dependencies, supported adapter combinations, boot order, credentials, local minimal capabilities and a supported standalone deployment bill of materials. For each mode, bind each port to exactly one authority; block incomplete startup for affected functions.
**Controls:** C01. **Pages:** X-F-P01, X-N-P01. **Test:** GAP-01-VERIFY.
**Expected:** No hidden OHN calls, no runtime fake, no invented result; optional dependency outage degrades only its declared feature.
Status: design addressed; executable evidence open.

### GAP-02 — Architecture (P0)
Single authority is an invariant but no atomic authority handoff/fencing protocol is specified. Restoring old routing after new writes could lose records.
**Amendment:** Use a versioned authority registry scoped by jurisdiction/scheme/dataset, fencing epochs, write freeze, final delta capture, checksums, transaction/outbox watermarks, reconciliation and signed cutover. Reverse cutover must replay/reconcile post-cutover changes or restore forward; never simply switch routing back.
**Controls:** C10. **Pages:** X-N-P02, X-N-P07. **Test:** GAP-02-VERIFY.
**Expected:** Old epoch writes rejected; every accepted write has one authoritative home and all references and balances reconcile.
Status: design addressed; executable evidence open.

### GAP-03 — Architecture (P0)
At-least-once delivery, replay and versioning are stated but consumer ordering and schema compatibility rules are not executable.
**Amendment:** Define event_id, source namespace, aggregate sequence, schema version, tenant, partition key, dedup key, retention, ordering gap detection, tombstone/correction semantics, replay authorisation, redrive and poison event quarantine. Keep published contracts backward-compatible; use per-aggregate version fences.
**Controls:** C09. **Pages:** X-F-P04, X-N-P05. **Test:** GAP-03-VERIFY.
**Expected:** No stale overwrite, missing-version gap surfaced, valid replay idempotent and incompatible message quarantined.
Status: design addressed; executable evidence open.

### GAP-04 — Architecture (P0)
A local minimal identity profile is proposed without a capability or data field contract for products operating without an MPI.
**Amendment:** Specify local subject, issuer-scoped identifier, provisional identity, matching/merge review, unmerge, unknown patient and transfer capabilities, delegated authority and offline temporary IDs. Define facility and staff registry equivalents; prohibit creating a parallel national Health ID.
**Controls:** C02. **Pages:** X-F-P08. **Test:** GAP-04-VERIFY.
**Expected:** No wrong-patient reattachment or lost provenance; clinical/financial records require explicit reassignment review where ambiguous.
Status: design addressed; executable evidence open.

### GAP-05 — Architecture (P0)
Role lists and broad invariants are not an operation-by-operation authorisation matrix.
**Amendment:** Create role/resource/action/purpose/tenant/facility/country/delegation matrix for APIs, UI, background workers, exports and webhooks; enforce at service and record query layers; audited deny by default. Include service-to-service identity and permission revocation.
**Controls:** C06. **Pages:** X-F-P02, X-N-P08. **Test:** GAP-05-VERIFY.
**Expected:** All denied accesses fail without sensitive inference; no bypass through exports, jobs or direct object IDs.
Status: design addressed; executable evidence open.

### GAP-06 — Architecture (P0)
Legal basis and retention are required but no data lifecycle schedule or legal-hold/erasure collision procedure is defined.
**Amendment:** Record controller, processor, purpose, classification, retention trigger and duration per data class and jurisdiction; distinguish clinical/statutory retention and legal hold from valid erasure; implement correction, export, deletion/pseudonymisation, cache purge, backup restoration handling and exception evidence.
**Controls:** C07. **Pages:** X-N-P08. **Test:** GAP-06-VERIFY.
**Expected:** Protected evidence retained where legally required; eligible data removed or pseudonymised and deletion rules replayed after restore.
Status: design addressed; executable evidence open.

### GAP-07 — Architecture (P0)
Encrypted offline queue and revocation are specified at a high level; device identity, key lifecycle and sync conflict rules lack precise definitions.
**Amendment:** Define device enrolment, user binding, encrypted per-user vault, credential expiry, offline privilege scope, maximum offline age, revocation on reconnect, lost-device procedure, signed operations with nonce/sequence, clock-skew handling, field-level conflict and safe queue purge.
**Controls:** C08. **Pages:** X-F-P04, UHC-F-P04. **Test:** GAP-07-VERIFY.
**Expected:** No stale privileged write accepted; data never silently discarded or overwritten; authorised conflicts enter review.
Status: design addressed; executable evidence open.

### GAP-08 — Architecture (P0)
Pilot load and recovery goals lack national workload envelopes, queue/backpressure limits and dependency-specific SLOs.
**Amendment:** Define workload models by deployment, ingestion peak/seasonality, large report generation, concurrent claims/payment batches, resource limits, timeout/retry budgets, circuit breakers, backpressure, dead-letter recovery, SLI/SLO and error budget. Benchmark approved national target separately; include storage, growth and cost assumptions.
**Controls:** C15. **Pages:** X-N-P07. **Test:** GAP-08-VERIFY.
**Expected:** Core clinical operations preserved, explicit stale/incomplete states, no data loss outside approved RPO; measured throughput and latency documented.
Status: design addressed; executable evidence open.

### GAP-09 — Architecture (P1)
API paths, entity names and screen descriptions remain candidates rather than complete executable contracts.
**Amendment:** Create OpenAPI schemas per operation (required fields, enums, constraints, pagination, errors, security, idempotency and examples), event JSON schemas, ERD/Flyway migration plans, UI screen and form inventory, role bindings and contract linting. Use generated SDKs and contract compatibility tests.
**Controls:** C16. **Pages:** X-F-P03. **Test:** GAP-09-VERIFY.
**Expected:** No ambiguous API action or undocumented state mutation; schema and compatibility tests pass.
Status: design addressed; executable evidence open.

### GAP-10 — Disease programmes (P0)
Case evidence is modelled, but test result interpretation, diagnostic episode grouping, uncertain evidence, delayed notification and case reclassification lack an executable decision table.
**Amendment:** Define country-pack state machine for suspected/tested/confirmed/invalid/discarded and other authority-approved classifications; require coded specimen, assay, organism, result/status, verification and source version. Specify precedence, contradictory evidence, correction/retraction, recurrence, transfers and patient merge/unmerge. Do not invent clinical thresholds.
**Controls:** C03, C04. **Pages:** MAL-F-P04, MAL-F-P06, SUR-N-P02. **Test:** GAP-10-VERIFY.
**Expected:** Only accepted episode transitions count; review unresolved evidence, retract old contributions and reproduce historical reporting.
Status: design addressed; executable evidence open.

### GAP-11 — Disease programmes (P0)
Facility reporting area, residence, infection origin and population-risk denominator are named, but attribution rules and nonresident/cross-border cases are not detailed.
**Amendment:** Separate service location, residence, exposure/origin and reporting jurisdiction; version boundary mappings and denominator series. Define handling of unmapped, displaced, migrant and imported cases; cross-border data exchange requires legal authorisation. Prevent summing incompatible geographic counts.
**Controls:** C02. **Pages:** MAL-N-P04. **Test:** GAP-11-VERIFY.
**Expected:** Unique national counts and district-specific indicators use approved attribution; unknown category explicit; corrections restate affected periods.
Status: design addressed; executable evidence open.

### GAP-12 — Disease programmes (P0)
Source completeness is addressed but no required reporting calendar, expected source register or late/missing reporting protocol is specified.
**Amendment:** Maintain expected facilities by effective dates, period calendar, zero-report versus missing report, partial/complete/corrected status, validation and escalation deadlines; detect missing feeds and source cursor truncation. Freeze publication snapshots, accept late submissions as revisions.
**Controls:** C05. **Pages:** SUR-F-P10, SUR-N-P05. **Test:** GAP-12-VERIFY.
**Expected:** Completeness denominator correct; missing never zero; late report creates a new traceable revision.
Status: design addressed; executable evidence open.

### GAP-13 — Disease programmes (P0)
Alert workflow lacks detailed incident ownership, escalation, acknowledgement SLA and cross-district deduplication.
**Amendment:** Create versioned alert/incident lifecycle, severity rules, assignments, acknowledgement/escalation policy, response tasks, evidence, closure approval and reopen rules; distinguish data-quality signal from suspected outbreak and confirmed event.
**Controls:** C04, C05. **Pages:** SUR-N-P06, SUR-N-P07, SUR-N-P11. **Test:** GAP-13-VERIFY.
**Expected:** Appropriate authorised escalation, no automatic outbreak declaration, linked incident and preserved correction history.
Status: design addressed; executable evidence open.

### GAP-14 — Disease programmes (P0)
Treatment/outcomes require a detailed continuity and safety workflow; MAL-06 has no explicit acceptance-test register link.
**Amendment:** Specify responsible clinician/facility, referral acknowledgement, handover, result correction notification and acknowledgement, transfer-in/out, treatment course references, follow-up, adverse event and death verification. Emergency escalation must not rely on a national dashboard.
**Controls:** C03, C12. **Pages:** MAL-F-P08, MAL-F-P09. **Test:** GAP-14-VERIFY.
**Expected:** Responsible care team receives/acknowledges correction; unresolved transfer escalates; unverified death does not count.
Status: design addressed; executable evidence open.

### GAP-15 — Disease programmes (P1)
Intervention planning lacks beneficiary eligibility/campaign round state machine and inventory-to-delivery reconciliation; no explicit acceptance-test register link.
**Amendment:** Define intervention types, approved eligibility/counter-indications where applicable, campaign target version, unique beneficiary/household/round key, stock issue/return/wastage, duplicate resolution, adverse-event referral and delivery verification. Country clinical schedules remain approved external inputs.
**Controls:** C03, C04. **Pages:** MAL-N-P06, MAL-F-P12. **Test:** GAP-15-VERIFY.
**Expected:** One verified delivery; physical supply reconciliation balances, refusals separate, coverage uses the approved denominator.
Status: design addressed; executable evidence open.

### GAP-16 — Disease programmes (P1)
Commodity monitoring references LMIS but lacks explicit unit-of-measure conversions, lot location, consumption denominator and redistribution/stockout workflow.
**Amendment:** Require product and pack-size/units mappings, location, lot, expiry, stock balance snapshot age, stockout duration and consumption source; model requisition/redistribution/recall follow-up without replacing LMIS inventory authority.
**Controls:** C03, C05. **Pages:** MAL-F-P13, MAL-N-P08. **Test:** GAP-16-VERIFY.
**Expected:** No false stock availability or duplicate consumption; conversion errors quarantined and recall task linked.
Status: design addressed; executable evidence open.

### GAP-17 — Disease programmes (P1)
Research, entomology, efficacy and forecast features are broad; MAL-09 and MAL-10 lack explicit acceptance-test register links.
**Amendment:** Define authorised study protocols, sampling unit, measures, assay/method/version, vector/resistance/geospatial lineage, uncertainty, missingness, forecast model validation and approval, programme plan-target-cost-revision trace. Keep research and operational data purposes separate.
**Controls:** C06, C05. **Pages:** MAL-N-P09, MAL-N-P10. **Test:** GAP-17-VERIFY.
**Expected:** No unsupported national inference; forecast clearly distinguished; costs and targets trace to approved evidence.
Status: design addressed; executable evidence open.

### GAP-18 — UHC (P0)
Beneficiary enrollment is outlined but identity exceptions, changes to households, death, retroactive status, duplicate scheme memberships and representative rights need a full lifecycle. No explicit acceptance-test register link.
**Amendment:** Define application/evidence/decision/membership state machines, effective and recorded dates, duplicates and appeals, newborns, minors, guardianship, migrants, provisional ID and deceased or disputed records. Define continuation of coverage during review only if authorised policy allows.
**Controls:** C02, C11. **Pages:** UHC-F-P03, UHC-N-P05. **Test:** GAP-18-VERIFY.
**Expected:** Issuer-scoped duplicate resolution; no silent deletion/exclusion; authorised exceptions and historical coverage reproducible.
Status: design addressed; executable evidence open.

### GAP-19 — UHC (P0)
Benefit caps, coordination of benefits and service use are stated but no concurrency-safe reservation/consumption/release model or precedence algorithm is specified.
**Amendment:** Define service-date policy evaluation; plan ordering and overlap rules approved by authority; atomic reservation with expiry, preauth, consumed/released/reversed states, cap restoration, claim-line association and verified adjustment. For shared cap concurrent requests use database transaction or authoritative payer reservation.
**Controls:** C11. **Pages:** UHC-F-P06, UHC-N-P06. **Test:** GAP-19-VERIFY.
**Expected:** No cap overspend; reservation release and subsequent entitlement balance exact; unknown payer state does not become denial.
Status: design addressed; executable evidence open.

### GAP-20 — UHC (P0)
Offline signed proof is allowed with restricted scope but final offline authorisation is prohibited; precise distinction is missing.
**Amendment:** Define proof as historical/non-binding unless approved explicitly limited guarantee policy permits it; issuer, audience, purpose, signature, expiry, revocation/freshness, offline scope and reconciliation. Separate check-in from financial authorisation. Emergencies bypass all financial gates.
**Controls:** C08, C11. **Pages:** UHC-F-P04, UHC-F-P07. **Test:** GAP-20-VERIFY.
**Expected:** No false live eligibility, no double allocation, emergency never blocked and review/guarantee states distinct.
Status: design addressed; executable evidence open.

### GAP-21 — UHC (P0)
Care-access workflow does not fully specify no-cash guarantees, partial coverage, payer failure, patient receipts and later claim denial/recovery. A19 is outside P1 explicit audit range.
**Amendment:** Add triage payment-gate decision table for emergency, covered, partly covered, self-pay, guarantee, unknown and approved hardship exception; preserve existing payment-first workflow for nonemergency unless authorised policy changes it. Prohibit insurer disputes delaying emergency care. Record financial liability separately and prohibit automatic patient recovery absent policy and due process. Move A19 to P1 prerequisite.
**Controls:** C12. **Pages:** UHC-F-P07. **Test:** GAP-21-VERIFY.
**Expected:** No emergency delay, no guarantee marked as cash, no unapproved debt transfer; existing payment workflows unaffected.
Status: design addressed; executable evidence open.

### GAP-22 — UHC (P1)
Subsidy, renewals, refunds, appeals and grievances need actionable case rules and no explicit acceptance-test register links.
**Amendment:** Define contribution periods, sponsor shares, waiver/reversal/refund handling and reconciliation; complaint lifecycle with independent reviewer, evidence access, SLA/escalation, communication, reopening and enforcement of overturned decision. No automatic suspension of medically necessary care.
**Controls:** C11, C13. **Pages:** UHC-N-P08, UHC-N-P10, UHC-N-P09. **Test:** GAP-22-VERIFY.
**Expected:** Historical decision retained; adjustments effective only under approved rules; appeal outcome propagates and is auditable.
Status: design addressed; executable evidence open.

### GAP-23 — UHC (P1)
Official UHC indicators are acknowledged but service readiness, representative survey data and equity denominator validation remain underspecified. UHC-09 lacks explicit acceptance-test register link.
**Amendment:** Create versioned official-method indicator catalogue, source weights/sample design/missingness, uncertainty, completeness, equity strata, service readiness and complaints/denied-care evidence; do not derive financial hardship or quality from claims alone. Pin official test vectors before publication.
**Controls:** C05, C06. **Pages:** UHC-N-P11, UHC-N-P12. **Test:** GAP-23-VERIFY.
**Expected:** Official indicator unavailable where evidence invalid; operational indicators labelled; authorised results reproduce reference vectors.
Status: design addressed; executable evidence open.

### GAP-24 — Finance (P0)
No exact budget and ledger transaction/posting matrix is defined for appropriation, warrants, commitment, release, invoice, accrual, payment, cancellation and refund. FIN-02 lacks explicit acceptance-test register link.
**Amendment:** Define fiscal basis, account mappings, event-to-debit/credit posting templates, budget vs cash vs liability invariants, fiscal close, prior-period adjustment and fiscal-year carryover; approval of chart by accounting owner required. Use unique transaction key and atomic check of fund restriction/available appropriation.
**Controls:** C14. **Pages:** FIN-N-P12, FIN-N-P04. **Test:** GAP-24-VERIFY.
**Expected:** Pledge not cash, balanced postings, no negative availability unless authorised, no duplicate expense, balances reconcile.
Status: design addressed; executable evidence open.

### GAP-25 — Finance (P0)
Provider payment methods and donor grants described without contract/roster/rate/version lifecycle, calculation and co-financing allocation examples. FIN-04/08 lack explicit test links.
**Amendment:** Specify provider contract lifecycle, service/period eligibility, rate schedule, capitation attribution, case-based classification and approved risk adjustments; validate example calculations. Define grant restriction and allocation matrix, procurement linkage, recoveries and donor reporting; avoid parallel claims adjudication.
**Controls:** C14. **Pages:** FIN-N-P05, FIN-N-P06. **Test:** GAP-25-VERIFY.
**Expected:** One payable per authorised calculation, exact adjustment and co-financing sum, no double funding or overspend.
Status: design addressed; executable evidence open.

### GAP-26 — Finance (P0)
Settlement must be independently verified, but OHN-51 migration strategy and payment/ledger accounting state machine are not fully specified for existing paid flags, partials, chargebacks, failure, reversals and recovery.
**Amendment:** Map historical released-as-paid to legacy status with independent reconciliation, never relabel blindly. Define obligation, payment instruction, external confirmation, settlement, reversal, recovery receivable, dispute and reconciliation as distinct state machines and authoritative evidence; enforce signed adjustment and append-only postings.
**Controls:** C13. **Pages:** FIN-N-P11, FIN-F-P09, FIN-F-P10. **Test:** GAP-26-VERIFY.
**Expected:** Unverified legacy payment flagged, no automatic repay; payable and recovery balances exact and original record preserved.
Status: design addressed; executable evidence open.

### GAP-27 — Finance (P0)
Payment recipient/bank detail changes, payee identity verification, mandate limits, duplicate payout prevention and payout-vs-collection adapter boundaries need explicit controls.
**Amendment:** Bind payee identity to authorised contract and verified destination; require dual approval and independent out-of-band verification for changes, effective-dated version, transaction caps, bank/treasury reference and idempotent status query before retry. Distinguish mobile collection from licensed payout, never store operator PIN.
**Controls:** C13. **Pages:** FIN-N-P09, FIN-N-P10. **Test:** GAP-27-VERIFY.
**Expected:** Altered payee invalidates prior approval; no duplicate payout, no manual settled flag, mismatch enters review.
Status: design addressed; executable evidence open.

### GAP-28 — Finance (P0)
Integer minor units and per-currency balancing are stated, but precision, rounding, overflow, exchange rate sourcing and lawful multicurrency translation are not detailed.
**Amendment:** Specify currency exponent, amount bounds, rational/decimal intermediate calculation, authorised rounding/remainder allocation, FX source/rate date, functional currency, realised/unrealised differences and reversal rules. Reject mismatched or unsupported currencies. Do not hard-code unauthorised rates.
**Controls:** C13, C14. **Pages:** FIN-N-P12, FIN-F-P03. **Test:** GAP-28-VERIFY.
**Expected:** Approved rounding totals exactly; no overflow or silent conversion; journal balanced in appropriate currency/book.
Status: design addressed; executable evidence open.

### GAP-29 — Finance (P1)
SHA reporting and fraud oversight require reproducible mapping, access and investigation controls; FIN-10 lacks explicit acceptance-test register link.
**Amendment:** Define effective-dated health-account mappings, consolidation perimeter, eliminations, revisions, residual/unmapped amounts; define anomaly rules, thresholds, human investigation, conflict of interest, independent appeal and restricted evidence. No automatic fraud accusation or clinical exclusion.
**Controls:** C14, C06. **Pages:** FIN-N-P14, FIN-N-P15. **Test:** GAP-29-VERIFY.
**Expected:** No double count; unknown mapping explicit; investigated false positive closed with reason; sensitive evidence protected.
Status: design addressed; executable evidence open.

### GAP-30 — Verification (P0)
12 of 39 requirement IDs are absent from explicit T01–T33 traceability, and scenarios are not executable tests or proof of passing.
**Amendment:** Add separate acceptance scenarios for each missing requirement, every workflow transition and invalid transition, field boundary, denied role, dependency failure, deployment mode, migration, correction and reconciliation. Build machine-readable requirements-to-test matrix and fail CI if P0 has no executable linked test. Record commit and evidence per test.
**Controls:** C16. **Pages:** X-N-P07. **Test:** GAP-30-VERIFY.
**Expected:** 39/39 baseline requirements explicitly linked; all new gap requirements linked; no critical/high unresolved defect for affected release; results attached, not assumed.
Status: design addressed; executable evidence open.

### GAP-31 — Verification (P0)
Release sequencing does not make all prerequisites machine-checkable; P1 explicitly references A01–A16 P0 and omits A19.
**Amendment:** Define dependency DAG with required upstream fixes and external authorisations by feature; explicitly gate UHC care access on A19 and settlement on A12–A14 where applicable; approved synthetic-only development can proceed, real-data feature flag cannot enable without signed evidence.
**Controls:** C16. **Pages:** X-N-P06. **Test:** GAP-31-VERIFY.
**Expected:** Affected feature stays disabled; gate shows missing evidence; unrelated approved capability can continue safely.
Status: design addressed; executable evidence open.

### GAP-32 — Verification (P0)
National rule packs, external live interfaces and authorisation are intentionally unresolved, so the spec cannot be independently production-complete.
**Amendment:** Obtain written decisions and versioned approved metadata, legal basis, partner contracts, test vectors, reporting mappings, accounting basis and production credential/certification evidence. Record authority, scope, effective dates, reference and approval; fail closed where absent.
**Controls:** C16. **Pages:** X-N-P03, X-N-P06. **Test:** GAP-32-VERIFY.
**Expected:** No synthetic rules or fabricated success in production; country-specific decisions remain traceable and revocable.
Status: design addressed; executable evidence open.

## 16. Baseline requirement preservation
### COM-01 — Deployment and configuration
Package four independently runnable applications and reusable domain libraries; explicit integrated, standalone and external-adapter profiles. Each profile validates dependencies at boot. No hidden network call to OHN in standalone.
**Acceptance link:** BASE-COM-01-T.

### COM-02 — Identity and registry adapters
Define PatientIdentityPort, FacilityRegistryPort, PractitionerRegistryPort, OrganizationPort, TerminologyPort. Support national IDs, alternative IDs and temporary identifiers, crosswalk, merge/unmerge, stale registry status; no duplicate master writes.
**Acceptance link:** BASE-COM-02-T.

### COM-03 — Security, law and consent
Keycloak OIDC/PKCE and service credentials; tenant/jurisdiction/organisation/purpose and resource policy on every operation; least privilege, sensitive segmentation, MFA/step-up, purpose-based access, lawful public-health reporting rules, export approvals, encryption, audit, retention and deletion process.
**Acceptance link:** BASE-COM-03-T.

### COM-04 — Versioned configuration
Four-eyes approval of country pack, benefit, epidemiological and financial definitions; immutable versions, effective dates, simulation, signed approval references, rollback to a new version, retroactive policy only as authorised.
**Acceptance link:** BASE-COM-04-T.

### COM-05 — Data exchange and offline
Transactional outbox/inbox, versioned events, signed or authenticated REST, idempotency, optimistic locking, cursor checkpoints, retry/backoff, DLQ, replay, dedupe, data lineage. Mobile encrypted offline drafts and queued events, minimal PHI, device revocation; conflict resolution requires source authority.
**Acceptance link:** BASE-COM-05-T.

### COM-06 — Reporting and interoperability
Reuse OHN-29; build executable versioned indicator semantics, data quality checks, denominator coverage, approved mapping and DHIS2 REST transport with per-record receipt. FHIR R4 profiles, CapabilityStatement and terminology conformance; external authority owns publication.
**Acceptance link:** BASE-COM-06-T.

### COM-07 — Analytics and privacy
Aggregate-only national dashboards by default; authorised case drill-down only for lawful workflows; small-cell and complementary suppression, filter/differencing assessment, confidence/completeness metadata, geography lineage and exports.
**Acceptance link:** BASE-COM-07-T.

### COM-08 — UX and communications
Responsive web and offline-capable field apps; bilingual EN/FR strings including forms/errors; role-specific navigation; WCAG 2.2 AA target, keyboard access, audit receipt, loading/empty/denied/unconfigured/pending/stale/conflict states. SMS never reveals sensitive diagnosis.
**Acceptance link:** BASE-COM-08-T.

### COM-09 — Operations and resilience
SBOM, signed images, secrets vault/KMS, migration checks, least privilege database roles, encrypted backups, restore drills, monitoring, incident response, data sovereignty controls, DR. Do not deploy dev keys; readiness is dependency-aware.
**Acceptance link:** BASE-COM-09-T.

### COM-10 — Verification and release
Unit, property, PostgreSQL integration, contract, end-to-end, threat model, accessibility, load, dependency failure, migration, offline, reconciliation and privacy tests. Evidence with commit, data classification, results and reviewer. Separate synthetic, pilot, production gates.
**Acceptance link:** BASE-COM-10-T.

### MAL-01 — Programme and country packs
Reuse OHN-55 policy/enrolment core for longitudinal care; introduce national programme catalogue with malaria package, configurable transmission settings, approval/effective dates and sensitivity, campaign and intervention definitions. HIV/TB permissions must be preserved.
**Acceptance link:** BASE-MAL-01-T.

### MAL-02 — Case and test evidence ingestion
Ingest encounters, diagnoses, laboratory observations/RDT/microscopy, community reports and corrections; match pathogen, code system, test type, specimen, result, confirmation status and version. Capture symptom onset, test and report time separately; suspected vs tested vs confirmed vs invalid; no automated diagnosis from fever.
**Acceptance link:** BASE-MAL-02-T.

### MAL-03 — Episode and correction engine
Extend OHN-56 or extract its shared surveillance core. Approved repeat infection and episode rules; cross-facility duplicate matching; distinguish episode, person, visit and test; track severe/uncomplicated, species, pregnancy, age, origin and outcome where verified. Positive-to-negative revision retracts previous contribution; corrections and merges append audit.
**Acceptance link:** BASE-MAL-03-T.

### MAL-04 — Surveillance and data quality
Current and historical counts by facility/reporting/residence area, time, age and risk group; geography version; completeness, reporting delays and missing denominators; denominators from approved population source. Incremental watermarks and reconciliation; incomplete import cannot be treated as final.
**Acceptance link:** BASE-MAL-04-T.

### MAL-05 — Alerts, investigation and response
Versioned thresholds/algorithms; support baseline, approved epidemic criteria and event-based signals. Alert review, assign, investigate, confirm or dismiss, response action, monitor and close/reopen. Focus investigation/classification only for applicable settings; alert is not diagnosis.
**Acceptance link:** BASE-MAL-05-T.

### MAL-06 — Treatment and outcomes
Reference approved local clinical pathways and OHN-50 prescriptions/dispense data; capture referrals, admission, completion, outcome, lost follow-up, death and attribution validation. Programme records observed events; clinicians retain care decisions. Escalate emergency red flags according to approved protocol.
**Acceptance link:** BASE-MAL-06-T.

### MAL-07 — Prevention and interventions
Plan target populations and campaigns; ITN distribution/use, IRS where adopted, seasonal chemoprevention, IPTp, malaria vaccination and community outreach; eligibility, rounds, stock issue, actual reach, refusals, adverse-event referral; no invented clinical dosing schedules.
**Acceptance link:** BASE-MAL-07-T.

### MAL-08 — Commodities and logistics
Read approved LMIS/MEDICATRA and OHN-58 stock feeds; monitor diagnostic tests, antimalarials, nets, vaccines and relevant supplies. Batch/expiry/recall references, stockouts, stale snapshots, distribution reconciliation; no warehouse ledger duplication.
**Acceptance link:** BASE-MAL-08-T.

### MAL-09 — Entomology, efficacy and climate
Import authorised vector, resistance, therapeutic efficacy, weather and geography datasets with collection method, site, date and uncertainty. Distinguish research observations from clinical records; modelling output labelled as forecast, not observed case data.
**Acceptance link:** BASE-MAL-09-T.

### MAL-10 — Programme planning, costs and reporting
Intervention workplans, district targets, financing links to FIN and expenditure provenance, WHO indicator catalogue, data quality assessment and DHIS2 exchanges. Separate authorised national reports from operational analytics; incorporate programme review and action tracking.
**Acceptance link:** BASE-MAL-10-T.

### UHC-01 — Scheme and policy administration
Define statutory or delegated schemes, administering agency, jurisdiction, eligibility categories, provider network, periods and approved legal rules. Connect existing Cameroon CSU registry instead of assuming authority to issue new CSU identifiers. Support multiple schemes and effective-dated country packs.
**Acceptance link:** BASE-UHC-01-T.

### UHC-02 — Beneficiary enrolment and identity
Self, assisted, community/offline and bulk enrollment; provisional ID and document exception routes; household/dependant links based on legal rules; dedupe, eligibility evidence and human review, approved/rejected/pending/suspended/expired status, renewal and death corrections; no automatic exclusion from medical care.
**Acceptance link:** BASE-UHC-02-T.

### UHC-03 — Benefits, tariffs and financial protection
Versioned package, service code mapping, copay, limits, exemptions, waiting periods, referrals, provider network, location, contribution and subsidy rules; precedence and coordination of benefits; tariff policy references OHN-51. No hard-coded Cameroon rates or coverage assumptions.
**Acceptance link:** BASE-UHC-03-T.

### UHC-04 — Eligibility and entitlements
Implement authoritative eligibility inquiry adapter to OHN-30 and existing external payer schemes. Distinguish eligible, ineligible, unknown, pending and conditional. Reason codes and expiry; privacy-minimal response; offline signed proof with freshness and restricted scope; no confirmation during outage.
**Acceptance link:** BASE-UHC-04-T.

### UHC-05 — Care access and provider workflow
Identify patient, assess emergency, verify coverage, quote copay/guarantee, reference referral/pre-auth and service delivered, submit via OHN-51. Record benefit use only on confirmed event, not inquiry. Support approved covered-care guarantee as payment-gate exception without marking cash received; emergency bypass always.
**Acceptance link:** BASE-UHC-05-T.

### UHC-06 — Contributions, subsidies and renewals
Model eligible contribution, sponsor, exemption, voucher or social registry evidence; link receipts to existing OHN-58/FIN or external payment source; waiting periods/renewals from approved policy; refund and missed payment exceptions. Do not collect or store provider PINs.
**Acceptance link:** BASE-UHC-06-T.

### UHC-07 — Grievances and citizen access
Digital and printed eligibility card where authorised, benefit explanation, provider search, enrolment status, accessible assisted channel, grievances and appeals, case resolution deadlines and anti-retaliation privacy. Sensitive evidence visible only to authorised reviewer.
**Acceptance link:** BASE-UHC-07-T.

### UHC-08 — UHC service coverage and equity
Operational enrolment/entitlement/usage indicators plus separately governed WHO SDG 3.8.1 and 3.8.2 definitions (2025 revision). Household expenditure requires representative survey and weights; service coverage needs authorised tracer inputs, weights and methods. Disaggregate geography, age, sex, vulnerability as lawful.
**Acceptance link:** BASE-UHC-08-T.

### UHC-09 — Programme oversight and provider quality
Network participation, quality accreditation and service availability references, provider utilisation, denied care, accessibility, wait times and cost-sharing review. Monitor shortages and service readiness via approved external feeds. Publish only privacy-reviewed aggregates.
**Acceptance link:** BASE-UHC-09-T.

### FIN-01 — Fund and financing governance
Register public/private/donor sources, financing schemes, pools, cost centres, fund restrictions, fiscal calendars, jurisdiction, currency and authorisation hierarchy; delegate authority explicitly; no custody of public funds. Configurable public-finance and accounting mappings.
**Acceptance link:** BASE-FIN-01-T.

### FIN-02 — Revenue and commitments
Record appropriations, grants, contributions and other revenue with source evidence; separate pledged, approved, received and reconciled; grant schedules and restrictions; imported records dedupe by issuer and reference. No double counting of inter-fund transfers.
**Acceptance link:** BASE-FIN-02-T.

### FIN-03 — Budget, allocation and control
Workplans, appropriations, budget versions, earmarks, suballocations, warrants, commitments, encumbrances, releases, reallocation and period controls; available budget computed atomically. Separate cash, budget and accrual figures. Maker-checker with approval thresholds.
**Acceptance link:** BASE-FIN-03-T.

### FIN-04 — Strategic purchasing
Provider contracts, fee-for-service, capitation, case-based and approved performance-based payment methods, quality conditions, rate versions, provider eligibility, attribution and risk adjustment with explicit validated parameters. Reference OHN-51 tariffs not parallel adjudication.
**Acceptance link:** BASE-FIN-04-T.

### FIN-05 — Claims and provider payables
Integrate OHN-51 or authorised payer; receive approved claims, preauth, adjustments, denials and appeals via APIs/events; link coverage and budget reservation, preserve claim-line and payer decision refs; support provider statement. Do not create parallel claim adjudication.
**Acceptance link:** BASE-FIN-05-T.

### FIN-06 — Financial subledger and accounting interface
Double-entry balanced journal in integer minor units with currency and effective date; idempotent postings, immutable posted entries, reversal/adjustment, period lock and maker-checker; configurable mapping to statutory treasury/ERP and applicable accounting rules. If ERP is authority, retain reconciled mirror only. No unbalanced, cross-currency or implicit exchange-rate posting.
**Acceptance link:** BASE-FIN-06-T.

### FIN-07 — Disbursement and settlement
Payment proposal, approval, instruction to authorised treasury/bank/provider, external reference, acknowledged, settled/partial/failed/reversed, reconciliation and exception. Reuse Java OHN-58 collection adapters only for supported collection use cases; separate authorised payout adapter. Signed callbacks, status polling and statement matching; idempotent retries. No manual paid flag.
**Acceptance link:** BASE-FIN-07-T.

### FIN-08 — Donor grants and programme expenditure
Track grant disbursement, matching contributions, eligible expenditure, commitments, procurement and programme workplan links; report donor-specific classifications without exposing clinical identifiers. Maintain contract limits and restrictions, refund/return and audit evidence.
**Acceptance link:** BASE-FIN-08-T.

### FIN-09 — Health accounts and financial analytics
Map SHA 2011 financing schemes, revenues, providers, functions and other approved dimensions; distinguish current vs capital expenditure; consolidate national expenditure with eliminations, currency/basis/period metadata, source coverage and statistical revision. UHC financial hardship uses authorised household data, not financial ledger inference.
**Acceptance link:** BASE-FIN-09-T.

### FIN-10 — Integrity, fraud and oversight
Rule-based duplicate and anomaly alerts, conflict of interest, suspicious provider activity, budget exceptions, independent audit and evidence retention; risk scores never automatically deny clinically necessary care or make fraud allegations. Human investigation, appeal, disposition and audit export.
**Acceptance link:** BASE-FIN-10-T.

## 17. Acceptance scenario register
All tests below are required scenarios, not execution results. Implement JUnit/Testcontainers, API contract, browser E2E, mobile/offline, negative, concurrency, regression and integration evidence tied to commit.
### MAL-F-P01-T1 — positive UI/API
**Requirement:** MAL-F-P01.
**Given:** Synthetic authorised actor Clinician with approved configuration and valid MalariaProjection fixture
**When:** Execute: Select period and permitted wards -> Load locally computed case/test/treatment indicators -> Show incomplete feeds, overdue tasks and drilldown
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P01-T2 — domain negative
**Requirement:** MAL-F-P01.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Unverified or missing data shown separately, never zero

### MAL-F-P01-T3 — security/concurrency
**Requirement:** MAL-F-P01.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### MAL-F-P02-T1 — positive UI/API
**Requirement:** MAL-F-P02.
**Given:** Synthetic authorised actor Nurse/triage officer with approved configuration and valid MalariaAssessment fixture
**When:** Execute: Open existing triage/encounter -> Record approved assessment fields once -> Escalate danger signs to clinician and link test decision
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P02-T2 — domain negative
**Requirement:** MAL-F-P02.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action record-assessment with the exception described
**Then:** No automatic diagnosis; emergency pathway overrides admin gates

### MAL-F-P02-T3 — security/concurrency
**Requirement:** MAL-F-P02.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P03-T1 — positive UI/API
**Requirement:** MAL-F-P03.
**Given:** Synthetic authorised actor Clinician with approved configuration and valid DiagnosticOrder fixture
**When:** Execute: Choose approved RDT/microscopy or other permitted test -> Create existing LIS order -> Track accession and result status
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P03-T2 — domain negative
**Requirement:** MAL-F-P03.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action request-test with the exception described
**Then:** Missing catalogue blocks electronic order only; clinical care continues through downtime SOP

### MAL-F-P03-T3 — security/concurrency
**Requirement:** MAL-F-P03.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P04-T1 — positive UI/API
**Requirement:** MAL-F-P04.
**Given:** Synthetic authorised actor Laboratory verifier with approved configuration and valid DiagnosticEvidence fixture
**When:** Execute: Accession and test in LIS -> Verify result with authorised laboratory signature -> Publish diagnostic revision and responsible clinician task
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P04-T2 — domain negative
**Requirement:** MAL-F-P04.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action verify-result with the exception described
**Then:** Unrelated positive result excluded; amended negative invalidates derived eligibility/classification, not clinical history

### MAL-F-P04-T3 — security/concurrency
**Requirement:** MAL-F-P04.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P05-T1 — positive UI/API
**Requirement:** MAL-F-P05.
**Given:** Synthetic authorised actor Clinician with approved configuration and valid MalariaEpisode fixture
**When:** Execute: List permitted suspected/confirmed/discarded records -> Inspect linked encounter and evidence -> Open reconciliation or case review
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P05-T2 — domain negative
**Requirement:** MAL-F-P05.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Duplicate candidates held, missing identity not invented

### MAL-F-P05-T3 — security/concurrency
**Requirement:** MAL-F-P05.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### MAL-F-P06-T1 — positive UI/API
**Requirement:** MAL-F-P06.
**Given:** Synthetic authorised actor Clinician with approved configuration and valid MalariaEpisode fixture
**When:** Execute: Inspect test and encounter evidence -> Apply approved classification with clinical review -> Commit version and surveillance notification once
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P06-T2 — domain negative
**Requirement:** MAL-F-P06.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action classify with the exception described
**Then:** Conflicting tests or unknown code quarantined; clinician override requires documented authority and reason

### MAL-F-P06-T3 — security/concurrency
**Requirement:** MAL-F-P06.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P07-T1 — positive UI/API
**Requirement:** MAL-F-P07.
**Given:** Synthetic authorised actor Clinician with approved configuration and valid MalariaCareLink fixture
**When:** Execute: Open existing prescription and clinical plan -> Check approved clinical content and warnings -> Record prescribed/dispensed/administered facts separately and follow-up task
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P07-T2 — domain negative
**Requirement:** MAL-F-P07.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action record-care-plan with the exception described
**Then:** No software-generated regimen without approved rules; unavailable stock routes to clinician

### MAL-F-P07-T3 — security/concurrency
**Requirement:** MAL-F-P07.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P08-T1 — positive UI/API
**Requirement:** MAL-F-P08.
**Given:** Synthetic authorised actor Clinician with approved configuration and valid MalariaCareLink fixture
**When:** Execute: Admit or create referral in existing workflow -> Link severe case and responsible team -> Track receipt, treatment or non-treatment feedback
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P08-T2 — domain negative
**Requirement:** MAL-F-P08.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action link-disposition with the exception described
**Then:** Transfer does not imply receipt; escalate missing acknowledgement without withholding care

### MAL-F-P08-T3 — security/concurrency
**Requirement:** MAL-F-P08.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P09-T1 — positive UI/API
**Requirement:** MAL-F-P09.
**Given:** Synthetic authorised actor Clinician with approved configuration and valid MalariaEpisode fixture
**When:** Execute: Review course and follow-up -> Record documented outcome or unknown -> Verify malaria-attributed death under approved rule and emit revision
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P09-T2 — domain negative
**Requirement:** MAL-F-P09.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action record-outcome with the exception described
**Then:** Unknown outcome stays unknown; death attribution requires authorised review

### MAL-F-P09-T3 — security/concurrency
**Requirement:** MAL-F-P09.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P10-T1 — positive UI/API
**Requirement:** MAL-F-P10.
**Given:** Synthetic authorised actor Midwife with approved configuration and valid InterventionDelivery fixture
**When:** Execute: Read ANC record -> Assess approved preventive service eligibility -> Record administered/refused/deferred intervention once
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P10-T2 — domain negative
**Requirement:** MAL-F-P10.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action record-prevention with the exception described
**Then:** Missing approved schedule prevents recommendation, not ANC care

### MAL-F-P10-T3 — security/concurrency
**Requirement:** MAL-F-P10.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P11-T1 — positive UI/API
**Requirement:** MAL-F-P11.
**Given:** Synthetic authorised actor Nurse/triage officer with approved configuration and valid InterventionDelivery fixture
**When:** Execute: Use existing immunisation record -> Check current approved schedule and cold-chain/stock evidence -> Link vaccination and report coverage
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P11-T2 — domain negative
**Requirement:** MAL-F-P11.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action link-immunization with the exception described
**Then:** Duplicate dose prompts review; do not invent vaccine schedules

### MAL-F-P11-T3 — security/concurrency
**Requirement:** MAL-F-P11.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P12-T1 — positive UI/API
**Requirement:** MAL-F-P12.
**Given:** Synthetic authorised actor Programme officer with approved configuration and valid InterventionDelivery fixture
**When:** Execute: Load approved campaign and target -> Record delivery or refusal with minimal recipient identity -> Reconcile issued, returned and wasted stock
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P12-T2 — domain negative
**Requirement:** MAL-F-P12.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action record-delivery with the exception described
**Then:** No duplicate recipient-round service without approved exception; anonymous reporting where authorised

### MAL-F-P12-T3 — security/concurrency
**Requirement:** MAL-F-P12.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P13-T1 — positive UI/API
**Requirement:** MAL-F-P13.
**Given:** Synthetic authorised actor Pharmacist/logistics officer with approved configuration and valid CommoditySnapshot fixture
**When:** Execute: Read pharmacy/LMIS balance -> Validate units and freshness -> Flag stockout and submit requisition/redistribution request
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P13-T2 — domain negative
**Requirement:** MAL-F-P13.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action submit-stock-snapshot with the exception described
**Then:** No invented stock; stale balance labelled; inventory writes only in inventory service

### MAL-F-P13-T3 — security/concurrency
**Requirement:** MAL-F-P13.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-F-P14-T1 — positive UI/API
**Requirement:** MAL-F-P14.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid ReportRevision fixture
**When:** Execute: Generate from clinical and campaign projections -> Resolve exceptions/zero vs missing -> Authorised reviewer approves and queues report
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-F-P14-T2 — domain negative
**Requirement:** MAL-F-P14.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action submit-report with the exception described
**Then:** Partial report labelled and final submission blocked unless approved partial-report policy

### MAL-F-P14-T3 — security/concurrency
**Requirement:** MAL-F-P14.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P01-T1 — positive UI/API
**Requirement:** MAL-N-P01.
**Given:** Synthetic authorised actor Ministry programme authority with approved configuration and valid MalariaProjection fixture
**When:** Execute: Load approved national projection -> Compare incidence, testing, positivity, outcomes and coverage -> Drill to authorised aggregates
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P01-T2 — domain negative
**Requirement:** MAL-N-P01.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** No incompatible denominator/version mixing; suppression and completeness visible

### MAL-N-P01-T3 — security/concurrency
**Requirement:** MAL-N-P01.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### MAL-N-P02-T1 — positive UI/API
**Requirement:** MAL-N-P02.
**Given:** Synthetic authorised actor Policy administrator with approved configuration and valid ProgrammePack fixture
**When:** Execute: Draft versioned malaria policy -> Run clinical/reporting fixture tests -> Independent authorised reviewer activates and distributes signed pack
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P02-T2 — domain negative
**Requirement:** MAL-N-P02.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-pack with the exception described
**Then:** Unsigned, obsolete or synthetic pack refused for production

### MAL-N-P02-T3 — security/concurrency
**Requirement:** MAL-N-P02.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P03-T1 — positive UI/API
**Requirement:** MAL-N-P03.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid MalariaEpisode fixture
**When:** Execute: Inspect restricted linked evidence -> Review possible duplicate or transfer -> Publish episode projection revision and notify origin
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P03-T2 — domain negative
**Requirement:** MAL-N-P03.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action reconcile-episode with the exception described
**Then:** No weak patient merges; no unauthorized line list

### MAL-N-P03-T3 — security/concurrency
**Requirement:** MAL-N-P03.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P04-T1 — positive UI/API
**Requirement:** MAL-N-P04.
**Given:** Synthetic authorised actor Policy administrator with approved configuration and valid GeographyVersion fixture
**When:** Execute: Map reporting location and residence separately -> Load governed denominator and boundary versions -> Approve effective mapping
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P04-T2 — domain negative
**Requirement:** MAL-N-P04.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-denominator with the exception described
**Then:** Unmapped/displaced/imported separately; never silently remap past snapshots

### MAL-N-P04-T3 — security/concurrency
**Requirement:** MAL-N-P04.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P05-T1 — positive UI/API
**Requirement:** MAL-N-P05.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid SurveillanceAlert fixture
**When:** Execute: Review signal completeness and epidemiological evidence -> Assign or link shared surveillance incident -> Track tasks and closure
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P05-T2 — domain negative
**Requirement:** MAL-N-P05.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action review-alert with the exception described
**Then:** Threshold crossing is not confirmed outbreak; no duplicate outbreak engine

### MAL-N-P05-T3 — security/concurrency
**Requirement:** MAL-N-P05.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P06-T1 — positive UI/API
**Requirement:** MAL-N-P06.
**Given:** Synthetic authorised actor Programme officer with approved configuration and valid CampaignPlan fixture
**When:** Execute: Define targets/rounds and eligibility package -> Estimate supply and resource need -> Approve and publish plans to facilities
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P06-T2 — domain negative
**Requirement:** MAL-N-P06.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action publish-campaign with the exception described
**Then:** No launch without approved policy and budget/stock evidence where required

### MAL-N-P06-T3 — security/concurrency
**Requirement:** MAL-N-P06.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P07-T1 — positive UI/API
**Requirement:** MAL-N-P07.
**Given:** Synthetic authorised actor Programme officer with approved configuration and valid CampaignProjection fixture
**When:** Execute: Compare delivery data to versioned targets -> Resolve duplicate or inconsistent distribution records -> Approve campaign snapshot
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P07-T2 — domain negative
**Requirement:** MAL-N-P07.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action reconcile-campaign with the exception described
**Then:** Coverage over target flagged, not capped silently

### MAL-N-P07-T3 — security/concurrency
**Requirement:** MAL-N-P07.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P08-T1 — positive UI/API
**Requirement:** MAL-N-P08.
**Given:** Synthetic authorised actor Pharmacist/logistics officer with approved configuration and valid CommodityAction fixture
**When:** Execute: Read authorised LMIS and facility snapshots -> Identify shortages/stale feeds -> Route authorised redistribution to inventory owner
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P08-T2 — domain negative
**Requirement:** MAL-N-P08.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action request-redistribution with the exception described
**Then:** No ledger mutations in analytics; expired/recalled product excluded from usable stock

### MAL-N-P08-T3 — security/concurrency
**Requirement:** MAL-N-P08.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P09-T1 — positive UI/API
**Requirement:** MAL-N-P09.
**Given:** Synthetic authorised actor Research officer with approved configuration and valid StudyMeasure fixture
**When:** Execute: Import approved study or vector dataset -> Validate sampling and method metadata -> Publish reviewed aggregate only
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P09-T2 — domain negative
**Requirement:** MAL-N-P09.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action publish-study-result with the exception described
**Then:** No patient research data in programme channel without separate authority

### MAL-N-P09-T3 — security/concurrency
**Requirement:** MAL-N-P09.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P10-T1 — positive UI/API
**Requirement:** MAL-N-P10.
**Given:** Synthetic authorised actor Programme officer with approved configuration and valid ProgrammePlan fixture
**When:** Execute: Create or revise plan and indicators -> Link restricted financing allocations -> Review cost and target variance
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P10-T2 — domain negative
**Requirement:** MAL-N-P10.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-plan with the exception described
**Then:** Budget authority remains financing service; no double expenditure

### MAL-N-P10-T3 — security/concurrency
**Requirement:** MAL-N-P10.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P11-T1 — positive UI/API
**Requirement:** MAL-N-P11.
**Given:** Synthetic authorised actor Ministry programme authority with approved configuration and valid ReportRevision fixture
**When:** Execute: Assemble approved aggregates, quality checks and privacy suppression -> Approve snapshot -> Submit and reconcile receiver acknowledgement
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P11-T2 — domain negative
**Requirement:** MAL-N-P11.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action publish-report with the exception described
**Then:** Rejected/late reports corrected as new revision, not overwritten

### MAL-N-P11-T3 — security/concurrency
**Requirement:** MAL-N-P11.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### MAL-N-P12-T1 — positive UI/API
**Requirement:** MAL-N-P12.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid DataQualityIssue fixture
**When:** Execute: Identify unexpected values or missing feeds -> Send source correction task -> Verify revised evidence and close
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### MAL-N-P12-T2 — domain negative
**Requirement:** MAL-N-P12.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action assign-feedback with the exception described
**Then:** Do not silently edit originating clinical records

### MAL-N-P12-T3 — security/concurrency
**Requirement:** MAL-N-P12.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-F-P01-T1 — positive UI/API
**Requirement:** UHC-F-P01.
**Given:** Synthetic authorised actor Eligibility officer with approved configuration and valid CoverageProjection fixture
**When:** Execute: Read membership and financial work queues -> Show unknown/expired/covered status -> Drill into approved cases
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P01-T2 — domain negative
**Requirement:** UHC-F-P01.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Do not present network outage as uninsured

### UHC-F-P01-T3 — security/concurrency
**Requirement:** UHC-F-P01.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### UHC-F-P02-T1 — positive UI/API
**Requirement:** UHC-F-P02.
**Given:** Synthetic authorised actor Eligibility officer with approved configuration and valid BeneficiaryView fixture
**When:** Execute: Resolve existing patient locally -> Query authorised CSU/payer registry -> Display match assurance, validity and source
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P02-T2 — domain negative
**Requirement:** UHC-F-P02.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Uncertain match -> review; do not auto-enrol or duplicate ID

### UHC-F-P02-T3 — security/concurrency
**Requirement:** UHC-F-P02.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### UHC-F-P03-T1 — positive UI/API
**Requirement:** UHC-F-P03.
**Given:** Synthetic authorised actor Eligibility officer with approved configuration and valid MembershipApplication fixture
**When:** Execute: Check designated authority and eligibility to enrol -> Capture minimal evidence and send application -> Display pending/approved/declined with receipt
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P03-T2 — domain negative
**Requirement:** UHC-F-P03.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action submit-application with the exception described
**Then:** No national membership ID generated locally unless delegated authority; provisional applicant distinct

### UHC-F-P03-T3 — security/concurrency
**Requirement:** UHC-F-P03.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-F-P04-T1 — positive UI/API
**Requirement:** UHC-F-P04.
**Given:** Synthetic authorised actor Eligibility officer with approved configuration and valid EligibilityInquiry fixture
**When:** Execute: Check approved payer and provider participation -> Evaluate service date, exclusions and remaining benefits -> Return covered/partial/not-covered/unknown with expiry and explanation
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P04-T2 — domain negative
**Requirement:** UHC-F-P04.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action check-eligibility with the exception described
**Then:** Timeout -> unknown; stale offline proof nonbinding unless approved guarantee

### UHC-F-P04-T3 — security/concurrency
**Requirement:** UHC-F-P04.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-F-P05-T1 — positive UI/API
**Requirement:** UHC-F-P05.
**Given:** Synthetic authorised actor Eligibility officer with approved configuration and valid BenefitQuote fixture
**When:** Execute: Read payer quote, tariffs and exclusions -> Display patient, payer and sponsor expected shares -> Print minimum-data explanation
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P05-T2 — domain negative
**Requirement:** UHC-F-P05.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Estimate not settlement; no invented price/guarantee

### UHC-F-P05-T3 — security/concurrency
**Requirement:** UHC-F-P05.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### UHC-F-P06-T1 — positive UI/API
**Requirement:** UHC-F-P06.
**Given:** Synthetic authorised actor Clinician with approved configuration and valid BenefitReservation fixture
**When:** Execute: Submit approved medical justification -> Reserve benefit through authority -> Track approved, partial, denied or pending
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P06-T2 — domain negative
**Requirement:** UHC-F-P06.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action request-preauthorization with the exception described
**Then:** Concurrent last benefit reserved atomically; emergencies bypass wait

### UHC-F-P06-T3 — security/concurrency
**Requirement:** UHC-F-P06.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-F-P07-T1 — positive UI/API
**Requirement:** UHC-F-P07.
**Given:** Synthetic authorised actor Nurse/triage officer with approved configuration and valid CareAccessDecision fixture
**When:** Execute: Perform emergency safety screening first -> Apply existing hospital routine payment/guarantee policy -> Record access decision and financing follow-up separately
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P07-T2 — domain negative
**Requirement:** UHC-F-P07.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action record-access-decision with the exception described
**Then:** Emergency care not delayed by payment or coverage; no automatic liability from unknown eligibility

### UHC-F-P07-T3 — security/concurrency
**Requirement:** UHC-F-P07.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-F-P08-T1 — positive UI/API
**Requirement:** UHC-F-P08.
**Given:** Synthetic authorised actor Billing/claims officer with approved configuration and valid BenefitConsumption fixture
**When:** Execute: Link actual delivered service -> Consume reserved quantity through authoritative payer -> Release unused amounts on cancellation
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P08-T2 — domain negative
**Requirement:** UHC-F-P08.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action consume-benefit with the exception described
**Then:** No double consumption; reversals require evidence and exact original reference

### UHC-F-P08-T3 — security/concurrency
**Requirement:** UHC-F-P08.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-F-P09-T1 — positive UI/API
**Requirement:** UHC-F-P09.
**Given:** Synthetic authorised actor Social support officer with approved configuration and valid SubsidyApplication fixture
**When:** Execute: Record authorised hardship/subsidy application -> Submit to decision authority -> Apply only approved effective subsidy
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P09-T2 — domain negative
**Requirement:** UHC-F-P09.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action request-subsidy with the exception described
**Then:** No sensitive category disclosure to unnecessary staff; no promise while pending

### UHC-F-P09-T3 — security/concurrency
**Requirement:** UHC-F-P09.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-F-P10-T1 — positive UI/API
**Requirement:** UHC-F-P10.
**Given:** Synthetic authorised actor Eligibility officer with approved configuration and valid Contribution fixture
**When:** Execute: Read contribution due from payer -> Collect through authorised cashier/operator workflow -> Submit verified receipt and wait for membership update
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P10-T2 — domain negative
**Requirement:** UHC-F-P10.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action record-contribution with the exception described
**Then:** Payment success not proof of current coverage until authority confirms

### UHC-F-P10-T3 — security/concurrency
**Requirement:** UHC-F-P10.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-F-P11-T1 — positive UI/API
**Requirement:** UHC-F-P11.
**Given:** Synthetic authorised actor Eligibility officer with approved configuration and valid Grievance fixture
**When:** Execute: Explain decision and rights -> Register complaint with minimal evidence -> Track independent reviewer and communicate outcome
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P11-T2 — domain negative
**Requirement:** UHC-F-P11.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action submit-grievance with the exception described
**Then:** No retaliation or clinical exclusion; restricted evidence protected

### UHC-F-P11-T3 — security/concurrency
**Requirement:** UHC-F-P11.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-F-P12-T1 — positive UI/API
**Requirement:** UHC-F-P12.
**Given:** Synthetic authorised actor Facility administrator with approved configuration and valid ReportRevision fixture
**When:** Execute: Derive services from signed encounters/claims -> Reconcile eligibility and financial exceptions -> Approve and transmit permitted aggregate
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-F-P12-T2 — domain negative
**Requirement:** UHC-F-P12.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action submit-report with the exception described
**Then:** Unknown beneficiaries and unpaid balances separated, missing data not zero

### UHC-F-P12-T3 — security/concurrency
**Requirement:** UHC-F-P12.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P01-T1 — positive UI/API
**Requirement:** UHC-N-P01.
**Given:** Synthetic authorised actor Ministry programme authority with approved configuration and valid UhcProjection fixture
**When:** Execute: Load governed coverage indicators and readiness -> Compare geographic/equity breakdowns with source completeness -> Review trends and unmet needs
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P01-T2 — domain negative
**Requirement:** UHC-N-P01.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** No official service coverage or financial hardship estimate from claims alone

### UHC-N-P01-T3 — security/concurrency
**Requirement:** UHC-N-P01.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### UHC-N-P02-T1 — positive UI/API
**Requirement:** UHC-N-P02.
**Given:** Synthetic authorised actor UHC administrator with approved configuration and valid SchemeVersion fixture
**When:** Execute: Register scheme and designated beneficiary/payer authority -> Review permitted scope -> Activate version and publish to facility adapters
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P02-T2 — domain negative
**Requirement:** UHC-N-P02.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-scheme with the exception described
**Then:** Prevent overlapping write authority; no unapproved substitute CSU registry

### UHC-N-P02-T3 — security/concurrency
**Requirement:** UHC-N-P02.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P03-T1 — positive UI/API
**Requirement:** UHC-N-P03.
**Given:** Synthetic authorised actor UHC administrator with approved configuration and valid BenefitPackage fixture
**When:** Execute: Draft benefit rules and overlap/cap policy -> Test service-date fixtures -> Independent approval and signed release
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P03-T2 — domain negative
**Requirement:** UHC-N-P03.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-package with the exception described
**Then:** Retroactive changes require controlled re-evaluation; no unsupported coverage

### UHC-N-P03-T3 — security/concurrency
**Requirement:** UHC-N-P03.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P04-T1 — positive UI/API
**Requirement:** UHC-N-P04.
**Given:** Synthetic authorised actor UHC administrator with approved configuration and valid MembershipApplication fixture
**When:** Execute: Verify delegated authority and identity -> Review required evidence and duplicate cases -> Issue decision and receipt
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P04-T2 — domain negative
**Requirement:** UHC-N-P04.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action decide-application with the exception described
**Then:** Unknown/duplicate identity held for review; no automatic adverse action

### UHC-N-P04-T3 — security/concurrency
**Requirement:** UHC-N-P04.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P05-T1 — positive UI/API
**Requirement:** UHC-N-P05.
**Given:** Synthetic authorised actor UHC administrator with approved configuration and valid Membership fixture
**When:** Execute: Review active, suspended, expired, deceased or disputed membership -> Resolve overlap with authoritative registry -> Apply approved transition and notify facility
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P05-T2 — domain negative
**Requirement:** UHC-N-P05.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action transition-membership with the exception described
**Then:** Preserve history and review rights; never rewrite clinical patient ID

### UHC-N-P05-T3 — security/concurrency
**Requirement:** UHC-N-P05.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P06-T1 — positive UI/API
**Requirement:** UHC-N-P06.
**Given:** Synthetic authorised actor UHC administrator with approved configuration and valid BenefitReservation fixture
**When:** Execute: Inspect active reservations and consumption -> Approve permitted release/reversal/expiry -> Recompute available cap under lock
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P06-T2 — domain negative
**Requirement:** UHC-N-P06.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action resolve-reservation with the exception described
**Then:** No negative available amount or duplicate release; no bypass by another facility

### UHC-N-P06-T3 — security/concurrency
**Requirement:** UHC-N-P06.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P07-T1 — positive UI/API
**Requirement:** UHC-N-P07.
**Given:** Synthetic authorised actor UHC administrator with approved configuration and valid ProviderParticipation fixture
**When:** Execute: Verify facility identity, licensing/contract and allowed services -> Approve participation -> Distribute effective provider roster
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P07-T2 — domain negative
**Requirement:** UHC-N-P07.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-participation with the exception described
**Then:** Suspension not a retroactive claim deletion; emergency care protected

### UHC-N-P07-T3 — security/concurrency
**Requirement:** UHC-N-P07.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P08-T1 — positive UI/API
**Requirement:** UHC-N-P08.
**Given:** Synthetic authorised actor UHC administrator with approved configuration and valid SubsidyDecision fixture
**When:** Execute: Review authorised vulnerability criteria -> Check financing reservation -> Approve or decline and notify applicant
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P08-T2 — domain negative
**Requirement:** UHC-N-P08.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action decide-subsidy with the exception described
**Then:** Funding source verified; no proxy discrimination or hidden eligibility logic

### UHC-N-P08-T3 — security/concurrency
**Requirement:** UHC-N-P08.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P09-T1 — positive UI/API
**Requirement:** UHC-N-P09.
**Given:** Synthetic authorised actor UHC administrator with approved configuration and valid Contribution fixture
**When:** Execute: Match receipts to member and period -> Check waivers/refunds and sponsorship -> Update effective membership if authorised
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P09-T2 — domain negative
**Requirement:** UHC-N-P09.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action reconcile-renewal with the exception described
**Then:** Unmatched or reversed payment goes to exception queue, not false coverage

### UHC-N-P09-T3 — security/concurrency
**Requirement:** UHC-N-P09.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P10-T1 — positive UI/API
**Requirement:** UHC-N-P10.
**Given:** Synthetic authorised actor Independent appeals reviewer with approved configuration and valid Grievance fixture
**When:** Execute: Assign independent reviewer -> Review original policy and evidence -> Record reasoned decision, remedy and delivery receipt
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P10-T2 — domain negative
**Requirement:** UHC-N-P10.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action decide-appeal with the exception described
**Then:** Original decision maker cannot decide own appeal; enforcement tracked

### UHC-N-P10-T3 — security/concurrency
**Requirement:** UHC-N-P10.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P11-T1 — positive UI/API
**Requirement:** UHC-N-P11.
**Given:** Synthetic authorised actor Analyst with approved configuration and valid IndicatorSeries fixture
**When:** Execute: Import official service and household survey data -> Validate definitions, weights, uncertainty and missingness -> Approve comparable series
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P11-T2 — domain negative
**Requirement:** UHC-N-P11.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-series with the exception described
**Then:** No unauthorised extrapolation or mixing methods; household data restricted

### UHC-N-P11-T3 — security/concurrency
**Requirement:** UHC-N-P11.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### UHC-N-P12-T1 — positive UI/API
**Requirement:** UHC-N-P12.
**Given:** Synthetic authorised actor Ministry programme authority with approved configuration and valid ReportRevision fixture
**When:** Execute: Compile service utilisation, coverage, exclusions and financial protection reports -> Apply disclosure review -> Publish versioned results
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### UHC-N-P12-T2 — domain negative
**Requirement:** UHC-N-P12.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action publish-report with the exception described
**Then:** Small-cell and differencing checks; all publication receipts auditable

### UHC-N-P12-T3 — security/concurrency
**Requirement:** UHC-N-P12.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P01-T1 — positive UI/API
**Requirement:** FIN-F-P01.
**Given:** Synthetic authorised actor Billing/claims officer with approved configuration and valid FacilityFinanceProjection fixture
**When:** Execute: Read hospital invoice, receivable and reconciliation projections -> Show payer ageing and mismatches -> Open exception work queue
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P01-T2 — domain negative
**Requirement:** FIN-F-P01.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Do not classify unverified released claims as settled

### FIN-F-P01-T3 — security/concurrency
**Requirement:** FIN-F-P01.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### FIN-F-P02-T1 — positive UI/API
**Requirement:** FIN-F-P02.
**Given:** Synthetic authorised actor Billing/claims officer with approved configuration and valid Charge fixture
**When:** Execute: Read performed service from clinical module -> Validate tariff at service date and avoid duplicates -> Create charge in existing hospital billing
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P02-T2 — domain negative
**Requirement:** FIN-F-P02.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action capture-charge with the exception described
**Then:** Cancelled/unperformed service not billed; clinical records never changed by billing

### FIN-F-P02-T3 — security/concurrency
**Requirement:** FIN-F-P02.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P03-T1 — positive UI/API
**Requirement:** FIN-F-P03.
**Given:** Synthetic authorised actor Billing/claims officer with approved configuration and valid PayerAllocation fixture
**When:** Execute: Compute approved payer, subsidy and patient split -> Show estimate vs actual -> Record allocation version
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P03-T2 — domain negative
**Requirement:** FIN-F-P03.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action allocate-cost with the exception described
**Then:** Sum of shares must equal charges; unknown payer kept unresolved

### FIN-F-P03-T3 — security/concurrency
**Requirement:** FIN-F-P03.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P04-T1 — positive UI/API
**Requirement:** FIN-F-P04.
**Given:** Synthetic authorised actor Billing/claims officer with approved configuration and valid Invoice fixture
**When:** Execute: Create itemised invoice from authorised charges -> Post through hospital accounting -> Correct by credit/debit note, not overwriting
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P04-T2 — domain negative
**Requirement:** FIN-F-P04.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action issue-invoice with the exception described
**Then:** Duplicate issue refused; closed-period adjustment through approved accounting policy

### FIN-F-P04-T3 — security/concurrency
**Requirement:** FIN-F-P04.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P05-T1 — positive UI/API
**Requirement:** FIN-F-P05.
**Given:** Synthetic authorised actor Cashier with approved configuration and valid Collection fixture
**When:** Execute: Collect cash under cashier session or request authorised mobile collection -> Record confirmed receipt and allocation -> Issue patient receipt
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P05-T2 — domain negative
**Requirement:** FIN-F-P05.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action collect-payment with the exception described
**Then:** Unknown operator status -> pending; no manual success for live mobile payment

### FIN-F-P05-T3 — security/concurrency
**Requirement:** FIN-F-P05.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P06-T1 — positive UI/API
**Requirement:** FIN-F-P06.
**Given:** Synthetic authorised actor Billing/claims officer with approved configuration and valid ProviderClaim fixture
**When:** Execute: Generate claim from actual covered lines -> Validate service dates, tariff and attachments -> Submit to OHN-51/designated payer with idempotency
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P06-T2 — domain negative
**Requirement:** FIN-F-P06.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action submit-claim with the exception described
**Then:** Invalid line/expired policy flagged before submission; no duplicate claims

### FIN-F-P06-T3 — security/concurrency
**Requirement:** FIN-F-P06.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P07-T1 — positive UI/API
**Requirement:** FIN-F-P07.
**Given:** Synthetic authorised actor Billing/claims officer with approved configuration and valid ProviderClaim fixture
**When:** Execute: Read payer status and line decisions -> Correct or appeal with evidence -> Track new claim revision/decision
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P07-T2 — domain negative
**Requirement:** FIN-F-P07.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action respond-to-claim with the exception described
**Then:** No edits to payer adjudication; disputed balance not automatic patient debt

### FIN-F-P07-T3 — security/concurrency
**Requirement:** FIN-F-P07.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P08-T1 — positive UI/API
**Requirement:** FIN-F-P08.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid ReceivableProjection fixture
**When:** Execute: Read posted receivables, payments, reversals and credits -> Reconcile claim references -> Flag unmatched and overdue amounts
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P08-T2 — domain negative
**Requirement:** FIN-F-P08.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Receivables distinct from cash and commitments

### FIN-F-P08-T3 — security/concurrency
**Requirement:** FIN-F-P08.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### FIN-F-P09-T1 — positive UI/API
**Requirement:** FIN-F-P09.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid SettlementMatch fixture
**When:** Execute: Match payer remittance to verified bank/cash settlement -> Allocate by claim line -> Post receipt or queue difference
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P09-T2 — domain negative
**Requirement:** FIN-F-P09.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action reconcile-remittance with the exception described
**Then:** Partial/duplicate/wrong-currency payments not auto-cleared

### FIN-F-P09-T3 — security/concurrency
**Requirement:** FIN-F-P09.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P10-T1 — positive UI/API
**Requirement:** FIN-F-P10.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid Refund fixture
**When:** Execute: Check refundable balance and entitlement impacts -> Independent reviewer authorises -> Execute via permitted channel and reconcile
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P10-T2 — domain negative
**Requirement:** FIN-F-P10.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action request-refund with the exception described
**Then:** Never refund more than net paid; no cash refund from unknown settlement

### FIN-F-P10-T3 — security/concurrency
**Requirement:** FIN-F-P10.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P11-T1 — positive UI/API
**Requirement:** FIN-F-P11.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid CostSnapshot fixture
**When:** Execute: Read ledger/costing inputs -> Map service cost and overhead basis -> Approve versioned facility cost report
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P11-T2 — domain negative
**Requirement:** FIN-F-P11.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-costing with the exception described
**Then:** No duplicate overhead allocation or expenditure double count

### FIN-F-P11-T3 — security/concurrency
**Requirement:** FIN-F-P11.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P12-T1 — positive UI/API
**Requirement:** FIN-F-P12.
**Given:** Synthetic authorised actor Cashier with approved configuration and valid CashSession fixture
**When:** Execute: Count cash and match receipts -> Review variance independently -> Close session and post adjustment via ledger
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P12-T2 — domain negative
**Requirement:** FIN-F-P12.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action close-session with the exception described
**Then:** Closed session immutable; reopened corrections through audit process

### FIN-F-P12-T3 — security/concurrency
**Requirement:** FIN-F-P12.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-F-P13-T1 — positive UI/API
**Requirement:** FIN-F-P13.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid ReportRevision fixture
**When:** Execute: Derive revenue/expenditure from authoritative accounting and claim projections -> Check balancing and SHA crosswalk -> Approve minimum-data exchange
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-F-P13-T2 — domain negative
**Requirement:** FIN-F-P13.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action submit-report with the exception described
**Then:** No detailed bank or unrelated payroll/clinical data sent to OHN

### FIN-F-P13-T3 — security/concurrency
**Requirement:** FIN-F-P13.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P01-T1 — positive UI/API
**Requirement:** FIN-N-P01.
**Given:** Synthetic authorised actor Ministry programme authority with approved configuration and valid FinanceProjection fixture
**When:** Execute: Read funds, commitments, expenditure and settlement projections -> Compare budget vs actual -> Investigate mismatches
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P01-T2 — domain negative
**Requirement:** FIN-N-P01.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Never sum different currencies or cash/accrual measures without approved mapping

### FIN-N-P01-T3 — security/concurrency
**Requirement:** FIN-N-P01.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### FIN-N-P02-T1 — positive UI/API
**Requirement:** FIN-N-P02.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid Fund fixture
**When:** Execute: Create restricted fund and owner -> Validate grant or statute -> Independent approval activates spend controls
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P02-T2 — domain negative
**Requirement:** FIN-N-P02.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-fund with the exception described
**Then:** No fund pooling across restricted purposes without approved transfer

### FIN-N-P02-T3 — security/concurrency
**Requirement:** FIN-N-P02.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P03-T1 — positive UI/API
**Requirement:** FIN-N-P03.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid FundReceipt fixture
**When:** Execute: Register commitment separately from actual cash -> Match confirmed receipt -> Post approved accounting template
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P03-T2 — domain negative
**Requirement:** FIN-N-P03.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action post-revenue with the exception described
**Then:** Unconfirmed pledge not cash; duplicate bank reference flagged

### FIN-N-P03-T3 — security/concurrency
**Requirement:** FIN-N-P03.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P04-T1 — positive UI/API
**Requirement:** FIN-N-P04.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid BudgetAllocation fixture
**When:** Execute: Prepare allocations and commitments -> Validate appropriation and restrictions -> Independent approve amendments and effective version
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P04-T2 — domain negative
**Requirement:** FIN-N-P04.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-budget with the exception described
**Then:** Atomic available budget control; no overspend except explicit approved rule

### FIN-N-P04-T3 — security/concurrency
**Requirement:** FIN-N-P04.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P05-T1 — positive UI/API
**Requirement:** FIN-N-P05.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid PurchasingContract fixture
**When:** Execute: Verify provider and authorised purchasing policy -> Review service/rates/quality obligations -> Activate contract and publish roster
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P05-T2 — domain negative
**Requirement:** FIN-N-P05.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-contract with the exception described
**Then:** No conflicting active rates; historic service-date contract retained

### FIN-N-P05-T3 — security/concurrency
**Requirement:** FIN-N-P05.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P06-T1 — positive UI/API
**Requirement:** FIN-N-P06.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid ProviderObligation fixture
**When:** Execute: Freeze eligible roster and effective rates -> Calculate approved formula with exact decimals -> Review and generate obligation once
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P06-T2 — domain negative
**Requirement:** FIN-N-P06.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action calculate-obligation with the exception described
**Then:** No duplicate person-period attribution; corrections produce adjustment

### FIN-N-P06-T3 — security/concurrency
**Requirement:** FIN-N-P06.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P07-T1 — positive UI/API
**Requirement:** FIN-N-P07.
**Given:** Synthetic authorised actor Claims adjudicator with approved configuration and valid ClaimDecision fixture
**When:** Execute: Read OHN-51 claim and eligibility -> Review each line under approved tariffs and role separation -> Publish decision and payable reference
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P07-T2 — domain negative
**Requirement:** FIN-N-P07.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action adjudicate-via-owner with the exception described
**Then:** No competing claims adjudication engine; medical review where required

### FIN-N-P07-T3 — security/concurrency
**Requirement:** FIN-N-P07.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P08-T1 — positive UI/API
**Requirement:** FIN-N-P08.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid ProviderObligation fixture
**When:** Execute: Link adjudicated claims or contract-derived obligation -> Reserve/consume budget atomically -> Create payable without implying settlement
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P08-T2 — domain negative
**Requirement:** FIN-N-P08.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-obligation with the exception described
**Then:** No duplicate obligation for claim line/contract-period

### FIN-N-P08-T3 — security/concurrency
**Requirement:** FIN-N-P08.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P09-T1 — positive UI/API
**Requirement:** FIN-N-P09.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid PayeeVersion fixture
**When:** Execute: Verify authorised provider and destination out-of-band -> Independent approval of effective-dated change -> Freeze destination per instruction
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P09-T2 — domain negative
**Requirement:** FIN-N-P09.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-payee with the exception described
**Then:** Never expose account secrets or permit same maker/checker

### FIN-N-P09-T3 — security/concurrency
**Requirement:** FIN-N-P09.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P10-T1 — positive UI/API
**Requirement:** FIN-N-P10.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid PaymentInstruction fixture
**When:** Execute: Prepare batch and lock obligations -> Independent approver checks budget/contract/destination -> Release instruction to licensed provider/treasury
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P10-T2 — domain negative
**Requirement:** FIN-N-P10.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action release-instruction with the exception described
**Then:** Release != paid; uncertain network response status-check before retry

### FIN-N-P10-T3 — security/concurrency
**Requirement:** FIN-N-P10.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P11-T1 — positive UI/API
**Requirement:** FIN-N-P11.
**Given:** Synthetic authorised actor Treasury/settlement officer with approved configuration and valid Settlement fixture
**When:** Execute: Verify authoritative settlement evidence -> Match exact amount/currency/reference -> Post settlement and remittance or exception
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P11-T2 — domain negative
**Requirement:** FIN-N-P11.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action reconcile-settlement with the exception described
**Then:** Mismatch/reversal creates controlled adjustment; no invented success

### FIN-N-P11-T3 — security/concurrency
**Requirement:** FIN-N-P11.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P12-T1 — positive UI/API
**Requirement:** FIN-N-P12.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid JournalEntry fixture
**When:** Execute: Create balanced journal from authorised business event -> Validate account/fund/currency and unique key -> Post or reverse via approved close policy
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P12-T2 — domain negative
**Requirement:** FIN-N-P12.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action post-journal with the exception described
**Then:** No destructive edit to posted entry; closed period controlled adjustment

### FIN-N-P12-T3 — security/concurrency
**Requirement:** FIN-N-P12.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P13-T1 — positive UI/API
**Requirement:** FIN-N-P13.
**Given:** Synthetic authorised actor Finance officer with approved configuration and valid GrantReport fixture
**When:** Execute: Link eligible costs and grant restrictions -> Review milestones and variance -> Produce donor-approved expense report
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P13-T2 — domain negative
**Requirement:** FIN-N-P13.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-grant-report with the exception described
**Then:** Restricted grant costs cannot be charged twice across donors

### FIN-N-P13-T3 — security/concurrency
**Requirement:** FIN-N-P13.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P14-T1 — positive UI/API
**Requirement:** FIN-N-P14.
**Given:** Synthetic authorised actor Analyst with approved configuration and valid HealthAccountSnapshot fixture
**When:** Execute: Map expenditure by function/provider/financing scheme and other approved dimensions -> Eliminate internal transfers -> Approve reconciled version with residuals
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P14-T2 — domain negative
**Requirement:** FIN-N-P14.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-health-account with the exception described
**Then:** No conversion of gross transfers into final consumption; unknown classification visible

### FIN-N-P14-T3 — security/concurrency
**Requirement:** FIN-N-P14.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P15-T1 — positive UI/API
**Requirement:** FIN-N-P15.
**Given:** Synthetic authorised actor Auditor with approved configuration and valid FinanceInvestigation fixture
**When:** Execute: Review anomaly and conflicts -> Independent investigator documents decision -> Resolve or escalate under legal procedure
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P15-T2 — domain negative
**Requirement:** FIN-N-P15.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action decide-investigation with the exception described
**Then:** No automatic fraud finding or denial of medically necessary care

### FIN-N-P15-T3 — security/concurrency
**Requirement:** FIN-N-P15.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### FIN-N-P16-T1 — positive UI/API
**Requirement:** FIN-N-P16.
**Given:** Synthetic authorised actor Ministry programme authority with approved configuration and valid ReportRevision fixture
**When:** Execute: Assemble balanced versioned datasets -> Validate disclosure and accounting scope -> Publish approved recipient report and track receipt
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### FIN-N-P16-T2 — domain negative
**Requirement:** FIN-N-P16.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action publish-report with the exception described
**Then:** Reject incompatible currency or unbalanced total; no unauthorised detailed ledger disclosure

### FIN-N-P16-T3 — security/concurrency
**Requirement:** FIN-N-P16.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-F-P01-T1 — positive UI/API
**Requirement:** SUR-F-P01.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid SurveillanceProjection fixture
**When:** Execute: Read active signals, case notifications, report deadlines and overdue acknowledgements -> Drill authorised work items -> Review gaps
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P01-T2 — domain negative
**Requirement:** SUR-F-P01.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Missing source not zero; no dashboard dependence for urgent clinical action

### SUR-F-P01-T3 — security/concurrency
**Requirement:** SUR-F-P01.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### SUR-F-P02-T1 — positive UI/API
**Requirement:** SUR-F-P02.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid SurveillanceSignal fixture
**When:** Execute: Generate candidate from approved diagnoses, lab or event rules -> Officer/clinician review suspected notification -> Route valid case to shared case engine
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P02-T2 — domain negative
**Requirement:** SUR-F-P02.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action review-signal with the exception described
**Then:** Unrelated result or unsigned rule not valid; no duplicate malaria case

### SUR-F-P02-T3 — security/concurrency
**Requirement:** SUR-F-P02.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-F-P03-T1 — positive UI/API
**Requirement:** SUR-F-P03.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid CaseNotification fixture
**When:** Execute: Populate from existing encounter/test -> Validate mandatory minimum case fields and due time -> Submit immediately or queue and invoke approved urgent fallback
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P03-T2 — domain negative
**Requirement:** SUR-F-P03.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action notify-case with the exception described
**Then:** No extra full-chart transfer; reporting independent from financial gate

### SUR-F-P03-T3 — security/concurrency
**Requirement:** SUR-F-P03.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-F-P04-T1 — positive UI/API
**Requirement:** SUR-F-P04.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid CaseNotification fixture
**When:** Execute: Review case version and source evidence -> Request source correction if needed -> Publish corrected/retracted notification
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P04-T2 — domain negative
**Requirement:** SUR-F-P04.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action revise-notification with the exception described
**Then:** Never delete history; correction cascades to aggregate and responsible clinician

### SUR-F-P04-T3 — security/concurrency
**Requirement:** SUR-F-P04.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-F-P05-T1 — positive UI/API
**Requirement:** SUR-F-P05.
**Given:** Synthetic authorised actor Laboratory verifier with approved configuration and valid DiagnosticEvidence fixture
**When:** Execute: Verify LIS result once -> Map approved disease rule -> Notify clinical team and surveillance without duplicate lab entry
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P05-T2 — domain negative
**Requirement:** SUR-F-P05.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action link-lab-signal with the exception described
**Then:** Amended result must retract obsolete signal and reopen acknowledgement task

### SUR-F-P05-T3 — security/concurrency
**Requirement:** SUR-F-P05.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-F-P06-T1 — positive UI/API
**Requirement:** SUR-F-P06.
**Given:** Synthetic authorised actor Community health worker with approved configuration and valid EventSignal fixture
**When:** Execute: Record community signal or unusual event with minimum data -> Officer verifies and categorises -> Escalate credible signal
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P06-T2 — domain negative
**Requirement:** SUR-F-P06.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action submit-event-signal with the exception described
**Then:** Unverified rumour not counted as confirmed case; reporter confidentiality

### SUR-F-P06-T3 — security/concurrency
**Requirement:** SUR-F-P06.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-F-P07-T1 — positive UI/API
**Requirement:** SUR-F-P07.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid InvestigationTask fixture
**When:** Execute: Receive authorised district task -> Collect approved evidence and contact follow-up if allowed -> Submit findings with receipt
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P07-T2 — domain negative
**Requirement:** SUR-F-P07.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action submit-investigation with the exception described
**Then:** Restrict line-list/contact access by assignment; urgent task uses approved fallback

### SUR-F-P07-T3 — security/concurrency
**Requirement:** SUR-F-P07.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-F-P08-T1 — positive UI/API
**Requirement:** SUR-F-P08.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid ContactFollowup fixture
**When:** Execute: Create permitted contact record from approved protocol -> Schedule follow-up -> Report monitored status to responsible officer
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P08-T2 — domain negative
**Requirement:** SUR-F-P08.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action update-contact with the exception described
**Then:** No mass contact list sharing; retention and purpose restricted

### SUR-F-P08-T3 — security/concurrency
**Requirement:** SUR-F-P08.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-F-P09-T1 — positive UI/API
**Requirement:** SUR-F-P09.
**Given:** Synthetic authorised actor Clinician with approved configuration and valid SurveillanceCase fixture
**When:** Execute: Link discharge/transfer/death source -> Verify disease attribution -> Send updated case status and follow-up tasks
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P09-T2 — domain negative
**Requirement:** SUR-F-P09.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action record-outcome with the exception described
**Then:** Outcome unknown stays unknown; referral receipt is not treatment

### SUR-F-P09-T3 — security/concurrency
**Requirement:** SUR-F-P09.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-F-P10-T1 — positive UI/API
**Requirement:** SUR-F-P10.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid ReportRevision fixture
**When:** Execute: Generate report from expected feeds and definitions -> Validate explicit zero or incomplete/missing -> Reviewer submits and records receipt
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P10-T2 — domain negative
**Requirement:** SUR-F-P10.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action submit-report with the exception described
**Then:** No zero if missing source or truncated scan; late report creates revision

### SUR-F-P10-T3 — security/concurrency
**Requirement:** SUR-F-P10.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-F-P11-T1 — positive UI/API
**Requirement:** SUR-F-P11.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid DataQualityIssue fixture
**When:** Execute: Receive OHN data-quality/response feedback -> Fix authoritative local records or provide explanation -> Resubmit revision and acknowledge task
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-F-P11-T2 — domain negative
**Requirement:** SUR-F-P11.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action resolve-feedback with the exception described
**Then:** No unauthorised remote rewrite of hospital chart

### SUR-F-P11-T3 — security/concurrency
**Requirement:** SUR-F-P11.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P01-T1 — positive UI/API
**Requirement:** SUR-N-P01.
**Given:** Synthetic authorised actor Ministry programme authority with approved configuration and valid SurveillanceProjection fixture
**When:** Execute: Read authorised case/aggregate streams and expected reporters -> Compare trends and signal priority -> Drill by permitted geographic scope
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P01-T2 — domain negative
**Requirement:** SUR-N-P01.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Do not present incomplete areas as disease-free; maps suppress small cells

### SUR-N-P01-T3 — security/concurrency
**Requirement:** SUR-N-P01.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### SUR-N-P02-T1 — positive UI/API
**Requirement:** SUR-N-P02.
**Given:** Synthetic authorised actor Policy administrator with approved configuration and valid SurveillancePolicy fixture
**When:** Execute: Draft versioned clinical/epidemiology rule and deadlines -> Test positive/negative/correction fixtures -> Independent approval and signed release
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P02-T2 — domain negative
**Requirement:** SUR-N-P02.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-policy with the exception described
**Then:** No generic positive lab report = disease; no synthetic policy active in real deployment

### SUR-N-P02-T3 — security/concurrency
**Requirement:** SUR-N-P02.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P03-T1 — positive UI/API
**Requirement:** SUR-N-P03.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid InboundMessage fixture
**When:** Execute: Validate issuer, legal scope, schema, version and identity -> Route accepted notification or quarantine -> Return business receipt to facility
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P03-T2 — domain negative
**Requirement:** SUR-N-P03.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action resolve-intake with the exception described
**Then:** Duplicate key same payload replay; changed payload conflict; missing dependencies retry

### SUR-N-P03-T3 — security/concurrency
**Requirement:** SUR-N-P03.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P04-T1 — positive UI/API
**Requirement:** SUR-N-P04.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid SurveillanceCase fixture
**When:** Execute: Compare linked lab/diagnosis/transfer revisions -> Resolve duplicate or recurrence under approved episode rule -> Recalculate affected aggregates
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P04-T2 — domain negative
**Requirement:** SUR-N-P04.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action reconcile-case with the exception described
**Then:** Cross-border cases and ambiguous identity kept distinct; reversible merge review

### SUR-N-P04-T3 — security/concurrency
**Requirement:** SUR-N-P04.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P05-T1 — positive UI/API
**Requirement:** SUR-N-P05.
**Given:** Synthetic authorised actor Policy administrator with approved configuration and valid ReportingCalendar fixture
**When:** Execute: Load effective facility roster and boundary mapping -> Configure immediate and periodic reporting obligations -> Approve calendar and distribute
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P05-T2 — domain negative
**Requirement:** SUR-N-P05.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-calendar with the exception described
**Then:** Facility closure/reopening effective-dated; no false missing report

### SUR-N-P05-T3 — security/concurrency
**Requirement:** SUR-N-P05.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P06-T1 — positive UI/API
**Requirement:** SUR-N-P06.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid SurveillanceAlert fixture
**When:** Execute: Review threshold, baseline and source quality -> Classify data-quality vs suspected event -> Assign incident or dismiss with evidence
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P06-T2 — domain negative
**Requirement:** SUR-N-P06.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action triage-alert with the exception described
**Then:** No automated confirmed outbreak or public notice

### SUR-N-P06-T3 — security/concurrency
**Requirement:** SUR-N-P06.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P07-T1 — positive UI/API
**Requirement:** SUR-N-P07.
**Given:** Synthetic authorised actor District surveillance officer with approved configuration and valid OutbreakIncident fixture
**When:** Execute: Verify alert and declare incident only through authorised authority -> Assign response plan and resources -> Track updates, closure and reopening
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P07-T2 — domain negative
**Requirement:** SUR-N-P07.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action transition-incident with the exception described
**Then:** No self-declared national emergency by system; official authority required

### SUR-N-P07-T3 — security/concurrency
**Requirement:** SUR-N-P07.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P08-T1 — positive UI/API
**Requirement:** SUR-N-P08.
**Given:** Synthetic authorised actor District surveillance officer with approved configuration and valid InvestigationTask fixture
**When:** Execute: Assign investigation and samples to authorised facility/lab -> Track receipt and findings -> Review task completion
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P08-T2 — domain negative
**Requirement:** SUR-N-P08.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action manage-investigation with the exception described
**Then:** Sample/result mismatch quarantined; chain of custody retained

### SUR-N-P08-T3 — security/concurrency
**Requirement:** SUR-N-P08.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P09-T1 — positive UI/API
**Requirement:** SUR-N-P09.
**Given:** Synthetic authorised actor Surveillance officer with approved configuration and valid ContactFollowup fixture
**When:** Execute: Assign contacts to responsible teams where approved -> Monitor completion, transfer and escalation -> Close under protocol
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P09-T2 — domain negative
**Requirement:** SUR-N-P09.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action assign-contact with the exception described
**Then:** No broad contact download; prohibit reuse for unrelated purpose

### SUR-N-P09-T3 — security/concurrency
**Requirement:** SUR-N-P09.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P10-T1 — positive UI/API
**Requirement:** SUR-N-P10.
**Given:** Synthetic authorised actor District surveillance officer with approved configuration and valid EventSignal fixture
**When:** Execute: Review community, animal, environmental or laboratory signals from authorised sources -> Verify and triage -> Route to competent authority
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P10-T2 — domain negative
**Requirement:** SUR-N-P10.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action review-event-signal with the exception described
**Then:** No patient linkage inferred from area alone; intersector data-sharing agreement required

### SUR-N-P10-T3 — security/concurrency
**Requirement:** SUR-N-P10.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P11-T1 — positive UI/API
**Requirement:** SUR-N-P11.
**Given:** Synthetic authorised actor Ministry programme authority with approved configuration and valid ResponseAction fixture
**When:** Execute: Assign intervention and resource requests -> Track task verification and approved communication -> Close with after-action evidence
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P11-T2 — domain negative
**Requirement:** SUR-N-P11.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action approve-response-action with the exception described
**Then:** Public communication requires designated authority and disclosure approval

### SUR-N-P11-T3 — security/concurrency
**Requirement:** SUR-N-P11.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P12-T1 — positive UI/API
**Requirement:** SUR-N-P12.
**Given:** Synthetic authorised actor Ministry programme authority with approved configuration and valid ReportRevision fixture
**When:** Execute: Validate expected roster and data completeness -> Approve privacy-checked report -> Submit, receive acceptance/rejection and reconcile
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P12-T2 — domain negative
**Requirement:** SUR-N-P12.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action publish-report with the exception described
**Then:** No dual upload of same data set from MEDICURIA and OHN; late corrections new revision

### SUR-N-P12-T3 — security/concurrency
**Requirement:** SUR-N-P12.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### SUR-N-P13-T1 — positive UI/API
**Requirement:** SUR-N-P13.
**Given:** Synthetic authorised actor District surveillance officer with approved configuration and valid DataQualityIssue fixture
**When:** Execute: Detect outliers, missing feeds, truncation or stale policy -> Send feedback to reporting owner -> Verify source revision and close
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### SUR-N-P13-T2 — domain negative
**Requirement:** SUR-N-P13.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action assign-feedback with the exception described
**Then:** Flag incomplete national publication; no source-record editing

### SUR-N-P13-T3 — security/concurrency
**Requirement:** SUR-N-P13.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-F-P01-T1 — positive UI/API
**Requirement:** X-F-P01.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid ExchangeConnection fixture
**When:** Execute: Verify tenant/facility binding and trust -> Register approved sender -> Test synthetic handshake and capability exchange
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-F-P01-T2 — domain negative
**Requirement:** X-F-P01.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-connection with the exception described
**Then:** No real-data connection without approved agreement/certificates

### X-F-P01-T3 — security/concurrency
**Requirement:** X-F-P01.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-F-P02-T1 — positive UI/API
**Requirement:** X-F-P02.
**Given:** Synthetic authorised actor Privacy officer with approved configuration and valid SharingPolicy fixture
**When:** Execute: Review statutory vs consent-authorised processing -> Configure minimum dataset and recipient -> Approve scoped policy and test enforcement
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-F-P02-T2 — domain negative
**Requirement:** X-F-P02.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-sharing-policy with the exception described
**Then:** No blanket sharing; consent revocation stops consent-based exchange, not lawful mandatory reporting

### X-F-P02-T3 — security/concurrency
**Requirement:** X-F-P02.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-F-P03-T1 — positive UI/API
**Requirement:** X-F-P03.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid MappingVersion fixture
**When:** Execute: Map source code and org unit to approved target -> Test fixtures including unknown codes -> Review and activate signed map
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-F-P03-T2 — domain negative
**Requirement:** X-F-P03.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-mapping with the exception described
**Then:** Unknown or ambiguous mapping quarantined, not guessed

### X-F-P03-T3 — security/concurrency
**Requirement:** X-F-P03.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-F-P04-T1 — positive UI/API
**Requirement:** X-F-P04.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid OutboundMessage fixture
**When:** Execute: Read locally committed events and delivery status -> Inspect permitted receipt and correlation metadata -> Escalate failed or overdue acknowledgements
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-F-P04-T2 — domain negative
**Requirement:** X-F-P04.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Redact clinical payload in operational logs; no success on transport alone

### X-F-P04-T3 — security/concurrency
**Requirement:** X-F-P04.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### X-F-P05-T1 — positive UI/API
**Requirement:** X-F-P05.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid ExchangeException fixture
**When:** Execute: Inspect error in authorised scope -> Repair mapping or request source revision -> Redrive same ID if unchanged or send new revision
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-F-P05-T2 — domain negative
**Requirement:** X-F-P05.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action resolve-message with the exception described
**Then:** Cannot edit signed payload; no infinite retry; consent checked again on replay

### X-F-P05-T3 — security/concurrency
**Requirement:** X-F-P05.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-F-P06-T1 — positive UI/API
**Requirement:** X-F-P06.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid InboundMessage fixture
**When:** Execute: Verify sender and sequence -> Route feedback to appropriate local owner or stage signed policy -> Acknowledge applied or refused
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-F-P06-T2 — domain negative
**Requirement:** X-F-P06.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action apply-feedback with the exception described
**Then:** External message cannot overwrite clinical source or post money without workflow

### X-F-P06-T3 — security/concurrency
**Requirement:** X-F-P06.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-F-P07-T1 — positive UI/API
**Requirement:** X-F-P07.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid ReconciliationRun fixture
**When:** Execute: Compare local events and receiver accepted versions -> Resolve missing/duplicate data -> Approve report owner per recipient and period
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-F-P07-T2 — domain negative
**Requirement:** X-F-P07.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action reconcile-exchange with the exception described
**Then:** No same dataset direct and via OHN; mismatched watermark prevents final reconciliation

### X-F-P07-T3 — security/concurrency
**Requirement:** X-F-P07.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-F-P08-T1 — positive UI/API
**Requirement:** X-F-P08.
**Given:** Synthetic authorised actor Registration officer with approved configuration and valid IdentityLink fixture
**When:** Execute: Resolve or create provisional local record -> Review authorised national identifier match -> Link through OHN MPI or approved issuer with merge/unmerge receipt
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-F-P08-T2 — domain negative
**Requirement:** X-F-P08.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action resolve-identity with the exception described
**Then:** No weak auto-merge or national ID invented; care not blocked for unknown emergency patient

### X-F-P08-T3 — security/concurrency
**Requirement:** X-F-P08.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-N-P01-T1 — positive UI/API
**Requirement:** X-N-P01.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid ExchangeConnection fixture
**When:** Execute: Verify source and permitted scopes -> Approve certificate and service identity -> Publish capability/endpoint registration
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-N-P01-T2 — domain negative
**Requirement:** X-N-P01.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-sender with the exception described
**Then:** Revoked credential denied and audited; never wildcard jurisdiction

### X-N-P01-T3 — security/concurrency
**Requirement:** X-N-P01.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-N-P02-T1 — positive UI/API
**Requirement:** X-N-P02.
**Given:** Synthetic authorised actor Policy administrator with approved configuration and valid AuthorityBinding fixture
**When:** Execute: Register one owner for dataset/authority and reporting path -> Run migration/fencing tests -> Approve effective route and cutover
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-N-P02-T2 — domain negative
**Requirement:** X-N-P02.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-authority with the exception described
**Then:** No dual writer, old epoch rejected; cutover requires reconciliation

### X-N-P02-T3 — security/concurrency
**Requirement:** X-N-P02.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-N-P03-T1 — positive UI/API
**Requirement:** X-N-P03.
**Given:** Synthetic authorised actor Policy administrator with approved configuration and valid PolicyDistribution fixture
**When:** Execute: Validate approvals and semantic versions -> Sign and release to authorised facilities -> Track receipt, staging and activation
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-N-P03-T2 — domain negative
**Requirement:** X-N-P03.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action publish-policy with the exception described
**Then:** Expired, unsigned, synthetic or incompatible pack cannot activate

### X-N-P03-T3 — security/concurrency
**Requirement:** X-N-P03.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-N-P04-T1 — positive UI/API
**Requirement:** X-N-P04.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid InboundMessage fixture
**When:** Execute: View committed ingestion metadata -> Inspect version/watermark and receiver receipt -> Assign exception without exposing payload
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-N-P04-T2 — domain negative
**Requirement:** X-N-P04.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action read with the exception described
**Then:** Accepted transport distinct from applied record and published aggregate

### X-N-P04-T3 — security/concurrency
**Requirement:** X-N-P04.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised scope; no leakage via totals, exports or cache; bounded pagination.

### X-N-P05-T1 — positive UI/API
**Requirement:** X-N-P05.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid ExchangeException fixture
**When:** Execute: Review missing prerequisite or invalid contract -> Obtain mapping/authorised correction -> Redrive safely and issue final receipt
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-N-P05-T2 — domain negative
**Requirement:** X-N-P05.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action resolve-message with the exception described
**Then:** Poison messages remain quarantined; no bypass of tenant/purpose validation

### X-N-P05-T3 — security/concurrency
**Requirement:** X-N-P05.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-N-P06-T1 — positive UI/API
**Requirement:** X-N-P06.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid RecipientAdapter fixture
**When:** Execute: Configure certified recipient and mapping -> Run contract and failure tests -> Activate permitted route only
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-N-P06-T2 — domain negative
**Requirement:** X-N-P06.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action activate-adapter with the exception described
**Then:** Missing certification or policy blocks real exchange; credentials never in UI/logs

### X-N-P06-T3 — security/concurrency
**Requirement:** X-N-P06.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-N-P07-T1 — positive UI/API
**Requirement:** X-N-P07.
**Given:** Synthetic authorised actor Integration administrator with approved configuration and valid ReconciliationRun fixture
**When:** Execute: Compare source/receiver accepted IDs and revisions -> Detect gaps and request replay -> Confirm matching watermark and issue reconciliation receipt
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-N-P07-T2 — domain negative
**Requirement:** X-N-P07.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action reconcile-exchange with the exception described
**Then:** Gap or source truncation keeps data incomplete; no silent finalisation

### X-N-P07-T3 — security/concurrency
**Requirement:** X-N-P07.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### X-N-P08-T1 — positive UI/API
**Requirement:** X-N-P08.
**Given:** Synthetic authorised actor Privacy officer with approved configuration and valid GovernanceCase fixture
**When:** Execute: Review access/disclosure, rights or security incident -> Apply authorised retention/hold/correction workflow -> Record decision and downstream cache/backup handling
**Then:** Expected page state, owner-only commit or scoped read, correct status and source revision; command returns receipt and audit, no duplicate source entry.

### X-N-P08-T2 — domain negative
**Requirement:** X-N-P08.
**Given:** Synthetic fixture exercising the documented exception or missing prerequisite
**When:** Attempt the action resolve-governance-request with the exception described
**Then:** Do not delete statutory records or expose identifiable analytics; independent review

### X-N-P08-T3 — security/concurrency
**Requirement:** X-N-P08.
**Given:** Wrong-purpose actor, cross-tenant reference, stale version or duplicated request
**When:** Call page API directly bypassing UI; repeat valid command with same idempotency key and changed body
**Then:** Deny unauthorised/foreign scope without PHI; stale version 409; exact replay yields original receipt; changed body 409; no duplicate business effect.

### W-M01-T — end-to-end cross-product
**Requirement:** W-M01.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Clinician assesses, LIS verifies, clinician reviews case; local outbox commits with source; national surveillance owner accepts authorised minimum record and programme projection updates.; inject failure Network outage queues locally; urgent clinical/reporting fallback not dependent on OHN. Never infer diagnosis from fever or unrelated positive test.
**Then:** All step receipts match; no duplicate or prohibited business effect; Network outage queues locally; urgent clinical/reporting fallback not dependent on OHN. Never infer diagnosis from fever or unrelated positive test.

### W-M02-T — end-to-end cross-product
**Requirement:** W-M02.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Lab signs new source revision and supersedes old; clinician sees correction task; case classification reassessed; retract previous contribution and recalculate period; publish correction if already submitted.; inject failure Old result stays immutable; out-of-order revision waits or fetches missing predecessor; accepted final report superseded by approved new revision.
**Then:** All step receipts match; no duplicate or prohibited business effect; Old result stays immutable; out-of-order revision waits or fetches missing predecessor; accepted final report superseded by approved new revision.

### W-M03-T — end-to-end cross-product
**Requirement:** W-M03.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Danger signs trigger urgent clinician action; admission/referral owner sends minimum transfer; receiving facility acknowledges receipt and outcome separately; originating clinician follows up.; inject failure Missing acknowledgement escalates; payment or exchange cannot block emergency stabilisation; unknown outcome retained.
**Then:** All step receipts match; no duplicate or prohibited business effect; Missing acknowledgement escalates; payment or exchange cannot block emergency stabilisation; unknown outcome retained.

### W-M04-T — end-to-end cross-product
**Requirement:** W-M04.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Programme authority publishes approved round; local worker records actual delivery and stock source; verify recipient/round and quantity; national reconciles targets and supply.; inject failure No duplicate intervention, incompatible units or expired products counted; adverse event uses clinical referral.
**Then:** All step receipts match; no duplicate or prohibited business effect; No duplicate intervention, incompatible units or expired products counted; adverse event uses clinical referral.

### W-M05-T — end-to-end cross-product
**Requirement:** W-M05.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Existing ANC/immunisation record creates linked intervention; record eligibility, delivery, refusal/defer and adverse events; report approved aggregate.; inject failure Country-approved schedules only; no algorithmic dose recommendation from incomplete record.
**Then:** All step receipts match; no duplicate or prohibited business effect; Country-approved schedules only; no algorithmic dose recommendation from incomplete record.

### W-M06-T — end-to-end cross-product
**Requirement:** W-M06.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Import authorised research/entomology measures; approve lineage; link programme targets and financing authority allocation; evaluate variance.; inject failure Keep operational and research purposes separate; projections carry uncertainty; no invented causal result.
**Then:** All step receipts match; no duplicate or prohibited business effect; Keep operational and research purposes separate; projections carry uncertainty; no invented causal result.

### W-U01-T — end-to-end cross-product
**Requirement:** W-U01.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Reuse local patient identity; query national scheme; submit assisted application only where delegated; authoritative decision returned; evaluate on service date.; inject failure Existing national registry wins; provisional identity or pending application is not active membership.
**Then:** All step receipts match; no duplicate or prohibited business effect; Existing national registry wins; provisional identity or pending application is not active membership.

### W-U02-T — end-to-end cross-product
**Requirement:** W-U02.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Coverage check -> approved quote -> atomic payer reservation -> local care -> actual service consumption -> claim line; release unused quantities.; inject failure Concurrent last benefit cannot be consumed twice; timeout unknown; emergency bypass; no automatic liability reallocation.
**Then:** All step receipts match; no duplicate or prohibited business effect; Concurrent last benefit cannot be consumed twice; timeout unknown; emergency bypass; no automatic liability reallocation.

### W-U03-T — end-to-end cross-product
**Requirement:** W-U03.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Apply approved subsidy decision and sponsor allocation; collect authorised contribution; reconcile confirmed receipt; authority updates effective membership.; inject failure Pending/failed/reversed receipt not valid renewal; correct payment and coverage separately.
**Then:** All step receipts match; no duplicate or prohibited business effect; Pending/failed/reversed receipt not valid renewal; correct payment and coverage separately.

### W-U04-T — end-to-end cross-product
**Requirement:** W-U04.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Explain decision, log complaint; independent review uses service-date policy; issue remedy and notification; verify implementation.; inject failure No retaliation or care denial; original maker cannot decide own appeal; keep prior decision history.
**Then:** All step receipts match; no duplicate or prohibited business effect; No retaliation or care denial; original maker cannot decide own appeal; keep prior decision history.

### W-U05-T — end-to-end cross-product
**Requirement:** W-U05.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Combine approved routine service, readiness and representative survey data; run defined methodology; publish disaggregated approved series.; inject failure Claims-only figures labelled operational proxy; never claim SDG 3.8.1 or 3.8.2 from enrolment or invoices alone.
**Then:** All step receipts match; no duplicate or prohibited business effect; Claims-only figures labelled operational proxy; never claim SDG 3.8.1 or 3.8.2 from enrolment or invoices alone.

### W-F01-T — end-to-end cross-product
**Requirement:** W-F01.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Actual service generates one charge, invoice and split; submit claim; payer adjudicates; finance creates obligation and independent release; bank confirms settlement; facility posts matched receipt.; inject failure Denied/disputed/partially paid separate; instruction release never equals payment; timeout status query before retry.
**Then:** All step receipts match; no duplicate or prohibited business effect; Denied/disputed/partially paid separate; instruction release never equals payment; timeout status query before retry.

### W-F02-T — end-to-end cross-product
**Requirement:** W-F02.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Check net settled balance and original allocation; approve reversal/refund; await operator confirmation; post compensating journals and adjust entitlement through owner.; inject failure Cannot refund pending or overpaid amount beyond authorised net; bank reversal reopens payable; no destructive edits.
**Then:** All step receipts match; no duplicate or prohibited business effect; Cannot refund pending or overpaid amount beyond authorised net; bank reversal reopens payable; no destructive edits.

### W-F03-T — end-to-end cross-product
**Requirement:** W-F03.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Approve fund restrictions; distinguish pledge vs receipt; allocate appropriation, reserve/commit and expense; post journals; reconcile grant milestone and restrictions.; inject failure Concurrent reservation cannot overspend budget; no duplicate donor charging; fiscal basis and chart approved before posting.
**Then:** All step receipts match; no duplicate or prohibited business effect; Concurrent reservation cannot overspend budget; no duplicate donor charging; fiscal basis and chart approved before posting.

### W-F04-T — end-to-end cross-product
**Requirement:** W-F04.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Activate effective provider contract, freeze attributed roster/rates, calculate approved obligation, verify destination and release independently, reconcile treasury evidence.; inject failure New bank destination cannot change existing instruction; capitation duplicate person-period caught; no unapproved risk formula.
**Then:** All step receipts match; no duplicate or prohibited business effect; New bank destination cannot change existing instruction; capitation duplicate person-period caught; no unapproved risk formula.

### W-F05-T — end-to-end cross-product
**Requirement:** W-F05.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Close cash session and reconcile accounting; map eligible expenditures; apply SHA 2011 classification and perimeter eliminations; publish reviewed totals.; inject failure No double counting transfers, cash/accrual, currency or capital/current expenditure; unknown codes quarantined.
**Then:** All step receipts match; no duplicate or prohibited business effect; No double counting transfers, cash/accrual, currency or capital/current expenditure; unknown codes quarantined.

### W-S01-T — end-to-end cross-product
**Requirement:** W-S01.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Approved code/test/event triggers local task; verify minimum case notification; transmit under approved reporting purpose; receipt and national alert review.; inject failure Unknown legal route/policy requires approved fallback and escalation; never silently suppress statutory reporting or expose full chart.
**Then:** All step receipts match; no duplicate or prohibited business effect; Unknown legal route/policy requires approved fallback and escalation; never silently suppress statutory reporting or expose full chart.

### W-S02-T — end-to-end cross-product
**Requirement:** W-S02.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Officer reviews alert, competent authority verifies/declares; assigns district/facility tasks; tracks samples, resources, communication and after-action closure.; inject failure Alert is not outbreak; response deadlines escalate; only designated authority declares/releases public message.
**Then:** All step receipts match; no duplicate or prohibited business effect; Alert is not outbreak; response deadlines escalate; only designated authority declares/releases public message.

### W-S03-T — end-to-end cross-product
**Requirement:** W-S03.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Receive minimal unverified signal; verify and assign incident; approve contact monitoring scope; close or transfer authorised contact task.; inject failure No patient linkage inferred from area; rumours and verified cases separate; restricted contact access and purge policy.
**Then:** All step receipts match; no duplicate or prohibited business effect; No patient linkage inferred from area; rumours and verified cases separate; restricted contact access and purge policy.

### W-S04-T — end-to-end cross-product
**Requirement:** W-S04.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Expected roster and deadlines; produce explicit zero only from complete validated source; approve report; receiver acknowledges; correct late data as new version.; inject failure Missing/truncated feed is partial or missing not zero; single reporting route per recipient and dataset.
**Then:** All step receipts match; no duplicate or prohibited business effect; Missing/truncated feed is partial or missing not zero; single reporting route per recipient and dataset.

### W-X01-T — end-to-end cross-product
**Requirement:** W-X01.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Confirm authorised source and recipient, signing trust, approved policy/mapping; run synthetic contract test; stage signed package and activate by effective date.; inject failure Invalid credential, unapproved purpose, mapping or incompatible pack prevents exchange only, not local care.
**Then:** All step receipts match; no duplicate or prohibited business effect; Invalid credential, unapproved purpose, mapping or incompatible pack prevents exchange only, not local care.

### W-X02-T — end-to-end cross-product
**Requirement:** W-X02.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Commit source + outbox atomically; sender retries same immutable ID; receiver commits inbox + effect + receipt; sender acknowledges; reconcile watermark/receipts.; inject failure Duplicate replay no effect, changed digest conflict, sequence gap quarantine, expired consent recheck; receiver outage leaves queued.
**Then:** All step receipts match; no duplicate or prohibited business effect; Duplicate replay no effect, changed digest conflict, sequence gap quarantine, expired consent recheck; receiver outage leaves queued.

### W-X03-T — end-to-end cross-product
**Requirement:** W-X03.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Review identity evidence, map namespace; freeze old writer, checkpoint, transfer verified delta, reconcile, increase epoch, route writes to new authority.; inject failure Never dual write; rollback requires post-cutover delta reconciliation and higher fencing epoch; merge/unmerge reprojects cases and benefits.
**Then:** All step receipts match; no duplicate or prohibited business effect; Never dual write; rollback requires post-cutover delta reconciliation and higher fencing epoch; merge/unmerge reprojects cases and benefits.

### W-X04-T — end-to-end cross-product
**Requirement:** W-X04.
**Given:** Synthetic source records, signed policy and role-specific users, both local and national adapters
**When:** Review legal basis and purpose; block unauthorised disclosure; manage request, retention/hold or incident; notify authorised controller and downstream as required.; inject failure Statutory/legal retention protected; backup restore re-applies tombstones and holds; no unbounded PHI logging.
**Then:** All step receipts match; no duplicate or prohibited business effect; Statutory/legal retention protected; backup restore re-applies tombstones and holds; no unbounded PHI logging.

### GAP-01-VERIFY — prior audit closure
**Requirement:** GAP-01.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Deploy each of three products with all OHN DNS/routes blocked; exercise its declared core workflows with the selected real local/external adapters.
**Then:** No hidden OHN calls, no runtime fake, no invented result; optional dependency outage degrades only its declared feature.

### GAP-02-VERIFY — prior audit closure
**Requirement:** GAP-02.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Pause a cutover mid-flight and inject delayed writes to the old owner; roll back after new owner accepts writes.
**Then:** Old epoch writes rejected; every accepted write has one authoritative home and all references and balances reconcile.

### GAP-03-VERIFY — prior audit closure
**Requirement:** GAP-03.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Deliver v3 before v2, redrive duplicate v3, replay retired schema and simulate outbox commit/publish failures.
**Then:** No stale overwrite, missing-version gap surfaced, valid replay idempotent and incompatible message quarantined.

### GAP-04-VERIFY — prior audit closure
**Requirement:** GAP-04.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Create two provisional patients offline and merge then unmerge after records are attached.
**Then:** No wrong-patient reattachment or lost provenance; clinical/financial records require explicit reassignment review where ambiguous.

### GAP-05-VERIFY — prior audit closure
**Requirement:** GAP-05.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Enumerate every endpoint with every permitted and denied role, cross-tenant IDs, expired delegation and revoked token.
**Then:** All denied accesses fail without sensitive inference; no bypass through exports, jobs or direct object IDs.

### GAP-06-VERIFY — prior audit closure
**Requirement:** GAP-06.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Process lawful deletion request on records linked to retained financial transactions, then restore an older backup.
**Then:** Protected evidence retained where legally required; eligible data removed or pseudonymised and deletion rules replayed after restore.

### GAP-07-VERIFY — prior audit closure
**Requirement:** GAP-07.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Revoke a lost device, change worker assignment, roll back clock and submit expired/conflicting offline records.
**Then:** No stale privileged write accepted; data never silently discarded or overwritten; authorised conflicts enter review.

### GAP-08-VERIFY — prior audit closure
**Requirement:** GAP-08.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Load the approved peak workload while a payer, DHIS2 endpoint and notification service fail; recover backlog and restore isolated backups.
**Then:** Core clinical operations preserved, explicit stale/incomplete states, no data loss outside approved RPO; measured throughput and latency documented.

### GAP-09-VERIFY — prior audit closure
**Requirement:** GAP-09.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Validate request/response/event examples, invalid fields, pagination and old client compatibility; trace each UI action to a permitted API.
**Then:** No ambiguous API action or undocumented state mutation; schema and compatibility tests pass.

### GAP-10-VERIFY — prior audit closure
**Requirement:** GAP-10.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Import unrelated positive, invalid RDT, conflicting microscopy and RDT, late correction and distinct repeat episodes under a validated synthetic policy.
**Then:** Only accepted episode transitions count; review unresolved evidence, retract old contributions and reproduce historical reporting.

### GAP-11-VERIFY — prior audit closure
**Requirement:** GAP-11.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Transfer one episode between districts, revise residence, and import records with unknown geography.
**Then:** Unique national counts and district-specific indicators use approved attribution; unknown category explicit; corrections restate affected periods.

### GAP-12-VERIFY — prior audit closure
**Requirement:** GAP-12.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Submit explicit zero report, omit another site, backfill a late report after approval and close a facility mid-period.
**Then:** Completeness denominator correct; missing never zero; late report creates a new traceable revision.

### GAP-13-VERIFY — prior audit closure
**Requirement:** GAP-13.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Trigger adjacent district alerts, miss acknowledgement, correct underlying results and attempt unauthorised closure.
**Then:** Appropriate authorised escalation, no automatic outbreak declaration, linked incident and preserved correction history.

### GAP-14-VERIFY — prior audit closure
**Requirement:** GAP-14.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Correct a result after referral, simulate unavailable receiving facility, and record disputed death attribution.
**Then:** Responsible care team receives/acknowledges correction; unresolved transfer escalates; unverified death does not count.

### GAP-15-VERIFY — prior audit closure
**Requirement:** GAP-15.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Two workers record one delivery offline; record wastage, refusal, ineligible recipient and late duplicate correction.
**Then:** One verified delivery; physical supply reconciliation balances, refusals separate, coverage uses the approved denominator.

### GAP-16-VERIFY — prior audit closure
**Requirement:** GAP-16.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Receive stale snapshot, inconsistent pack size, recalled lot and duplicate stock movement from two sources.
**Then:** No false stock availability or duplicate consumption; conversion errors quarantined and recall task linked.

### GAP-17-VERIFY — prior audit closure
**Requirement:** GAP-17.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Import nonrepresentative sample and a forecast, then compare actual spending and approved workplan targets.
**Then:** No unsupported national inference; forecast clearly distinguished; costs and targets trace to approved evidence.

### GAP-18-VERIFY — prior audit closure
**Requirement:** GAP-18.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Apply twice, renew after death correction, change guardian, and submit applicant without national identifier.
**Then:** Issuer-scoped duplicate resolution; no silent deletion/exclusion; authorised exceptions and historical coverage reproducible.

### GAP-19-VERIFY — prior audit closure
**Requirement:** GAP-19.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Two facilities request the last available benefit simultaneously; one cancels after approval and a claim is reversed.
**Then:** No cap overspend; reservation release and subsequent entitlement balance exact; unknown payer state does not become denial.

### GAP-20-VERIFY — prior audit closure
**Requirement:** GAP-20.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Present expired proof, stale revocation list and valid historical proof during payer outage; present emergency patient.
**Then:** No false live eligibility, no double allocation, emergency never blocked and review/guarantee states distinct.

### GAP-21-VERIFY — prior audit closure
**Requirement:** GAP-21.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Run emergency under payment/provider outage; then approved guarantee with no cash, partial coverage, denial after discharge.
**Then:** No emergency delay, no guarantee marked as cash, no unapproved debt transfer; existing payment workflows unaffected.

### GAP-22-VERIFY — prior audit closure
**Requirement:** GAP-22.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Reverse contribution after eligibility issued; process missed renewal, appeal and corrected entitlement.
**Then:** Historical decision retained; adjustments effective only under approved rules; appeal outcome propagates and is auditable.

### GAP-23-VERIFY — prior audit closure
**Requirement:** GAP-23.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Import biased claims-only dataset, nonrepresentative survey and incomplete provider roster.
**Then:** Official indicator unavailable where evidence invalid; operational indicators labelled; authorised results reproduce reference vectors.

### GAP-24-VERIFY — prior audit closure
**Requirement:** GAP-24.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Post pledge, receipt, commitment, accrual, partial payment, refund, cancellation and carryover in order and concurrently.
**Then:** Pledge not cash, balanced postings, no negative availability unless authorised, no duplicate expense, balances reconcile.

### GAP-25-VERIFY — prior audit closure
**Requirement:** GAP-25.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Correct capitation roster after payment, split cost between funders, and reject a restricted grant expense.
**Then:** One payable per authorised calculation, exact adjustment and co-financing sum, no double funding or overspend.

### GAP-26-VERIFY — prior audit closure
**Requirement:** GAP-26.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Import legacy paid claim with no statement; partially settle, reverse after close, then appeal changes approved amount.
**Then:** Unverified legacy payment flagged, no automatic repay; payable and recovery balances exact and original record preserved.

### GAP-27-VERIFY — prior audit closure
**Requirement:** GAP-27.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Change bank details after approval, replay callback, send duplicate instruction and simulate timeout after acceptance.
**Then:** Altered payee invalidates prior approval; no duplicate payout, no manual settled flag, mismatch enters review.

### GAP-28-VERIFY — prior audit closure
**Requirement:** GAP-28.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Allocate 100 XAF across three equal shares, test fractional source values, overflow, rate correction and multi-currency reversal.
**Then:** Approved rounding totals exactly; no overflow or silent conversion; journal balanced in appropriate currency/book.

### GAP-29-VERIFY — prior audit closure
**Requirement:** GAP-29.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Consolidate donor-to-fund-to-provider flow; flag a false-positive duplicate and attempt unauthorised investigator export.
**Then:** No double count; unknown mapping explicit; investigated false positive closed with reason; sensitive evidence protected.

### GAP-30-VERIFY — prior audit closure
**Requirement:** GAP-30.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Generate trace matrix from requirements and actual test IDs; run all scenarios in standalone, OHN-integrated and supported external modes with regression, contract, security and restore suites.
**Then:** 39/39 baseline requirements explicitly linked; all new gap requirements linked; no critical/high unresolved defect for affected release; results attached, not assumed.

### GAP-31-VERIFY — prior audit closure
**Requirement:** GAP-31.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Attempt to enable each real-data or money-moving feature with one mandatory approval or upstream remediation missing.
**Then:** Affected feature stays disabled; gate shows missing evidence; unrelated approved capability can continue safely.

### GAP-32-VERIFY — prior audit closure
**Requirement:** GAP-32.
**Given:** Approved synthetic configuration and relevant fixture
**When:** Try to activate demo case/eligibility/tariff policy or live payer/payment/DHIS2 integration with no approved evidence.
**Then:** No synthetic rules or fabricated success in production; country-specific decisions remain traceable and revocable.

### C01-T — cross-cutting control
**Requirement:** C01.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Test boot with OHN unreachable; local clinical source writes and local reports continue; remote-only actions show unconfigured.
**Then:** For each jurisdiction, tenant, scheme, facility and dataset maintain owner, adapter, purpose, epoch and effective interval. The same clinical/programme rules library runs in local and standalone deployment; native OHN uses existing owner through ports. No direct cross-schema writes or remote requirement for local clinical care. Bind exactly one authority per capability. Standalone needs local identity, facility registry, terminology, policy, audit, database, outbox/inbox and role authentication; optionally authorised external registry/payer/LMIS/DHIS2. National publishing, cross-facility cap reservations and live transfers disabled when authority absent.

### C02-T — cross-cutting control
**Requirement:** C02.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Two facilities use same local patient number; distinct source namespaces; review merge and unmerge recomputes affected case projections.
**Then:** Local MEDICURIA patient UUID is local; OHN Health ID is issuer-qualified reference. Maintain provisional subjects, duplicate candidate review, merge/unmerge history, guardian/delegation validity and restricted unknown patients. Never auto-merge on weak demographic match; emergency care allowed with provisional identity. Store service location, residence, exposure/origin and reporting jurisdiction separately; effective-dated boundary and population denominator versions.

### C03-T — cross-cutting control
**Requirement:** C03.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Positive unrelated lab plus malaria-negative result cannot be counted; expired pack does not activate; emergency care remains available.
**Then:** Clinical source of truth remains signed EMR/LIS. Rule packs include authority, version, source guideline, jurisdiction, effective interval, test-code/organism/specimen/method/status, allowed classifications, episode rules, approval receipts and signature. Draft -> validated -> approved -> staged -> active -> retired/revoked. No default national case definitions, schedules, doses, payment policy or benefit prices. Invalid/expired/synthetic pack must not drive production decisions. Clinical review mandatory for ambiguous or conflicting evidence; never auto-prescribe from surveillance or claims.

### C04-T — cross-cutting control
**Requirement:** C04.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Positive v1 -> corrected negative v2 -> delayed replay v1: effective confirmed count decreases exactly once, old record and correction receipt remain.
**Then:** Keep immutable source versions, evidence status, event/clinical timestamps and supersession links. Episode identity is governed by approved recurrence, transfer and patient-linkage rule. A corrected result or diagnosis can remove a previous contribution; recompute both old and new period/geography and review alerts. Store separate observation, patient, case episode and notification counts. Case counts use confirmed episode policy, not arbitrary distinct patients/week.

### C05-T — cross-cutting control
**Requirement:** C05.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Missing facility feed or pagination cap triggers incomplete and blocks final publication; late correction creates new revision.
**Then:** Roster + effective period + dataset defines expected reports. Zero is explicit attested complete no-case report; missing, incomplete, late, withheld, not-applicable and zero distinct. Store source watermarks and completeness. A truncated fetch never reports complete. Freeze approved snapshot; correction increments revision, supersedes, revalidates and republishes to approved recipient. Distinct transport, accepted and applied/published statuses.

### C06-T — cross-cutting control
**Requirement:** C06.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Cross-tenant direct API call, unauthorised analyst line list, withdrawn consent replay and differencing query denied/withheld; approved statutory notice processed only in scope.
**Then:** Deny by default on resource/action/purpose/role/controller/tenant/jurisdiction/facility/patient/case/fund and delegated relationship. Separate treatment, legal public-health obligation, coverage/claims, consent-based exchange, research and analytics. Consent withdrawal affects consent-based disclosure; mandatory reporting follows documented lawful authority, minimum fields and audit. No default access to complete records. Named cases/contact data only assigned authorised workers. Aggregates use approved small-cell, complementary and differencing controls; export minimum scope. Encrypt at rest/in transit; key custody/rotation; no PHI in logs, broad events or operational monitoring.

### C07-T — cross-cutting control
**Requirement:** C07.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Legal hold prevents deletion; permitted erasure purges caches and restores do not resurrect revoked data; audit proof without gratuitous PHI.
**Then:** Classify clinical evidence, surveillance case, contact, membership, financial, aggregate, audit and exchange metadata; approve controller/processor, legal basis, retention trigger/duration, storage location, permitted recipients and deletion/hold policy per jurisdiction. Correct source via owner; export or erase/pseudonymise where lawful; preserve statutory clinical/accounting and legal holds. Propagate approved erasure and cache purge; on restore reapply tombstone/hold ledger. Incident containment, revocation, notification and evidence preservation per authority.

### C08-T — cross-cutting control
**Requirement:** C08.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Disconnect for 72h synthetic test; care continues, queues persist restart, stale eligibility marked unknown, revocation and duplicate event handled on reconnect.
**Then:** On-premise MEDICURIA uses durable local PostgreSQL/event store and local sign-in. Field devices encrypted per-user vault, enrolled keys, scoped offline roles, configurable max offline age, signed device sequence/nonces, clock skew review and revocation on reconnect. Offline local documentation allowed; cached eligibility is historical evidence unless explicit limited guarantee approved. No national approvals or settlement offline. Queue minimal exchange; retry on reconnect; conflict routed to source owner, no last-write-wins. Provide approved alternative immediate notification channel for time-critical cases.

### C09-T — cross-cutting control
**Requirement:** C09.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Lost response after receiver commit -> resend same id returns receipt, one effect. Reordered or same id changed digest quarantines; no silent data loss.
**Then:** Source transaction commits domain mutation + outbox atomically (event store append + outbox in one transactional boundary). At-least-once transport, exactly-once business effect using receiver inbox unique namespace+event_id and revision. Bind authenticated sender to issuer/tenant. Receiver transaction commits inbox+projection/command+receipt; transport response alone not completion. Retry same id/digest with bounded exponential backoff + jitter, circuit breaker, dead-letter and manual redrive, sequence gap and stale version checks. Never edit payload to redrive. Recheck policy at send and receive; suppress prohibited replay; verify signatures on canonical payload. Reconcile counts, accepted IDs, revisions and watermarks daily and before period close.

### C10-T — cross-cutting control
**Requirement:** C10.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Simultaneous direct and OHN route denied; old writer rejected after cutover; rollback preserves post-cutover transactions and receipts.
**Then:** For each dataset/recipient/org unit/period one publisher: MEDICURIA direct, OHN proxy or existing HMIS (authorised). Record report owner and logical report key, revision and DHIS2 data-element/organisation-unit/category-option/period mapping versions. No dual submission. Cutover: inventory, dry-run mapping, freeze old writer, export/checksum plus delta, reconcile state and outbox watermark, signed approval, increment fencing epoch, switch; older epoch refused. Rollback by reconcile and replay post-cutover delta with new epoch, never drop real schema.

### C11-T — cross-cutting control
**Requirement:** C11.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Two facilities race for last unit; one reserved, one denied/partial; duplicate consumption and reversal cannot inflate entitlement.
**Then:** Evaluate eligibility at date of service against approved package, provider participation, membership, cap, waiting period and overlap ordering. Return covered/partial/not-covered/unknown with reason and freshness; not an implicit payment. Authoritative reserve/consume/release/reverse with serializable/row-lock transaction, unique line+reservation key, expiry and capacity checks. Distinct actual service and financial entitlement. Renewals follow authoritative coverage decision. Independent grievances with remedy and proof of communication.

### C12-T — cross-cutting control
**Requirement:** C12.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Emergency patient without ID, funds or OHN must enter clinical queue immediately; payer timeout stays unknown; no balance-billing inferred from claim denial.
**Then:** Existing MEDICURIA routine payment gate preserved unless approved hospital policy changes it. Emergency safety assessment overrides financial/identity gates; clinical staff may continue stabilisation while admin reconciles. Routine eligible coverage must have approved payment/guarantee/payer-allocation rule; partial coverage requires approved split; unknown cannot be misrepresented as uninsured; hardship exception only by authorised decision; disputes and refunds do not automatically create patient debt.

### C13-T — cross-cutting control
**Requirement:** C13.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Duplicate callback, partial/wrong currency, pending timeout, reversal and changed payee test: exactly one settled amount, no premature paid state, balanced journals.
**Then:** Separate charge, invoice, claim, adjudication, obligation, budget reservation, instruction, external confirmation, settlement, reconciliation, refund/reversal and recovery. Currency explicit, integer minor units, exact decimal/rational calculations, approved rounding and FX source/date; split sums reconcile. Only designated treasury/bank/PSP authoritative settlement or verified cash counts as received. Release is not paid. Dual control for payees/instructions/batches/refunds and conflict of interest; independently verify changed destination. On timeout query original reference before retry; no operator PIN stored. Existing OHN-51 historical paid-after-release -> legacy released-unverified until reconciled, do not blindly rewrite.

### C14-T — cross-cutting control
**Requirement:** C14.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Concurrent expenditure exceeds remaining budget -> one blocked; all journal debits equal credits; internal transfer eliminated in consolidation; no double donor charge.
**Then:** Approved fiscal basis and chart mappings, fund restriction, effective budgets and available appropriation = allocation + approved revisions − consumed − live reservations; atomic reservation and release. Separate pledge, cash, commitment, payable, expense and final consumption. Journals balanced within currency and accounting entity; unique event/posting template, immutable posted entry, compensating reversal, close/carry-forward/controlled prior period. SHA accounts classify by function, provider, financing scheme, revenue and other approved dimensions; eliminate intra-perimeter transfers. Fraud signals routed to independent investigation, not automatic denial.

### C15-T — cross-cutting control
**Requirement:** C15.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** Load/soak/failure test with realistic data, outage, disk full, worker crash, restore and replay; no unaccounted committed events; report measured SLO and exceptions.
**Then:** Proposed engineering targets, not demonstrated: baseline 4 hospitals/1,000 patients, then benchmark 4,000 facilities and 30 million potential people; test 100 facility clinical commands/s locally and national 500 messages/s sustained, 2,000/s burst for 15min synthetic mix; p95 local read <500ms, local commit <1s excluding upstream, p95 receiver durable receipt <2s under baseline; local care unaffected by national downtime. National availability target 99.9% monthly, RPO <=15min/RTO <=4h for disaster unless stricter authority, encrypted backup restore test quarterly; protect committed local outbox with WAL and backups. Capacity sizing, storage growth, cost, seasonal malaria peaks and queue backlog measured before rollout.

### C16-T — cross-cutting control
**Requirement:** C16.
**Given:** Configured synthetic deployment and injected negative fixture
**When:** CI fails if P0/P1 lacks linked executable test or required approval; run all existing EMR/OHN regression tests, no production approval based on documents.
**Then:** Pin source commits, map MEDICURIA routes and aggregates before coding; retain existing Java architecture and compatibility, no legacy regression. Synthetic environment isolated; real-data and real-money feature flags disabled by default and cannot enable without signed owner evidence. Test every page, command, transition, field boundary, denied role, correction, offline, external adapter, migration and regression. Trace each requirement to actual executed test at commit, environment and evidence.

### BASE-COM-01-T — baseline requirement regression
**Requirement:** COM-01.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Package four independently runnable applications and reusable domain libraries; explicit integrated, standalone and external-adapter profiles. Each profile validates dependencies at boot. No hidden network call to OHN in standalone.
**Then:** One shared domain implementation passes same contract suite in all supported modes; standalone runs while all OHN endpoints are unreachable.

### BASE-COM-02-T — baseline requirement regression
**Requirement:** COM-02.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Define PatientIdentityPort, FacilityRegistryPort, PractitionerRegistryPort, OrganizationPort, TerminologyPort. Support national IDs, alternative IDs and temporary identifiers, crosswalk, merge/unmerge, stale registry status; no duplicate master writes.
**Then:** A no-ID patient can be registered under approved temporary policy; duplicate/merge event remaps history without creating second beneficiary or clinical record.

### BASE-COM-03-T — baseline requirement regression
**Requirement:** COM-03.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Keycloak OIDC/PKCE and service credentials; tenant/jurisdiction/organisation/purpose and resource policy on every operation; least privilege, sensitive segmentation, MFA/step-up, purpose-based access, lawful public-health reporting rules, export approvals, encryption, audit, retention and deletion process.
**Then:** Cross-jurisdiction IDOR, expired token, revoked access, HIV disclosure and synthetic auth in production all fail; emergency access is not converted into financing access.

### BASE-COM-04-T — baseline requirement regression
**Requirement:** COM-04.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Four-eyes approval of country pack, benefit, epidemiological and financial definitions; immutable versions, effective dates, simulation, signed approval references, rollback to a new version, retroactive policy only as authorised.
**Then:** Unapproved or demo policy cannot run in production; historical decisions can reproduce exact original inputs and version.

### BASE-COM-05-T — baseline requirement regression
**Requirement:** COM-05.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Transactional outbox/inbox, versioned events, signed or authenticated REST, idempotency, optimistic locking, cursor checkpoints, retry/backoff, DLQ, replay, dedupe, data lineage. Mobile encrypted offline drafts and queued events, minimal PHI, device revocation; conflict resolution requires source authority.
**Then:** Repeat the same import 100 times with a single business effect; out-of-order revisions converge; network outage does not mark unsent records delivered.

### BASE-COM-06-T — baseline requirement regression
**Requirement:** COM-06.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Reuse OHN-29; build executable versioned indicator semantics, data quality checks, denominator coverage, approved mapping and DHIS2 REST transport with per-record receipt. FHIR R4 profiles, CapabilityStatement and terminology conformance; external authority owns publication.
**Then:** A partial DHIS2 response is not success; corrected approved report creates a new revision; duplicate submit has one external effect.

### BASE-COM-07-T — baseline requirement regression
**Requirement:** COM-07.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Aggregate-only national dashboards by default; authorised case drill-down only for lawful workflows; small-cell and complementary suppression, filter/differencing assessment, confidence/completeness metadata, geography lineage and exports.
**Then:** Zero distinct from missing/suppressed; restricted cells cannot be reconstructed through authorised filter combinations in release tests.

### BASE-COM-08-T — baseline requirement regression
**Requirement:** COM-08.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Responsive web and offline-capable field apps; bilingual EN/FR strings including forms/errors; role-specific navigation; WCAG 2.2 AA target, keyboard access, audit receipt, loading/empty/denied/unconfigured/pending/stale/conflict states. SMS never reveals sensitive diagnosis.
**Then:** Both languages complete; network loss leaves drafts intact; no patient diagnosis in generic SMS or public queue.

### BASE-COM-09-T — baseline requirement regression
**Requirement:** COM-09.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** SBOM, signed images, secrets vault/KMS, migration checks, least privilege database roles, encrypted backups, restore drills, monitoring, incident response, data sovereignty controls, DR. Do not deploy dev keys; readiness is dependency-aware.
**Then:** Restore from backup in isolated environment within agreed RTO/RPO; no secret, PHI or payment data in logs; rollback preserves data.

### BASE-COM-10-T — baseline requirement regression
**Requirement:** COM-10.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Unit, property, PostgreSQL integration, contract, end-to-end, threat model, accessibility, load, dependency failure, migration, offline, reconciliation and privacy tests. Evidence with commit, data classification, results and reviewer. Separate synthetic, pilot, production gates.
**Then:** No production release with critical test failure, unapproved real-data processing or uncertified financial integration.

### BASE-MAL-01-T — baseline requirement regression
**Requirement:** MAL-01.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Reuse OHN-55 policy/enrolment core for longitudinal care; introduce national programme catalogue with malaria package, configurable transmission settings, approval/effective dates and sensitivity, campaign and intervention definitions. HIV/TB permissions must be preserved.
**Then:** Approved malaria and existing HIV programme can coexist; unauthorized staff cannot see HIV; no demo version active in production.

### BASE-MAL-02-T — baseline requirement regression
**Requirement:** MAL-02.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Ingest encounters, diagnoses, laboratory observations/RDT/microscopy, community reports and corrections; match pathogen, code system, test type, specimen, result, confirmation status and version. Capture symptom onset, test and report time separately; suspected vs tested vs confirmed vs invalid; no automated diagnosis from fever.
**Then:** Positive non-malaria laboratory report never creates malaria case; invalid test yields no confirmed count; ambiguous mapping queues review.

### BASE-MAL-03-T — baseline requirement regression
**Requirement:** MAL-03.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Extend OHN-56 or extract its shared surveillance core. Approved repeat infection and episode rules; cross-facility duplicate matching; distinguish episode, person, visit and test; track severe/uncomplicated, species, pregnancy, age, origin and outcome where verified. Positive-to-negative revision retracts previous contribution; corrections and merges append audit.
**Then:** Duplicate diagnosis+test for same episode counts once; approved repeat episode counts separately; positive-to-negative correction updates past counts and alerts without deleting history.

### BASE-MAL-04-T — baseline requirement regression
**Requirement:** MAL-04.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Current and historical counts by facility/reporting/residence area, time, age and risk group; geography version; completeness, reporting delays and missing denominators; denominators from approved population source. Incremental watermarks and reconciliation; incomplete import cannot be treated as final.
**Then:** Truncated scan and consent refusal produce explicit incomplete dataset; missing denominator yields null not zero; reprocessing reproduces count.

### BASE-MAL-05-T — baseline requirement regression
**Requirement:** MAL-05.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Versioned thresholds/algorithms; support baseline, approved epidemic criteria and event-based signals. Alert review, assign, investigate, confirm or dismiss, response action, monitor and close/reopen. Focus investigation/classification only for applicable settings; alert is not diagnosis.
**Then:** Correction below threshold updates alert with evidence and human review, not silent deletion; assigned officer acknowledges and closes with documented action.

### BASE-MAL-06-T — baseline requirement regression
**Requirement:** MAL-06.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Reference approved local clinical pathways and OHN-50 prescriptions/dispense data; capture referrals, admission, completion, outcome, lost follow-up, death and attribution validation. Programme records observed events; clinicians retain care decisions. Escalate emergency red flags according to approved protocol.
**Then:** Unconfirmed death or outcome not counted as malaria mortality; corrected lab report reaches responsible team; unknown outcomes retained explicitly.

### BASE-MAL-07-T — baseline requirement regression
**Requirement:** MAL-07.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Plan target populations and campaigns; ITN distribution/use, IRS where adopted, seasonal chemoprevention, IPTp, malaria vaccination and community outreach; eligibility, rounds, stock issue, actual reach, refusals, adverse-event referral; no invented clinical dosing schedules.
**Then:** Repeated dose or distribution report does not double-count coverage; administrative delivery and survey-measured use reported separately.

### BASE-MAL-08-T — baseline requirement regression
**Requirement:** MAL-08.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Read approved LMIS/MEDICATRA and OHN-58 stock feeds; monitor diagnostic tests, antimalarials, nets, vaccines and relevant supplies. Batch/expiry/recall references, stockouts, stale snapshots, distribution reconciliation; no warehouse ledger duplication.
**Then:** Stale snapshot not displayed as current zero; recalls refer to authoritative batch source; duplicates do not inflate consumption.

### BASE-MAL-09-T — baseline requirement regression
**Requirement:** MAL-09.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Import authorised vector, resistance, therapeutic efficacy, weather and geography datasets with collection method, site, date and uncertainty. Distinguish research observations from clinical records; modelling output labelled as forecast, not observed case data.
**Then:** Forecast display includes model/version/confidence; invalid survey sampling not published as representative national result.

### BASE-MAL-10-T — baseline requirement regression
**Requirement:** MAL-10.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Intervention workplans, district targets, financing links to FIN and expenditure provenance, WHO indicator catalogue, data quality assessment and DHIS2 exchanges. Separate authorised national reports from operational analytics; incorporate programme review and action tracking.
**Then:** Reported results and spending trace to approved sources; DHIS2 acknowledgement stored; no double counting with national repository.

### BASE-UHC-01-T — baseline requirement regression
**Requirement:** UHC-01.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Define statutory or delegated schemes, administering agency, jurisdiction, eligibility categories, provider network, periods and approved legal rules. Connect existing Cameroon CSU registry instead of assuming authority to issue new CSU identifiers. Support multiple schemes and effective-dated country packs.
**Then:** No active scheme without authority and approval; versioned benefit/eligibility preserved when policy changes.

### BASE-UHC-02-T — baseline requirement regression
**Requirement:** UHC-02.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Self, assisted, community/offline and bulk enrollment; provisional ID and document exception routes; household/dependant links based on legal rules; dedupe, eligibility evidence and human review, approved/rejected/pending/suspended/expired status, renewal and death corrections; no automatic exclusion from medical care.
**Then:** Same applicant in two facilities resolves one scheme membership; missing national ID routes to approved exception; rejection reason and appeal path shown.

### BASE-UHC-03-T — baseline requirement regression
**Requirement:** UHC-03.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Versioned package, service code mapping, copay, limits, exemptions, waiting periods, referrals, provider network, location, contribution and subsidy rules; precedence and coordination of benefits; tariff policy references OHN-51. No hard-coded Cameroon rates or coverage assumptions.
**Then:** Historical claim uses service-date policy; capped benefits and exempt beneficiaries calculated exactly; conflicting policies require review.

### BASE-UHC-04-T — baseline requirement regression
**Requirement:** UHC-04.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Implement authoritative eligibility inquiry adapter to OHN-30 and existing external payer schemes. Distinguish eligible, ineligible, unknown, pending and conditional. Reason codes and expiry; privacy-minimal response; offline signed proof with freshness and restricted scope; no confirmation during outage.
**Then:** Outage returns unknown or pending, never ineligible; credential cannot reveal HIV status; expired proof cannot authorise current coverage.

### BASE-UHC-05-T — baseline requirement regression
**Requirement:** UHC-05.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Identify patient, assess emergency, verify coverage, quote copay/guarantee, reference referral/pre-auth and service delivered, submit via OHN-51. Record benefit use only on confirmed event, not inquiry. Support approved covered-care guarantee as payment-gate exception without marking cash received; emergency bypass always.
**Then:** Emergency care proceeds with unavailable payer; claim approval alone never marks payment settled; duplicate service-use event does not consume entitlement twice.

### BASE-UHC-06-T — baseline requirement regression
**Requirement:** UHC-06.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Model eligible contribution, sponsor, exemption, voucher or social registry evidence; link receipts to existing OHN-58/FIN or external payment source; waiting periods/renewals from approved policy; refund and missed payment exceptions. Do not collect or store provider PINs.
**Then:** Unsettled mobile payment does not activate a paid entitlement; no user is denied emergency care due to contribution gap.

### BASE-UHC-07-T — baseline requirement regression
**Requirement:** UHC-07.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Digital and printed eligibility card where authorised, benefit explanation, provider search, enrolment status, accessible assisted channel, grievances and appeals, case resolution deadlines and anti-retaliation privacy. Sensitive evidence visible only to authorised reviewer.
**Then:** Citizen can dispute denial and get audit trail; delegated representative scope enforced; notifications contain no sensitive reason.

### BASE-UHC-08-T — baseline requirement regression
**Requirement:** UHC-08.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Operational enrolment/entitlement/usage indicators plus separately governed WHO SDG 3.8.1 and 3.8.2 definitions (2025 revision). Household expenditure requires representative survey and weights; service coverage needs authorised tracer inputs, weights and methods. Disaggregate geography, age, sex, vulnerability as lawful.
**Then:** Enrolled ratio is never labelled SDG 3.8.1; claims alone never labelled 3.8.2; legacy definitions remain separate from revised series.

### BASE-UHC-09-T — baseline requirement regression
**Requirement:** UHC-09.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Network participation, quality accreditation and service availability references, provider utilisation, denied care, accessibility, wait times and cost-sharing review. Monitor shortages and service readiness via approved external feeds. Publish only privacy-reviewed aggregates.
**Then:** Inactive provider displayed as inactive, not deleted; no quality score from claims alone; missing data visible.

### BASE-FIN-01-T — baseline requirement regression
**Requirement:** FIN-01.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Register public/private/donor sources, financing schemes, pools, cost centres, fund restrictions, fiscal calendars, jurisdiction, currency and authorisation hierarchy; delegate authority explicitly; no custody of public funds. Configurable public-finance and accounting mappings.
**Then:** Restricted grant cannot fund non-eligible cost centre; every fund has authorised owner and reporting basis.

### BASE-FIN-02-T — baseline requirement regression
**Requirement:** FIN-02.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Record appropriations, grants, contributions and other revenue with source evidence; separate pledged, approved, received and reconciled; grant schedules and restrictions; imported records dedupe by issuer and reference. No double counting of inter-fund transfers.
**Then:** Pledge never becomes available cash until confirmed under configured basis; interfund transfer not counted twice as national spending.

### BASE-FIN-03-T — baseline requirement regression
**Requirement:** FIN-03.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Workplans, appropriations, budget versions, earmarks, suballocations, warrants, commitments, encumbrances, releases, reallocation and period controls; available budget computed atomically. Separate cash, budget and accrual figures. Maker-checker with approval thresholds.
**Then:** Concurrent commitments cannot overspend permitted budget; unauthorised reallocation denied; cancellation releases only valid reservation.

### BASE-FIN-04-T — baseline requirement regression
**Requirement:** FIN-04.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Provider contracts, fee-for-service, capitation, case-based and approved performance-based payment methods, quality conditions, rate versions, provider eligibility, attribution and risk adjustment with explicit validated parameters. Reference OHN-51 tariffs not parallel adjudication.
**Then:** Capitation period cannot be paid twice; roster corrections trigger signed adjustment; no invented rate or risk coefficient.

### BASE-FIN-05-T — baseline requirement regression
**Requirement:** FIN-05.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Integrate OHN-51 or authorised payer; receive approved claims, preauth, adjustments, denials and appeals via APIs/events; link coverage and budget reservation, preserve claim-line and payer decision refs; support provider statement. Do not create parallel claim adjudication.
**Then:** Replayed adjudication event creates one payable; denial is not a liability; appeal correction is explicit compensating transaction.

### BASE-FIN-06-T — baseline requirement regression
**Requirement:** FIN-06.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Double-entry balanced journal in integer minor units with currency and effective date; idempotent postings, immutable posted entries, reversal/adjustment, period lock and maker-checker; configurable mapping to statutory treasury/ERP and applicable accounting rules. If ERP is authority, retain reconciled mirror only. No unbalanced, cross-currency or implicit exchange-rate posting.
**Then:** Every posted entry balances per currency/book; duplicate event creates one posting; closed period not silently edited; reversals link original.

### BASE-FIN-07-T — baseline requirement regression
**Requirement:** FIN-07.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Payment proposal, approval, instruction to authorised treasury/bank/provider, external reference, acknowledged, settled/partial/failed/reversed, reconciliation and exception. Reuse Java OHN-58 collection adapters only for supported collection use cases; separate authorised payout adapter. Signed callbacks, status polling and statement matching; idempotent retries. No manual paid flag.
**Then:** Payment release is not settlement; ambiguous timeout remains pending; wrong amount/reference blocked; callback replay creates one settlement; partial and reversal reconcile correctly.

### BASE-FIN-08-T — baseline requirement regression
**Requirement:** FIN-08.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Track grant disbursement, matching contributions, eligible expenditure, commitments, procurement and programme workplan links; report donor-specific classifications without exposing clinical identifiers. Maintain contract limits and restrictions, refund/return and audit evidence.
**Then:** Donor and public co-financing reconciles to total without duplicating expense; unverified grant eligibility remains pending.

### BASE-FIN-09-T — baseline requirement regression
**Requirement:** FIN-09.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Map SHA 2011 financing schemes, revenues, providers, functions and other approved dimensions; distinguish current vs capital expenditure; consolidate national expenditure with eliminations, currency/basis/period metadata, source coverage and statistical revision. UHC financial hardship uses authorised household data, not financial ledger inference.
**Then:** Trial balance and finance reports reconcile by currency and period; elimination removes duplicate transfers; national estimates labelled partial until coverage approved.

### BASE-FIN-10-T — baseline requirement regression
**Requirement:** FIN-10.
**Given:** Synthetic baseline requirement fixture and approved test policy
**When:** Rule-based duplicate and anomaly alerts, conflict of interest, suspicious provider activity, budget exceptions, independent audit and evidence retention; risk scores never automatically deny clinically necessary care or make fraud allegations. Human investigation, appeal, disposition and audit export.
**Then:** Duplicate invoices flagged and human-reviewed; adverse decision includes reason and evidence; no self-approval or audit deletion.

## 18. Implementation sequence and release gates
| Phase | Work | Exit gate |
|---|---|---|
| 0 Discovery and contract mapping | Pin MEDICURIA and OHN; map all source routes, event types, field dictionaries and authority. Inventory prior blockers and regression baseline. | G1; no source modifications before owner map |
| 1 Common exchange and remediation | Fix OHN-56 test-specific evidence, correction/retraction, truncation; OHN-55 programme pack extensibility; OHN-29 live report adapter; OHN-30/58/51 eligibility and settlement integration; shared outbox/inbox and policy. | C01–C10 and tests; synthetic only |
| 2 Malaria and IDSR local and network | Implement shared surveillance engine, malaria package, facility embedded hooks and pages, national projections and incident workflows. | G2/G5/G6 for real reporting |
| 3 UHC local and national | Implement CSU adapter, eligibility, reservation, benefit delivery, complaints, subsidies and reports. | G3/G5; emergency gate verified |
| 4 Finance | Integrate existing hospital billing, payer claims, fund/obligation and settlement; approved ledgers and report mapping. | G4/G5; no live money before gate |
| 5 Independent deployables and verification | Build standalone MAL/UHC/FIN/SUR editions using same kernel and adapter profiles; test disabled OHN, third-party FHIR and aggregate exchange, migration, capacity and restore. | G7; G8 before production |

| Gate | Owner | Required evidence |
|---|---|---|
| G1 | Architecture/integrator | Confirm MEDICURIA actual repo, module IDs/routes, clinical event/transaction ownership, existing OHN current commit and module reservations; approve ADR and compatibility plan. |
| G2 | Clinical and public health authority | Approved malaria and IDSR case definitions, tests, recurrence, clinical packs, reporting deadlines, thresholds, fallback and signature; no synthetic production activation. |
| G3 | CSU/payer authority | Written scheme authority, current packages, service-date rules, cap, waiver, enrolment, preauthorisation and data contract/certified adapter. |
| G4 | Finance/accounting/treasury authority | Approved chart/basis, fund rules, rounding, bank/payee verification, provider/merchant/payout certification and reconciliation tests; no live money until approved. |
| G5 | Privacy/controller and security | Processing basis, data sharing agreements, location/retention/rights, DPIA or applicable assessment, security and cross-border permissions; approved scopes and disclosure policy. |
| G6 | MINSANTE/HMIS recipient | Official facility/indicator mappings, DHIS2 API access or other route, approved reporting ownership, receiver receipts and revision tests. |
| G7 | QA/operations | All linked tests actually implemented/executed, regression, threat modelling, independent penetration test, load/restore/recovery, device offline and audit evidence. |
| G8 | Pilot and rollout authority | Synthetic -> limited approved pilot -> reconciled parallel comparison -> controlled expansion; signed facility, programme and financial acceptance; emergency downtime procedure and rollback. |

## 19. References and validation limits
- [OHN source baseline and prior audit](https://github.com/Opesware-Technologies/ohn/tree/db73e020c1aad1c5e95807567615cfe336bdd6bc) — Prior pinned targeted review; not a new full build audit.
- [WHO malaria surveillance manual 2nd ed. (10 July 2025)](https://www.who.int/publications/i/item/9789240112476) — Surveillance and intervention design.
- [WHO core malaria indicators (9 September 2025)](https://www.who.int/publications/m/item/core-indicators-for-malaria-surveillance-monitoring-and-evaluation) — Approved country indicator mapping.
- [WHO guidelines for malaria (10 September 2026)](https://www.who.int/publications/i/item/guidelines-for-malaria/) — Clinical governance source; no doses/schedules hardcoded.
- [WHO AFRO IDSR 3rd edition (2019)](https://www.afro.who.int/publications/technical-guidelines-integrated-disease-surveillance-and-response-african-region-third) — Reporting, investigation, response and feedback.
- [WHO UHC and revised SDG framework](https://www.who.int/news-room/fact-sheets/detail/universal-health-coverage-(uhc)) — 3.8.1 and 3.8.2 require official methodology.
- [Cameroon MINSANTE CSU Phase I](https://csu.minsante.cm/) — Existing authority; obtain approved current package/API, no competing registry or assumptions.
- [WHO routine health information system modules](https://www.who.int/data/data-collection-tools/health-service-data/toolkit-for-routine-health-information-system-data/modules) — DHIS2 malaria integration context.
- [FHIR R4 financial module](https://hl7.org/fhir/R4/financial-module.html) — Coverage, Claim, ClaimResponse, PaymentReconciliation mapping.
- [SHA 2011 revised 2017](https://www.who.int/publications/i/item/9789240042551) — Health accounts and classification; not a statutory accounting chart.

Prior source audit reference catalogue is preserved in JSON. This is a proposed engineering specification, not verified legal compliance, a deployed implementation, or formal WHO/HL7/DHIS2 certification. Exact MEDICURIA code mapping, nested OpenAPI schemas/DDL, policy approvals, executed tests and integrations remain implementation and release prerequisites.
