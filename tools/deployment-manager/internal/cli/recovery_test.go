// Proves that the recovery commands report unsafe backups, certificates and rollbacks as blocked. Needs only the Go tools.

package cli

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Opesware-Technologies/medicuria/tools/deployment-manager/internal/sedm"
)

var recoveryNow = time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)

func sum(data []byte) string {
	hash := sha256.Sum256(data)
	return hex.EncodeToString(hash[:])
}

type signer struct {
	KeyPath string
	Private ed25519.PrivateKey
}

func newSigner(t *testing.T) signer {
	t.Helper()
	public, private, _ := ed25519.GenerateKey(rand.Reader)
	der, _ := x509.MarshalPKIXPublicKey(public)
	keyPath := filepath.Join(t.TempDir(), "trust.pub")
	os.WriteFile(keyPath, pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}), 0600)
	return signer{KeyPath: keyPath, Private: private}
}

// writeBackupSet writes a real signed backup set with two WAL segments and returns its directory.
func writeBackupSet(t *testing.T, parent, name string, encrypted bool, s signer) string {
	t.Helper()
	directory := filepath.Join(parent, name)
	os.MkdirAll(filepath.Join(directory, "base"), 0700)
	os.MkdirAll(filepath.Join(directory, "wal"), 0700)
	base := []byte("encrypted base")
	os.WriteFile(filepath.Join(directory, "base/base.enc"), base, 0600)
	first, second := "000000010000000000000010", "000000010000000000000011"
	manifest := sedm.BackupManifest{
		APIVersion: "deployment.medicuria.io/backup-v1", ID: name, CreatedAt: recoveryNow.Add(-3 * time.Hour),
		SourceMachineID: "machine-source", Release: "2026.12.1", SchemaVersion: "V451", PostgresVersion: "18.6",
		Encrypted: encrypted, EncryptionKeyRef: "kms://site/backup-key", WALSegmentBytes: 16 << 20, Destination: "network-share",
		BaseBackup:       sedm.BackupFile{Path: "base/base.enc", SHA256: sum(base), Size: int64(len(base))},
		BaseStartSegment: first, RecoveryPointTime: recoveryNow.Add(-2 * time.Minute),
	}
	for _, segment := range []string{first, second} {
		data := []byte("wal " + segment)
		os.WriteFile(filepath.Join(directory, "wal", segment+".enc"), data, 0600)
		manifest.WAL = append(manifest.WAL, sedm.BackupFile{Path: "wal/" + segment + ".enc", SHA256: sum(data), Size: int64(len(data))})
	}
	data, _ := json.Marshal(manifest)
	manifestPath := filepath.Join(directory, sedm.BackupManifestName)
	os.WriteFile(manifestPath, data, 0600)
	os.WriteFile(manifestPath+".signature", []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(s.Private, data))), 0600)
	return directory
}

func TestBackupVerifyEmitsReportAndRefusesUnsafeSets(t *testing.T) {
	parent := t.TempDir()
	s := newSigner(t)
	key := s.KeyPath
	good := writeBackupSet(t, parent, "good", true, s)
	result := recoveryCommand("backup verify", recoveryOptions{Input: good, Key: key}, recoveryNow)
	if !result.Handled || result.Err != nil || result.Blocked {
		t.Fatalf("a good set must verify: %+v", result)
	}
	report, ok := result.Value.(sedm.BackupReport)
	if !ok || report.WALSegments != 2 {
		t.Fatalf("expected a report with 2 WAL segments, got %+v", result.Value)
	}
	bad := writeBackupSet(t, t.TempDir(), "bad", false, s)
	if result = recoveryCommand("backup verify", recoveryOptions{Input: bad, Key: key}, recoveryNow); result.Err == nil {
		t.Fatal("an unencrypted set must be refused")
	}
	if result = recoveryCommand("backup verify", recoveryOptions{Input: good}, recoveryNow); result.Err == nil || !strings.Contains(result.Err.Error(), "--key") {
		t.Fatalf("verify without a trust key must say what is missing, got %v", result.Err)
	}
}

