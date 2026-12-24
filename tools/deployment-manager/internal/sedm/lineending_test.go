// Proves that a package with Windows line endings in a script is refused and binary files are left alone. Needs only the Go tools.

package sedm

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func buildFixture(t *testing.T, files map[string][]byte) error {
	t.Helper()
	root := t.TempDir()
	keys := t.TempDir()
	os.WriteFile(filepath.Join(root, "seed.txt"), []byte("seed\n"), 0600)
	key := testRelease(t, root, keys)
	os.Remove(filepath.Join(root, "medicuria-deployment-manifest.json"))
	os.Remove(filepath.Join(root, "medicuria-deployment-manifest.json.signature"))
	for name, data := range files {
		path := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	return BuildBundle(root, filepath.Join(t.TempDir(), "bundle.tar.gz"), key, "line-ending-fixture")
}

func TestBundleBuilderRefusesCRLFInScriptsAndConfiguration(t *testing.T) {
	for _, name := range []string{"install.sh", "chart/values.yaml", "db/V001__x.sql", "services/app.service", "tools/run.py", "docs/README.md"} {
		err := buildFixture(t, map[string][]byte{name: []byte("line one\r\nline two\r\n")})
		if err == nil {
			t.Fatalf("%s with CRLF line endings was packaged", name)
		}
		if !strings.Contains(err.Error(), name) || !strings.Contains(err.Error(), "LF") {
			t.Fatalf("the refusal must name the file and the LF rule, got %v", err)
		}
	}
}

func TestBundleBuilderAcceptsLFTextAndBinaryPayloadsWithCarriageReturns(t *testing.T) {
	err := buildFixture(t, map[string][]byte{
		"install.sh":      []byte("#!/bin/sh\nset -eu\n"),
		"images/base.tar": []byte("binary layer with \r\n bytes inside"),
		"notes/win.ps1":   []byte("Write-Host 'windows script'\r\n"),
		"a.txt":           []byte("lone \r carriage return is not a CRLF pair\n"),
	})
	if err != nil {
		t.Fatalf("LF text and binary payloads must be accepted: %v", err)
	}
}
