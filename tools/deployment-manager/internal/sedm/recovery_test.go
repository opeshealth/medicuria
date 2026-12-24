// Proves that a backup set with any missing, changed or unsigned part is refused and listed with its reason. Needs only the Go tools.

package sedm

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type backupFixture struct {
	Directory string
	KeyPath   string
	Private   ed25519.PrivateKey
	Manifest  BackupManifest
	Now       time.Time
}

func segmentName(timeline, log, segment uint32) string {
	return fmt.Sprintf("%08X%08X%08X", timeline, log, segment)
}

// newBackupFixture writes a real, signed backup set: encrypted-looking base file and a run of WAL segments.
func newBackupFixture(t *testing.T, segments int, mutate func(*BackupManifest)) backupFixture {
	t.Helper()
	directory := t.TempDir()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	publicDER, _ := x509.MarshalPKIXPublicKey(public)
	keyPath := filepath.Join(t.TempDir(), "backup-trust.pub")
	os.WriteFile(keyPath, pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: publicDER}), 0600)
	now := time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)
	os.MkdirAll(filepath.Join(directory, "wal"), 0700)
	os.MkdirAll(filepath.Join(directory, "base"), 0700)
	baseData := []byte("ciphertext of the base backup")
	os.WriteFile(filepath.Join(directory, "base/base.tar.enc"), baseData, 0600)
	manifest := BackupManifest{
		APIVersion:       "deployment.medicuria.io/backup-v1",
		ID:               "backup-20261207-0600",
		CreatedAt:        now.Add(-6 * time.Hour),
		SourceMachineID:  "machine-source-01",
		Release:          "2026.12.1",
		SchemaVersion:    "V451",
		PostgresVersion:  "18.6",
		Encrypted:        true,
		EncryptionKeyRef: "kms://site/backup-key-1",
		WALSegmentBytes:  16 << 20,
		Destination:      "network-share",
		BaseBackup:       BackupFile{Path: "base/base.tar.enc", SHA256: hashBytes(baseData), Size: int64(len(baseData))},
	}
	log, seg := uint32(0), uint32(0xFD)
	manifest.BaseStartSegment = segmentName(1, log, seg)
	for index := 0; index < segments; index++ {
		name := segmentName(1, log, seg)
		data := []byte("wal ciphertext " + name)
		path := "wal/" + name + ".enc"
		os.WriteFile(filepath.Join(directory, filepath.FromSlash(path)), data, 0600)
		manifest.WAL = append(manifest.WAL, BackupFile{Path: path, SHA256: hashBytes(data), Size: int64(len(data))})
		seg++
		if seg == 0x100 {
			seg = 0
			log++
		}
	}
	manifest.RecoveryPointTime = now.Add(-5 * time.Minute)
	if mutate != nil {
		mutate(&manifest)
	}
	fixture := backupFixture{Directory: directory, KeyPath: keyPath, Private: private, Manifest: manifest, Now: now}
	fixture.sign(t)
	return fixture
}

func (f backupFixture) sign(t *testing.T) {
	t.Helper()
	data, err := json.Marshal(f.Manifest)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(f.Directory, BackupManifestName)
	os.WriteFile(path, data, 0600)
	os.WriteFile(path+".signature", []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(f.Private, data))), 0600)
}

func TestVerifyBackupSetAcceptsContiguousSignedEncryptedBackupAndReportsRecoveryPoint(t *testing.T) {
	fixture := newBackupFixture(t, 6, nil)
	report, err := VerifyBackupSet(fixture.Directory, fixture.KeyPath, fixture.Now)
	if err != nil {
		t.Fatalf("a complete signed encrypted backup must verify: %v", err)
	}
	if report.WALSegments != 6 {
		t.Fatalf("expected 6 WAL segments, got %d", report.WALSegments)
	}
	if report.LastSegment != segmentName(1, 1, 2) {
		t.Fatalf("segments must roll over to the next log file after FF, last was %s", report.LastSegment)
	}
	if report.AgeHours < 5.9 || report.AgeHours > 6.1 {
		t.Fatalf("age must be measured from the manifest, got %v", report.AgeHours)
	}
	if !report.RecoveryPointTime.Equal(fixture.Manifest.RecoveryPointTime) {
		t.Fatalf("recovery point time must come from the signed manifest")
	}
}

