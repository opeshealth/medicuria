# Product owner decisions, 3 December 2026

Source: `MEDICURIA-AUDIT-REMEDIATION-001-FINAL.json`, version 2.0.0, SHA-256 `3a4dcbd2fffd508aa15564b055e9be25ecc1b3f4e9ff0d5119055a290bdc6ed2`, supplied by the product owner. The file is held by the product owner. Technical names are shown here with the current product name.

These are product policy. They answer the 25 items in [STATUS.md](STATUS.md). They are not clinical, fiscal or legal approval. Issue #71 stays open, every acceptance register stays `unverified`, and the production decision stays HOLD. A decision recorded here is not yet built unless STATUS.md says so.

**BLK-01 override.** The same file says not to merge while GitHub checks cannot run. On 3 December 2026 the product owner was shown that rule and chose to merge this one change on local checks.

## 1. Routine payment policy (M03, M19)

Payment-first routine workflow with mandatory emergency and clinical safety exemptions.

Enforce the existing decision as a local payment clearance state machine. Routine service requires confirmed net funds plus valid approved allocation/credit/exemption at least equal to the current payable obligation. Use minor-unit decimal currency accounting; no FX mixing, no unverified external payment as cash, no duplicate coverage. Screen for emergencies first; authorized clinical safety override does not clear the financial debt. Refunds or disputes affect future routine clearance, never historical care or clinically unsafe interruption.

Needs real people: Finance lead validates facility fee schedules and approved payer/credit/exemption authorizations; local cash ledger is authoritative for offline receipts.

## 2. image-size security exception

Do not extend the exception.

No extension. Run an isolated Expo 55 migration; inventory all image-size dependency paths and affected versions. Prefer removal or maintained safe replacement with compatible API after review; if Expo migration cannot be safely completed, remediate independently. Repository archive and multiple advisories mean a single historical patched version is not sufficient proof. Fail release on unresolved affected dependency after 2026-12-08; do not silently suppress scans.

Needs real people: Security lead records SBOM, advisory-by-advisory affectedness, actual resolved lockfile, runtime/build-time reachability, remediation evidence and release gate.

## 3. Clinical review — Issue #71 (M07, M08, M09, M10, M11, M12, M13, M14, M15, M17, M18, M19, M20, M36)

Implement a permanent, native clinical governance and validation module.

Create native clinical safety governance with per-module and workflow version approval, risk assessment, reviewer identity, competency, evidence, conditions, expiry/revocation and re-review on material changes. Scope M07–M15, M17–M20 and M36 exactly as tracker. Keep every acceptance register unverified until evidence and review. Permit synthetic tests only before production approval.

Needs real people: OPES clinical governance coordinates qualified reviewers and institutional clinical leads; genuine Issue #71 records are mandatory.

## 4. Reviewed clinical content (M30)

Build M30 as Medicuria's native clinical knowledge and terminology engine.

M30 ships local versioned import, validation, provenance, terminology, formulary and rule engine, licensed baseline where distributable, signed packages, scoped access and rollback. Do not invent doses, contraindications or critical thresholds. Distinguish active reviewed content, inactive draft, retired and recalled packages; preserve active order provenance. If unavailable, preserve permitted raw clinical capture and safe authorized manual workflows without asserting validated automation.

Needs real people: Qualified clinical pharmacists, laboratory and clinical governance approve actual local applicable content, licenses, effective dates and device/unit mappings.

## 5. French review

English and French have equal product status.

EN/FR equal support; build centralized translation workflow, canonical keys, clinically appropriate terminology, missing-string linter and approved templates. Resolve all reported 358 partially French templates and actual inventory. No unreviewed official patient/clinical/legal content; retain PREVIEW marks.

Needs real people: OPES appoints native or professionally qualified medical French reviewer and fiscal/legal reviewers for relevant documents.

## 6. M15, M19, M22 and M11 engineering defaults (M15, M19, M22, M11)

