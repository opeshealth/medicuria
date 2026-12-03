# GitHub Actions minutes: two savings (3 December 2026)

No test, job, path filter or gate was removed. Only `on.push.branches` and a workflow-level `concurrency` block changed.

## 1. No second run of the same check on a branch push

These 18 workflows ran on every branch push and again on the pull request. Their `push` trigger now has `branches: [main]`. The pull request trigger is unchanged and covers every path in the push filter.

`engineering-checks`, `five-operational-integrations-ci`, `issue71-module-gates-ci`, `m01-registration-ci`, `m03-triage-java25`, `m04-longitudinal-ci`, `m05-documentation-ci`, `m06-observations-ci`, `m11-laboratory-gated-ci`, `m23-preventive-maintenance-ci`, `m39-cell-health-observer-ci`, `m40-artifact-integrity-ci`, `m40-catalogue-inspection-ci`, `mega600-registers`, `operations-controller-openapi-parity`, `operations-record-dto-parity`, `p03-verified-session-ci`, `p03-verified-session-route-ci`

What this means in practice:

- A branch without a pull request gets no run from these workflows. Open a (draft) pull request to get one.
- A pull request with merge conflicts gets no run until the conflict is fixed. GitHub does not start `pull_request` runs for it.
- A pull request run tests the branch merged with its base, not the branch head alone. Pushes to `main` still test the exact commit.
- Pushed tags no longer start these workflows. None of them is a release workflow.

## 2. Newer code cancels the older run

134 pull request workflows and 14 push-only workflows now have:

```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || (github.event_name == 'push' && github.ref) || github.run_id }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' || github.event_name == 'push' }}
```

- **Pull requests:** a new push cancels the older run of the same workflow.
- **`main` and other pushed branches:** a newer commit cancels the older run of the same workflow on that branch. When several pull requests are merged one after another, each workflow finishes on the newest commit that triggered it. That commit contains the earlier ones. An intermediate `main` commit can therefore lack a complete set of results.
- **Scheduled and manual runs** use their own run ID, so they are never queued behind or cancelled by another run.

Every workflow `name` must stay unique, because the name is part of the group.

### Measured use

Job times of the 1,613 runs started on 2 and 3 December 2026, 20:15 to 00:10 UTC, with each job rounded up to a whole minute. The estimate is 3,190 minutes. GitHub's usage report shows 2,989, so treat the split as approximate.

| Part | Minutes |
| --- | --- |
| Pull request runs | 2,186 |
| of which runs on a commit that was replaced later | 545 |
| Runs on `main` after merges | 950 |
| Runs on branch pushes and started by hand | 54 |
| Lost to rounding each job up to a whole minute (included above) | about 758 |

A cancelled run is not a pass. Use the run on the newest commit as evidence.

Left unchanged: `canonical-route-261`, `real-clinical-screens` and `sedm-ci` (they already have a concurrency block), `platform-reconciliation`, `production-source-reconciliation` and `reconciliation-validation` (reconciliation family), and every workflow without a `pull_request` trigger.

## How to undo

- Everything: `git revert` the two commits that introduced these changes.
- One workflow: delete its `branches: [main]` line under `push:`, or its three-line `concurrency` block.