func TestVerifyBackupSetRefusesEveryWayABackupCanBeUnsafe(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*BackupManifest)
		edit   func(t *testing.T, f backupFixture)
		want   string
	}{
		{name: "unencrypted", mutate: func(m *BackupManifest) { m.Encrypted = false }, want: "encrypted"},
		{name: "no key reference", mutate: func(m *BackupManifest) { m.EncryptionKeyRef = "" }, want: "key reference"},
		{name: "wrong API version", mutate: func(m *BackupManifest) { m.APIVersion = "x/v0" }, want: "apiVersion"},
		{name: "WAL gap", mutate: func(m *BackupManifest) { m.WAL = append(m.WAL[:2], m.WAL[3:]...) }, want: "gap"},
		{name: "WAL does not start at the base backup", mutate: func(m *BackupManifest) { m.BaseStartSegment = segmentName(1, 0, 0xFC) }, want: "start"},
		{name: "WAL from another timeline", mutate: func(m *BackupManifest) {
			m.WAL[2].Path = "wal/" + segmentName(2, 0, 0xFF) + ".enc"
		}, want: "timeline"},
		{name: "unsafe path", mutate: func(m *BackupManifest) { m.BaseBackup.Path = "../escape.enc" }, want: "path"},
		{name: "no WAL", mutate: func(m *BackupManifest) { m.WAL = nil }, want: "WAL"},
		{name: "recovery point before the backup began", mutate: func(m *BackupManifest) { m.RecoveryPointTime = m.CreatedAt.Add(-time.Minute) }, want: "recovery point"},
		{name: "tampered file", edit: func(t *testing.T, f backupFixture) {
			os.WriteFile(filepath.Join(f.Directory, "base/base.tar.enc"), []byte(strings.Repeat("x", len("ciphertext of the base backup"))), 0600)
		}, want: "checksum"},
		{name: "missing file", edit: func(t *testing.T, f backupFixture) {
			os.Remove(filepath.Join(f.Directory, "base/base.tar.enc"))
		}, want: "base/base.tar.enc"},
		{name: "forged signature", edit: func(t *testing.T, f backupFixture) {
			path := filepath.Join(f.Directory, BackupManifestName+".signature")
			os.WriteFile(path, []byte(base64.StdEncoding.EncodeToString(make([]byte, 64))), 0600)
		}, want: "signature"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			fixture := newBackupFixture(t, 5, tc.mutate)
			if tc.edit != nil {
				tc.edit(t, fixture)
			}
			_, err := VerifyBackupSet(fixture.Directory, fixture.KeyPath, fixture.Now)
			if err == nil {
				t.Fatal("an unsafe backup must be refused")
			}
			if !strings.Contains(strings.ToLower(err.Error()), strings.ToLower(tc.want)) {
				t.Fatalf("expected the refusal to mention %q, got: %v", tc.want, err)
			}
		})
	}
}

func TestVerifyBackupSetRefusesManifestSignedByAnotherKey(t *testing.T) {
	fixture := newBackupFixture(t, 3, nil)
	other, _, _ := ed25519.GenerateKey(rand.Reader)
	der, _ := x509.MarshalPKIXPublicKey(other)
	wrong := filepath.Join(t.TempDir(), "other.pub")
	os.WriteFile(wrong, pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}), 0600)
	if _, err := VerifyBackupSet(fixture.Directory, wrong, fixture.Now); err == nil {
		t.Fatal("a backup signed by an untrusted key must be refused")
	}
}

func TestListBackupSetsReportsEachSetAndNeverHidesAFailedOne(t *testing.T) {
	parent := t.TempDir()
	good := newBackupFixture(t, 3, nil)
	bad := newBackupFixture(t, 3, func(m *BackupManifest) { m.Encrypted = false })
	if err := os.Rename(good.Directory, filepath.Join(parent, "a-good")); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(bad.Directory, filepath.Join(parent, "b-bad")); err != nil {
		t.Fatal(err)
	}
	entries, err := ListBackupSets(parent, good.KeyPath, good.Now)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 2 {
		t.Fatalf("both sets must be listed, got %d", len(entries))
	}
	if entries[0].Name != "a-good" || entries[0].State != "VERIFIED" {
		t.Fatalf("expected a verified first set, got %+v", entries[0])
	}
	if entries[1].Name != "b-bad" || entries[1].State != "FAILED" || entries[1].Reason == "" {
		t.Fatalf("a failed set must be listed with its reason, got %+v", entries[1])
	}
}

func TestBackupFreshnessAgainstRecoveryPointObjective(t *testing.T) {
	fixture := newBackupFixture(t, 3, nil)
	report, err := VerifyBackupSet(fixture.Directory, fixture.KeyPath, fixture.Now)
	if err != nil {
		t.Fatal(err)
	}
	if !report.WithinObjective(10 * time.Minute) {
		t.Fatal("a recovery point 5 minutes old is inside a 10 minute objective")
	}
	if report.WithinObjective(time.Minute) {
		t.Fatal("a recovery point 5 minutes old is outside a 1 minute objective")
	}
}
