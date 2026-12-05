# MEDICURIA — WP14 hospital-wide capability and scope audit

**Source:** `90f9dfebe37e46ddbfa41fec974400eccc1237be` · **Status:** capability assessment and recommended design scope, not implementation or certification.

## 1. Scope decision

Preserve the canonical 40-module / 261-screen baseline. This audit evaluates 40 capability families (not 40 new modules). Recommend core support for an independent hospital; activate specialty and optional support services only where the facility offers them. A template or generic note is not evidence of a working lifecycle. No new permanent screen ID, API, clinical rule or permission is inferred.

HHFA supplies a useful facility assessment framework, supplemented by a high-acuity and specialty/service lens. It is not a tertiary-care software certification. Physical site services, approved clinical policies and applicable accounting/legal requirements still need institutional review.

## 2. Scope classification

| Coverage classification | Count |
|---|---:|
| explicit scope gap | 1 |
| partial existing | 13 |
| unverified dedicated workflow | 7 |
| partial adjacent | 12 |
| explicit specialty scope gap | 3 |
| explicit blocker | 1 |
| existing scope retain | 3 |

## 3. Execution priorities

| Wave | Scope candidates |
|---|---:|
| Wave 0 — safety and existing-scope closure | 6 |
| Wave 1 — core hospital support and ownership decisions | 11 |
| Wave 2 — offered clinical service depth | 18 |
| Wave 3 — conditional institutional support | 5 |

## 4. Capability decisions and design contracts

### SC01 — Ophthalmology and optometry

**Classification:** explicit_scope_gap · **Decision:** extend_M17_if_service_offered · **Related modules:** M17, M06, M02, M05, M12, M08, M14.

**Evidence:** E02, E03, E04. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Ophthalmologist; optometrist. **First screen:** Eye clinic queue, investigations, follow-up and procedure readiness.

**Sidebar / sections:** Queue; eye assessment; investigations; refraction; treatment; follow-up; documents.

**Normal path:** Assigned patient → laterality-specific exam → reviewed findings and diagnosis → shared orders or procedure → signed plan → recall.

**Exception path:** Unknown eye or missing device calibration; cannot sign a laterality-dependent procedure; preserve original record.

**Acceptance test (NOT RUN):** Each eye and observation source remains distinct; wrong-eye selection blocks consequence; existing M17 rejects unsupported package until approved.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC02 — Rehabilitation and physiotherapy

**Classification:** partial_existing · **Decision:** deepen_existing_M17 · **Related modules:** M17, M02, M06, M10, M23.

**Evidence:** E02, E03, E04. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Physiotherapist; occupational therapist; speech therapist where offered. **First screen:** Today's sessions, functional goals, overdue reviews, assistive equipment.

**Sidebar / sections:** Caseload; assessment; treatment sessions; goals; devices; discharge.

**Normal path:** Referral → enrol existing rehabilitation episode → approved assessment → scheduled intervention → recorded tolerance/progress → goal review and discharge.

**Exception path:** Missed session or new precaution; reschedule and escalate; no inferred improvement.

**Acceptance test (NOT RUN):** Original assessment and subsequent measures preserved with same scale/version; appointment and session are not duplicates.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC03 — General accounting and statutory reporting

**Classification:** partial_existing · **Decision:** extend_M19_or_integrate_one_authoritative_GL · **Related modules:** M19, M20, M21, M22, M23, M24, M28, M29.

**Evidence:** E05, E06, E07, E19. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Accountant; finance controller; independent approver. **First screen:** Unposted source transactions, bank exceptions, close checklist, receivables and payables.

**Sidebar / sections:** Journal read; chart of accounts; reconciliation; payables; assets; period close; reports.

**Normal path:** Source journal → reviewed classification → balanced posting through owner → reconcile bank/cash/payroll/procurement → independently close → statutory report.

**Exception path:** Duplicate source posting, unbalanced or wrong currency, closed period; reject or approved reversal, never edit posted lines.

**Acceptance test (NOT RUN):** Replay same source event posts once; trial balance balances by currency; source-to-journal drilldown; actual SYSCOHADA account/report mappings reviewed by accountant.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC04 — Central sterile services and reusable instrument traceability (CSSD)

**Classification:** unverified_dedicated_workflow · **Decision:** core_safety_extension_where_reprocessing_performed · **Related modules:** M14, M22, M23, M36, M31.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Sterile-services technician; release reviewer; theatre nurse. **First screen:** Dirty receipts, processing loads, quarantines, release queue and available sets.

**Sidebar / sections:** Receive; clean/inspect; assembly; cycle evidence; release; storage; distribution; recall.

**Normal path:** Used set received → decontamination evidence → inspect/assemble → approved processing cycle → independent release evidence → sterile store → issue to case → return or recall.

**Exception path:** Failed cycle, missing indicator, wet pack, recall; quarantine affected set and trace uses; do not assign to theatre.

**Acceptance test (NOT RUN):** No release without approved cycle evidence; every issued set links to released load and procedure; recall identifies affected cases without mutating surgical history.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC05 — Infection prevention and control (IPC)

**Classification:** partial_adjacent · **Decision:** core_safety_extension · **Related modules:** M04, M06, M11, M14, M28, M32, M36, M37.

**Evidence:** E02, E09, E19, E21. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** IPC nurse; infection control lead. **First screen:** Isolation precautions, suspected infections, exposures, overdue investigations and surveillance completeness.

**Sidebar / sections:** Cases/signals; precautions; exposure follow-up; audits; outbreak response; reports.

**Normal path:** Authorized clinical/lab evidence → IPC review against approved definition → precautions and actions → assign owner → review/resolve → aggregate report.

**Exception path:** Missing definition or uncertain linkage; no automatic classification; urgent clinical escalation continues.

**Acceptance test (NOT RUN):** No infection count without approved definition and eligible denominator; precautions visible at point of care; authorized amendment recomputes report version.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC06 — Patient safety, quality and complaints

**Classification:** partial_adjacent · **Decision:** core_governance_extension · **Related modules:** M28, M34, M37, M32, M10, M14.

**Evidence:** E02, E09, E10, E21. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Quality manager; patient safety officer; independent reviewer. **First screen:** New reports, high-severity follow-up, overdue corrective actions and quality trends.

**Sidebar / sections:** Report event; triage; investigate; corrective actions; learning; complaints; measures.

**Normal path:** Confidential incident intake → safety review → investigation and owner → action plan → verify effectiveness → close → anonymized learning.

**Exception path:** Immediate risk escalates separately; restricted reports remain private; complainant identity controlled; never delete original report.

**Acceptance test (NOT RUN):** An incident is not an IT outage or audit log; report and corrective action cannot close without evidence and independent review where required.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC07 — Clinical waste and sharps custody

**Classification:** unverified_dedicated_workflow · **Decision:** core_environmental_safety_extension · **Related modules:** M22, M23, M25, M27, M34.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Waste officer; collection attendant; disposal reviewer. **First screen:** Collection schedule, hazardous streams, overdue pickups and custody exceptions.

