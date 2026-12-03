package sedm

import (
	"bytes"
	"encoding/binary"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func compressedFixture(t *testing.T, name string, payload []byte) []byte {
	t.Helper()
	var output bytes.Buffer
	writer, err := NewBundleWriter(name, &output)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = writer.Write(payload); err != nil {
		t.Fatal(err)
	}
	if err = writer.Close(); err != nil {
		t.Fatal(err)
	}
	return output.Bytes()
}

func decodeFixture(input []byte) ([]byte, error) {
	reader, err := NewBundleReader(bytes.NewReader(input))
	if err != nil {
		return nil, err
	}
	defer reader.Close()
	return io.ReadAll(reader)
}

func TestBundleCodecFormatsRoundTripAndDeterminism(t *testing.T) {
	payload := bytes.Repeat([]byte("Medicuria synthetic offline payload\n"), 8192)
	for _, name := range []string{"medicuria-offline-bundle.tar.zst", "legacy.tar.gz", ""} {
		t.Run(name, func(t *testing.T) {
			first := compressedFixture(t, name, payload)
			second := compressedFixture(t, name, payload)
			if !bytes.Equal(first, second) {
				t.Fatal("identical bytes and pinned encoder options produced different frames")
			}
			decoded, err := decodeFixture(first)
			if err != nil {
				t.Fatal(err)
			}
			if !bytes.Equal(payload, decoded) {
				t.Fatal("compression round trip changed payload bytes")
			}
			if name == "legacy.tar.gz" {
				if !bytes.Equal(first[:2], []byte{0x1f, 0x8b}) {
					t.Fatal("legacy gzip format was not selected")
				}
			} else if !bytes.Equal(first[:4], []byte{0x28, 0xb5, 0x2f, 0xfd}) {
				t.Fatal("Zstandard format was not selected")
			}
		})
	}
}

func TestBundleCodecEmptyFramesRoundTrip(t *testing.T) {
	for _, name := range []string{"empty.tar.zst", "empty.tar.gz"} {
		encoded := compressedFixture(t, name, nil)
		decoded, err := decodeFixture(encoded)
		if err != nil || len(decoded) != 0 {
			t.Fatal("empty stream was not a valid framed archive", err)
		}
	}
}

func TestBundleCodecRefusesUnknownFormatsAndMissingHeaders(t *testing.T) {
	for _, name := range []string{"bundle.zip", "bundle.tar", "bundle.zst", "bundle.tar.zst.exe"} {
		if _, err := NewBundleWriter(name, io.Discard); err == nil {
			t.Fatal("unsupported output format accepted", name)
		}
	}
	if _, err := NewBundleWriter("bundle.tar.zst", nil); err == nil {
		t.Fatal("nil output accepted")
	}
	if _, err := NewBundleReader(nil); err == nil {
		t.Fatal("nil input accepted")
	}
	for _, data := range [][]byte{nil, {0x28, 0xb5, 0x2f}, []byte("PK\x03\x04zip"), []byte("plain text")} {
		if _, err := NewBundleReader(bytes.NewReader(data)); err == nil {
			t.Fatal("unknown or truncated header accepted")
		}
	}
}

func TestBundleCodecRejectsChecksumCorruptionAndTruncation(t *testing.T) {
	payload := []byte("synthetic checksum integrity fixture")
	for _, name := range []string{"integrity.tar.zst", "integrity.tar.gz"} {
		encoded := compressedFixture(t, name, payload)
		corrupt := append([]byte(nil), encoded...)
		// Both encoders include a checksum/footer. Damage it and consume to EOF.
		corrupt[len(corrupt)-1] ^= 0x80
		if _, err := decodeFixture(corrupt); err == nil {
			t.Fatal("corrupted frame checksum/footer accepted", name)
		}
		if _, err := decodeFixture(encoded[:len(encoded)-3]); err == nil {
			t.Fatal("truncated compression frame accepted", name)
		}
	}
}

func TestBundleCodecRejectsExcessiveZstandardWindowBeforeAllocation(t *testing.T) {
	// Standard Zstandard frame, nonsingle segment, no content-size field. A
	// 0x70 window descriptor requests 16 MiB, beyond the 8 MiB import policy.
	frame := []byte{0x28, 0xb5, 0x2f, 0xfd, 0x00, 0x70, 0x01, 0x00, 0x00}
	_, err := decodeFixture(frame)
	if err == nil || (!strings.Contains(strings.ToLower(err.Error()), "window") && !strings.Contains(strings.ToLower(err.Error()), "memory")) {
		t.Fatal("excessive frame window was not refused by decoder policy", err)
	}
}

func TestBundleCodecRejectsExcessiveSingleSegmentMemoryClaim(t *testing.T) {
	// A single-segment frame makes its declared content size the required
	// window. Advertising 1 TiB must fail before any such allocation is tried.
	frame := []byte{0x28, 0xb5, 0x2f, 0xfd, 0xe0}
	size := make([]byte, 8)
	binary.LittleEndian.PutUint64(size, 1<<40)
	frame = append(frame, size...)
	frame = append(frame, 0x01, 0x00, 0x00)
	if _, err := decodeFixture(frame); err == nil {
		t.Fatal("excessive memory/window claim accepted")
	}
}

type failingBundleWriter struct{}

func (failingBundleWriter) Write([]byte) (int, error) {
	return 0, errors.New("controlled output failure")
}

func TestBundleCodecPropagatesOutputFailures(t *testing.T) {
	for _, name := range []string{"failed.tar.zst", "failed.tar.gz"} {
		writer, err := NewBundleWriter(name, failingBundleWriter{})
		if err != nil {
			t.Fatal(err)
		}
		_, writeErr := writer.Write([]byte("synthetic fixture"))
		closeErr := writer.Close()
		if writeErr == nil && closeErr == nil {
			t.Fatal("failed output appeared successful", name)
		}
	}
}

func TestSignedZstandardBundleRoundTrip(t *testing.T) {
	root := t.TempDir()
	keys := t.TempDir()
	payload := []byte("Medicuria signed synthetic Zstandard package fixture")
	if err := os.WriteFile(filepath.Join(root, "payload.txt"), payload, 0600); err != nil {
		t.Fatal(err)
	}
	key := testRelease(t, root, keys)
	if err := os.Remove(filepath.Join(root, "medicuria-deployment-manifest.json")); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(filepath.Join(root, "medicuria-deployment-manifest.json.signature")); err != nil {
		t.Fatal(err)
	}
	bundle := filepath.Join(t.TempDir(), "medicuria-offline-bundle.tar.zst")
	if err := BuildBundle(root, bundle, key, "synthetic-zstandard-test"); err != nil {
		t.Fatal(err)
	}
	encoded, err := os.ReadFile(bundle)
	if err != nil {
		t.Fatal(err)
	}
	if len(encoded) < 4 || !bytes.Equal(encoded[:4], []byte{0x28, 0xb5, 0x2f, 0xfd}) {
		t.Fatal("signed .tar.zst distribution did not use Zstandard framing")
	}
	destination := filepath.Join(t.TempDir(), "imported")
	if err := ImportBundle(bundle, destination, filepath.Join(keys, "release-trust.pub")); err != nil {
		t.Fatal(err)
	}
	restored, err := os.ReadFile(filepath.Join(destination, "payload.txt"))
	if err != nil || !bytes.Equal(payload, restored) {
		t.Fatal("signed Zstandard import changed the verified payload", err)
	}
}
