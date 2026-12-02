# GitHub Actions minutes: two savings (2 December 2026)

No test, job, path filter or gate was removed. Only `on.push.branches` and a workflow-level `concurrency` block changed.

## 1. No second run of the same check on a branch push

These 18 workflows ran on every branch push and again on the pull request. Their `push` trigger now has `branches: [main]`. The pull request trigger is unchanged and covers every path in the push filter.

`engineering-checks`, `five-operational-integrations-ci`, `issue71-module-gates-ci`, `m01-registration-ci`, `m03-triage-java25`, `m04-longitudinal-ci`, `m05-documentation-ci`, `m06-observations-ci`, `m11-laboratory-gated-ci`, `m23-preventive-maintenance-ci`, `m39-cell-health-observer-ci`, `m40-artifact-integrity-ci`, `m40-catalogue-inspection-ci`, `mega600-registers`, `operations-controller-openapi-parity`, `operations-record-dto-parity`, `p03-verified-session-ci`, `p03-verified-session-route-ci`

What this means in practice:

- A branch without a pull request gets no run from these workflows. Open a (draft) pull request to get one.
- A pull request with merge conflicts gets no run until the conflict is fixed. GitHub does not start `pull_request` runs for it.
- A pull request run tests the branch merged with its base, not the branch head alone. Pushes to `main` still test the exact commit.
- Pushed tags no longer start these workflows. None of them is a release workflow.

## 2. A new push to a pull request cancels its older run

134 pull request workflows now have:

```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.run_id }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
```

Runs on `main`, on a schedule or started by hand use their own run ID as the group, so they are never queued behind or cancelled by another run. Every workflow `name` must stay unique, because the name is part of the group.

A cancelled run is not a pass. Use the run on the newest commit as evidence.

Left unchanged: `canonical-route-261`, `real-clinical-screens` and `sedm-ci` (they already have a concurrency block), `platform-reconciliation`, `production-source-reconciliation` and `reconciliation-validation` (reconciliation family), and every workflow without a `pull_request` trigger.

## How to undo

- Everything: `git revert` the two commits that introduced these changes.
- One workflow: delete its `branches: [main]` line under `push:`, or its three-line `concurrency` block.