**Sidebar / sections:** Collection points; manifests; transfer; treatment/disposal evidence; incidents; reports.

**Normal path:** Approved waste category → labeled collection batch → custody transfer → treatment/disposal evidence from authorized operator → reconciliation.

**Exception path:** Spill or missing manifest; isolate, escalate and preserve chain; no inferred disposal.

**Acceptance test (NOT RUN):** One traceable batch through custody events; weight/unit and source kept; unauthorised disposal action rejected.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC08 — Housekeeping, bed turnover and environmental cleaning

**Classification:** partial_adjacent · **Decision:** core_operations_extension · **Related modules:** M04, M23, M24, M29.

**Evidence:** E02, E07, E09. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Housekeeping supervisor; cleaner; ward manager. **First screen:** Rooms awaiting cleaning, precaution-specific tasks, inspection and ready-for-bed list.

**Sidebar / sections:** Room tasks; cleaning checklist; inspection; exceptions; supplies.

**Normal path:** Discharge or room transfer → owner marks cleaning required → assigned task → documented cleaning/inspection → bed authority confirms readiness.

**Exception path:** Isolation precautions, missing supplies or failed inspection; hold bed eligibility per approved policy.

**Acceptance test (NOT RUN):** Dirty or unverified bed never auto-released by a task-complete flag; housekeeping sees minimum necessary precautions, not full clinical chart.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC09 — Laundry and linen circulation

**Classification:** unverified_dedicated_workflow · **Decision:** conditional_support_extension · **Related modules:** M22, M23, M24.

**Evidence:** E02, E07, E09. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Laundry supervisor; ward supply officer. **First screen:** Soiled collection, wash batches, clean stock, losses and quarantine.

**Sidebar / sections:** Collect; process; inspect; distribute; inventory; exceptions.

**Normal path:** Ward issue → soiled return → segregated processing under policy → clean receipt → stock issue → reconcile.

**Exception path:** Contaminated linen, failed process, mismatch; hold batch and record exception.

**Acceptance test (NOT RUN):** Clean/soiled states cannot be conflated; quantities reconcile and rejected batches unavailable for issue.

**Execution:** Wave 3 — conditional institutional support. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC10 — Occupational health and staff exposure

**Classification:** unverified_dedicated_workflow · **Decision:** core_confidential_care_extension · **Related modules:** M05, M06, M24, M32, M37.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Occupational health clinician; staff member. **First screen:** Confidential appointment queue, exposure follow-up and fitness-review tasks.

**Sidebar / sections:** Staff health visits; exposure records; vaccination links; restrictions; follow-up.

**Normal path:** Staff seeks care → separately authorized clinical encounter → exposure assessment and plan → follow-up → minimal authorized work restriction disclosure.

**Exception path:** Employer requests full medical note; deny and disclose only authorized fitness outcome.

**Acceptance test (NOT RUN):** HR/payroll cannot access clinical notes; occupational health records are patient-scoped with distinct confidentiality and audit.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC11 — Telemedicine and remote follow-up

**Classification:** unverified_dedicated_workflow · **Decision:** conditional_integration · **Related modules:** M02, M05, M16, M18, M31, M32, M35.

**Evidence:** E02, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Remote clinician; patient. **First screen:** Remote appointment list, connection readiness and consent.

**Sidebar / sections:** Schedule; waiting room; verify identity; consultation; orders; follow-up.

**Normal path:** Book → check identity/location/consent → connect approved service → record encounter → sign note → follow-up.

**Exception path:** No connectivity, emergency, wrong identity or expired consent; use safe alternative and record outcome; no recording by default.

**Acceptance test (NOT RUN):** No encounter silently marked completed by video connection; no remote media stored without authority; local care independent of WAN.

**Execution:** Wave 3 — conditional institutional support. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC12 — Intensive care and high-dependency care

**Classification:** partial_adjacent · **Decision:** conditional_high_acuity_extension · **Related modules:** M04, M06, M08, M09, M10, M36.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Intensivist; critical care nurse. **First screen:** Assigned beds, device/observation freshness, due tasks and escalation.

**Sidebar / sections:** Census; flowsheet; infusions/orders; device associations; rounds; handover.

**Normal path:** Admit → patient/device verification → approved flowsheet observations → reviewed orders and tasks → reassess → transfer or discharge.

**Exception path:** Stale device data, disconnection, wrong association, unavailable clinical policy; flag and follow clinical downtime procedure.

**Acceptance test (NOT RUN):** No automatic ventilator or infusion control; source/time/unit retained; stale value cannot appear current; independent checks for high-risk actions.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC13 — Maternity, labour and delivery

**Classification:** partial_existing · **Decision:** deepen_existing_M17_M14 · **Related modules:** M17, M14, M04, M06, M09, M10, M31.

**Evidence:** E03, E04, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Midwife; obstetrician; theatre team. **First screen:** Labour ward census, assigned maternal episodes, pending assessments and readiness.

**Sidebar / sections:** Antenatal; labour; monitoring; delivery; newborn link; postnatal; discharge.

**Normal path:** Existing OBGYN episode → verified mother and pregnancy → approved labour observations → delivery/procedure record → separate newborn identity → maternal/newborn follow-up.

**Exception path:** Multiple births, unresolved identity, emergency, unavailable approved charts; capture source facts and escalate.

**Acceptance test (NOT RUN):** Mother/newborn identifiers never interchangeable; each newborn separately registered; no automatically generated clinical threshold or delivery decision.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC14 — Neonatal and paediatric care

**Classification:** partial_existing · **Decision:** deepen_existing_M17 · **Related modules:** M17, M01, M04, M06, M08, M09, M10, M32.

**Evidence:** E03, E04, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Paediatrician; neonatologist; neonatal nurse. **First screen:** Assigned children/newborns, growth review, feeding/tasks and follow-up.

**Sidebar / sections:** Episode; guardian; growth; observations; orders; care; discharge.

**Normal path:** Verify child/guardian → approved age and growth measurements → clinical assessment → shared medication/care orders → follow-up.

**Exception path:** Unknown birth date or weight, disputed guardian; show unknown and block actions requiring verified facts.

**Acceptance test (NOT RUN):** No estimated weight reused as measured; growth chart source/version displayed; proxy expiry respected.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC15 — Dialysis and renal care

**Classification:** explicit_specialty_scope_gap · **Decision:** conditional_M17_extension · **Related modules:** M17, M02, M04, M06, M08, M09, M10, M36.

**Evidence:** E02, E03, E04. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Nephrologist; dialysis nurse. **First screen:** Session schedule, equipment readiness, access concerns and follow-up.

**Sidebar / sections:** Patients; sessions; pre-session review; treatment record; observations; reconciliation.

**Normal path:** Verify patient and prescription → schedule session/resource → capture authorized pre/during/post facts → document outcome → follow-up.

**Exception path:** Wrong patient/access, unavailable machine or prescribed plan, interruption; hold/escalate.

**Acceptance test (NOT RUN):** No invented ultrafiltration or medication settings; session identity and equipment link preserved; no double completion.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC16 — Endoscopy and interventional procedures

