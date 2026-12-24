// Commands about backups, restore, rollback and certificates. They read and plan only and change nothing on a server.
// A command that is not connected yet says so and says what is missing; it never does nothing in silence.

package cli

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/Opesware-Technologies/medicuria/tools/deployment-manager/internal/sedm"
)

type recoveryOptions struct {
	Input         string
	Key           string
	Target        string
	Purpose       string
	PointInTime   string
	SourceOffline bool
}

type recoveryResult struct {
	Handled bool
	Value   any
	// Blocked means the command ran and its answer is "not safe or not healthy": exit code 3, never a crash.
	Blocked bool
	Err     error
}

// notIntegrated lists commands the specification names whose execution needs a host or cluster adapter that does
// not exist yet. They refuse explicitly and say what is missing. None is a silent no-op.
var notIntegrated = map[string]string{
	"backup create":             "backup sets are written by the site backup service (encrypted base backup, WAL archive, signed manifest); check one with `backup verify`",
	"restore execute":           "restore execution needs the isolated-machine host adapter and independent approval of a restore plan; produce the plan with `restore plan`",
	"rollback execute":          "rollback execution needs the cluster adapter and independent approval; decide eligibility with `rollback plan`",
	"security audit":            "the full security audit needs the installed cluster; check certificates now with `security certificates`",
	"security rotate":           "credential rotation needs the site key management adapter",
	"nodes add":                 "adding a node needs the host adapter and a signed node-join plan",
	"nodes drain":               "draining a node needs the cluster adapter and approval",
	"services restart":          "restarting a service needs the cluster adapter and approval",
	"database failover plan":    "failover planning needs a replicated topology with a quorum of at least three nodes",
	"database failover execute": "failover needs a replicated topology with a quorum of at least three nodes, fencing and independent approval",
}

func readStrictJSONFile(path string, value any) error {
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() > 1<<20 {
		return fmt.Errorf("%s must be a regular file of at most 1 MiB", path)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err = decoder.Decode(value); err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	var trailing any
	if decoder.Decode(&trailing) != io.EOF {
		return fmt.Errorf("%s: exactly one JSON document is required", path)
	}
	return nil
}

// recoveryCommand runs the commands that read backup sets, certificates and upgrade state. It performs no host change.
func recoveryCommand(command string, o recoveryOptions, now time.Time) recoveryResult {
	if reason, missing := notIntegrated[command]; missing {
		return recoveryResult{Handled: true, Err: fmt.Errorf("%s is not integrated: %s", command, reason)}
	}
	switch command {
	case "backup verify":
		if o.Input == "" || o.Key == "" {
			return recoveryResult{Handled: true, Err: errors.New("backup verify requires --input (backup set directory) and --key (trusted backup signing public key)")}
		}
		report, err := sedm.VerifyBackupSet(o.Input, o.Key, now)
		return recoveryResult{Handled: true, Value: report, Err: err}
	case "backup list":
		if o.Input == "" || o.Key == "" {
			return recoveryResult{Handled: true, Err: errors.New("backup list requires --input (backup destination) and --key")}
		}
		entries, err := sedm.ListBackupSets(o.Input, o.Key, now)
		if err != nil {
			return recoveryResult{Handled: true, Err: err}
		}
		blocked := len(entries) == 0
		for _, entry := range entries {
			if entry.State != "VERIFIED" {
				blocked = true
			}
		}
		return recoveryResult{Handled: true, Value: entries, Blocked: blocked}
	case "restore plan":
		if o.Input == "" || o.Key == "" || o.Target == "" || o.Purpose == "" {
			return recoveryResult{Handled: true, Err: errors.New("restore plan requires --input (backup set), --key, --target (target machine observation JSON) and --purpose VERIFICATION or DISASTER_RECOVERY")}
		}
		var target sedm.RestoreTarget
		if err := readStrictJSONFile(o.Target, &target); err != nil {
			return recoveryResult{Handled: true, Err: err}
		}
		var pointInTime *time.Time
		if o.PointInTime != "" {
			moment, err := time.Parse(time.RFC3339, o.PointInTime)
			if err != nil {
				return recoveryResult{Handled: true, Err: errors.New("--point-in-time must be an RFC 3339 timestamp such as 2026-12-07T09:30:00Z")}
			}
			pointInTime = &moment
		}
		report, err := sedm.VerifyBackupSet(o.Input, o.Key, now)
		if err != nil {
			return recoveryResult{Handled: true, Err: err}
		}
		plan, err := sedm.PlanRestore(sedm.RestoreRequest{Report: report, PostgresVersion: report.PostgresVersion, Target: target, Purpose: o.Purpose, PointInTime: pointInTime, SourceConfirmedOffline: o.SourceOffline})
		if err != nil {
			return recoveryResult{Handled: true, Err: err}
		}
		// The target facts are typed in by the operator until the host adapter can observe the machine itself.
		return recoveryResult{Handled: true, Value: map[string]any{"plan": plan, "backup": report, "targetObservation": "SUPPLIED_BY_OPERATOR", "execution": "NOT_INTEGRATED"}}
	case "rollback plan":
		if o.Input == "" {
			return recoveryResult{Handled: true, Err: errors.New("rollback plan requires --input (upgrade transition JSON)")}
		}
		var transition sedm.ReleaseTransition
		if err := readStrictJSONFile(o.Input, &transition); err != nil {
			return recoveryResult{Handled: true, Err: err}
		}
		decision := sedm.DecideRollback(transition)
		return recoveryResult{Handled: true, Value: decision, Blocked: !decision.Eligible}
	case "security certificates":
		if o.Input == "" {
			return recoveryResult{Handled: true, Err: errors.New("security certificates requires --input (certificate directory)")}
		}
		findings, err := sedm.AuditCertificates(o.Input, now)
		if err != nil {
			return recoveryResult{Handled: true, Err: err}
		}
		return recoveryResult{Handled: true, Value: findings, Blocked: sedm.CertificatesNeedAttention(findings)}
	}
	return recoveryResult{}
}
