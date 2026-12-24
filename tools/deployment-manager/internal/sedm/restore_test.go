// Proves that a restore onto the source or onto a machine with data, and a rollback that would lose clinical records, are refused. Needs
// only the Go tools.

package sedm

import (
	"strings"
	"testing"
	"time"
)

func verifiedReport(t *testing.T) BackupReport {
	t.Helper()
	fixture := newBackupFixture(t, 4, nil)
	report, err := VerifyBackupSet(fixture.Directory, fixture.KeyPath, fixture.Now)
	if err != nil {
		t.Fatal(err)
	}
	return report
}

func isolatedTarget() RestoreTarget {
	return RestoreTarget{MachineID: "machine-restore-lab", DataDirectoryEmpty: true, NetworkIsolated: true, PostgresVersion: "18.6", FreeBytes: 1 << 40}
}

func TestRestorePlanForVerificationOnSeparateIsolatedMachine(t *testing.T) {
	report := verifiedReport(t)
	plan, err := PlanRestore(RestoreRequest{Report: report, PostgresVersion: "18.6", Target: isolatedTarget(), Purpose: PurposeVerification})
	if err != nil {
		t.Fatalf("a restore onto an empty isolated machine must be planned: %v", err)
	}
	if plan.Digest == "" || plan.TargetMachineID != "machine-restore-lab" || plan.RecoveryTarget != "latest" {
		t.Fatalf("unexpected plan %+v", plan)
	}
	if !plan.IndependentApprovalRequired {
		t.Fatal("a restore always needs independent approval")
	}
	names := []string{}
	for _, step := range plan.Steps {
		names = append(names, step.Name)
	}
	want := []string{"verify-backup", "obtain-decryption-key", "restore-base-backup", "configure-recovery", "replay-wal", "verify-schema-version", "verify-synthetic-readback"}
	if strings.Join(names, ",") != strings.Join(want, ",") {
		t.Fatalf("restore steps must be fixed and ordered, got %v", names)
	}
}

func TestRestorePlanIsDeterministicAndDigestChangesWithTheTarget(t *testing.T) {
	report := verifiedReport(t)
	a, _ := PlanRestore(RestoreRequest{Report: report, PostgresVersion: "18.6", Target: isolatedTarget(), Purpose: PurposeVerification})
	b, _ := PlanRestore(RestoreRequest{Report: report, PostgresVersion: "18.6", Target: isolatedTarget(), Purpose: PurposeVerification})
	if a.Digest != b.Digest {
		t.Fatal("the same request must produce the same plan digest")
	}
	other := isolatedTarget()
	other.MachineID = "machine-restore-lab-2"
	c, _ := PlanRestore(RestoreRequest{Report: report, PostgresVersion: "18.6", Target: other, Purpose: PurposeVerification})
	if a.Digest == c.Digest {
		t.Fatal("approval of one target must not apply to another")
	}
}

func TestRestorePlanRefusals(t *testing.T) {
	report := verifiedReport(t)
	inside := report.CreatedAt.Add(time.Hour)
	before := report.CreatedAt.Add(-time.Hour)
	after := report.RecoveryPointTime.Add(time.Hour)
	cases := []struct {
		name   string
		mutate func(*RestoreRequest)
		want   string
	}{
		{"same machine as the source", func(r *RestoreRequest) { r.Target.MachineID = report.SourceMachineID }, "source machine"},
		{"target already holds data", func(r *RestoreRequest) { r.Target.DataDirectoryEmpty = false }, "empty"},
		{"verification restore on a production network", func(r *RestoreRequest) { r.Target.NetworkIsolated = false }, "isolated"},
		{"different PostgreSQL major version", func(r *RestoreRequest) { r.Target.PostgresVersion = "17.4" }, "major version"},
		{"not enough free disk", func(r *RestoreRequest) { r.Target.FreeBytes = report.TotalBytes }, "free"},
		{"point in time before the backup", func(r *RestoreRequest) { r.PointInTime = &before }, "point in time"},
		{"point in time after the last archived WAL", func(r *RestoreRequest) { r.PointInTime = &after }, "point in time"},
		{"unknown purpose", func(r *RestoreRequest) { r.Purpose = "whatever" }, "purpose"},
		{"empty target machine", func(r *RestoreRequest) { r.Target.MachineID = "" }, "machine"},
		{"disaster recovery without confirmation the source is gone", func(r *RestoreRequest) {
			r.Purpose = PurposeDisasterRecovery
			r.Target.NetworkIsolated = false
		}, "source"},
	}
	_ = inside
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			request := RestoreRequest{Report: report, PostgresVersion: "18.6", Target: isolatedTarget(), Purpose: PurposeVerification}
			tc.mutate(&request)
			_, err := PlanRestore(request)
			if err == nil {
				t.Fatal("an unsafe restore must be refused")
			}
			if !strings.Contains(strings.ToLower(err.Error()), strings.ToLower(tc.want)) {
				t.Fatalf("expected the refusal to mention %q, got %v", tc.want, err)
			}
		})
	}
}

