# M20 Insurance, payer authorization and claims: source recovery refresh 2026-11-08

**This is a recovery and requirements-mapping dossier. It is NOT module completion.** M20 remains `unknown_insufficient_evidence` (Issue #71). No claims, insurance, eligibility, authorization or payer logic, migration, API, screen or form was written. Implementation needs independent human review and explicit authorization (ownership register: `implementationAuthorization = source_recovery_and_requirements_only_until_independent_review_and_explicit_implementation_authorization`).

Base: `origin/main` eb4f99ae15ec1c7fda53d0d944673f25d34e32af. This refreshes, and does not replace, `docs/program/mega600/M20_EVIDENCE_DOSSIER_2026-11-07.md` and `registers/mega600/M20.json` (branch `work/claude-mega-m20-2026-11-07`, merged baseline 3eb2894). Their 3215-path historical scan was not re-run in full; this refresh re-grepped the current tracked tree and refs.

## 1. Specification
* Architecture v2.1 line 337: M20, Claims / revenue service, wave B. Invariant: eligibility checked, then authorized/denied, then submitted, then adjudicated, then settled/appealed; claim version retained.
* UIUX v1.1 section M20 (line 800), 6 screens (table below). Workflow W07 (line 1111) routes insurance via M20-S01 to S06 after M19 patient payment.
* Ownership register: owner `claude_newest`, `sourcePaths: []`, `executionStage: reserved_after_issue_71_recovery_review`, `productionReadiness: not_verified`.

| Screen | Name | Layout | Data groups (UIUX) | Primary action |
|---|---|---|---|---|
| M20-S01 | Payer eligibility review | X | policy, beneficiary, coverage dates, source response, exclusions | Record eligibility decision |
| M20-S02 | Payer authorization request | F | services, clinical support, estimate, payer, requested dates | Submit authorization request |
| M20-S03 | Authorization tracking | L | requests, response deadlines, approvals, denials, limits | Open authorization |
| M20-S04 | Claim preparation | F | encounter, codes, itemized charges, evidence, authorization refs | Validate claim |
| M20-S05 | Claim submission and adjudication | D | submitted version, payer responses, remittance, denials, status | Record adjudication |
| M20-S06 | Claim appeal and settlement | X | denied items, grounds, evidence, approved amounts, payments | Submit appeal or reconciliation |

`registers/operational-completion-gaps-v1.json` (lines ~3895-4050) records all six as `implementationState: domain_locked`, `domainWorkflowAccepted: false`, with missing evidence: domain API, field dictionary, role/tenant scope, transactional persistence, state transitions, end-to-end validation, accessibility review, document handling. The 2026-11-07 dossier called the route status `route_registered_domain_adapter_missing`; `MODULE_EVIDENCE_MATRIX.md` line 28 records the same: 0 service, 0 migrations, 0 tests, 6 adapter-missing.

## 2. Documents and printables (mapped, not changed)
* `registers/hospital-document-template-catalog-v1.json`: DOC-M20-01 to 07 (eligibility verification, preauthorization request, claim submission summary, denial and appeal worksheet, explanation of benefits, reconciliation statement, payer remittance advice).
* NEW FINDING vs the 2026-11-07 dossier: `apps/web/app/ui/printables/catalog-ins.json` holds a second, separate set of 12 M20 printables (HT-INS-001..012): eligibility form, preauthorization order, claim submission, attachment cover sheet, adjudication outcome, denial appeal, member benefit explanation, insurer batch invoice, remittance advice, post-discharge insurance summary, guarantee of payment, prior-authorization expiry/renewal. The two catalogs overlap partly and are not reconciled with each other. Reconciliation is a requirement before any M20 form work.
* `apps/web/app/ui/catalog/SpecificScreenPreview.tsx` line 32 lists M20 among patient-scope modules (UI scoping only; no domain API).

## 3. Forensic findings on current main
* No path name containing m20, claim (outside outbox-claim code), insur or payer exists under `services/`, `contracts/`, `packages/`, `tools/` (other than the recovery scan tool).
* Domain-code hits for payer/insurance are exactly M35 partner typing: `PAYER` as an allowed `partner_type` in `services/integration-management-core` V001, `IntegrationStore.java`, the M35 OpenAPI contract and the M35 workbench. That is a partner category, not claims logic.
* `OutboxClaimLedger` and `OidcTrustedClaimPolicy` in clinical-core are unrelated (JWT/outbox claims).
* Remote branches mentioning M20: only `work/claude-mega-m20-2026-11-07` (the dossier branch, already reconciled into main). Commit-message search shows only the dossier commit f792f11. No other M20 source on any of the ~160 remote branches.
* Not proven absent elsewhere: private branches, other repositories, other machines, chat checkpoints. Question for the integration lead (unchanged): does any such location hold M20 source to compare before authorization?

## 4. Dependencies (spec hints, non-binding) and current state
| Dependency | Needed by M20 | State on main |
|---|---|---|
| M19 Billing | charges, itemized charges, patient responsibility, settlement posting | M19 is itself source-UNKNOWN: dossier only (`docs/program/mega600/M19_*`, branch `work/claude3-m19-recovery-2026-11-08`). No billing ledger exists. **Hard blocker** for S04-S06 |
| M01 Patient registry | policy holder, beneficiary identity, coverage linkage, consent | exists (owned by original Claude); patient/coverage fields for insurance not verified in this pass |
| M32 | not defined in the spec's M20 hints; the coordinator listed it. Its role (likely reporting/finance analytics or documents) needs the coordinator to confirm. Not verified |
| M35 Interoperability | payer connections, 270/271-style eligibility, authorization and claim exchange, remittance inbound, replay and dead letters | control plane exists (partners with PAYER type, KYB proof, event-type registry, quarantine, replay, mapping versions). PR #194 (open, unmerged) adds the event-type registry, fail-closed delivery attempts and dead letters. No payer adapter, no X12/FHIR-claims mapping, no live connectivity. Any payer submission must go through M35 and fail closed |
| Identity / P03 | payer-user and staff authorization, maker-checker | shared; fail-closed per policy |

## 5. Exists vs missing
Exists: authoritative requirement text; six canonical screen definitions and routes registered (domain-locked); two printable template catalogs (7 plus 12 entries); M35 partner/interface control plane able to hold a PAYER partner.
Missing (everything domain): coverage/policy records, eligibility check and decision, authorization request/tracking with deadlines, claim aggregate with retained versions, adjudication and remittance records, denial/appeal and settlement, reconciliation to M19, payer-facing adapters, RLS tables, outbox events, permissions, APIs, screen adapters, EN/FR strings, tests, field dictionary.

## 6. Requirements to extract before any authorized build (no invention)
Payer rules, code sets, tariff and coverage logic, claim formats, deadlines and appeal grounds are not in the repository. They must come from the hospital/payers and a reviewer, not be invented. Likely safe-by-design constraints from the spec: claim version immutability, forward-only lifecycle, maker-checker on adjudication/settlement overrides, amounts only from M19 charges, idempotent submissions, immutable audit and outbox in the same transaction, FORCE RLS with cell and facility scope.

## 7. Authorization gates
1. Independent human review of this finding (Issue #71) and of the unified document catalog question in section 2.
2. Integration lead's module-specific written authorization.
3. M19 ledger interface agreed (M19 is also recovery-only), so no duplicate charge model.
4. Payer contract and test endpoints from the institution (external).

Until then the correct state is: documented, domain-locked, nothing built, nothing claimed.