Adopt mandatory product-wide baseline defaults for blood bank, finance, stores and laboratory.

Adopt mandatory defaults from existing DR-006 and add transaction-bound crossmatch validity and unit identity, lab complete panel verification and result amendments, finance drawer currency/refund and journal integrity, and damaged return quarantine/FEFO. Actual module document defaults are not supplied; agent must extract them into comparison register, reconcile conflicts to stricter safety/financial rule and run domain tests.

Needs real people: Blood bank, finance, stores and laboratory leads validate operational and regulatory details, not re-open product architecture.

## 7. Patient merge reversal (M01)

Enable controlled merge reversal.

Approve controlled reattribution policy: immutable pre-merge provenance determines original identity; post-merge ambiguous records remain protected in reconciliation worklist until authorized assignment. No destructive deletion. Independent approval, impact preview, version lock, audited downstream correction and signed record preservation. Rejected proposals can be proposed anew with fresh approval.

Needs real people: Designated patient identity/data steward and clinical governance approve actual reattributions and activate workflow after review.

## 8. Analytics feed sources (M28)

Build native analytics source registration, approval and commissioning.

Native M28 registration and independent approval by distinct identities; issue scoped feed source ID/credential automatically, persist versioned config, safely reload/restart worker via orchestrator and expose validation/checkpoints/lag. Revoke access promptly and pause source without dropping durable events.

Needs real people: Authorized source steward and independent approver validate lawful purpose, source scope and retention.

## 9. Installed demo

Rebuild the demonstration environment immediately from the cold-start branch.

Restore synthetic demo using cold-start-recovery on integrated code; preserve needed synthetic data, backup first, configure local dependencies, migrations and all 28 reported services. No real PHI or production credentials in demo. Document reproducible restart and recovery.

Needs real people: Engineering/deployment operator must actually execute and verify; no user design decision.

## 10. Payroll (M24)

Implement permanent payroll calculation and reconciliation rules.

Compute unique attended duration; approved overtime actually worked receives applicable incremental or separate compensation without double-counting base hours. Contractual standby, leave and premiums separately parameterized. Review /attendance/overlaps by site, correct finalized periods with authorized adjusting transactions, stop HR service and jobs for V005, backup and reconcile.

Needs real people: Payroll lead validates contractual/statutory rules and actual historical adjustments.

## 11. Cashier receipts versus P11 (M19, M31)

P11 becomes the single authoritative receipt printing engine.

P11 sole authoritative receipt issuance/reprint audit engine. Migrate legacy counter and history, no two independent ledgers. Baseline bilingual template must be approved for applicable fiscal requirements before official cutover; controlled downtime/legacy path uses same issuance register or separately reconciled downtime receipts. Unapproved template never official.

Needs real people: Finance and fiscal/compliance lead review baseline and jurisdictional receipt fields.

## 12. Laboratory bench access (M11)

Implement role-based laboratory access by default.

Default least privilege by bench, worklist, patient and facility. lab:facility granted to designated facility-wide technicians/verifiers, supervisors and directors only within duties. Demo labtech/labverifier receive synthetic facility-wide grant to prove functionality; separate denied identities. No administrator automatic clinical grant.

Needs real people: Hospital identity administrator assigns approved roles with lab leadership validation.

## 13. Imaging commissioning (M12, M02, M37)

Include a deployable local PACS and imaging viewer capability.

Bundle local DICOM/DICOMweb PACS/viewer profile; reference components Orthanc/OHIF subject to compatibility/license validation. Provision local addresses, allowlists, signing keys and M02 reader tokens <=900 seconds automatically; one-use viewer launch bound to authenticated user/session, patient and study; internal UUID canonical, explicit external mappings. Implement modality worklist adapter and approved imaging resource catalog; external PACS optional. M37 rules locally configured.

Needs real people: Radiology lead validates examination capabilities and real modality mapping, image integrity and workflow; external PACS credentials only if used.