func TestBackupListIsBlockedWhenAnySetFailsOrNoneExist(t *testing.T) {
	parent := t.TempDir()
	s := newSigner(t)
	key := s.KeyPath
	writeBackupSet(t, parent, "a-good", true, s)
	if result := recoveryCommand("backup list", recoveryOptions{Input: parent, Key: key}, recoveryNow); result.Err != nil || result.Blocked {
		t.Fatalf("all good must not block: %+v", result)
	}
	writeBackupSet(t, parent, "b-bad", false, s)
	result := recoveryCommand("backup list", recoveryOptions{Input: parent, Key: key}, recoveryNow)
	if !result.Blocked {
		t.Fatal("a failed set must block, so a script cannot treat the destination as healthy")
	}
	if entries, _ := result.Value.([]sedm.BackupListEntry); len(entries) != 2 {
		t.Fatalf("both sets must be shown, got %+v", result.Value)
	}
	if result = recoveryCommand("backup list", recoveryOptions{Input: t.TempDir(), Key: key}, recoveryNow); !result.Blocked {
		t.Fatal("an empty backup destination is not healthy")
	}
}

func TestRestorePlanFromTargetObservationFile(t *testing.T) {
	parent := t.TempDir()
	s := newSigner(t)
	key := s.KeyPath
	set := writeBackupSet(t, parent, "set", true, s)
	target := filepath.Join(parent, "target.json")
	os.WriteFile(target, []byte(`{"machineId":"restore-lab","dataDirectoryEmpty":true,"networkIsolated":true,"postgresVersion":"18.6","freeBytes":1099511627776}`), 0600)
	result := recoveryCommand("restore plan", recoveryOptions{Input: set, Key: key, Target: target, Purpose: "VERIFICATION"}, recoveryNow)
	if result.Err != nil || result.Blocked {
		t.Fatalf("restore plan failed: %+v", result)
	}
	output, ok := result.Value.(map[string]any)
	if !ok || output["targetObservation"] != "SUPPLIED_BY_OPERATOR" || output["execution"] != "NOT_INTEGRATED" {
		t.Fatalf("the plan must say the target facts came from the operator and that execution is not integrated: %+v", result.Value)
	}
	if plan, ok := output["plan"].(sedm.RestorePlan); !ok || plan.TargetMachineID != "restore-lab" {
		t.Fatalf("plan missing: %+v", output)
	}
	os.WriteFile(target, []byte(`{"machineId":"machine-source","dataDirectoryEmpty":true,"networkIsolated":true,"postgresVersion":"18.6","freeBytes":1099511627776}`), 0600)
	if result = recoveryCommand("restore plan", recoveryOptions{Input: set, Key: key, Target: target, Purpose: "VERIFICATION"}, recoveryNow); result.Err == nil {
		t.Fatal("restoring onto the source machine must be refused")
	}
	os.WriteFile(target, []byte(`{"machineId":"x","unknownField":true}`), 0600)
	if result = recoveryCommand("restore plan", recoveryOptions{Input: set, Key: key, Target: target, Purpose: "VERIFICATION"}, recoveryNow); result.Err == nil {
		t.Fatal("a target file with unknown fields must be refused")
	}
	os.WriteFile(target, []byte(`{"machineId":"restore-lab","dataDirectoryEmpty":true,"networkIsolated":true,"postgresVersion":"18.6","freeBytes":1099511627776}`), 0600)
	if result = recoveryCommand("restore plan", recoveryOptions{Input: set, Key: key, Target: target, Purpose: "VERIFICATION", PointInTime: "yesterday"}, recoveryNow); result.Err == nil {
		t.Fatal("a point in time must be an RFC 3339 timestamp")
	}
}

