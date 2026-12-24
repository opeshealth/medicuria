// Checks one signed specialty package before a hospital considers it, and can store a review receipt in a private folder.
// It verifies the signature against a key that was supplied separately. A receipt is only evidence of the check: it installs and approves
// nothing.

package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
)

func revisionString(revision int) string { return strconv.Itoa(revision) }

// Operator-owned, flat local directory; no arbitrary archive extraction or
// network paths selected by a package. Parent directories must be trusted by
// the operator. Refuse symlink components and non-regular files.
func noSymlinks(path string) (string, error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	resolved, err := filepath.EvalSymlinks(abs)
	if err != nil {
		return "", err
	}
	if filepath.Clean(resolved) != filepath.Clean(abs) {
		return "", errors.New("symlink_path_refused")
	}
	return abs, nil
}
func directory(path string, private bool) (string, error) {
	abs, err := noSymlinks(path)
	if err != nil {
		return "", err
	}
	st, err := os.Lstat(abs)
	if err != nil || !st.IsDir() {
		return "", errors.New("directory_required")
	}
	if private && (runtime.GOOS != "linux" || st.Mode().Perm()&0077 != 0) {
		return "", errors.New("staging_requires_private_linux_directory")
	}
	return abs, nil
}
func within(parent, child string) bool {
	rel, err := filepath.Rel(parent, child)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(os.PathSeparator)) && !filepath.IsAbs(rel)
}
// readBounded reads a regular file within a size limit and refuses one that is exchanged or grows while it is read.
func readBounded(path string, limit int) ([]byte, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() < 1 || info.Size() > int64(limit) {
		return nil, errors.New("regular_bounded_file_required")
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	opened, err := f.Stat()
	if err != nil || !opened.Mode().IsRegular() || !os.SameFile(info, opened) {
		return nil, errors.New("file_changed_while_opening")
	}
	data, err := io.ReadAll(io.LimitReader(f, int64(limit)+1))
	if err != nil || !bounded(data, limit) || int64(len(data)) != opened.Size() {
		return nil, errors.New("file_size_changed_or_exceeded")
	}
	return data, nil
}
// readInput reads the three files of a release. One more file in the folder refuses it, because nothing signs that file.
func readInput(dir string) ([]byte, []byte, []byte, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, nil, nil, err
	}
	if len(entries) != 3 {
		return nil, nil, nil, errors.New("exactly_three_release_files_required")
	}
	for _, e := range entries {
		if e.Name() != manifestName && e.Name() != signatureName && e.Name() != definitionName {
			return nil, nil, nil, errors.New("unsigned_or_unexpected_file")
		}
	}
	manifest, err := readBounded(filepath.Join(dir, manifestName), maxManifest)
	if err != nil {
		return nil, nil, nil, err
	}
	sig, err := readBounded(filepath.Join(dir, signatureName), maxSignature)
	if err != nil {
		return nil, nil, nil, err
	}
	def, err := readBounded(filepath.Join(dir, definitionName), maxDefinition)
	if err != nil {
		return nil, nil, nil, err
	}
	return manifest, sig, def, nil
}