## 14. Bed projection worker (M04)

Implement and automatically provision the bed projection worker.

Provision medicuria_outbox_dispatcher with least privilege, per-install secret generated and securely injected via MEDICURIA_OUTBOX_DB_URL, MEDICURIA_OUTBOX_DB_USER and MEDICURIA_OUTBOX_DB_PASSWORD. Implement Helm wiring, worker startup, health/lag/checkpoint, idempotent replay and authoritative bed assignment during degraded projection. Preserve technical names until safe rebrand.

Needs real people: Installer/operator provides no manual SQL coding; deployment administrator protects and rotates secret.

## 15. Clinical signing (M05)

Implement native credential management and clinical signing.

Native practitioner registry, verified privileges, locally managed internal signing credentials, exact stored document signing, revocation and clock synchronization. Bind credential validity, document version and privileges at commit; use trusted local time source and flag clock faults. External credential provider optional unless legally required.

Needs real people: Credentialing officer verifies real professional credentials and authorized scope; signature provider compliance validated when necessary.

## 16. M07 to M26 delivery (M07, M26)

Use Medicuria's existing identity infrastructure to issue all internal service credentials.

Native local identity issuer creates restricted M26 writer and delivery identities; max access token TTL 900 seconds, renewal before expiry, facility/patient/consent and terminology scope. Durable outbox/inbox, versioned events, retry and idempotency. Add missing delivery worker and receipt patient key.

Needs real people: Data/clinical governance approves actual consent and terminology package; installer provisions service credentials.

## 17. Medicine content and scanning (M08, M09, M30, M36)

A newer formulary version shall not automatically invalidate existing medication orders.

Pin existing order to original reviewed formulary version for routine updates; new serious safety restriction/recall prompts reassessment and appropriate hold, no silent dose change. Native M30/M36 identities, GTIN/DataMatrix association and scan provenance; no automatic verification of stale/mismatched scans. Controlled authorized manual verification if available automation fails, with independent checks where required.

Needs real people: Pharmacy validates licensed formulary, dose rules and GTIN mapping; clinical governance approves scanner procedure and manual verification policy.

## 18. Gateway diagnostics and message limits (M36, M37)

Retain 20% reserved messaging capacity for urgent communications and provide a native local notification gateway.

Native local M36 diagnostics and M37 inbox/gateway. Signed nonce-bound diagnostic responses, independent key approval, scoped m36:diagnose. 20% urgent capacity reserved for critical and clinically time-sensitive high; local clinical escalation independent of SMS/provider. Shared atomic provider quota and per-facility allocation; no per-process bypass.

Needs real people: Operations approves actual provider configuration and responsible recipients; biomedical staff commission real gateway/device keys; clinical governance approves escalation timings.

## 19. Patient identity proof (M02)

Medicuria shall be its own local patient identity-proof issuer.

Build local M02 proof issuer within authorized registration. Proof binds facility, patient, purpose, actor, assurance level, expiry and replay controls; approved demographics/MRN/document/guardian evidence. Provisional identity for newborns, unidentified or undocumented emergencies, later reconciled; no external identity dependence for core registration.

Needs real people: Identity steward verifies actual evidence and local policy, not external vendor procurement.

## 20. Bound prints

Ship complete bilingual baseline document templates.

Ship P01, P02, P08 and P13 bilingual baseline templates and authoritative structured bindings. P01 approved preparation; P02 facility-qualified ID, CR80/paper alternate; P08 medicines, pending results, follow-up owner; P13 exact operative summary signed by responsible surgeon. Keep PREVIEW, NOT VALID on all pages until clinical/template/content approval; joint web and clinical-core deployment.

Needs real people: Reviewers approve preparation, structured clinical sources and actual signer privileges; validate physical printers and card stock.

## 21. Optional production connections (M30, M36)

Internal module connections shall no longer be treated as optional external dependencies.

