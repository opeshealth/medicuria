// Decides whether a restore or a rollback may be planned. It plans only and touches no machine.

package sedm

import (
	"errors"
	"fmt"
	"strings"
	"time"
)

const (
	// PurposeVerification restores onto a separate isolated machine to prove a backup is recoverable.
	PurposeVerification = "VERIFICATION"
	// PurposeDisasterRecovery restores onto replacement hardware after the source is confirmed lost.
	PurposeDisasterRecovery = "DISASTER_RECOVERY"
)

// RestoreTarget is what the manager observed on the machine that would receive the restore.
type RestoreTarget struct {
	MachineID          string `json:"machineId"`
	DataDirectoryEmpty bool   `json:"dataDirectoryEmpty"`
	NetworkIsolated    bool   `json:"networkIsolated"`
	PostgresVersion    string `json:"postgresVersion"`
	FreeBytes          int64  `json:"freeBytes"`
}

type RestoreRequest struct {
	Report                 BackupReport  `json:"report"`
	PostgresVersion        string        `json:"backupPostgresVersion"`
	Target                 RestoreTarget `json:"target"`
	Purpose                string        `json:"purpose"`
	PointInTime            *time.Time    `json:"pointInTime,omitempty"`
	SourceConfirmedOffline bool          `json:"sourceConfirmedOffline"`
}

type RestoreStep struct {
	Name     string `json:"name"`
	Mutating bool   `json:"mutating"`
}

// RestorePlan is a fixed, reviewable sequence. Approval binds to its digest, so it cannot be reused for another target.
type RestorePlan struct {
	BackupID                    string        `json:"backupId"`
	Purpose                     string        `json:"purpose"`
	TargetMachineID             string        `json:"targetMachineId"`
	RecoveryTarget              string        `json:"recoveryTarget"`
	Steps                       []RestoreStep `json:"steps"`
	IndependentApprovalRequired bool          `json:"independentApprovalRequired"`
	Digest                      string        `json:"digest"`
}

func majorVersion(version string) string {
	major, _, _ := strings.Cut(strings.TrimSpace(version), ".")
	return major
}

// PlanRestore decides whether a restore may be planned. It never touches a machine. It refuses every request that
// could overwrite live data, restore onto the source, or reach a production network during a verification.
func PlanRestore(request RestoreRequest) (RestorePlan, error) {
	if request.Purpose != PurposeVerification && request.Purpose != PurposeDisasterRecovery {
		return RestorePlan{}, errors.New("restore purpose must be VERIFICATION or DISASTER_RECOVERY")
	}
	target := request.Target
	if strings.TrimSpace(target.MachineID) == "" {
		return RestorePlan{}, errors.New("the restore target machine identity is required")
	}
	if target.MachineID == request.Report.SourceMachineID {
		return RestorePlan{}, errors.New("a restore onto the source machine is refused: restore onto a separate machine")
	}
	if !target.DataDirectoryEmpty {
		return RestorePlan{}, errors.New("the target database directory must be empty: a restore never overwrites existing data")
	}
	if request.Purpose == PurposeVerification && !target.NetworkIsolated {
		return RestorePlan{}, errors.New("a verification restore must run on an isolated machine with no route to the production network")
	}
	if request.Purpose == PurposeDisasterRecovery && !request.SourceConfirmedOffline {
		return RestorePlan{}, errors.New("a disaster recovery restore needs the source machine confirmed offline, so two systems never hold the same patients")
	}
	if majorVersion(target.PostgresVersion) == "" || majorVersion(target.PostgresVersion) != majorVersion(request.PostgresVersion) {
		return RestorePlan{}, fmt.Errorf("target PostgreSQL major version %q does not match the backup major version %q", target.PostgresVersion, request.PostgresVersion)
	}
	if target.FreeBytes < 3*request.Report.TotalBytes {
		return RestorePlan{}, errors.New("the target needs at least three times the backup size free for restore and WAL replay")
	}
	recoveryTarget := "latest"
	if request.PointInTime != nil {
		moment := request.PointInTime.UTC()
		if moment.Before(request.Report.CreatedAt) || moment.After(request.Report.RecoveryPointTime) {
			return RestorePlan{}, fmt.Errorf("point in time %s is outside the recoverable window %s to %s", moment.Format(time.RFC3339), request.Report.CreatedAt.UTC().Format(time.RFC3339), request.Report.RecoveryPointTime.UTC().Format(time.RFC3339))
		}
		recoveryTarget = moment.Format(time.RFC3339)
	}
	last := RestoreStep{Name: "verify-synthetic-readback"}
	if request.Purpose == PurposeDisasterRecovery {
		last = RestoreStep{Name: "verify-record-counts"}
	}
	plan := RestorePlan{
		BackupID: request.Report.ID, Purpose: request.Purpose, TargetMachineID: target.MachineID, RecoveryTarget: recoveryTarget,
		Steps: []RestoreStep{
			{Name: "verify-backup"},
			{Name: "obtain-decryption-key"},
			{Name: "restore-base-backup", Mutating: true},
			{Name: "configure-recovery", Mutating: true},
			{Name: "replay-wal", Mutating: true},
			{Name: "verify-schema-version"},
			last,
		},
		IndependentApprovalRequired: true,
	}
	plan.Digest = Fingerprint(plan)
	return plan, nil
}

