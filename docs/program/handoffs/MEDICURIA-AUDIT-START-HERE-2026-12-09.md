# Medicuria audit handoff for the independent reviewer

**9 December 2026. Decision requested from the engineering reviewer:** identify the fixes that must precede hospital go-live, assign each to the existing module or infrastructure owner, and specify the evidence that will close it. Codex is handling the RBAC audit. Send cross-cutting access findings back with their scenario or receipt references so both reviews use the same evidence.

**Current recommendation: hold hospital go-live.** All 40 modules were covered. Of the 1,518 design cases, 35 passed, 114 failed and 1,369 remain blocked or partially exercised. Of those 1,369, engineering can advance 1,312 through further testing. A source file, a visible menu, a passing service test and an observed hospital workflow establish different things. Each scenario records the layer that was tested. [Main findings](platform-audit-2026-12-09/README.md) · [Case-by-case evidence](platform-audit-2026-12-09/scenarios/workflow-audit.html)

## Brief to paste into Fable

> Review the Medicuria EMR audit package as an independent engineering reviewer. Begin with START-HERE.md and the full audit. For each confirmed finding, cite the finding or scenario ID, file and supporting observation. Prioritize patient safety, backup confidentiality, complete restoration with usable staff sign-in, clinical handoffs, and capacity. Group recurring failures by root cause while preserving every affected scenario ID. Deliver a prioritized remediation register with the existing accountable owner, acceptance test, dependency and release decision. Distinguish observed failures, incomplete tests, and decisions requiring hospital approval. Codex owns the parallel RBAC audit. Refer access-control questions and proposed role changes to that workstream. Bring recommendations back to the owner before pursuing changes to shared modules or the running demo.

## Read in this order

| Open | What it covers |
| --- | --- |
| [Full audit](platform-audit-2026-12-09/README.md) | Security, data exposure, GitHub controls, backup coverage, disaster recovery, capacity and go-live decision |
| [40 module dossiers](platform-audit-2026-12-09/MODULES.md) and [execution evidence](platform-audit-2026-12-09/EXECUTION.md) | Module-specific workflows, source locations, database tests, installed behavior and known failures |
| [Workflow retest](platform-audit-2026-12-09/scenarios/WORKFLOW-RETEST.md) and [searchable ledger](platform-audit-2026-12-09/scenarios/workflow-audit.html) | All 1,518 scenarios with status, actor, missing evidence and references. Search by ID or account. The HTML opens locally after extraction. |
| [Account review](platform-audit-2026-12-09/ACCOUNTS.md), [186 account results](platform-audit-2026-12-09/scenarios/ACCOUNT-WORKFLOW-RESULTS.md) and [RBAC update](platform-audit-2026-12-09/RBAC-REVIEW.md) | Duties, candidate role duplicates, installed permissions, observed actions, refusals and independent approvals |
| [Hidden UI and code](platform-audit-2026-12-09/HIDDEN-UI-AND-CODE.md) and [supplemental surfaces](platform-audit-2026-12-09/SUPPLEMENTAL.md) | Navigation gaps, candidates for unused code, programmes, deployment management and settings |
| [Inventory and original plan](platform-audit-plan-2026-12-09/README.md) and [verification receipt](platform-audit-2026-12-09/scenarios/verification.json) | Source inventory, test boundaries, ledger coverage and evidence-reference checks |

## Decisions that need attention first

1. **Protect backups and prove recovery.** All 25 examined dump files inherited broad access. The shipped clean-host restore failed against all 21 listed databases and the backup targets omitted staff sign-in. Reconcile permissions, keys, grants and sign-in through a recovered clinical workflow. [Recovery findings](platform-audit-2026-12-09/README.md)
2. **Resolve clinical and identity failures.** Independent admission and consent handoffs worked in isolated fixtures. The prescription-to-pharmacy handoff still stalls in the tested release path. The demo's workforce directory and emergency-access review returned service errors. Trace the medical workflow with its module owner and refer the identity-service configuration to the RBAC workstream. [Workflow receipts](platform-audit-2026-12-09/scenarios/WORKFLOW-RETEST.md)
3. **Fix common UI failures once and retest the affected IDs.** Repeated measurements showed undersized controls in 104 distinct scenarios. The populated encounter worklist lacked date, clinician and visit-type filters. Seven registered surveillance URLs returned 404. [Scenario results](platform-audit-2026-12-09/scenarios/WORKFLOW-RETEST.md) · [Programme audit](platform-audit-2026-12-09/SUPPLEMENTAL.md)
4. **Prove the requested volume and downtime behavior.** The sizing target is 5,000 patients per day, 500 staff simultaneously signed in and 3,000 physical hospital visitors per day. There is no production-equivalent disposable environment. Single-host timings do not establish peak throughput, node failover or whole-site recovery. [Capacity and recovery scope](platform-audit-2026-12-09/README.md)
5. **Close named gaps before accepting a module.** The outstanding cases comprise 1,312 engineering tests, 28 cases requiring seven role assignments, 15 requiring identity connections, eight specialty cases requiring clinical involvement and six recovery cases requiring representative infrastructure and a witness. [Outstanding evidence by case](platform-audit-2026-12-09/scenarios/WORKFLOW-RETEST.md)

## Evidence provenance

The audit used GitHub main at commit `e9b8f77d232422c19a4dc654d64fb8c0aacca9f2`, a different local checkout at `51f0e5b3bb84715c47e4fa8cd6850bae0c702cc9`, and the installed synthetic demo. The inspected images lacked source-revision labels. A demo result therefore establishes behavior on the observed installation. GitHub administrator controls, actual hospital assignments, external disclosures, real-device acceptance and production-equivalent recovery retain their stated evidence gaps. [Source and runtime receipt](platform-audit-2026-12-09/scenarios/workflow-round-closeout.json)

The ZIP contains the audit reports, inventory, searchable ledger and collected evidence files. Its manifest records each packaged file's digest. Repository source links point to the audited GitHub revision where available. The original evidence, audit test programs and full local paths are in `D:\Medicuria\docs\program\handoffs\platform-audit-2026-12-09`. A reviewer using only the ZIP can inspect the results offline and follow source links when connected.
