// Copies the verified release to a private folder, so that an installation never runs from files that can still change.

package sedm

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
)

// snapshotRelease creates a private, verified execution tree. Helm never reads
// the mutable checkout after this boundary. Interrupted copies remain unpublished.
func snapshotRelease(root, destination, trustKey string) error {
	if info, err := os.Lstat(destination); err == nil {
		if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return errors.New("release snapshot destination is not a private directory")
		}
		manifest := filepath.Join(destination, "medicuria-deployment-manifest.json")
		return VerifyRelease(manifest, manifest+".signature", trustKey, destination)
	} else if !os.IsNotExist(err) {
		return err
	}
	manifestPath := filepath.Join(root, "medicuria-deployment-manifest.json")
	if err := VerifyRelease(manifestPath, manifestPath+".signature", trustKey, root); err != nil {
		return err
	}
	manifestData, err := boundedFile(manifestPath, 16<<20)
	if err != nil {
		return err
	}
	var manifest ReleaseManifest
	if err = json.Unmarshal(manifestData, &manifest); err != nil {
		return err
	}
	parent := filepath.Dir(destination)
	if err = os.MkdirAll(parent, 0700); err != nil {
		return err
	}
	staging, err := os.MkdirTemp(parent, ".snapshot-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(staging)
	paths := []string{"medicuria-deployment-manifest.json", "medicuria-deployment-manifest.json.signature"}
	signatureData, err := boundedFile(manifestPath+".signature", 1024)
	if err != nil {
		return err
	}
	expected := map[string]Artifact{
		"medicuria-deployment-manifest.json":           {Path: "medicuria-deployment-manifest.json", Size: int64(len(manifestData)), SHA256: hashBytes(manifestData)},
		"medicuria-deployment-manifest.json.signature": {Path: "medicuria-deployment-manifest.json.signature", Size: int64(len(signatureData)), SHA256: hashBytes(signatureData)},
	}
	for _, artifact := range manifest.Artifacts {
		paths = append(paths, artifact.Path)
		expected[artifact.Path] = artifact
	}
	for _, path := range paths {
		if !safeArchivePath(path) {
			return errors.New("unsafe release snapshot path")
		}
		inputPath, err := Within(root, path)
		if err != nil {
			return err
		}
		info, err := os.Lstat(inputPath)
		if err != nil || !info.Mode().IsRegular() {
			return errors.New("invalid release snapshot input")
		}
		outPath := filepath.Join(staging, filepath.FromSlash(path))
		if err = os.MkdirAll(filepath.Dir(outPath), 0700); err != nil {
			return err
		}
		input, err := os.Open(inputPath)
		if err != nil {
			return err
		}
		opened, err := input.Stat()
		artifact := expected[path]
		if err != nil || !opened.Mode().IsRegular() || !os.SameFile(info, opened) || opened.Size() != artifact.Size {
			input.Close()
			return errors.New("snapshot input changed identity or signed size")
		}
		out, err := os.OpenFile(outPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			input.Close()
			return err
		}
		hash := sha256.New()
		copied, copyErr := io.Copy(io.MultiWriter(out, hash), io.LimitReader(input, artifact.Size+1))
		input.Close()
		if copyErr == nil && (copied != artifact.Size || hex.EncodeToString(hash.Sum(nil)) != artifact.SHA256) {
			copyErr = errors.New("snapshot input changed while copying")
		}
		if copyErr == nil {
			copyErr = out.Sync()
		}
		closeErr := out.Close()
		if copyErr != nil {
			return copyErr
		}
		if closeErr != nil {
			return closeErr
		}
	}
	snapshotManifest := filepath.Join(staging, "medicuria-deployment-manifest.json")
	if err = VerifyRelease(snapshotManifest, snapshotManifest+".signature", trustKey, staging); err != nil {
		return err
	}
	// Read-only files prevent ordinary accidental edits after verification. The
	// administrator controlling the private state directory remains a trust boundary.
	executablePaths := map[string]bool{}
	for _, artifact := range manifest.Artifacts {
		executablePaths[artifact.Path] = artifact.Executable
	}
	for _, path := range paths {
		mode := os.FileMode(0400)
		if executablePaths[path] {
			mode = 0500
		}
		if err = os.Chmod(filepath.Join(staging, filepath.FromSlash(path)), mode); err != nil {
			return err
		}
	}
	if err = syncDirectory(staging); err != nil {
		return err
	}
	if err = os.Rename(staging, destination); err != nil {
		return err
	}
	return syncDirectory(parent)
}