**Classification:** partial_adjacent · **Decision:** conditional_procedure_extension · **Related modules:** M02, M12, M14, M15, M31, M32.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Endoscopist; procedure nurse. **First screen:** Procedure list, preparation and consent readiness, specimen and recovery exceptions.

**Sidebar / sections:** Schedule; preparation; procedure; specimen; recovery; report.

**Normal path:** Booked procedure → verified consent/prep → safety review → procedure record → specimen handoff → recovery and report.

**Exception path:** Missing consent or incomplete reprocessing evidence; cancel/hold or approved emergency route.

**Acceptance test (NOT RUN):** Procedure, reusable instrument release and specimen linked; no unverified device deemed sterile; cancellation retains history.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC17 — ENT and audiology

**Classification:** explicit_specialty_scope_gap · **Decision:** conditional_M17_extension · **Related modules:** M17, M06, M02, M12, M14.

**Evidence:** E02, E03, E04. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** ENT clinician; audiologist. **First screen:** Clinic queue, hearing investigations and review.

**Sidebar / sections:** Assessment; laterality; audiology findings; procedure; follow-up.

**Normal path:** Verify patient/side → record exam and approved measurement source → shared order/procedure → review plan.

**Exception path:** Missing test calibration or laterality; mark unknown and prevent dependent action.

**Acceptance test (NOT RUN):** Side-specific evidence and units preserved; no automated diagnostic interpretation without approved content.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC18 — Mental health and psychiatry

**Classification:** explicit_specialty_scope_gap · **Decision:** conditional_M17_extension · **Related modules:** M17, M05, M07, M08, M10, M16, M32.

**Evidence:** E02, E03, E04. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Mental health clinician; psychiatric nurse. **First screen:** Restricted caseload, appointments, risk-review and assigned follow-up.

**Sidebar / sections:** Assessment; confidential notes; care plan; medication; referral; follow-up.

**Normal path:** Scoped assessment → clinician-authored safety/care plan → approved treatment/shared orders → follow-up and accepted referral.

**Exception path:** Urgent risk, capacity or consent issue; governed escalation and restricted disclosure.

**Acceptance test (NOT RUN):** No unapproved risk score; break-glass audited; sensitive information not exposed on generic dashboards.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC19 — Palliative and supportive care

**Classification:** unverified_dedicated_workflow · **Decision:** conditional_M17_or_shared_care_extension · **Related modules:** M05, M08, M09, M10, M16, M31, M32.

**Evidence:** E02, E03, E09. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Palliative clinician; care coordinator. **First screen:** Care plan reviews, symptom review, caregiver communication and transitions.

**Sidebar / sections:** Assessment; goals; care preferences; medicines; care tasks; transition.

**Normal path:** Verify patient/preferences → reviewed plan → shared orders → caregiver instruction with consent → follow-up or transition.

**Exception path:** Conflicting authority, changed preferences or acute deterioration; review and escalate without inventing directives.

**Acceptance test (NOT RUN):** Advance care preferences versioned and accessible only within scope; no unsupported medical/legal decision automation.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC20 — General immunization and cold-chain linkage

**Classification:** explicit_blocker · **Decision:** core_owner_decision_before_programme_expansion · **Related modules:** M01, M06, M09, M17, M22, M13, M30, M35.

**Evidence:** E02, E03, E08, E09. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Vaccination nurse; immunization programme lead. **First screen:** Eligible appointments, recorded administrations, inventory/cold-chain alerts and follow-up.

**Sidebar / sections:** Registry; assessment; administration; lot/expiry; history; corrections; reports.

**Normal path:** One authoritative immunization record → verified patient and approved schedule → valid product/lot → authorized administration record → report to programme via owner.

**Exception path:** Unknown prior dose, expired lot, cold-chain excursion or no approved schedule; review; do not duplicate malaria vaccine register.

**Acceptance test (NOT RUN):** One administration ID links patient, product, lot and source; corrections versioned; national report must not double count; no automatically invented schedule.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC21 — HIV, TB and chronic infectious-disease care

**Classification:** partial_adjacent · **Decision:** conditional_programme_extension · **Related modules:** M17, M05, M11, M08, M13, M16, M32, M35.

**Evidence:** E02, E03, E19. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Programme clinician; case manager. **First screen:** Restricted case follow-up, pending verified results and care continuity.

**Sidebar / sections:** Case/episode; diagnosis evidence; shared orders; follow-up; transfer; reporting.

**Normal path:** Scoped diagnosis/evidence → governed pathway → shared treatment and monitoring → consent-aware transfer → aggregate reporting.

**Exception path:** Missing approved case definition; confidential records restricted; no duplicate clinical diagnosis from reporting.

**Acceptance test (NOT RUN):** Programme case links owner record; transfer receipt distinct from treatment; no unauthorized disclosure.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC22 — Pathology and cytology

**Classification:** partial_adjacent · **Decision:** deepen_M11_if_offered · **Related modules:** M11, M14, M31, M36.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Pathologist; histology technician. **First screen:** Specimen/accession queue, processing and report verification.

**Sidebar / sections:** Accession; grossing; processing; slides/blocks; report; amendments; retention.

**Normal path:** Specimen receipt → approved handling and sub-specimen tracking → assigned review → verified report → release → amendment or archive.

**Exception path:** Mislabeled specimen, missing tissue, discordant review; quarantine/recollect or investigate per policy.

**Acceptance test (NOT RUN):** Parent-child specimen lineage intact; no invented pathology result; report revision and release separate from slide availability.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC23 — Blood donor service and hemovigilance

**Classification:** partial_existing · **Decision:** deepen_M15_if_collection_offered · **Related modules:** M15, M11, M01, M32, M37.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Donor nurse; blood bank reviewer. **First screen:** Donor appointments, screening review, units in quarantine and reactions.

**Sidebar / sections:** Donor registration; eligibility; collection; testing; component processing; release; reactions.

**Normal path:** Consent and verified donor → approved eligibility review → collection and component IDs → screening/quarantine → independent release → traceability.

**Exception path:** Unknown eligibility or test, reaction, recall; block release and retain custody.

**Acceptance test (NOT RUN):** Donor and recipient scopes separated; incompatible or unverified unit cannot issue; recall links all affected units.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC24 — Oncology day unit and governed regimens

**Classification:** partial_existing · **Decision:** deepen_M17_if_offered · **Related modules:** M17, M08, M09, M10, M11, M13, M30.

**Evidence:** E03, E04, E09. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Oncologist; oncology pharmacist; infusion nurse. **First screen:** Scheduled cycles, prerequisite evidence, signed orders and unresolved toxicity.

**Sidebar / sections:** Episode; protocol review; cycles; safety; shared orders; administration; follow-up.

**Normal path:** Reviewed approved regimen reference → prerequisite evidence → authorized shared orders → preparation and verified administration → monitored outcome.

**Exception path:** Missing approved regimen or changed labs; refuse automated progression; authorized reassessment.

