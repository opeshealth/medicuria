// Builds, imports and verifies the signed release package used to install without internet.
// Nothing is installed from bytes the trusted release key did not sign, and a private key can never be packed.

package sedm

import (
	"archive/tar"
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

type Artifact struct {
	Path       string `json:"path"`
	SHA256     string `json:"sha256"`
	Size       int64  `json:"size"`
	Executable bool   `json:"executable"`
}

type ReleaseManifest struct {
	APIVersion string     `json:"apiVersion"`
	Release    string     `json:"release"`
	Artifacts  []Artifact `json:"artifacts"`
}

func hashBytes(data []byte) string {
	hash := sha256.Sum256(data)
	return hex.EncodeToString(hash[:])
}

func hashFile(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	hash := sha256.New()
	if _, err = io.Copy(hash, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

// releaseExecutable finds programs and scripts by their first bytes too, because Windows does not keep the executable mark.
func releaseExecutable(path string, mode os.FileMode) (bool, error) {
	if mode.Perm()&0111 != 0 {
		return true, nil
	}
	file, err := os.Open(path)
	if err != nil {
		return false, err
	}
	defer file.Close()
	header := make([]byte, 4)
	count, err := io.ReadFull(file, header)
	if err != nil && err != io.EOF && err != io.ErrUnexpectedEOF {
		return false, err
	}
	header = header[:count]
	return bytes.HasPrefix(header, []byte{0x7f, 'E', 'L', 'F'}) || bytes.HasPrefix(header, []byte("#!")), nil
}

func readPublicKey(path string) (ed25519.PublicKey, error) {
	data, err := boundedFile(path, 16384)
	if err != nil {
		return nil, err
	}
	block, _ := pem.Decode(data)
	if block == nil || block.Type != "PUBLIC KEY" {
		return nil, errors.New("trusted Ed25519 public key must be PKIX PEM")
	}
	key, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return nil, err
	}
	publicKey, ok := key.(ed25519.PublicKey)
	if !ok {
		return nil, errors.New("only Ed25519 release keys are supported")
	}
	return publicKey, nil
}

// VerifyRelease checks the signature of the manifest first, then the size and fingerprint of every file it names.
func VerifyRelease(manifestPath, signaturePath, keyPath, root string) error {
	file, err := os.Open(manifestPath)
	if err != nil {
		return err
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, 16*1024*1024+1))
	if err != nil {
		return err
	}
	if len(data) > 16*1024*1024 {
		return errors.New("release manifest exceeds size limit")
	}
	signatureData, err := boundedFile(signaturePath, 1024)
	if err != nil {
		return err
	}
	signature, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(signatureData)))
	if err != nil {
		return errors.New("invalid release signature encoding")
	}
	key, err := readPublicKey(keyPath)
	if err != nil {
		return err
	}
	if !ed25519.Verify(key, data, signature) {
		return errors.New("release signature verification failed")
	}
	var manifest ReleaseManifest
	decoder := json.NewDecoder(strings.NewReader(string(data)))
	decoder.DisallowUnknownFields()
	if err = decoder.Decode(&manifest); err != nil {
		return err
	}
	var trailing any
	if decoder.Decode(&trailing) != io.EOF {
		return errors.New("release manifest must contain one JSON document")
	}
	if manifest.APIVersion != "deployment.medicuria.io/release-v1" || manifest.Release == "" || len(manifest.Artifacts) == 0 || len(manifest.Artifacts) > 50000 {
		return errors.New("invalid release manifest")
	}
	seen := map[string]bool{}
	var total int64
	for _, artifact := range manifest.Artifacts {
		if artifact.Size < 0 || artifact.Size > 64<<30 {
			return errors.New("release artifact exceeds its size limit")
		}
		total += artifact.Size
		if total > 64<<30 {
			return errors.New("release exceeds its total size limit")
		}
		if !safeArchivePath(artifact.Path) || seen[artifact.Path] {
			return errors.New("duplicate or unsafe artifact path")
		}
		seen[artifact.Path] = true
		path, err := Within(root, artifact.Path)
		if err != nil {
			return err
		}
		info, err := os.Lstat(path)
		if err != nil || !info.Mode().IsRegular() || info.Size() != artifact.Size {
			return errors.New("artifact size or file type mismatch")
		}
		hash, err := hashFile(path)
		if err != nil {
			return err
		}
		if hash != artifact.SHA256 {
			return fmt.Errorf("artifact checksum mismatch: %s", artifact.Path)
		}
	}
	return nil
}

