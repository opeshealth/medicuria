// Proves that every changed package, signature or key is refused, and that a receipt is written once even when two runs start together.
// Needs only the Go tools.

package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

type signingFixture struct {
	private   ed25519.PrivateKey
	publicPEM []byte
	pin       string
}

func signer(t *testing.T) signingFixture {
	t.Helper()
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKIXPublicKey(pub)
	if err != nil {
		t.Fatal(err)
	}
	return signingFixture{priv, pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}), digest(der)}
}
func (s signingFixture) sign(b []byte) []byte {
	return []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(s.private, b)))
}
func draft(t *testing.T, id string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "registers", "m17-package-drafts-v1", id+"-r"+revisionString(reviewCatalog[id].Revision)+".json"))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// Same field order and JSON representation as SEDM ReleaseManifest / Artifact.
// This is envelope interoperability evidence, not a run of the entire SEDM CLI.
type artifactFixture struct {
	Path       string `json:"path"`
	SHA256     string `json:"sha256"`
	Size       int    `json:"size"`
	Executable bool   `json:"executable"`
}
type manifestFixture struct {
	APIVersion string            `json:"apiVersion"`
	Release    string            `json:"release"`
	Artifacts  []artifactFixture `json:"artifacts"`
}

func manifestFor(t *testing.T, id string, d []byte) []byte {
	t.Helper()
	m := manifestFixture{"deployment.medicuria.io/release-v1", strings.ToLower(id) + "-r" + revisionString(reviewCatalog[id].Revision), []artifactFixture{{definitionName, digest(d), len(d), false}}}
	b, e := json.MarshalIndent(m, "", "  ")
	if e != nil {
		t.Fatal(e)
	}
	return b
}
func good(t *testing.T, id string, s signingFixture) ([]byte, []byte, []byte, verifiedReview) {
	t.Helper()
	d := draft(t, id)
	m := manifestFor(t, id, d)
	sig := s.sign(m)
	r, e := verifyReview(m, sig, d, s.publicPEM, s.pin)
	if e != nil {
		t.Fatal(e)
	}
	return m, sig, d, r
}
func requireRefusal(t *testing.T, m, sig, d, k []byte, pin string) {
	t.Helper()
	r, err := verifyReview(m, sig, d, k, pin)
	if err == nil || r.Review.Status != "" {
		t.Fatal("invalid input accepted")
	}
}

