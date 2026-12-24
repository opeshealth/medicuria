// Verifies a backup set: signature, encryption, fingerprints and an unbroken chain of database logs. It reads only.

package sedm

import (
	"bytes"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// BackupManifestName is the signed manifest inside every backup set directory.
const BackupManifestName = "medicuria-backup-manifest.json"

const backupAPIVersion = "deployment.medicuria.io/backup-v1"

type BackupFile struct {
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
}

// BackupManifest describes one encrypted base backup and the continuous WAL archive that follows it.
// The backup tool writes it and signs it with the site backup key. The deployment manager only verifies.
type BackupManifest struct {
	APIVersion        string       `json:"apiVersion"`
	ID                string       `json:"id"`
	CreatedAt         time.Time    `json:"createdAt"`
	SourceMachineID   string       `json:"sourceMachineId"`
	Release           string       `json:"release"`
	SchemaVersion     string       `json:"schemaVersion"`
	PostgresVersion   string       `json:"postgresVersion"`
	Encrypted         bool         `json:"encrypted"`
	EncryptionKeyRef  string       `json:"encryptionKeyRef"`
	WALSegmentBytes   int64        `json:"walSegmentBytes"`
	Destination       string       `json:"destination"`
	BaseBackup        BackupFile   `json:"baseBackup"`
	BaseStartSegment  string       `json:"baseStartSegment"`
	WAL               []BackupFile `json:"wal"`
	RecoveryPointTime time.Time    `json:"recoveryPointTime"`
}

// BackupReport is what verification proves. It is never produced for a set that failed any check.
type BackupReport struct {
	ID                string    `json:"id"`
	SourceMachineID   string    `json:"sourceMachineId"`
	Release           string    `json:"release"`
	SchemaVersion     string    `json:"schemaVersion"`
	PostgresVersion   string    `json:"postgresVersion"`
	CreatedAt         time.Time `json:"createdAt"`
	AgeHours          float64   `json:"ageHours"`
	FirstSegment      string    `json:"firstSegment"`
	LastSegment       string    `json:"lastSegment"`
	WALSegments       int       `json:"walSegments"`
	RecoveryPointTime time.Time `json:"recoveryPointTime"`
	VerifiedAt        time.Time `json:"verifiedAt"`
	TotalBytes        int64     `json:"totalBytes"`
}

// WithinObjective reports whether the newest recoverable point is no older than the recovery point objective.
func (r BackupReport) WithinObjective(objective time.Duration) bool {
	return r.VerifiedAt.Sub(r.RecoveryPointTime) <= objective
}

var walSegmentName = regexp.MustCompile(`^([0-9A-F]{8})([0-9A-F]{8})([0-9A-F]{8})$`)

type walPosition struct{ timeline, log, segment uint64 }

func parseWALPath(file string) (walPosition, error) {
	name := path.Base(file)
	if path.Dir(file) != "wal" || !strings.HasSuffix(name, ".enc") {
		return walPosition{}, fmt.Errorf("WAL path %q must be wal/<segment>.enc", file)
	}
	match := walSegmentName.FindStringSubmatch(strings.TrimSuffix(name, ".enc"))
	if match == nil {
		return walPosition{}, fmt.Errorf("WAL file name %q is not a 24 character segment name", name)
	}
	values := [3]uint64{}
	for index := range values {
		value, err := strconv.ParseUint(match[index+1], 16, 32)
		if err != nil {
			return walPosition{}, err
		}
		values[index] = value
	}
	return walPosition{values[0], values[1], values[2]}, nil
}

func (p walPosition) name() string {
	return fmt.Sprintf("%08X%08X%08X", p.timeline, p.log, p.segment)
}

func (p walPosition) next(perLog uint64) walPosition {
	p.segment++
	if p.segment >= perLog {
		p.segment = 0
		p.log++
	}
	return p
}

func decodeStrict(data []byte, value any) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(value); err != nil {
		return err
	}
	var trailing any
	if decoder.Decode(&trailing) != io.EOF {
		return errors.New("exactly one JSON document is required")
	}
	return nil
}

func verifyDetachedSignature(data []byte, signaturePath, keyPath string) error {
	signatureData, err := boundedFile(signaturePath, 1024)
	if err != nil {
		return err
	}
	signature, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(signatureData)))
	if err != nil {
		return errors.New("invalid signature encoding")
	}
	key, err := readPublicKey(keyPath)
	if err != nil {
		return err
	}
	if !ed25519.Verify(key, data, signature) {
		return errors.New("signature verification failed")
	}
	return nil
}

func verifyBackupFile(directory string, file BackupFile) error {
	if !safeArchivePath(file.Path) {
		return fmt.Errorf("unsafe backup path %q", file.Path)
	}
	full, err := Within(directory, file.Path)
	if err != nil {
		return err
	}
	info, err := os.Lstat(full)
	if err != nil {
		return fmt.Errorf("backup file %s: %w", file.Path, err)
	}
	if !info.Mode().IsRegular() || info.Size() != file.Size {
		return fmt.Errorf("backup file %s has a different size or type than the manifest", file.Path)
	}
	hash, err := hashFile(full)
	if err != nil {
		return err
	}
	if hash != file.SHA256 {
		return fmt.Errorf("backup checksum mismatch: %s", file.Path)
	}
	return nil
}