// Publish one deterministic receipt without overwriting anything. Atomic hard
// link creation handles concurrent submissions; an exact replay is harmless.
// The receipt remains review evidence, not an installed DB row. On a filesystem
// without these semantics, refuse; do not fall back to an unsafe direct write.
func stageReview(dir string, r verifiedReview) (string, error) {
	entry, ok := reviewCatalog[r.Review.PackageID]
	if !ok || r.Review.Revision != entry.Revision || r.Review.DefinitionSHA256 != entry.Digest || r.Review.Status != "SIGNATURE_VERIFIED_REVIEW_ONLY" || r.Review.ClinicalApproval != "NOT_GRANTED" || r.Review.Activation != "DENIED" || digest(r.Definition) != entry.Digest {
		return "", errors.New("review_receipt_not_validated")
	}
	b, err := json.MarshalIndent(r, "", "  ")
	if err != nil {
		return "", err
	}
	b = append(b, '\n')
	if len(b) > maxReceipt {
		return "", errors.New("receipt_size_limit")
	}
	final := filepath.Join(dir, r.Review.PackageID+"-r"+revisionString(entry.Revision)+".review.json")
	replay := func() (string, error) {
		st, err := os.Lstat(final)
		if err != nil || !st.Mode().IsRegular() || st.Mode().Perm()&0077 != 0 {
			return "", errors.New("existing_receipt_unavailable_or_unsafe")
		}
		prior, err := readBounded(final, maxReceipt)
		if err != nil || !bytes.Equal(prior, b) {
			return "", errors.New("review_revision_conflict")
		}
		return "REPLAY", syncDir(dir)
	}
	if _, err := os.Lstat(final); err == nil {
		return replay()
	} else if !os.IsNotExist(err) {
		return "", err
	}
	tmp, err := os.CreateTemp(dir, ".m17-review-*")
	if err != nil {
		return "", err
	}
	name := tmp.Name()
	defer os.Remove(name)
	defer tmp.Close()
	if _, err = tmp.Write(b); err == nil {
		err = tmp.Sync()
	}
	if err != nil {
		return "", err
	}
	if err = tmp.Close(); err != nil {
		return "", err
	}
	if err = os.Link(name, final); err != nil {
		if os.IsExist(err) {
			return replay()
		}
		return "", fmt.Errorf("atomic_stage_unavailable: %w", err)
	}
	if err = syncDir(dir); err != nil {
		return "", errors.New("stage_durability_unknown_retry_same_bytes")
	}
	return "CREATED", nil
}
func syncDir(dir string) error {
	d, e := os.Open(dir)
	if e != nil {
		return e
	}
	defer d.Close()
	return d.Sync()
}

type outcome struct {
	Review  reviewSummary `json:"review"`
	Staging string        `json:"staging"`
}

// run checks the package and, when asked, stores the receipt. Input, key and receipt folder must lie apart from each other.
func run(args []string, out io.Writer) error {
	f := flag.NewFlagSet("m17-package-review", flag.ContinueOnError)
	f.SetOutput(io.Discard)
	input := f.String("input", "", "directory with exactly one SEDM review artifact and its signed manifest")
	keyPath := f.String("trust-key", "", "independently provisioned SEDM Ed25519 PKIX PEM public key")
	fingerprint := f.String("trust-sha256", "", "independently recorded SHA-256 of key DER bytes")
	stage := f.String("stage", "", "optional existing private Linux review directory")
	if err := f.Parse(args); err != nil {
		return err
	}
	if f.NArg() != 0 || *input == "" || *keyPath == "" || !validDigest(*fingerprint) {
		return errors.New("input_trust_key_and_independent_pin_required")
	}
	in, err := directory(*input, false)
	if err != nil {
		return err
	}
	key, err := noSymlinks(*keyPath)
	if err != nil {
		return err
	}
	if within(in, key) {
		return errors.New("trust_key_must_be_external_to_input")
	}
	var dst string
	if *stage != "" {
		dst, err = directory(*stage, true)
		if err != nil {
			return err
		}
		if within(in, dst) || within(dst, in) || within(dst, key) {
			return errors.New("staging_input_and_trust_must_be_separate")
		}
	}
	keyBytes, err := readBounded(key, maxKey)
	if err != nil {
		return err
	}
	m, s, d, err := readInput(in)
	if err != nil {
		return err
	}
	r, err := verifyReview(m, s, d, keyBytes, *fingerprint)
	if err != nil {
		return err
	}
	state := "NOT_REQUESTED"
	if dst != "" {
		state, err = stageReview(dst, r)
		if err != nil {
			return err
		}
	}
	return json.NewEncoder(out).Encode(outcome{Review: r.Review, Staging: state})
}
func main() {
	if err := run(os.Args[1:], os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "M17 REVIEW REFUSED:", err)
		os.Exit(1)
	}
}
