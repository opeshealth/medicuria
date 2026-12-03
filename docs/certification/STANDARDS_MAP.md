# MEDICURIA standards map (certification-readiness)

**Engineering evidence is not certification.** Nothing in this repository, including this map, the generated traceability matrix, the SBOMs or the
dependency audit, constitutes or claims IEC 62304 / IEC 82304-1 conformity, an ISO 14971 risk-management file, ISO/IEC 27001 certification, OWASP ASVS
verification, WCAG conformance, HL7/DICOM conformance, a legal data-protection assessment, a clinical safety case, or regulatory (CE/UKCA/FDA)
acceptance. Those require independent assessment, qualified people and, for most, a notified body, an accredited auditor or a regulator. This map
states what the repo contains, what is missing and who must supply it. Scope: the 20 original-Claude modules M01-M13 and M21-M27 plus the shared
platform services they depend on. Module statuses live only in `registers/acceptance/**` and `registers/mega600/**` (currently **no module is
`engineeringAccepted` or `productionAuthorized`**); the generated view is `docs/certification/TRACEABILITY_MATRIX.{md,json}`.

Supplier key: **H** = human organisation (manufacturer/hospital: named roles), **R** = regulator / notified body / accredited auditor, **V** = vendor / partner / external system owner, **E** = engineering (can be done in-repo).

Regenerable evidence tooling: `tools/certification/traceability.py` (matrix + honesty gate), `tools/certification/sbom.py` (CycloneDX 1.5),
`tools/certification/audit_deps.py` (pin / supply-chain / vulnerability-coverage audit), workflow `.github/workflows/certification-evidence.yml`.
Hazard log skeleton: `docs/certification/HAZARD_LOG.md`.

## 1. IEC 62304 (medical device software lifecycle) and IEC 82304-1 (health software product)

| Clause area | Exists in repo | Missing | Who |
|---|---|---|---|
| Software safety classification (62304 4.3) | Hazard register in `docs/authority/MEDICURIA_Platform_Architecture_v2.1.md` s22.3 (H01-H10); `docs/certification/HAZARD_LOG.md` skeleton | Per-software-item class A/B/C assignment, rationale and review; intended-use statement and qualification (is each module a medical device?) | H (clinical safety officer, regulatory affairs), R (qualification decision) |
| Development planning (5.1) | `docs/authority/*`, `docs/quality/MODULE_ACCEPTANCE_POLICY.md`, `registers/phases.json`, `AGENTS.md`, per-module `docs/program/mega600/*` | Formal Software Development Plan (standards, tools, configuration management, problem resolution); QMS (ISO 13485) around it | H |
| Requirements analysis (5.2) | `registers/canonical-modules.json`, `canonical-screens.json`, acceptance registers (every module carries `missingFullSpecExtraction: true`, i.e. extraction is explicitly incomplete) | Complete requirements extraction, user-needs vs software-requirements split, risk-control requirements derived from the hazard log | E + H (clinical owner approval) |
| Architecture / detailed design (5.3, 5.4) | `docs/authority` architecture v2.1, `docs/engineering/*`, OpenAPI under `contracts/openapi/`, SQL migrations with RLS | SOUP-aware architecture with segregation rationale per safety class; design review records | E + H |
| Unit implementation / verification (5.5) | Java/Python/Node tests under `services/*/src/{test,it}`, `tests/`, `packages/*/tests`; per-module CI workflows under `.github/workflows` | Unit acceptance criteria per class; coverage measurement; static-analysis records | E |
| Integration and system testing (5.6, 5.7) | PG18 RLS integration workflows (`m*-pg18*.yml`), contract-parity tests, Chromium smoke, mega600 verified checkpoints | Formal system test protocols/reports signed by an independent tester; test-environment qualification; clinical-scenario test sets | E + H |
| Traceability (5.1.1, 5.7.4, 7.4) | `docs/certification/TRACEABILITY_MATRIX.*`: requirement -> source -> test -> contract -> migration -> workflow -> declared evidence; generator fails on a "verified" row without existing evidence paths | `registers/certification/module-source-map.json` is a curated candidate mapping (location, not proof); hazard -> requirement -> test links not populated; last-CI-evidence feed (`registers/certification/ci-evidence.json`) not populated | E |
| Release (5.8) | `manifest.sha256.json`, `registers/migration-sha256-lock.json`, `tools/verify_release_gate.py`, `tools/migration_checksum_gate.py` | Release record: known-anomalies list, version history, archived documentation, signed release approval | H |
| Maintenance and problem resolution (6, 9) | Git history, PR evidence, `registers/blockers.json` | Post-market problem reporting / CAPA process, change-impact analysis procedure | H |
| Configuration management and SOUP (8) | `package-lock.json`, Maven poms; CycloneDX SBOMs and `audit_deps.py` | SOUP list with intended use and anomaly review per item; Maven transitive lock (no enforcer/lock plugin today, see audit); signed/attested SBOM | E + H |
| 82304-1: product validation, labelling, accompanying documents, security lifecycle (IEC 81001-5-1) | Security-focused tests, RLS, audit chain (M34) | Clinical evaluation / validation plan and report, IFU/labelling, 81001-5-1 secure development lifecycle records, threat model, vulnerability disclosure process | H, R |