func boundedFile(path string, limit int64) ([]byte, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > limit {
		return nil, errors.New("file exceeds its allowed size or type")
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, errors.New("file exceeds its allowed size")
	}
	return data, nil
}

// safeArchivePath refuses paths that leave the folder or that Windows reads as a device or another name.
func safeArchivePath(path string) bool {
	if path == "" || strings.Contains(path, "\\") || strings.Contains(path, ":") || strings.HasPrefix(path, "/") {
		return false
	}
	for _, part := range strings.Split(path, "/") {
		if part == "" || part == "." || part == ".." || strings.TrimRight(part, ". ") != part {
			return false
		}
		for _, character := range part {
			if character < 32 {
				return false
			}
		}
		base := strings.ToUpper(strings.SplitN(part, ".", 2)[0])
		if base == "CON" || base == "PRN" || base == "AUX" || base == "NUL" || base == "CONIN$" || base == "CONOUT$" || base == "CLOCK$" {
			return false
		}
		if len(base) == 4 && (strings.HasPrefix(base, "COM") || strings.HasPrefix(base, "LPT")) && base[3] >= '1' && base[3] <= '9' {
			return false
		}
		if strings.HasPrefix(base, "COM") || strings.HasPrefix(base, "LPT") {
			suffix := base[3:]
			if suffix == "¹" || suffix == "²" || suffix == "³" {
				return false
			}
		}
	}
	return true
}

