# Cleanup list, 4 December 2026

Nothing here has been deleted. Integration branch: claude/decisions-integration.

## Keep (in use or with uncommitted changes)

- Medicuria (codex/medicuria-platform-rename), uncommitted files: 0, untracked: 1
- Medicuria-base ((detached)), uncommitted files: 1, untracked: 0
- Medicuria-ci-fix (claude/ci-fix), uncommitted files: 5, untracked: 0
- Medicuria-int (claude/decisions-integration), uncommitted files: 0, untracked: 1
- Medicuria-local-ci (claude/local-ci-runner), uncommitted files: 2, untracked: 3
- Medicuria-pr496 (codex/synthetic-worker-source-database-2026-11-29), uncommitted files: 0, untracked: 0

## Safe to delete now: fully merged into integration

- Medicuria-actions (claude/reduce-actions-minutes)
- Medicuria-alias (claude/alias-urls)
- Medicuria-chart (claude/m06-chart-wiring)
- Medicuria-coldstart (claude/cold-start-recovery)
- Medicuria-doctor (claude/ordering-doctor-access)
- Medicuria-doctor2 (claude/doctor-access-followup)
- Medicuria-fix-latest (claude/fix-latest)
- Medicuria-imgsize (claude/image-size-remediation)
- Medicuria-m01 (claude/m01-merge-retry)
- Medicuria-m04m05 (claude/m04-m05-readiness)
- Medicuria-m06 (claude/m06-observation-sources)
- Medicuria-m08m09 (claude/m08-m09-content-binding)
- Medicuria-m11 (codex/m11-patient-scoped-queues)
- Medicuria-m12 (claude/m12-imaging-binding)
- Medicuria-m15 (claude/m15-administration-compatibility-recheck)
- Medicuria-m18 (claude/m18-thread-reply)
- Medicuria-m19 (claude/m19-refund-currency)
- Medicuria-m21 (claude/m21-specimen-wording)
- Medicuria-m22 (claude/m22-damaged-returns)
- Medicuria-m24 (claude/m24-overlap-pay)
- Medicuria-m26 (claude/m26-escalation-time)
- Medicuria-m31 (claude/m31-authorized-print)
- Medicuria-m31b (claude/m31-followup)
- Medicuria-m36m37 (claude/m36-diagnostics-m37-limits)
- Medicuria-m38 (claude/m38-mobile-queue)
- Medicuria-m39 (claude/m39-cell-write-fence)
- Medicuria-m39b (claude/m39-fence-followup)
- Medicuria-m40 (claude/m40-rpo)
- Medicuria-marks (claude/print-sample-marks)
- Medicuria-merge ((detached))
- Medicuria-nav-print (claude/nav-print)
- Medicuria-npm-audit (claude/npm-audit-security-updates)
- Medicuria-ohn-merge (claude/ohn-merge)
- Medicuria-pr478 (codex/m24-staff-self-service-2026-11-29)
- Medicuria-pr483 (claude/work-pr483)
- Medicuria-pr485 (claude/work-pr485)
- Medicuria-pr488 (claude/work-pr488)
- Medicuria-pr501 (codex/shared-workforce-skip-focus-2026-11-29)
- Medicuria-pr502 (claude/work-pr502)
- Medicuria-pr504 (claude/work-pr504)
- Medicuria-pr505 (codex/m07-m26-withdrawal-evidence)
- Medicuria-pr506 (codex/canonical-operations-workstations-2026-11-29)
- Medicuria-pr507 (claude/work-pr507)
- Medicuria-pr508 (claude/work-pr508)
- Medicuria-pr510 (claude/work-pr510)
- Medicuria-pr512 (codex/m17-owner-correlation-2026-11-29)
- Medicuria-pr513 (codex/m14-receiving-staff-acknowledgement)
- Medicuria-pr517 (claude/work-pr517)
- Medicuria-prints (claude/bound-prints)
- Medicuria-ren (claude/medicuria-rename-2026-12-03)
- Medicuria-ux (claude/shared-ux-states)

## Delete only after a backup/ push: commits exist only on this computer

- Medicuria-backup-demo (claude/backup-demo)
- Medicuria-d-critical (claude/dec-critical)
- Medicuria-d-identity (claude/dec-identity)
- Medicuria-d-imaging (claude/dec-imaging2)
- Medicuria-d-payments (claude/dec-payments)
- Medicuria-d-programmes (claude/programmes)
- Medicuria-d-provisioning (claude/dec-commissioning)
- Medicuria-d-settings (claude/dec-settings)
- Medicuria-d-signing (claude/dec-signing)
- Medicuria-d-unhardcode (claude/dec-unhardcode2)
- Medicuria-dash-diagnostics (claude/dash-diagnostics)
- Medicuria-dash-doctor (claude/dash-doctor)
- Medicuria-dash-nurse (claude/dash-nurse)
- Medicuria-dash-office (claude/dash-office)
- Medicuria-ev-screens (claude/ev-screens)
- Medicuria-evidence-issuers (claude/evidence-issuers)
- Medicuria-fix-m11 (claude/fix-m11-relay)
- Medicuria-french (claude/french)
- Medicuria-gaps-forms (claude/gaps-forms)
- Medicuria-gaps-links (claude/gaps-links)
- Medicuria-gaps-links2 (claude/gaps-links2)
- Medicuria-helm-profile (claude/helm-profile)
- Medicuria-identity-hr (claude/identity-hr)
- Medicuria-m06-alerts (claude/m06-alerts)
- Medicuria-m37-routing-roster (claude/m37-routing-roster)
- Medicuria-prints-backup (claude/prints-backup)
- Medicuria-prog-adapters (claude/prog-adapters)
- Medicuria-prog-indicators (claude/prog-indicators)
- Medicuria-prog-merge (claude/prog-merge)
- Medicuria-prog-stock (claude/prog-stock)
- Medicuria-review-fix (claude/review-fix)
- Medicuria-role-dashboards (claude/role-dashboards)
- Medicuria-sched-time (claude/sched-time)
- Medicuria-styling (claude/styling)

## Docker

    TYPE            TOTAL     ACTIVE    SIZE      RECLAIMABLE
    Images          68        34        23.84GB   12.08GB (50%)
    Containers      47        26        2.207GB   2.207GB (99%)
    Local Volumes   120       20        19.13GB   13.97GB (73%)
    Build Cache     641       0         33.28GB   14.57GB