**Acceptance test (NOT RUN):** No hard-coded regimen, dose or thresholds; protocol version pinned and independent checks retained.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC25 — Dental charting and oral care

**Classification:** partial_existing · **Decision:** deepen_M17_if_offered · **Related modules:** M17, M05, M08, M12, M14.

**Evidence:** E03, E04, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Dentist; dental assistant. **First screen:** Dental queue, planned procedures, incomplete records and recall.

**Sidebar / sections:** Assessment; odontogram; treatment; orders; consent; recall.

**Normal path:** Select approved tooth notation → assessment → reviewed plan → procedure and materials → follow-up.

**Exception path:** Ambiguous tooth or side, changed plan; verify before procedure.

**Acceptance test (NOT RUN):** Text alternative to odontogram; tooth/surface identity and history preserved; no generic free-text substitution for approved record.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC26 — Dermatology images and lesion tracking

**Classification:** partial_existing · **Decision:** deepen_M17_if_offered · **Related modules:** M17, M05, M11, M31, M32.

**Evidence:** E03, E04, E09. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Dermatologist. **First screen:** Assigned clinic, lesion follow-ups, biopsy results.

**Sidebar / sections:** Assessment; body map; images; pathology; treatment; follow-up.

**Normal path:** Verify patient and consent → record location/source images → approved assessment → shared orders → compare versions.

**Exception path:** Revoked consent, wrong image association or missing provenance; restrict access.

**Acceptance test (NOT RUN):** Image attaches to verified patient and encounter with authority; no inferred diagnosis; original versions preserved.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC27 — Social work, discharge support and patient advocacy

**Classification:** partial_adjacent · **Decision:** core_care_coordination_extension · **Related modules:** M04, M16, M18, M20, M32, M37.

**Evidence:** E02, E19. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Social worker; discharge coordinator. **First screen:** Assigned support needs, unresolved placements and pending referrals.

**Sidebar / sections:** Assessment; support plan; consent; coordination; follow-up.

**Normal path:** Clinician or patient request → restricted assessment → authorized support/referral → receiver acceptance → follow-up.

**Exception path:** Unsafe discharge or unavailable service; escalate to responsible clinician; no assumed service acceptance.

**Acceptance test (NOT RUN):** Clinical and social responsibilities distinct; only approved minimum data shared; outstanding tasks survive encounter closure.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC28 — Facilities utilities and critical supply continuity

**Classification:** partial_existing · **Decision:** deepen_M23_M40 · **Related modules:** M23, M22, M25, M29, M40.

**Evidence:** E02, E07, E18. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Facilities engineer; utility operator. **First screen:** Power, water, oxygen and equipment availability evidence, outages and work orders.

**Sidebar / sections:** Utilities; inspections; alarms; work orders; contingency; acceptance.

**Normal path:** Evidence of supply or interruption → scoped incident → response work order → independent recovery evidence → close.

**Exception path:** Unavailable telemetry, low supply or power outage; show unknown and trigger approved contingency.

**Acceptance test (NOT RUN):** No fabricated live sensor data; clinical oxygen decisions not controlled by maintenance UI; service recovery independently confirmed.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC29 — Facility capability/service catalogue and credential readiness

**Classification:** partial_existing · **Decision:** core_configuration_extension · **Related modules:** M29, M24, M33, M23, M30, M02.

**Evidence:** E02, E11, E20. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Hospital administrator; independent approver. **First screen:** Active services, setup/credential gaps and requested changes.

**Sidebar / sections:** Facility hierarchy; offered services; resources; prerequisites; policy; publication.

**Normal path:** Configure offered service → verify staff privilege, equipment and approved policy → review impact → publish → schedule.

**Exception path:** Service disabled, capability expired or missing reviewer; new actions blocked, existing follow-up remains accessible.

**Acceptance test (NOT RUN):** No service available badge based solely on configured department; approved effective version required; no privilege inferred from job title.

**Execution:** Wave 0 — safety and existing-scope closure. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC30 — Medical records release and coding quality

**Classification:** partial_existing · **Decision:** deepen_M31_M32_M34 · **Related modules:** M01, M05, M30, M31, M32, M34.

**Evidence:** E02, E09, E10, E11. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Medical records officer; clinical coder; privacy reviewer. **First screen:** Incomplete records, coding review, requests and amendments.

**Sidebar / sections:** Record queue; coding; documents; disclosure; audit; retention.

**Normal path:** Review signed record → authorized coding and provenance → release request/redaction approval → document rendition → audit.

**Exception path:** Unverified signature, withdrawn access, legal hold or conflicting code version; block release.

**Acceptance test (NOT RUN):** Original clinician record never overwritten by coder; protected export and retention decision reauthorized.

**Execution:** Wave 0 — safety and existing-scope closure. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC31 — Clinical education and competency administration

**Classification:** partial_adjacent · **Decision:** conditional_training_extension · **Related modules:** M24, M30, M33, M34.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Training coordinator; clinical privilege reviewer. **First screen:** Expiring credentials, required training and approval requests.

**Sidebar / sections:** Training; credentials; verification; competencies; privilege review.

**Normal path:** Record training evidence → verify credential → independently review clinical privilege → effective scope → expiry review.

**Exception path:** Expired or unverifiable competency; do not grant access; training completion is not a clinical privilege.

**Acceptance test (NOT RUN):** No course completion auto-grants clinical permission; issuer and expiry verified.

**Execution:** Wave 3 — conditional institutional support. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC32 — Research, trials and secondary data use

**Classification:** unverified_dedicated_workflow · **Decision:** optional_external_or_governed_extension · **Related modules:** M05, M28, M31, M32, M34, M35.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Research governance officer; authorized investigator. **First screen:** Approved protocols and data requests only.

**Sidebar / sections:** Protocol; consent/authority; dataset scope; review; export audit.

**Normal path:** Approval and purpose → approved dataset selection → privacy/security review → de-identified or authorized release → audit.

**Exception path:** No approval or reidentification risk; refuse; no production patient data in design or demo.

**Acceptance test (NOT RUN):** Research access separate from clinical care; no inferred consent or unrestricted bulk exports.

**Execution:** Wave 3 — conditional institutional support. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC33 — Hospital reporting and public-health exchange

**Classification:** existing_scope_retain · **Decision:** retain_existing_owners · **Related modules:** M28, M35, M37, M38.

**Evidence:** E19, E21, E02. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Reporting officer; OHN exchange steward. **First screen:** Report completeness, exceptions, receipts and source freshness.

**Sidebar / sections:** Indicators; reports; mappings; outbox; exceptions; feedback; reconciliation.

**Normal path:** Approved definition → owner data projection → report review → send via approved route → receipt → reconciliation.

**Exception path:** Unmapped code, incomplete period, disabled connection; no guessed zero or duplicate notification.

**Acceptance test (NOT RUN):** One reporting owner per period/scope; unknown not zero; revision and acknowledgements remain distinct.

**Execution:** Wave 0 — safety and existing-scope closure. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC34 — Patient feedback, accessibility and interpreter support