func TestAllTwentyDrafts(t *testing.T) {
	s := signer(t)
	if len(reviewCatalog) != 20 {
		t.Fatal("catalog count")
	}
	total := 0
	for id, e := range reviewCatalog {
		t.Run(id, func(t *testing.T) {
			m, sig, d, r := good(t, id, s)
			if r.Review.PackageID != id || r.Review.PackageCode != e.Code || r.Review.Revision != e.Revision || r.Review.Predecessor != e.Predecessor || r.Review.DefinitionSHA256 != digest(d) || r.Review.ReleaseManifestSHA256 != digest(m) || r.Review.SignerFingerprint != s.pin || r.Review.Status != "SIGNATURE_VERIFIED_REVIEW_ONLY" || r.Review.ClinicalApproval != "NOT_GRANTED" || r.Review.Activation != "DENIED" {
				t.Fatal("unsafe review metadata")
			}
			if !bytes.Equal(r.Manifest, m) || !bytes.Equal(r.Signature, sig) || !bytes.Equal(r.Definition, d) {
				t.Fatal("signed bytes not preserved")
			}
			total += r.Review.FieldGroups
		})
	}
	if total != 381 {
		t.Fatal("field group count")
	}
}
func TestEveryChangedDraftRefusedEvenWithTrustedSignature(t *testing.T) {
	s := signer(t)
	for id := range reviewCatalog {
		t.Run(id, func(t *testing.T) {
			d := append(draft(t, id), ' ')
			m := manifestFor(t, id, d)
			requireRefusal(t, m, s.sign(m), d, s.publicPEM, s.pin)
		})
	}
}
func TestSignedManifestRefusals(t *testing.T) {
	s := signer(t)
	m, _, d, _ := good(t, "M17-P09", s)
	ms := string(m)
	cases := map[string]string{
		"duplicate_root":     strings.Replace(ms, `"release":`, `"release":"m17-p09-r1","release":`, 1),
		"duplicate_artifact": strings.Replace(ms, `"size":`, `"size":0,"size":`, 1),
		"unknown_root":       strings.Replace(ms, `"release":`, `"activate":true,"release":`, 1),
		"unknown_artifact":   strings.Replace(ms, `"executable":`, `"script":"x","executable":`, 1),
		"case_alias":         strings.Replace(ms, `"release":`, `"Release":`, 1),
		"wrong_schema":       strings.Replace(ms, "deployment.medicuria.io/release-v1", "deployment.medicuria.io/release-v2", 1),
		"missing_version":    strings.Replace(ms, `"apiVersion": "deployment.medicuria.io/release-v1",`, "", 1),
		"wrong_release":      strings.Replace(ms, "m17-p09-r1", "m17-p10-r1", 1),
		"future_revision":    strings.Replace(ms, "m17-p09-r1", "m17-p09-r2", 1),
		"rollback_revision":  strings.Replace(ms, "m17-p09-r1", "m17-p09-r0", 1),
		"wrong_path":         strings.Replace(ms, definitionName, "../"+definitionName, 1),
		"absolute_path":      strings.Replace(ms, definitionName, "/"+definitionName, 1),
		"windows_path":       strings.Replace(ms, definitionName, `C:\\`+definitionName, 1),
		"executable":         strings.Replace(ms, `"executable": false`, `"executable": true`, 1),
		"null_exec":          strings.Replace(ms, `"executable": false`, `"executable": null`, 1),
		"string_exec":        strings.Replace(ms, `"executable": false`, `"executable": "false"`, 1),
		"wrong_hash":         strings.Replace(ms, digest(d), strings.Repeat("a", 64), 1),
		"bad_hash_case":      strings.Replace(ms, digest(d), strings.ToUpper(digest(d)), 1),
		"wrong_size":         strings.Replace(ms, `"size": `+revisionString(len(d)), `"size": 1`, 1),
		"float_size":         strings.Replace(ms, `"size": `+revisionString(len(d)), `"size": `+revisionString(len(d))+".0", 1),
		"missing_artifacts":  strings.Replace(ms, `"artifacts":`, `"items":`, 1),
		"null_artifacts":     `{"apiVersion":"deployment.medicuria.io/release-v1","release":"m17-p09-r1","artifacts":null}`,
		"empty_artifacts":    `{"apiVersion":"deployment.medicuria.io/release-v1","release":"m17-p09-r1","artifacts":[]}`,
		"extra_artifact":     strings.Replace(ms, `"artifacts": [`, `"artifacts": [{"path":"extra","size":1,"sha256":"x","executable":false},`, 1),
		"trailing_document":  ms + `{}`,
		"invalid_utf8":       ms + string([]byte{0xff}),
		"oversize_manifest":  ms + strings.Repeat(" ", maxManifest),
	}
	for name, b := range cases {
		t.Run(name, func(t *testing.T) {
			if b == ms {
				t.Fatal("test mutation failed")
			}
			raw := []byte(b)
			requireRefusal(t, raw, s.sign(raw), d, s.publicPEM, s.pin)
		})
	}
}
func TestTrustAndSignatureRefusals(t *testing.T) {
	s := signer(t)
	other := signer(t)
	m, sig, d, _ := good(t, "M17-P01", s)
	rkey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKIXPublicKey(&rkey.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	rsaPEM := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})
	privDER, err := x509.MarshalPKCS8PrivateKey(s.private)
	if err != nil {
		t.Fatal(err)
	}
	tests := []struct {
		name         string
		m, sig, d, k []byte
		pin          string
	}{
		{"wrong_key", m, sig, d, other.publicPEM, other.pin},
		{"wrong_pin", m, sig, d, s.publicPEM, other.pin},
		{"empty_pin", m, sig, d, s.publicPEM, ""},
		{"upper_pin", m, sig, d, s.publicPEM, strings.ToUpper(s.pin)},
		{"rsa_key", m, sig, d, rsaPEM, digest(der)},
		{"private_key", m, sig, d, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: privDER}), digest(privDER)},
		{"key_chain", m, sig, d, append(bytes.Clone(s.publicPEM), other.publicPEM...), s.pin},
		{"key_prefix", m, sig, d, append([]byte("garbage\n"), s.publicPEM...), s.pin},
		{"missing_sig", m, nil, d, s.publicPEM, s.pin},
		{"short_sig", m, []byte("AAAA"), d, s.publicPEM, s.pin},
		{"invalid_b64", m, []byte("not-base64!"), d, s.publicPEM, s.pin},
		{"modified_signature", m, other.sign(m), d, s.publicPEM, s.pin},
		{"changed_manifest", append(bytes.Clone(m), ' '), sig, d, s.publicPEM, s.pin},
		{"changed_definition", m, sig, append(bytes.Clone(d), ' '), s.publicPEM, s.pin},
		{"overlong_definition", m, sig, bytes.Repeat([]byte("x"), maxDefinition+1), s.publicPEM, s.pin},
		{"oversize_key", m, sig, d, bytes.Repeat([]byte("x"), maxKey+1), s.pin},
		{"oversize_signature", m, bytes.Repeat([]byte("x"), maxSignature+1), d, s.publicPEM, s.pin},
	}
	for _, c := range tests {
		t.Run(c.name, func(t *testing.T) { requireRefusal(t, c.m, c.sig, c.d, c.k, c.pin) })
	}
}
func TestStageAtomicReplayAndConflicts(t *testing.T) {
	s := signer(t)
	_, _, _, r := good(t, "M17-P09", s)
	dir := t.TempDir()
	t.Run("concurrent_identical", func(t *testing.T) {
		var wg sync.WaitGroup
		states := make(chan string, 16)
		errors := make(chan error, 16)
		for i := 0; i < 16; i++ {
			wg.Add(1)
			go func() { defer wg.Done(); v, e := stageReview(dir, r); states <- v; errors <- e }()
		}
		wg.Wait()
		close(states)
		close(errors)
		created, replays := 0, 0
		for e := range errors {
			if e != nil {
				t.Fatal(e)
			}
		}
		for state := range states {
			if state == "CREATED" {
				created++
			} else if state == "REPLAY" {
				replays++
			}
		}
		if created != 1 || replays != 15 {
			t.Fatalf("created %d replay %d", created, replays)
		}
	})
	path := filepath.Join(dir, "M17-P09-r1.review.json")
	t.Run("exact_evidence", func(t *testing.T) {
		b, e := os.ReadFile(path)
		if e != nil {
			t.Fatal(e)
		}
		var stored verifiedReview
		if json.Unmarshal(b, &stored) != nil {
			t.Fatal("receipt decode")
		}
		if !bytes.Equal(stored.Manifest, r.Manifest) || !bytes.Equal(stored.Signature, r.Signature) || !bytes.Equal(stored.Definition, r.Definition) {
			t.Fatal("evidence bytes changed")
		}
		if _, e = verifyReview(stored.Manifest, stored.Signature, stored.Definition, s.publicPEM, s.pin); e != nil {
			t.Fatal(e)
		}
		info, _ := os.Stat(path)
		if info.Mode().Perm()&0077 != 0 {
			t.Fatal("receipt permissions")
		}
	})
	t.Run("different_signed_envelope", func(t *testing.T) {
		other := signer(t)
		_, _, _, r2 := good(t, "M17-P09", other)
		before, _ := os.ReadFile(path)
		if _, e := stageReview(dir, r2); e == nil {
			t.Fatal("conflicting revision overwritten")
		}
		after, _ := os.ReadFile(path)
		if !bytes.Equal(before, after) {
			t.Fatal("changed original")
		}
	})
	t.Run("corrupt_receipt", func(t *testing.T) {
		if e := os.WriteFile(path, []byte("bad"), 0600); e != nil {
			t.Fatal(e)
		}
		if _, e := stageReview(dir, r); e == nil {
			t.Fatal("corrupted receipt overwritten")
		}
	})
	t.Run("symlink_receipt", func(t *testing.T) {
		os.Remove(path)
		target := filepath.Join(dir, "unrelated")
		os.WriteFile(target, []byte("untouched"), 0600)
		if e := os.Symlink(target, path); e != nil {
			t.Fatal(e)
		}
		if _, e := stageReview(dir, r); e == nil {
			t.Fatal("symlink receipt accepted")
		}
		b, _ := os.ReadFile(target)
		if string(b) != "untouched" {
			t.Fatal("target changed")
		}
	})
}
func TestCLIReviewAndRefusal(t *testing.T) {
	s := signer(t)
	m, sig, d, _ := good(t, "M17-P11", s)
	setup := func(t *testing.T) (string, string, string, []string) {
		t.Helper()
		root := t.TempDir()
		in := filepath.Join(root, "input")
		stage := filepath.Join(root, "review")
		os.Mkdir(in, 0700)
		os.Mkdir(stage, 0700)
		for n, b := range map[string][]byte{manifestName: m, signatureName: sig, definitionName: d} {
			if e := os.WriteFile(filepath.Join(in, n), b, 0600); e != nil {
				t.Fatal(e)
			}
		}
		key := filepath.Join(root, "release.pub")
		os.WriteFile(key, s.publicPEM, 0600)
		return in, key, stage, []string{"--input", in, "--trust-key", key, "--trust-sha256", s.pin, "--stage", stage}
	}
	t.Run("verify_only", func(t *testing.T) {
		_, _, stage, args := setup(t)
		var out bytes.Buffer
		if e := run(args[:len(args)-2], &out); e != nil {
			t.Fatal(e)
		}
		var v outcome
		if e := json.Unmarshal(out.Bytes(), &v); e != nil || v.Staging != "NOT_REQUESTED" || v.Review.Activation != "DENIED" {
			t.Fatal("incorrect verify outcome")
		}
		files, _ := os.ReadDir(stage)
		if len(files) != 0 {
			t.Fatal("unexpected write")
		}
	})
	t.Run("create_then_replay", func(t *testing.T) {
		_, _, _, args := setup(t)
		var out bytes.Buffer
		for _, state := range []string{"CREATED", "REPLAY"} {
			out.Reset()
			if e := run(args, &out); e != nil {
				t.Fatal(e)
			}
			var v outcome
			if e := json.Unmarshal(out.Bytes(), &v); e != nil || v.Staging != state || v.Review.ClinicalApproval != "NOT_GRANTED" {
				t.Fatal("wrong CLI state")
			}
		}
	})
	for _, name := range []string{"unsigned_extra_file", "symlink_artifact", "bad_signature", "trust_key_inside_input", "stage_inside_input", "unsafe_stage_permissions", "symlink_input_directory", "oversized_artifact", "missing_signature", "invalid_trust_pin"} {
		t.Run(name, func(t *testing.T) {
			in, key, stage, args := setup(t)
			switch name {
			case "unsigned_extra_file":
				os.WriteFile(filepath.Join(in, "extra.txt"), []byte("x"), 0600)
			case "symlink_artifact":
				os.Remove(filepath.Join(in, definitionName))
				os.Symlink(key, filepath.Join(in, definitionName))
			case "bad_signature":
				os.WriteFile(filepath.Join(in, signatureName), []byte("bad"), 0600)
			case "trust_key_inside_input":
				p := filepath.Join(in, "trust.pub")
				os.WriteFile(p, s.publicPEM, 0600)
				args[3] = p
			case "stage_inside_input":
				p := filepath.Join(in, "stage")
				os.Mkdir(p, 0700)
				args[7] = p
			case "unsafe_stage_permissions":
				os.Chmod(stage, 0755)
			case "symlink_input_directory":
				p := filepath.Join(filepath.Dir(in), "alias")
				os.Symlink(in, p)
				args[1] = p
			case "oversized_artifact":
				os.WriteFile(filepath.Join(in, definitionName), bytes.Repeat([]byte("x"), maxDefinition+1), 0600)
			case "missing_signature":
				os.Remove(filepath.Join(in, signatureName))
			case "invalid_trust_pin":
				args[5] = strings.Repeat("a", 64)
			}
			var out bytes.Buffer
			if e := run(args, &out); e == nil || out.Len() != 0 {
				t.Fatal("refusal not enforced")
			}
			files, _ := os.ReadDir(stage)
			if len(files) != 0 {
				t.Fatal("failed verification left staging artifacts")
			}
		})
	}
}