## 2. ISO 14971 risk management

| Element | Exists | Missing | Who |
|---|---|---|---|
| Risk management plan | Architecture s22 (safety ownership, protocol) | Plan with risk-acceptability criteria, severity/probability scales, review schedule | H (risk manager) |
| Hazard identification | Hazard register H01-H10 (s22.3); validation recipes R01-R18 (s28) | Systematic hazard analysis (FMEA / FTA / STPA) per module including hazardous situations and harms | H |
| Hazard log | `docs/certification/HAZARD_LOG.md`: skeleton for H03 (duplicate dose/dispense/payment), H04 (incorrect unit/dose/rule), H05 (missed critical result) plus an index of H01-H10, linked to architecture controls and recipes | Severity, probability, acceptability and residual-risk evaluation; owners; control-effectiveness evidence; production/post-production information | H; clinicians for severity |
| Risk control verification | Idempotency / outbox / RLS tests; M09/M11 requirement code-maps. Gated modules M07-M13 implement no clinical behaviour without Issue #71 authorisation | Verification that each control is effective; for M07-M13 the controls are not implemented | E + H |
| Benefit-risk, residual risk, risk management report | None | Overall residual-risk evaluation and risk management report | H |

## 3. ISO/IEC 27001:2022 Annex A (technical-control view only)

An ISMS (scope, policy, risk assessment, Statement of Applicability, internal audit, management review) is organisational and is **not** in the repo.

| Annex A theme | Exists | Missing | Who |
|---|---|---|---|
| A.5 Organisational (policies, supplier relationships, incident management, compliance) | `AGENTS.md`, `docs/authority`, M35 partner integration control (`services/integration-management-core`) | ISMS scope, policies, risk register, SoA, supplier security agreements, incident response plan, legal register | H |
| A.6 People | none | Screening, awareness training, confidentiality agreements | H |
| A.7 Physical | none | Data-centre / ward-site physical controls | H, V |
| A.8.2-8.5, 8.15, 8.16 Access, authentication, logging, monitoring | Identity (`services/identity`, `p03-*.yml`), RLS with restricted non-owner roles, break-glass M33 workflows, audit chain M34 (`services/audit-core`) | Access review procedure; production IdP/MFA configuration; SIEM / monitoring and alert response | E + H |
| A.8.8 Vulnerability management; A.8.9 Configuration; A.8.25-8.29 Secure development and testing | Per-module CI; `audit_deps.py`; SBOMs; migration and checksum gates | Vulnerability-database scanning (OSV/GHSA) with SLAs; SAST/DAST; GitHub Actions pinned by commit SHA (audit finding); secure-coding standard | E |
| A.8.13 Backup; A.8.14 Redundancy; A.5.30 ICT continuity | M40 backup / PITR / AEAD / object-lock workflows, `docs/runbooks/M40_recovery_runbook.md` | Executed and signed DR exercises on production-like infrastructure; RPO/RTO acceptance | H |
| A.8.24 Cryptography | AEAD backup and KMS data-key tools (`tools/m40_*`), envelope crypto in longitudinal | Key-management policy, production KMS/HSM, cryptographic review | H, V |
| A.8.10-8.12 Deletion, masking, leakage prevention | `services/privacy-core` V003 retention / erasure / legal hold | Verified deletion across backups; masking policy | E + H |

## 4. OWASP ASVS 4.0.3 Level 2 (gap analysis, not verification)