**Classification:** partial_adjacent · **Decision:** core_patient_experience_extension · **Related modules:** M01, M05, M18, M28, M32.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Reception; patient experience officer; interpreter. **First screen:** Communication preferences, interpreter requests and complaints.

**Sidebar / sections:** Preferences; interpreter request; visit support; feedback; follow-up.

**Normal path:** Capture preferred language/access needs → arrange authorized support → document interpretation where needed → feedback.

**Exception path:** Unverified interpreter or capacity issue; approved alternative; protect sensitive content.

**Acceptance test (NOT RUN):** No flags for language selection; interpreter only scoped access; complaints tracked independently of clinical record.

**Execution:** Wave 1 — core hospital support and ownership decisions. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC35 — Security, downtime and disaster recovery

**Classification:** existing_scope_retain · **Decision:** retain_and_harden_M33_M38_M39_M40 · **Related modules:** M33, M34, M38, M39, M40.

**Evidence:** E12, E13, E14, E15, E16, E17, E18. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Security administrator; infrastructure administrator; recovery approver. **First screen:** Service health, stale/unknown signals, backup runs, restore requests and failover evidence.

**Sidebar / sections:** Access review; telemetry; incidents; backup; restore; failover; acceptance.

**Normal path:** Detect outage → preserve transaction state → verified recovery plan/fencing → restore/reconnect → reconciliation → approved reopening.

**Exception path:** Unknown outcome, split-brain risk, stale evidence, missing qualified policy; remain blocked.

**Acceptance test (NOT RUN):** No automatic promotion in UI; one writable owner proof; saved config distinct from applied config; test no duplicate effect after reconnect.

**Execution:** Wave 0 — safety and existing-scope closure. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC36 — Ambulance, prehospital and interfacility transport

**Classification:** partial_existing · **Decision:** deepen_M25_and_M16 · **Related modules:** M25, M03, M04, M16, M37.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Dispatcher; transport crew; receiving clinician. **First screen:** Dispatch queue, vehicles, pending handovers and route exceptions.

**Sidebar / sections:** Requests; availability; dispatch; trip; handover; history.

**Normal path:** Authorized request → assigned crew/vehicle → preparation → pickup and recorded care → receiving acknowledgement → close.

**Exception path:** Vehicle unavailable, delay, refused handover; escalation and responsibility stays assigned.

**Acceptance test (NOT RUN):** Transport completion does not imply clinical transfer accepted; location freshness explicit; patient data minimum necessary.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC37 — Pharmacy compounding and controlled medicines

**Classification:** partial_adjacent · **Decision:** conditional_M13_extension · **Related modules:** M13, M08, M09, M22, M30, M32.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Licensed pharmacist; independent checker. **First screen:** Controlled-stock discrepancy, preparation queue, review and recall.

**Sidebar / sections:** Preparation; batch; stock; controlled register; verification; handover; waste.

**Normal path:** Authorized order → approved formulation/ingredients → preparation evidence → independent review → release and traceable handover.

**Exception path:** Missing approved formulation, expiry, discrepancy or adverse event; quarantine/escalate.

**Acceptance test (NOT RUN):** No generated formulation or dose; ingredients/lot traceable; stock reconciliation distinct from prescription authority.

**Execution:** Wave 2 — offered clinical service depth. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC38 — Hospital legal, contract and vendor governance

**Classification:** partial_adjacent · **Decision:** conditional_operational_extension · **Related modules:** M21, M24, M29, M31, M32, M34.

**Evidence:** E02, E09, E10. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Contract administrator; legal/privacy reviewer. **First screen:** Expiring agreements, supplier qualification and pending approval.

**Sidebar / sections:** Contracts; commitments; qualification; documents; review; renewals.

**Normal path:** Draft authorized agreement → independent review → signed version → controlled effective date → renewal or termination.

**Exception path:** Missing approval, expired document or disclosure restriction; block action based on unverified contract.

**Acceptance test (NOT RUN):** Document signature and contract operational authority separate; no legal advice or fabricated compliance certification.

**Execution:** Wave 3 — conditional institutional support. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC39 — Emergency care, trauma and mass-casualty surge readiness

**Classification:** partial_existing · **Decision:** deepen_M03_M04_M14 · **Related modules:** M03, M04, M06, M10, M14, M25, M37.

**Evidence:** E02, E09, E11. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Emergency clinician; triage lead. **First screen:** Acuity-governed arrivals, reassessment, available capacity and escalation.

**Sidebar / sections:** Emergency intake; queue; assessment; reassessment; handover; capacity.

**Normal path:** First look → emergency/provisional identity if necessary → approved triage → assigned receiver → treatment/admission/transfer.

**Exception path:** Payment or external identity unavailable; emergency bypass; absent acuity policy use approved manual process only.

**Acceptance test (NOT RUN):** No invented acuity scoring; no routine-payment block to emergency; concurrent claim produces single authorized owner.

**Execution:** Wave 0 — safety and existing-scope closure. Design only until domain ownership, facility applicability, permissions and release policy are verified.

### SC40 — Patient portal, patient self-service and proxy

**Classification:** existing_scope_retain · **Decision:** retain_and_validate_M18 · **Related modules:** M18, M01, M02, M19, M32, M33.

**Evidence:** E02, E09, E20. Evidence establishes baseline or overlap/restriction; it is not runtime acceptance.

**Responsible workspace:** Patient; authorized proxy. **First screen:** Upcoming care, released results, bills and messages.

**Sidebar / sections:** Home; record; appointments; messages; bills; proxy; preferences.

**Normal path:** Verified portal identity → authorized subject → released record or appointment/payment → confirmed outcome.

**Exception path:** Proxy expiry, wrong patient, provider timeout; revoke view and reconcile transaction; emergency advice routes.

**Acceptance test (NOT RUN):** Staff role cannot open patient portal as patient; no unreleased result; idempotent payment start and status lookup.

**Execution:** Wave 0 — safety and existing-scope closure. Design only until domain ownership, facility applicability, permissions and release policy are verified.

## 5. Module crosswalk (40/40 existing modules)