// BuildBundle only packages reviewed release-directory files. Signing uses a PKCS8
// Ed25519 key supplied by the release authority, never a generated implicit trust root.
func BuildBundle(root, output, privateKeyPath, release string) error {
	root, err := filepath.Abs(root)
	if err != nil {
		return err
	}
	keyPath, err := filepath.EvalSymlinks(privateKeyPath)
	if err != nil {
		return err
	}
	resolvedRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		return err
	}
	if relative, err := filepath.Rel(resolvedRoot, keyPath); err == nil && relative != ".." && !strings.HasPrefix(relative, ".."+string(os.PathSeparator)) {
		return errors.New("signing key must be outside the bundle input directory")
	}
	output, err = filepath.Abs(output)
	if err != nil {
		return err
	}
	if relative, err := filepath.Rel(root, output); err == nil && relative != ".." && !strings.HasPrefix(relative, ".."+string(os.PathSeparator)) {
		return errors.New("bundle output must be outside its input directory")
	}
	keyData, err := boundedFile(privateKeyPath, 65536)
	if err != nil {
		return err
	}
	keyInfo, err := os.Stat(privateKeyPath)
	if err != nil {
		return err
	}
	block, _ := pem.Decode(keyData)
	if block == nil {
		return errors.New("signing key must be PKCS8 PEM")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return err
	}
	key, ok := parsed.(ed25519.PrivateKey)
	if !ok {
		return errors.New("only Ed25519 signing keys are supported")
	}
	manifest := ReleaseManifest{APIVersion: "deployment.medicuria.io/release-v1", Release: release}
	err = filepath.WalkDir(root, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if path == root {
			return nil
		}
		if entry.Type()&os.ModeSymlink != 0 {
			return errors.New("symlinks are forbidden in offline packages")
		}
		if entry.IsDir() {
			return nil
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() {
			return errors.New("only regular release files may be packaged")
		}
		if os.SameFile(keyInfo, info) {
			return errors.New("release input aliases the private signing key")
		}
		relative, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		relative = filepath.ToSlash(relative)
		if !safeArchivePath(relative) || strings.HasPrefix(entry.Name(), ".") || strings.HasSuffix(entry.Name(), ".key") || strings.HasSuffix(entry.Name(), ".pem") || strings.Contains(strings.ToLower(entry.Name()), "secret") {
			return errors.New("secret-like or hidden file refused in release input")
		}
		if relative == "medicuria-deployment-manifest.json" || relative == "medicuria-deployment-manifest.json.signature" {
			return errors.New("reserved bundle manifest name")
		}
		if err := refuseCRLF(relative, path); err != nil {
			return err
		}
		hash, err := hashFile(path)
		if err != nil {
			return err
		}
		executable, err := releaseExecutable(path, info.Mode())
		if err != nil {
			return err
		}
		manifest.Artifacts = append(manifest.Artifacts, Artifact{relative, hash, info.Size(), executable})
		if len(manifest.Artifacts) > 50000 {
			return errors.New("too many release artifacts")
		}
		return nil
	})
	if err != nil {
		return err
	}
	if len(manifest.Artifacts) == 0 {
		return errors.New("offline input directory is empty")
	}
	sort.Slice(manifest.Artifacts, func(i, j int) bool { return manifest.Artifacts[i].Path < manifest.Artifacts[j].Path })
	manifestData, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return err
	}
	signature := []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(key, manifestData)))
	file, err := os.OpenFile(output, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	complete := false
	createdSidecars := []string{}
	defer func() {
		file.Close()
		if !complete {
			os.Remove(output)
			for _, path := range createdSidecars {
				os.Remove(path)
			}
		}
	}()
	compressed, err := NewBundleWriter(output, file)
	if err != nil {
		return err
	}
	archive := tar.NewWriter(compressed)
	write := func(name string, data []byte) error {
		if err := archive.WriteHeader(&tar.Header{Name: name, Mode: 0600, Size: int64(len(data))}); err != nil {
			return err
		}
		_, err := archive.Write(data)
		return err
	}
	if err = write("medicuria-deployment-manifest.json", manifestData); err != nil {
		return err
	}
	if err = write("medicuria-deployment-manifest.json.signature", signature); err != nil {
		return err
	}
	for _, artifact := range manifest.Artifacts {
		if err = archive.WriteHeader(&tar.Header{Name: artifact.Path, Mode: 0600, Size: artifact.Size}); err != nil {
			return err
		}
		input, err := os.Open(filepath.Join(root, filepath.FromSlash(artifact.Path)))
		if err != nil {
			return err
		}
		hash := sha256.New()
		_, copyErr := io.Copy(archive, io.TeeReader(input, hash))
		input.Close()
		if copyErr != nil {
			return copyErr
		}
		if hex.EncodeToString(hash.Sum(nil)) != artifact.SHA256 {
			return errors.New("release input changed while packaging")
		}
	}
	if err = archive.Close(); err != nil {
		return err
	}
	if err = compressed.Close(); err != nil {
		return err
	}
	if err = file.Sync(); err != nil {
		return err
	}
	for path, data := range map[string][]byte{output + ".manifest.json": manifestData, output + ".signature": signature} {
		metadata, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return err
		}
		createdSidecars = append(createdSidecars, path)
		_, writeErr := metadata.Write(data)
		if writeErr == nil {
			writeErr = metadata.Sync()
		}
		closeErr := metadata.Close()
		if writeErr != nil {
			return writeErr
		}
		if closeErr != nil {
			return closeErr
		}
	}
	if err = syncDirectory(filepath.Dir(output)); err != nil {
		return err
	}
	complete = true
	return nil
}