// ReleaseTransition is what the manager knows about an upgrade when someone asks to roll it back.
type ReleaseTransition struct {
	FromRelease                string   `json:"fromRelease"`
	ToRelease                  string   `json:"toRelease"`
	UpgradeCompleted           bool     `json:"upgradeCompleted"`
	PreviousReleaseAvailable   bool     `json:"previousReleaseAvailable"`
	IrreversibleMigrations     []string `json:"irreversibleMigrations"`
	PreUpgradeBackupVerified   bool     `json:"preUpgradeBackupVerified"`
	ClinicalWritesSinceUpgrade bool     `json:"clinicalWritesSinceUpgrade"`
}

type RollbackDecision struct {
	Eligible                    bool     `json:"eligible"`
	Mode                        string   `json:"mode"`
	Reasons                     []string `json:"reasons"`
	IndependentApprovalRequired bool     `json:"independentApprovalRequired"`
}

// DecideRollback never offers a path that would erase clinical records written after an upgrade.
// A restore of an older snapshot over newer activity is refused: the only safe answer then is a forward fix.
func DecideRollback(t ReleaseTransition) RollbackDecision {
	refuse := func(reasons ...string) RollbackDecision {
		return RollbackDecision{Mode: "NONE", Reasons: reasons}
	}
	if !t.UpgradeCompleted {
		return refuse("the upgrade is still in progress or was interrupted: resume or recover it before rollback is considered")
	}
	if !t.PreviousReleaseAvailable {
		return refuse("the previous release package is not available on this server")
	}
	if len(t.IrreversibleMigrations) == 0 {
		return RollbackDecision{Eligible: true, Mode: "APPLICATION_ONLY", Reasons: []string{"every database change in this upgrade is backward compatible"}}
	}
	migrations := strings.Join(t.IrreversibleMigrations, ", ")
	if t.ClinicalWritesSinceUpgrade {
		return refuse(fmt.Sprintf("migrations %s cannot be undone and clinical records were written since the upgrade: restoring the earlier backup would erase them, so a forward fix is required", migrations))
	}
	if !t.PreUpgradeBackupVerified {
		return refuse(fmt.Sprintf("migrations %s cannot be undone and there is no verified pre-upgrade backup", migrations))
	}
	return RollbackDecision{Eligible: true, Mode: "RESTORE_PRE_UPGRADE_BACKUP", IndependentApprovalRequired: true,
		Reasons: []string{fmt.Sprintf("migrations %s cannot be undone, no clinical records exist since the upgrade, and a verified pre-upgrade backup is available", migrations)}}
}