| Module | Existing design disposition and candidate scope references |
|---|---|
| M01 | Retain reception home and patient search; add duplicate/provisional worklist, identity evidence and document verification, manual-review candidates and merge lineage. Use newly bound P01 only through scoped preview; support OHN merge notice and second-person proposal. Do not equate demographic match with identity. Candidates: SC14, SC20, SC23, SC30, SC34, SC40. |
| M02 | Retain day appointment read and calendar; differentiate expected, arrived, fulfilled, canceled, missed and waitlisted; preserve resource/time-zone/slot eligibility and offer expiry. Use facility calendar boundaries rather than browser-local day; P02 preview refused for closed appointments. Candidates: SC01, SC02, SC11, SC15, SC16, SC17, SC29, SC40. |
| M03 | Separate arrivals, first look, routine clearance (never emergency prerequisite), assessment, reassessment, safety hold, assigned and pending/accepted handover. Retain source queue and emergency intake; add server-scoped clinician queue and atomic eligible claim, priority order from governed policy. Acuity policy setting is still gap; never invent ranks or clinical scoring. Candidates: SC36, SC39. |
| M04 | Retain encounter worklist and bed board; unify named patient and encounter context, ward occupancy, capacity and accepted transfer. Distinguish patient status, encounter state, bed reservation, occupied/cleaning/isolated/out of service and pending discharge tasks. Unknown placement is not outpatient. Candidates: SC05, SC08, SC12, SC13, SC14, SC15, SC27, SC36, SC39. |
| M05 | Retain notes awaiting signature read and note editor; patient context with overview, notes, diagnoses, orders, results, history and disposition. Separate draft, review, sign, amendments and encounter completion; preserve same encounter when visiting M08/M11/M12. No new clinical note store. Candidates: SC01, SC10, SC11, SC18, SC19, SC21, SC25, SC26, SC30, SC32, SC34. |
| M06 | Record value, unit, source, occurrence and verification; separate manual/device/unverified data, corrections, quality quarantine, alerts and escalation; retain dashboard observation worklist and governed on-duty routing. Never derive a normal value without reviewed policy. Candidates: SC01, SC02, SC05, SC10, SC12, SC13, SC14, SC15, SC17, SC20, SC39. |
| M07 | Persistent summary and freshness on clinical pages; distinguish not assessed, no known allergy, active/inactive/entered-in-error, source and reconciliation. Keep full history and governed status corrections; recheck impacted medication work. Candidates: SC18. |
| M08 | Keep medication workbench and safety review, orders and reassessment lists. Preserve formulary/code/version, unit, dose instructions, missing facts and version-bound authorization; show pharmacy fulfillment and nursing administration separately, with substitution or stop exceptions. Candidates: SC01, SC12, SC14, SC15, SC18, SC19, SC21, SC24, SC25, SC37. |
| M09 | Reuse new due-dose worklist and nursing medication round. Display exact scheduled dose instance, due/overdue and documented actual administration, patient/barcode match, route/time/witness; separate missed/held/refused and linked corrections. Candidates: SC12, SC13, SC14, SC15, SC19, SC20, SC24, SC37. |
| M10 | Reuse new nurse dashboard (ward board, medication round, observations, tasks, handovers, charge view). Explicit assigned shift and ward, tasks requiring verification, handover acknowledgement; own task vs ward view distinct; show unknown joined source. Candidates: SC02, SC06, SC12, SC13, SC14, SC15, SC18, SC19, SC24, SC39. |
| M11 | Reuse diagnostic dashboard orders/bench/critical lists. Specimen lifecycle, barcode/recollection, QC and verified release; source-based critical/normal/unevaluated; TAT/QC panels currently explicitly not connected, design unavailable state rather than invented analytics. Verified report inbox separate from tech queue. Candidates: SC05, SC21, SC22, SC23, SC24, SC26. |
| M12 | Reuse shared imaging diagnostic home; modality, room, appointments, screening, acquisition, report drafts, verification and amendments. Sonographer/radiographer/radiologist compositions filter authorized modality and action. PACS is qualified external viewer. Read released reports without granting verifier access. Candidates: SC01, SC16, SC17, SC25. |
| M13 | Retain diagnostic dashboard queue, interventions and stock; exact medication name where authorized, batch/expiry/location and quantity. Clinical release ticket, durable consumption, physical handover and reconciliation separate; M22 read-only related stock only under explicit mapping. Preserve contained scrolling for long codes. Candidates: SC20, SC21, SC24, SC37. |
| M14 | Reuse theatre-today read; distinct surgeon/anesthesia/theatre nurse homes, schedule and readiness gates, time-out, monitoring, operative record, recovery and accepted handover. Governed checklist/monitoring configuration; count discrepancies block or follow approved exception. Candidates: SC01, SC04, SC05, SC06, SC13, SC16, SC17, SC22, SC25, SC39. |
| M15 | Retain diagnostic inventory by authoritative unit state; compatibility, reservation, issue/return, bedside checks, reaction and monitoring. Distinguish unit issued, received, transfused, returned and quarantined; bedside privileges distinct from bank role. Candidates: SC16, SC23. |
| M16 | Reuse referral worklist and new EvidencePanel. Draft -> disclosure review -> sent -> receiving decision -> accepted handover -> outcome/closure; sender responsibility persists until accepted. Evidence request/independent issue/reject/revoke, commissioned issuer and signed immutable evidence. Candidates: SC11, SC18, SC19, SC21, SC27, SC36. |
| M17 | Keep all 8 approved packages and 24 variant pages. Active specialty episode, assessment, shared orders, treatment record, follow-up and closure with approved content; separate pediatric and neonatal subject context, maternal/newborn link, dental chart alternative, image consent. Candidates: SC01, SC02, SC13, SC14, SC15, SC17, SC18, SC20, SC21, SC24, SC25, SC26. |
| M18 | Retain distinct patient shell; released data only, appointment and message flows, bills and requests. Proxy self-service distinct from staff M18-S07 and independent approval; persistent subject and expiry. Timezone/slot validity and M18 payment-start idempotency key; content not connected stays explicit. Candidates: SC11, SC27, SC34, SC40. |
| M19 | Keep seven billing tabs and setup. Retain finance dashboard; invoice, charge, allocation, payment, receipt, dispute, refund, reconciliation and policy. Expose verified ledger account configuration and read-only trial-balance integration only when authorized; full statutory GL scope not proven. Explicit XAF/decimal minor units, no cross-currency sums. Candidates: SC03, SC40. |
| M20 | Retain finance worklists, payer eligibility by service date, authorization deadlines, claim preparation/validation, adjudication, remittance and appeal. Display UHC adapters as governed linked source, not guaranteed coverage. M19 remains payment owner. Candidates: SC03, SC27. |
| M21 | Reuse stores/operations composition; requisition, RFQ/quotation comparison where contracted, approvals, PO, receipt/invoice match and supplier qualification. Separate requestor/approver and version; preserve owner transitions and procurement settings. Candidates: SC03, SC38. |
| M22 | Reuse stores dashboard and M22 reports; item/lot/location, quantity/unit, reserved/held/available, reorder, expiry, issue/transfer/return/count/adjustment. Distinguish pharmacy-controlled stock; do not hide long codes via wrapping clinical identifiers. Candidates: SC03, SC04, SC07, SC09, SC20, SC28, SC37. |
| M23 | Retain asset register, maintenance work orders, preventive and inspection panels. Show downtime, critical service impact, calibration/qualification, next due, restrictions and signed return-to-service review. Candidates: SC02, SC03, SC04, SC07, SC08, SC09, SC28, SC29. |
| M24 | Retain HR dashboard, staff directory, roster/leave/attendance, payroll preparation and approval. Gate self/assisted QR + facility witness; secure pending receipt and no cross-site fake punch; min-rest and shift rules governed; account changes and payroll maker-checker. Candidates: SC03, SC08, SC09, SC10, SC29, SC31, SC38. |
| M25 | Keep dispatch board/driver task view with accepted request, assigned vehicle/crew, equipment and destination, position freshness, trip timeline and receiving acknowledgement. Distinguish dispatch vs care record; clinical scope restricted. Candidates: SC07, SC28, SC36, SC39. |
| M26 | Keep separate dietitian order and catering production/delivery views. Show latest approved diet/allergy/fasting/texture, meal cutoff, portion and ward tray; govern allergy max age and meal window. Candidates: none added; retain existing contract. |
| M27 | Retain custody register and new evidence panel. Intake/identity, storage/seals, belongings, movement, release authority and verified physical handover. Explicit legal hold and sensitive identity access; requester and issuer distinct. Candidates: SC07. |
| M28 | Keep analytics source freshness and suppression; separate hospital executive view from admin settings. Use definitions, denominator, exclusions, period and owner; new approved programme indicators compute in M28 only. Use drill-down respecting aggregate privacy. Candidates: SC03, SC05, SC06, SC32, SC33, SC34. |
| M29 | Retain facility hierarchy, profile/letterhead, service catalogue and impact review. Add searchable 182-entry governed settings index, owner-module navigation, effective version, scope, proposal and independent approval. Separate facility editor from approver; no platform credentials or broad patient access. Candidates: SC03, SC08, SC28, SC29, SC38. |
| M30 | Keep terminology/formulary/packages/approval/activation screens. Code system and version, mapping/licensing, test evidence, reviewed clinical content, effective activation/rollback and impact review; no unlicensed data imports or inferred clinical meanings. Candidates: SC20, SC24, SC29, SC30, SC31, SC37. |
| M31 | Retain designer, preview, document workbench, signature/amendment, archive/print and retention catalogue; handle both 304 and 376 registries (18 shared IDs). Six bound preview codes with data gaps and release denied; EN/FR draft translations, versioned letterhead; no duplicate template IDs. Candidates: SC04, SC11, SC13, SC16, SC19, SC22, SC26, SC30, SC32, SC38. |
| M32 | Keep consent directive, authority evidence, revocation, disclosure and case worklists. Add new evidence request/independent issue/revoke panel; show purposes, recipient, exact scope, duration and restrictions. No unrestricted subject reveal. Candidates: SC05, SC06, SC10, SC11, SC14, SC16, SC18, SC19, SC21, SC23, SC26, SC27, SC30, SC32, SC34, SC37, SC38, SC40. |
| M33 | Keep account, onboarding, role policy, privilege, access review, sessions and emergency access workstations. Distinguish security admin, reviewer, clinician privilege and facility admin; verified assignment context and server policy, not query area or demo persona. Candidates: SC29, SC31, SC35, SC40. |
| M34 | Keep authorized audit search/detail, version timeline, controlled export and retention hold. Redact field values and sensitive evidence; audit exact actor/time/outcome and integrity; no broad clinical content by default. Candidates: SC06, SC07, SC30, SC31, SC32, SC35, SC38. |
| M35 | Keep integration partner, API registry, credentials references, monitor, mapping and quarantine/replay. Distinguish system admin from OHN exchange steward, versioned scoped contracts and side effects. Show metadata only unless explicit authorization. Candidates: SC11, SC20, SC21, SC32, SC33. |
| M36 | Keep device fleet/enrolment, association, verification/quarantine and diagnostics. Named device/location, calibration, unit/source and verified patient association; data verifier and engineer separated. No diagnostic waveform interpretation claim. Candidates: SC04, SC05, SC12, SC15, SC22. |
| M37 | Retain personal inbox and delivery monitor. Add existing RoleRoutes configuration: role, resources, escalation target, proposed/approved versions and effective roster. Message read/ack, delivery receipt and clinical result acknowledgement distinct; route alerts to accountable coverage. Candidates: SC05, SC06, SC10, SC23, SC27, SC33, SC36, SC39. |
| M38 | Keep status, pending queue, conflict review, ownership transfer and history. Separate internet vs local server vs service readiness; encrypted approved draft scope, pending vs committed, expected version, fencing and authoritative reconciliation. Candidates: SC33, SC35. |
| M39 | Keep fleet/provisioning/qualification/releases/migration. Standalone facility context; fleet only explicitly scoped technical admins. Signed manifest, version, migration fence and independent qualification; show health gate and blocked operations. SEDM separate local console. Candidates: SC35. |
| M40 | Keep health/incident/backup/recovery/validation/telemetry. Include BackupRuns: configured target, key reference, schedule/retention, encrypted backup, artifact verification, restore request, independent approval, version-bound one-time execution, outcome and recovery validation. Automatic runs and checks surfaced with evidence, not green assumed. W56 adds synthetic/site HA evidence panels; no production automatic-failover claim. Candidates: SC28, SC35. |