// ImportBundle extracts into a fresh private staging directory, verifies all bytes
// and signature, rejects extra files, then atomically publishes the directory.
func ImportBundle(bundlePath, destination, keyPath string) error {
	if _, err := os.Lstat(destination); !os.IsNotExist(err) {
		return errors.New("offline import destination must not exist")
	}
	parent := filepath.Dir(destination)
	staging, err := os.MkdirTemp(parent, ".sedm-import-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(staging)
	file, err := os.Open(bundlePath)
	if err != nil {
		return err
	}
	defer file.Close()
	compressed, err := NewBundleReader(file)
	if err != nil {
		return err
	}
	defer compressed.Close()
	archive := tar.NewReader(compressed)
	manifestData, signatureData, declared, err := bundlePrelude(archive, keyPath)
	if err != nil {
		return err
	}
	for name, data := range map[string][]byte{"medicuria-deployment-manifest.json": manifestData, "medicuria-deployment-manifest.json.signature": signatureData} {
		out, err := os.OpenFile(filepath.Join(staging, name), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return err
		}
		_, writeErr := out.Write(data)
		if writeErr == nil {
			writeErr = out.Sync()
		}
		closeErr := out.Close()
		if writeErr != nil {
			return writeErr
		}
		if closeErr != nil {
			return closeErr
		}
	}
	seen := map[string]bool{"medicuria-deployment-manifest.json": true, "medicuria-deployment-manifest.json.signature": true}
	expected := map[string]Artifact{}
	for _, artifact := range declared.Artifacts {
		expected[artifact.Path] = artifact
	}
	var total int64
	for {
		header, err := archive.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
		if !safeArchivePath(header.Name) || seen[header.Name] || header.Typeflag != tar.TypeReg || header.Size < 0 {
			return errors.New("unsafe offline archive entry")
		}
		artifact, listed := expected[header.Name]
		if !listed || artifact.Size != header.Size {
			return errors.New("offline payload is absent from the authenticated manifest or has a wrong size")
		}
		seen[header.Name] = true
		total += header.Size
		if len(seen) > 50002 || total > 64<<30 {
			return errors.New("offline bundle exceeds extraction limits")
		}
		path := filepath.Join(staging, filepath.FromSlash(header.Name))
		if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return err
		}
		out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return err
		}
		_, copyErr := io.Copy(out, archive)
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
	padding, err := io.ReadAll(io.LimitReader(compressed, 64*1024+1))
	if err != nil {
		return errors.New("offline compression integrity verification failed")
	}
	if len(padding) > 64*1024 {
		return errors.New("offline package has excessive trailing data")
	}
	for _, value := range padding {
		if value != 0 {
			return errors.New("offline package has unexpected trailing data")
		}
	}
	manifestPath := filepath.Join(staging, "medicuria-deployment-manifest.json")
	if err = VerifyRelease(manifestPath, manifestPath+".signature", keyPath, staging); err != nil {
		return err
	}
	data, _ := os.ReadFile(manifestPath)
	var manifest ReleaseManifest
	if err = json.Unmarshal(data, &manifest); err != nil {
		return err
	}
	if len(seen) != len(manifest.Artifacts)+2 {
		return errors.New("offline archive contains unsigned files")
	}
	for _, artifact := range manifest.Artifacts {
		mode := os.FileMode(0600)
		if artifact.Executable {
			mode = 0700
		}
		if err = os.Chmod(filepath.Join(staging, filepath.FromSlash(artifact.Path)), mode); err != nil {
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

// The authenticated manifest is always first. Unsigned package payloads are
// rejected before extraction, avoiding untrusted writes proportional to payload size.
func bundlePrelude(archive *tar.Reader, keyPath string) ([]byte, []byte, ReleaseManifest, error) {
	var manifest ReleaseManifest
	read := func(name string, limit int64) ([]byte, error) {
		header, err := archive.Next()
		if err != nil {
			return nil, err
		}
		if header.Name != name || header.Typeflag != tar.TypeReg || header.Size < 0 || header.Size > limit {
			return nil, errors.New("offline package must begin with a bounded signed manifest")
		}
		return io.ReadAll(io.LimitReader(archive, limit+1))
	}
	data, err := read("medicuria-deployment-manifest.json", 16<<20)
	if err != nil {
		return nil, nil, manifest, err
	}
	signatureData, err := read("medicuria-deployment-manifest.json.signature", 1024)
	if err != nil {
		return nil, nil, manifest, err
	}
	signature, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(signatureData)))
	if err != nil {
		return nil, nil, manifest, errors.New("invalid offline signature")
	}
	public, err := readPublicKey(keyPath)
	if err != nil {
		return nil, nil, manifest, err
	}
	if !ed25519.Verify(public, data, signature) {
		return nil, nil, manifest, errors.New("offline signature verification failed before payload extraction")
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err = decoder.Decode(&manifest); err != nil {
		return nil, nil, manifest, err
	}
	if manifest.APIVersion != "deployment.medicuria.io/release-v1" || manifest.Release == "" || len(manifest.Artifacts) == 0 || len(manifest.Artifacts) > 50000 {
		return nil, nil, manifest, errors.New("invalid authenticated offline manifest")
	}
	seen := map[string]bool{}
	var total int64
	for _, artifact := range manifest.Artifacts {
		if !safeArchivePath(artifact.Path) || seen[artifact.Path] || artifact.Size < 0 || artifact.Size > 64<<30 {
			return nil, nil, manifest, errors.New("invalid authenticated artifact")
		}
		seen[artifact.Path] = true
		total += artifact.Size
		if total > 64<<30 {
			return nil, nil, manifest, errors.New("authenticated offline bundle exceeds size limit")
		}
	}
	return data, signatureData, manifest, nil
}