Automatically provision local outbox and M30/M36 short-lived identities. 500 ms lock-wait budget per attempt; never hold DB lock across remote calls. Authorize before reads; validate signed/authorized evidence, current versions, patient and freshness immediately before commit; finite retries. 30-second scanner association age remains synthetic engineering baseline ONLY until clinically validated; never assume safe stale evidence.

Needs real people: Clinical governance approves production scan freshness and rule package based on intended use; Issue #71 verifies evidence-at-commit safety, not blanket acceptance of stale responses.

## 22. Critical measurements (M06, M30, M36, M37)

Always record the clinical measurement even if notification fails.

Record valid measurements despite notification or content failure; use atomic observation + outbox, raw value/provenance, explicit unclassified/unverified state if clinical interpretation unavailable. Never infer normality or invent alert receipt. Local fallback escalation to responsible clinician/on-duty team; acknowledgement and action separately tracked. Publish M06_CRITICAL_OBSERVATION and automatically provision three identities.

Needs real people: Clinical lead approves real M30 observation package, critical limits, devices/mappings, notification template and escalation protocol.

## 23. Document signing (M31)

Build a native document signing service.

Native M31 signature orchestration with internal provider and optional accredited external service for statutory use. Store exact immutable content in M31-S04; S05 presents stored document; server computes digest, verifies signer, content version and privileges at commit; amendments new versions; preserve signed bytes and evidence. P11/S06 counted authorized print.

Needs real people: Credentialing and legal/fiscal governance validate signer privileges and applicable legally required provider.

## 24. Doctor access, inbox and laboratory alerts (M11, M37)

Assign permissions through standardized hospital role profiles and implement closed-loop laboratory notifications.

Native role provisioning, scoped medication:facility, m37:inbox and operations audience limited to duties; ordering doctors access authorized results and dispensing timestamps. Dedicated lab relay token auto-issued. Four M11 templates activated only when clinically approved. Reconcile backlog against current versions and delivery/acknowledgement; prioritize unresolved critical results, suppress duplicates with trace, never discard unresolved critical findings silently. Demo Doctor receives operations audience; demo pharmacist appropriate scoped synthetic medication grant; existing demo nurses/prescribers retain patient grants.

Needs real people: Clinical leads approve notification templates, routing/coverage, escalation and actual role assignments.

## 25. Cell fleet (M39)

Disable M39 by default for ordinary standalone hospital installations.

M39 disabled in standalone by default. Distributed profile only: cell-specific certificates, workload tokens and database roles, mTLS, route claims, proof keys, CellEpochProof.Guard, monotonic epoch DB fences, epoch worker chart and verified per-database confirmations. Restrict m39:fence_report to exact cell; explicit dual-approved route switch only after all target DBs fenced/confirmed; no split-brain.

Needs real people: Deployment/operations authority commissions actual multi-cell topology, keys and witnessed cutover; no M39 requirement for single-site standalone.

## Failure handling

| Failure | Required behaviour |
| --- | --- |
| Internet unavailable | Continue local hospital operations |
| OHN unavailable | Continue local care and queue authorized exchange |
| SMS provider unavailable | Continue internal notifications and escalation |
| External payment provider unavailable | Continue authorized local payment methods |
| National identity service unavailable | Use local identity workflows |
| Barcode scanner unavailable | Use controlled manual verification |
| Analytics unavailable | Continue transactional operations |
| Clinical rule engine unavailable | Disable automated rule-dependent decisions and support safe manual workflows |
| External PACS unavailable | Continue independent local workflows where possible |
| Notification failure | Preserve clinical records and escalate locally |
| Background worker failure | Recover automatically and reconcile pending work |
| Database failure | Activate recovery or documented downtime procedures |
| Power failure | Support UPS, safe shutdown and verified recovery |
| External signature provider unavailable | Continue eligible internal signing and queue documents requiring external signatures |