## 6. New repository changes since v2.2

Preserve the new header job-title / hospital name presentation. Use actual authorized assignment and stable subject/scope for session isolation; retain an explicit synthetic-environment indication in demonstrations.

The M40 health panel already exists. The three new settings are defined in the reliability service but are absent from the 182-entry central catalogue. Keep the original catalogue count unchanged; reconcile the three entries separately. Defaults below are source facts, not deployment policy.

| Key | Default | Bounds |
|---|---:|---|
| `failover_takeover_seconds` | 30 | 20–300 |
| `failover_max_lag_kb` | 1024 | 0–1048576 |
| `failover_synchronous` | 1 | 0–1 |

Retain existing M40-S01 panel. Explicit loading, unavailable, refused, stale, not configured, configured but unreachable, partial and unknown states; include timestamp and source. Do not hide when read fails. Distinguish standby technical readiness from site-qualified automatic failover.

Show requested revision/value, authoritative effective value, last verified application, requested/pending/applied/failed/unknown. Require approved policy and exact controlling facility or installation; ambiguous multiple auto scopes are blocked for configuration authority, not assumed correct. No invented status API; if readback unavailable display unknown. Do not issue promotion from UI.

Acceptance tests (not executed):
- Test 5-second request refused against source min 20; legal in-range value remains pending until provider readback confirms.
- Missing configuration, unreachable control interface, stale lag and conflicting leader observations each distinct.
- Test sync mode change rejected without approved durability policy; no secret exposed.
- Multiple facility settings sources cannot silently select controlling policy; explicit authority and reconciliation required.
- Synthetic single-host HA cannot be labeled site-qualified.

## 7. Source evidence (pinned repository)