| ASVS chapter | Exists | Missing | Who |
|---|---|---|---|
| V1 Architecture, V2 Authentication, V3 Session | OIDC, one-use, replay and session-janitor workflows (`p03-*.yml`), `tests/clinical_opaque_session_admission.test.mjs` | MFA enforcement, credential-recovery review, IdP production configuration | E + V |
| V4 Access control | RLS (FORCE, NOBYPASSRLS), tenant/cell scope derived from verified identity, IDOR / forged-header negative tests (`tests/clinical_identity_safety.test.mjs`, signed-JWT Java tests) | Complete authorisation matrix per route; automated coverage of every route | E |
| V5 Validation, V7 Errors/logging, V8 Data protection | Strict JSON parsers, contract-parity tests, audit-core | Output-encoding review, log-redaction tests, cache-control audit beyond clinical routes | E |
| V6 Cryptography, V9 Communications | Envelope crypto, TLS PostgreSQL test (`p03-real-pg-tls.yml`) | TLS configuration scan, key rotation procedure | E + H |
| V10 Malicious code, V14 Configuration | SBOM and audit, migration gates | Signed builds / provenance, SHA-pinned actions, hardened images | E |
| V11 Business logic, V12 Files, V13 API | Idempotency and optimistic-version tests, OpenAPI contracts | Business-logic abuse test catalogue, upload scanning (M05 attachments), rate-limit tests | E |
| Independent verification | none | Penetration test and ASVS L2 assessment report | R / accredited tester |

## 5. WCAG 2.2 AA (and EN 301 549 where procured by public bodies)

| Exists | Missing | Who |
|---|---|---|
| EN/FR screens with labelled controls, live regions and keyboard access (engineering standard in `WORKER_BRIEF.md`); `packages/ux-core` accessibility helpers; browser audit workflows `ui-browser-audit.yml`, `ui-all-browser.yml` | Automated axe/pa11y run across all 261 canonical screens with stored reports; manual screen-reader (NVDA / VoiceOver / TalkBack) and keyboard-only audit; contrast / zoom / reflow / target-size (2.5.8) checks; accessibility conformance report; usability engineering file (IEC 62366-1) | E (automation), H (usability engineers, assistive-technology testers) |

## 6. HL7 FHIR R4 / HL7 v2 / DICOM interface expectations

| Standard | Exists | Missing | Who |
|---|---|---|---|
| HL7 FHIR R4 | M35 partner-integration control plane (`services/integration-management-core`, `contracts/openapi/medicuria-m35-integrations-v1.yaml`), outbox/inbox event contracts; architecture s28 R18 expects pinned FHIR packages | No FHIR resource server or mapper (no Patient/Encounter/Observation resources, CapabilityStatement, profile validation, terminology binding to SNOMED/LOINC/ICD) | E (build), V (partner profiles), H (terminology licences) |
| HL7 v2 (ADT / ORU / ORM) | M04 ADT workflow contract (`contracts/openapi/medicuria-m04-adt-workflow-v1.json`) as an internal API only | No v2 parser / MLLP endpoint, message profiles, ACK/NACK handling or conformance statement | E, V |
| DICOM | Gated imaging module M12 (dossier / code-map under `docs/program/mega600/`), no implementation | No C-STORE / QIDO-RS / WADO-RS, DICOM conformance statement, PACS/VNA integration, de-identification profile | V (PACS), E, H |
| Conformance evidence | none | Connectathon / partner certification, conformance statements, interoperability test reports | V, R (national eHealth bodies) |

## 7. Data protection (GDPR-style consent, retention, erasure)

| Exists | Missing | Who |
|---|---|---|
| Consent and proxy model (architecture s23.2); `services/privacy-core` V001-V003 (consent governance, evidence revocation, retention / erasure / legal hold); `contracts/openapi/medicuria-m32-privacy-v1.yaml`; M32 PG18 workflow; break-glass M33; audit M34 incl. legal hold; document retention catalogue (operations-core V071) | Lawful-basis register and ROPA, DPIA, DPO appointment, end-to-end data-subject-request procedures (access, portability, rectification, erasure including backup propagation), cross-border transfer assessment, breach-notification process, legally approved retention schedules, processor agreements, jurisdiction mapping | H (DPO, legal), R (supervisory authority) |

## Items only humans, regulators or vendors can provide

Intended-use statement and device qualification; software safety classification; QMS (ISO 13485) and ISMS (27001) scope, policies and audits; risk
acceptability criteria and risk management report; clinical evaluation / validation and independent clinical sign-off (Issue #71 for M07-M13);
hazard severity ratings; DPIA, ROPA, DPO, legal basis, retention law; penetration test and ASVS L2 assessment; WCAG audit with assistive-technology
users and usability study; IdP / MFA / KMS / HSM production services and key ceremonies; DR exercise sign-off; FHIR / HL7 / DICOM partner profiles,
terminology licences and conformance / connectathon results; notified-body or regulator submissions and decisions; signed release approval.
