// Proves that a failed installation continues at the step that failed, and that an uncertain change needs an approved finding first.
// Needs only the Go tools.

package sedm

import (
	"context"
	"strings"
	"testing"
)

func auditEvents(op Operation) string {
	events := []string{}
	for _, entry := range op.Audit {
		events = append(events, entry.Event)
	}
	return strings.Join(events, "|")
}

func TestFailedSafeStepNamesTheExactStepAndRetriesOnlyFromThere(t *testing.T) {
	store, config, root := executionFixture(t)
	op, err := store.Plan(config, "install", "operator")
	if err != nil {
		t.Fatal(err)
	}
	approveTest(t, store, op)
	runner := &testRunner{fail: "lint"}
	op, err = store.Execute(context.Background(), op.ID, "operator", root, true, runner)
	if err == nil || op.State != "FAILED" {
		t.Fatalf("a failed safe step must fail the operation: state=%s err=%v", op.State, err)
	}
	if op.FailedStep != "step-02" || op.Steps[1].Attempts != 1 || !op.Steps[1].RetrySafe {
		t.Fatalf("the exact failed step and its retry safety must be recorded: %+v", op.Steps[1])
	}
	if op.Steps[0].State != "COMPLETED" {
		t.Fatal("steps before the failure must stay completed")
	}
	if !strings.Contains(op.Remediation, "helm-lint") || !strings.Contains(strings.ToLower(op.Remediation), "retry") {
		t.Fatalf("remediation must name the step and say it is safe to retry, got %q", op.Remediation)
	}
	runner.fail = ""
	op, err = store.Execute(context.Background(), op.ID, "operator", root, true, runner)
	if err != nil || op.State != "COMPLETED" {
		t.Fatalf("a retry after the cause is fixed must complete: state=%s err=%v", op.State, err)
	}
	if op.Steps[1].Attempts != 2 || op.Steps[0].Attempts != 1 {
		t.Fatalf("only the failed step is attempted again: %+v", op.Steps)
	}
	if !strings.Contains(auditEvents(op), "RETRY_STARTED:helm-lint") {
		t.Fatalf("the retry must be audited, got %s", auditEvents(op))
	}
	if op.FailedStep != "" || op.Remediation != "" {
		t.Fatal("a completed operation carries no failure")
	}
}

func TestFailedMutationNeedsIndependentlyApprovedResolutionBeforeAnyRetry(t *testing.T) {
	store, config, root := executionFixture(t)
	op, _ := store.Plan(config, "install", "operator")
	approveTest(t, store, op)
	runner := &testRunner{fail: "upgrade --install"}
	op, err := store.Execute(context.Background(), op.ID, "operator", root, true, runner)
	if err == nil || op.State != "REQUIRES_INTERVENTION" {
		t.Fatalf("a failed mutation has an unknown outcome: state=%s err=%v", op.State, err)
	}
	if op.FailedStep != "step-05" || op.Steps[4].RetrySafe {
		t.Fatalf("a mutation must not be marked retry safe: %+v", op.Steps[4])
	}
	if !strings.Contains(op.Remediation, "Helm release") {
		t.Fatalf("remediation must tell the technician to inspect the Helm release, got %q", op.Remediation)
	}
	runner.fail = ""
	calls := len(runner.calls)
	if _, err = store.Execute(context.Background(), op.ID, "operator", root, true, runner); err == nil || len(runner.calls) != calls {
		t.Fatal("an uncertain mutation must not be repeated without resolution")
	}
	if _, err = store.Resolve(op.ID, "independent-synthetic-reviewer", "NOT_APPLIED"); err == nil {
		t.Fatal("the approver cannot also resolve and execute: independence is required")
	}
	if _, err = store.Resolve(op.ID, "operator", "unreviewed guess"); err == nil {
		t.Fatal("the finding must be one of the recorded outcomes")
	}
	op, err = store.Resolve(op.ID, "operator", "NOT_APPLIED")
	if err != nil || op.State != "PAUSED" || op.Steps[4].State != "PLANNED" {
		t.Fatalf("a resolved mutation pauses the operation ready to resume: state=%s err=%v step=%s", op.State, err, op.Steps[4].State)
	}
	if !strings.Contains(auditEvents(op), "RECOVERY_RESOLVED:NOT_APPLIED") {
		t.Fatalf("the finding must be audited, got %s", auditEvents(op))
	}
	op, err = store.Execute(context.Background(), op.ID, "operator", root, true, runner)
	if err != nil || op.State != "COMPLETED" || op.Steps[4].Attempts != 2 {
		t.Fatalf("resume after resolution must complete: state=%s err=%v attempts=%d", op.State, err, op.Steps[4].Attempts)
	}
}

func TestResolveRefusesAnOperationThatDoesNotNeedIt(t *testing.T) {
	store, config, _ := executionFixture(t)
	op, _ := store.Plan(config, "install", "operator")
	approveTest(t, store, op)
	if _, err := store.Resolve(op.ID, "operator", "NOT_APPLIED"); err == nil {
		t.Fatal("only an operation that requires intervention can be resolved")
	}
}

type cancellingRunner struct {
	testRunner
	cancel context.CancelFunc
	after  int
}

func (r *cancellingRunner) Run(ctx context.Context, binary string, args []string) error {
	err := r.testRunner.Run(ctx, binary, args)
	if len(r.calls) == r.after {
		r.cancel()
	}
	return err
}

func TestStoppingBetweenStepsPausesAndResumesWithoutRepeatingCompletedSteps(t *testing.T) {
	store, config, root := executionFixture(t)
	op, _ := store.Plan(config, "install", "operator")
	approveTest(t, store, op)
	ctx, cancel := context.WithCancel(context.Background())
	runner := &cancellingRunner{cancel: cancel, after: 1}
	op, err := store.Execute(ctx, op.ID, "operator", root, true, runner)
	if err != nil {
		t.Fatalf("a stop between steps is not an error: %v", err)
	}
	if op.State != "PAUSED" {
		t.Fatalf("stopping between steps must pause, got %s", op.State)
	}
	if op.Steps[1].State != "COMPLETED" || op.Steps[2].State != "PLANNED" {
		t.Fatalf("the finished step stays finished and the next has not begun: %+v", op.Steps)
	}
	runner2 := &testRunner{}
	op, err = store.Execute(context.Background(), op.ID, "operator", root, true, runner2)
	if err != nil || op.State != "COMPLETED" {
		t.Fatalf("resume must complete: state=%s err=%v", op.State, err)
	}
	if len(runner2.calls) != 4 {
		t.Fatalf("resume must run only the 4 remaining runner steps, ran %d", len(runner2.calls))
	}
	if op.Steps[1].Attempts != 1 {
		t.Fatal("a completed step must not be attempted again on resume")
	}
}