- **E01:** [registers/canonical-modules.json](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/registers/canonical-modules.json) · blob `763750cb2596fc57fe2f98e9c9c98e638a720860`. 40 unchanged modules.
- **E02:** [registers/canonical-screens.json](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/registers/canonical-screens.json) · blob `8b37878b4d3d7b6198fa49f5b560e6760e282c62`. 261 unchanged canonical screens; only eight M17 packages.
- **E03:** [services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyStore.java](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyStore.java) · blob `ffe37c92cf685369a4167c5fcca373c68b02364c`. Fixed eight-code allowlist; no clinical scoring, protocols empty until approved; episode lifecycle and order links.
- **E04:** [apps/web/lib/specialty/package-screens.ts](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/apps/web/lib/specialty/package-screens.ts) · blob `4f74ff3a98d1f678315b4c149ee44ef7a82fba5b`. P01–P08 field groups are clinician-authored free text, no defined clinical charts/scores/regimens.
- **E05:** [services/operations-core/src/main/java/org/medicuria/operations/billing/BillingApi.java](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/services/operations-core/src/main/java/org/medicuria/operations/billing/BillingApi.java) · blob `f76e56fc2a51e0dda4642d6d452d17132d96c483`. Existing billing accounts, charges, invoices, disputes, payer allocations, ledger journal and trial-balance GET endpoints.
- **E06:** [services/operations-core/src/main/java/org/medicuria/operations/billing/BillingLedgerPort.java](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/services/operations-core/src/main/java/org/medicuria/operations/billing/BillingLedgerPort.java) · blob `16808755802804ddfe6474e29ec2c5613f618338`. Balanced posting and fail-closed configured accounts for payer settlement.
- **E07:** [contracts/openapi/medicuria-m23-maintenance-v1.yaml](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/contracts/openapi/medicuria-m23-maintenance-v1.yaml) · blob `7a8dae26ccafd3a7dbced48caf7b16094e53`. Maintenance and calibration evidence; administrative repair cost references are not ledger postings.
- **E08:** [apps/web/components/programmes/CareWorkspace.tsx](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/apps/web/components/programmes/CareWorkspace.tsx) · blob `52345b6115475e30386e2ed00088b5cdeac57103`. Malaria vaccination explicitly unavailable pending general immunisation owner; other programme pages reuse owner modules.
- **E09:** [registers/hospital-document-template-catalog-v1.json](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/registers/hospital-document-template-catalog-v1.json) · blob `8dbb4945a076864c9273f968710ba58d2abe94a7`. 304 document catalogue entries, template scope is not clinical implementation.
- **E10:** [apps/web/app/ui/printables/registry.ts](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/apps/web/app/ui/printables/registry.ts) · blob `407ceb2e9846567f17dff8977927677f0969999d`. Separate 24-domain structured print registry, 376 entries as previously reconciled; 18 common print identifiers.
- **E11:** [apps/web/lib/m29/facility-settings.json](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/apps/web/lib/m29/facility-settings.json) · blob `c63cab45ddb44f2774d5ed4baac733892a22e619`. 182 existing governed setting entries; acuity gap remains; three new failover setting keys absent from this catalogue.
- **E12:** [registers/acceptance/platform.json](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/registers/acceptance/platform.json) · blob `acdd8b25c5bcf3004711a34889dfe655c2affbe6`. Hospital production release DENIED; coverage not verified.
- **E13:** [apps/web/components/app-shell/AppShell.tsx](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/apps/web/components/app-shell/AppShell.tsx) · blob `0a3c9b66a2a50ca5a7c2ef371f5b43014c546499`. Header uses job title and configured hospital name; preserve recent improvement.
- **E14:** [apps/web/lib/app-shell/load-shell-state.ts](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/apps/web/lib/app-shell/load-shell-state.ts) · blob `fdc92126bd54b1a802592b192e3f6188befb8e71`. Current shell state and display naming; do not use presentation name as authorization or session identity.
- **E15:** [apps/web/components/reliability/Health.tsx](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/apps/web/components/reliability/Health.tsx) · blob `08030df3c7416df1008a403e219ac1660125f18e`. Failover panel exists; returns null without data; existing module settings panel.
- **E16:** [services/reliability-core/src/main/java/org/medicuria/reliability/FacilitySettings.java](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/services/reliability-core/src/main/java/org/medicuria/reliability/FacilitySettings.java) · blob `dd504932fefa8291d253fcfa5ae6bfddf52261c7`. Three bounded failover setting definitions.
- **E17:** [services/reliability-core/src/main/java/org/medicuria/reliability/FailoverService.java](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/services/reliability-core/src/main/java/org/medicuria/reliability/FailoverService.java) · blob `f5375ebcb301d3bebc9bf8f7eaddad050dde3a89`. Asynchronous desired configuration application; first auto scope; read-only status; no promotion command.
- **E18:** [deploy/ha/FAILOVER_POLICY.md](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/deploy/ha/FAILOVER_POLICY.md) · blob `4d7aead65840876b1f17b4b805d80b486d9a6132`. Synthetic topology is not site qualification; single-writer fencing, measured RPO/RTO.
- **E19:** [apps/web/lib/programmes/pages.ts](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/apps/web/lib/programmes/pages.ts) · blob `2fec1e9aa94ababcc9220031dbfdbc3b7309d8c3`. 51 facility programme pages retain existing domain ownership.
- **E20:** [apps/web/lib/app-shell/catalog.json](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/apps/web/lib/app-shell/catalog.json) · blob `6076d5bc99f3147ffcc4ae49f323f871a46b80c4`. Canonical routes and existing module grouping.
- **E21:** [contracts/openapi/medicuria-m28-analytics-v1.yaml](https://github.com/opeshealth/medicuria/blob/90f9dfebe37e46ddbfa41fec974400eccc1237be/contracts/openapi/medicuria-m28-analytics-v1.yaml) · blob `69a391ddbdb25fa47cca2652fda5171e8bde16d1`. Existing analytics/report contracts; not proof of incident management ownership.

## 8. External scope references

- **REF01:** [WHO Harmonized Health Facility Assessment (HHFA)](https://www.who.int/data/data-collection-tools/harmonized-health-facility-assessment). Facility service availability, readiness, quality and management/finance lens. Not a complete tertiary hospital software checklist.
- **REF02:** [WHO Minimum requirements for infection prevention and control programmes (2019)](https://www.who.int/publications/i/item/9789241516945). IPC governance, minimum protection and facility safety context.
- **REF03:** [WHO Decontamination and reprocessing of medical devices for health-care facilities (2016)](https://www.who.int/publications/i/item/9789241549851). Reprocessing and sterile services scope; clinical release protocols require local approval.
- **REF04:** [WHO Health-care waste (2024)](https://www.who.int/news-room/fact-sheets/detail/health-care-waste/). Waste segregation and safe custody scope.
- **REF05:** [WHO Package of eye care interventions (2022)](https://www.who.int/publications/i/item/9789240048959). Eye-care continuum and specialty planning.
- **REF06:** [WHO Package of interventions for rehabilitation (2023)](https://www.who.int/publications/i/item/9789240067097). Rehabilitation service planning and multidisciplinary workforce; not copied treatment protocols.

## 9. Exit gates and limitations

- All offered services reconciled with hospital service catalogue by institutional owners.
- Every new capability receives existing owner or approved bounded context; no duplicate clinical/financial state.
- Approved clinical policies and terminology validated; release gates remain enforced.
- WP15 exact field/API/action/RBAC matrix; WP16 owner transitions and end-to-end handoff tests; WP17 responsive prototypes; WP18 final source reconciliation; WP19 execution/independent acceptance.

No new production or clinical acceptance evidence; no repository mutations; no full hospital site assessment. Classification of unverified features is not an assertion of code absence. The next batch (WP15) must inspect actual owner schemas and permissions.