func TestRollbackPlanBlocksWhenNotEligible(t *testing.T) {
	directory := t.TempDir()
	file := filepath.Join(directory, "transition.json")
	os.WriteFile(file, []byte(`{"upgradeCompleted":true,"previousReleaseAvailable":true,"irreversibleMigrations":["V452"],"preUpgradeBackupVerified":true,"clinicalWritesSinceUpgrade":true}`), 0600)
	result := recoveryCommand("rollback plan", recoveryOptions{Input: file}, recoveryNow)
	if result.Err != nil || !result.Blocked {
		t.Fatalf("a rollback that would erase clinical records must be blocked, not errored: %+v", result)
	}
	if decision := result.Value.(sedm.RollbackDecision); decision.Eligible {
		t.Fatal("must not be eligible")
	}
	os.WriteFile(file, []byte(`{"upgradeCompleted":true,"previousReleaseAvailable":true}`), 0600)
	if result = recoveryCommand("rollback plan", recoveryOptions{Input: file}, recoveryNow); result.Blocked || result.Err != nil {
		t.Fatalf("a reversible upgrade must be eligible: %+v", result)
	}
}

func TestSecurityCertificatesBlocksWhenNoneFound(t *testing.T) {
	result := recoveryCommand("security certificates", recoveryOptions{Input: t.TempDir()}, recoveryNow)
	if result.Err != nil || !result.Blocked {
		t.Fatalf("a directory without certificates is not healthy: %+v", result)
	}
}

func TestUnintegratedRecoveryCommandsAreExplicitRefusalsNotNoOps(t *testing.T) {
	for _, command := range []string{"backup create", "restore execute", "rollback execute", "security audit", "security rotate", "nodes add", "nodes drain", "services restart", "database failover plan", "database failover execute"} {
		result := recoveryCommand(command, recoveryOptions{}, recoveryNow)
		if !result.Handled || result.Err == nil {
			t.Fatalf("%s must be an explicit refusal, got %+v", command, result)
		}
		if !strings.Contains(result.Err.Error(), "not integrated") {
			t.Fatalf("%s must say it is not integrated, got %v", command, result.Err)
		}
	}
}

func TestRunRoutesRecoveryCommandsWithoutNeedingAConfiguration(t *testing.T) {
	file := filepath.Join(t.TempDir(), "transition.json")
	os.WriteFile(file, []byte(`{"upgradeCompleted":true,"previousReleaseAvailable":true,"irreversibleMigrations":["V452"],"clinicalWritesSinceUpgrade":true}`), 0600)
	stdout := os.Stdout
	devNull, _ := os.OpenFile(os.DevNull, os.O_WRONLY, 0)
	os.Stdout = devNull
	defer func() { os.Stdout = stdout; devNull.Close() }()
	if err := run([]string{"rollback", "plan", "--input", file, "--json"}); !errors.Is(err, errBlocked) {
		t.Fatalf("an ineligible rollback must exit through the blocked path, got %v", err)
	}
	if err := run([]string{"security", "rotate"}); err == nil || !strings.Contains(err.Error(), "not integrated") {
		t.Fatalf("an unintegrated command must refuse explicitly, got %v", err)
	}
	if err := run([]string{"backup", "verify", "--input", t.TempDir()}); err == nil || !strings.Contains(err.Error(), "--key") {
		t.Fatalf("missing flags must be named, got %v", err)
	}
}

func TestOperationResolveNamesWhatIsMissing(t *testing.T) {
	stdout := os.Stdout
	devNull, _ := os.OpenFile(os.DevNull, os.O_WRONLY, 0)
	os.Stdout = devNull
	defer func() { os.Stdout = stdout; devNull.Close() }()
	err := run([]string{"operation", "resolve", "--state-dir", filepath.Join(t.TempDir(), "state")})
	if err == nil || !strings.Contains(err.Error(), "--finding") {
		t.Fatalf("resolve without a finding must say what is missing, got %v", err)
	}
}