func TestPointInTimeInsideTheRecoverableWindowIsAccepted(t *testing.T) {
	report := verifiedReport(t)
	inside := report.CreatedAt.Add(time.Hour)
	plan, err := PlanRestore(RestoreRequest{Report: report, PostgresVersion: "18.6", Target: isolatedTarget(), Purpose: PurposeVerification, PointInTime: &inside})
	if err != nil {
		t.Fatal(err)
	}
	if plan.RecoveryTarget != inside.UTC().Format(time.RFC3339) {
		t.Fatalf("recovery target must be the requested time, got %s", plan.RecoveryTarget)
	}
}

func TestDisasterRecoveryOntoReplacementHardwareNeedsTheSourceConfirmedOffline(t *testing.T) {
	report := verifiedReport(t)
	target := isolatedTarget()
	target.NetworkIsolated = false
	request := RestoreRequest{Report: report, PostgresVersion: "18.6", Target: target, Purpose: PurposeDisasterRecovery, SourceConfirmedOffline: true}
	plan, err := PlanRestore(request)
	if err != nil {
		t.Fatalf("a disaster recovery with the source confirmed offline must be planned: %v", err)
	}
	if !plan.IndependentApprovalRequired || plan.Purpose != PurposeDisasterRecovery {
		t.Fatalf("unexpected plan %+v", plan)
	}
}

func TestRollbackEligibility(t *testing.T) {
	cases := []struct {
		name       string
		transition ReleaseTransition
		eligible   bool
		mode       string
		reason     string
	}{
		{"previous release is not available", ReleaseTransition{UpgradeCompleted: true}, false, "NONE", "previous release"},
		{"schema changes are all reversible", ReleaseTransition{UpgradeCompleted: true, PreviousReleaseAvailable: true}, true, "APPLICATION_ONLY", ""},
		{"irreversible migration, no activity, verified backup", ReleaseTransition{UpgradeCompleted: true, PreviousReleaseAvailable: true, IrreversibleMigrations: []string{"V452"}, PreUpgradeBackupVerified: true}, true, "RESTORE_PRE_UPGRADE_BACKUP", ""},
		{"irreversible migration but clinical records written since", ReleaseTransition{UpgradeCompleted: true, PreviousReleaseAvailable: true, IrreversibleMigrations: []string{"V452"}, PreUpgradeBackupVerified: true, ClinicalWritesSinceUpgrade: true}, false, "NONE", "clinical"},
		{"irreversible migration and no verified backup", ReleaseTransition{UpgradeCompleted: true, PreviousReleaseAvailable: true, IrreversibleMigrations: []string{"V452"}}, false, "NONE", "backup"},
		{"upgrade still running", ReleaseTransition{PreviousReleaseAvailable: true}, false, "NONE", "in progress"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			decision := DecideRollback(tc.transition)
			if decision.Eligible != tc.eligible || decision.Mode != tc.mode {
				t.Fatalf("expected eligible=%v mode=%s, got %+v", tc.eligible, tc.mode, decision)
			}
			if tc.reason != "" && !strings.Contains(strings.ToLower(strings.Join(decision.Reasons, " ")), tc.reason) {
				t.Fatalf("expected a reason mentioning %q, got %v", tc.reason, decision.Reasons)
			}
			if decision.Eligible && decision.Mode == "RESTORE_PRE_UPGRADE_BACKUP" && !decision.IndependentApprovalRequired {
				t.Fatal("restoring a backup over live data always needs independent approval")
			}
		})
	}
}