// VerifyBackupSet proves a backup set is complete, encrypted, signed by the trusted site key and has an unbroken
// WAL chain from the base backup. It reads only. A passing result is evidence that the files are intact;
// only a restore on an isolated machine proves they are recoverable.
func VerifyBackupSet(directory, keyPath string, now time.Time) (BackupReport, error) {
	var report BackupReport
	manifestPath := filepath.Join(directory, BackupManifestName)
	data, err := boundedFile(manifestPath, 64<<20)
	if err != nil {
		return report, fmt.Errorf("backup manifest: %w", err)
	}
	if err = verifyDetachedSignature(data, manifestPath+".signature", keyPath); err != nil {
		return report, fmt.Errorf("backup manifest signature: %w", err)
	}
	var manifest BackupManifest
	if err = decodeStrict(data, &manifest); err != nil {
		return report, fmt.Errorf("backup manifest: %w", err)
	}
	if manifest.APIVersion != backupAPIVersion {
		return report, fmt.Errorf("backup apiVersion must be %s", backupAPIVersion)
	}
	if !manifest.Encrypted {
		return report, errors.New("backup is not encrypted: unencrypted backups are refused")
	}
	if strings.TrimSpace(manifest.EncryptionKeyRef) == "" {
		return report, errors.New("backup has no encryption key reference, so it cannot be decrypted")
	}
	if manifest.ID == "" || manifest.SourceMachineID == "" || manifest.Release == "" || manifest.SchemaVersion == "" || manifest.PostgresVersion == "" {
		return report, errors.New("backup manifest is missing its id, source machine, release, schema version or PostgreSQL version")
	}
	segmentBytes := manifest.WALSegmentBytes
	if segmentBytes <= 0 || segmentBytes > 1<<30 || segmentBytes&(segmentBytes-1) != 0 || (uint64(1)<<32)%uint64(segmentBytes) != 0 {
		return report, errors.New("WAL segment size must be a power of two that divides 4 GiB")
	}
	perLog := (uint64(1) << 32) / uint64(segmentBytes)
	if len(manifest.WAL) == 0 {
		return report, errors.New("backup has no WAL segments, so no recovery point after the base backup exists")
	}
	if len(manifest.WAL) > 1_000_000 {
		return report, errors.New("backup lists too many WAL segments")
	}
	if manifest.RecoveryPointTime.Before(manifest.CreatedAt) {
		return report, errors.New("recovery point is before the backup began")
	}
	start := walSegmentName.FindStringSubmatch(manifest.BaseStartSegment)
	if start == nil {
		return report, errors.New("base start segment is not a valid segment name")
	}
	first, err := parseWALPath(manifest.WAL[0].Path)
	if err != nil {
		return report, err
	}
	if first.name() != manifest.BaseStartSegment {
		return report, fmt.Errorf("WAL must start at the base backup start segment %s, it starts at %s", manifest.BaseStartSegment, first.name())
	}
	expected := first
	for index, file := range manifest.WAL {
		position, err := parseWALPath(file.Path)
		if err != nil {
			return report, err
		}
		if position.timeline != first.timeline {
			return report, fmt.Errorf("WAL segment %s is on a different timeline from the base backup", position.name())
		}
		if position != expected {
			return report, fmt.Errorf("gap in WAL chain: expected %s, found %s at entry %d", expected.name(), position.name(), index)
		}
		expected = expected.next(perLog)
	}
	var total int64
	if err = verifyBackupFile(directory, manifest.BaseBackup); err != nil {
		return report, err
	}
	total += manifest.BaseBackup.Size
	for _, file := range manifest.WAL {
		if err = verifyBackupFile(directory, file); err != nil {
			return report, err
		}
		total += file.Size
	}
	last, _ := parseWALPath(manifest.WAL[len(manifest.WAL)-1].Path)
	return BackupReport{
		ID: manifest.ID, SourceMachineID: manifest.SourceMachineID, Release: manifest.Release, SchemaVersion: manifest.SchemaVersion, PostgresVersion: manifest.PostgresVersion,
		CreatedAt: manifest.CreatedAt, AgeHours: now.Sub(manifest.CreatedAt).Hours(),
		FirstSegment: first.name(), LastSegment: last.name(), WALSegments: len(manifest.WAL),
		RecoveryPointTime: manifest.RecoveryPointTime, VerifiedAt: now, TotalBytes: total,
	}, nil
}

// BackupListEntry is one directory under a backup destination. Failed sets are listed with the reason.
type BackupListEntry struct {
	Name   string        `json:"name"`
	State  string        `json:"state"`
	Reason string        `json:"reason,omitempty"`
	Report *BackupReport `json:"report,omitempty"`
}

// ListBackupSets verifies every backup set under a destination. A set that fails is never hidden.
func ListBackupSets(parent, keyPath string, now time.Time) ([]BackupListEntry, error) {
	items, err := os.ReadDir(parent)
	if err != nil {
		return nil, err
	}
	entries := []BackupListEntry{}
	for _, item := range items {
		if !item.IsDir() {
			continue
		}
		report, err := VerifyBackupSet(filepath.Join(parent, item.Name()), keyPath, now)
		if err != nil {
			entries = append(entries, BackupListEntry{Name: item.Name(), State: "FAILED", Reason: err.Error()})
			continue
		}
		verified := report
		entries = append(entries, BackupListEntry{Name: item.Name(), State: "VERIFIED", Report: &verified})
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Name < entries[j].Name })
	return entries, nil
}
