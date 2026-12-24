// Proves that expired, weak and unreadable certificates are named, and that finding none is not reported as healthy. Needs only the Go
// tools.

package sedm

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"math/big"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

var certificateNow = time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC)

func writeCertificate(t *testing.T, directory, name string, notBefore, notAfter time.Time, rsaBits int) {
	t.Helper()
	template := &x509.Certificate{
		SerialNumber: big.NewInt(time.Now().UnixNano()),
		Subject:      pkix.Name{CommonName: name + ".medicuria.hospital"},
		NotBefore:    notBefore, NotAfter: notAfter,
		DNSNames: []string{name + ".medicuria.hospital"},
	}
	var der []byte
	if rsaBits > 0 {
		key, err := rsa.GenerateKey(rand.Reader, rsaBits)
		if err != nil {
			t.Fatal(err)
		}
		der, err = x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
		if err != nil {
			t.Fatal(err)
		}
	} else {
		key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		der, err = x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
		if err != nil {
			t.Fatal(err)
		}
	}
	data := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	if err := os.WriteFile(filepath.Join(directory, name+".crt"), data, 0600); err != nil {
		t.Fatal(err)
	}
}

func findingFor(findings []CertificateFinding, name string) CertificateFinding {
	for _, finding := range findings {
		if strings.HasPrefix(filepath.Base(finding.File), name) {
			return finding
		}
	}
	return CertificateFinding{}
}

func TestCertificateAuditClassifiesExpiryAndStrength(t *testing.T) {
	directory := t.TempDir()
	day := 24 * time.Hour
	writeCertificate(t, directory, "healthy", certificateNow.Add(-30*day), certificateNow.Add(300*day), 0)
	writeCertificate(t, directory, "soon", certificateNow.Add(-300*day), certificateNow.Add(10*day), 0)
	writeCertificate(t, directory, "expired", certificateNow.Add(-400*day), certificateNow.Add(-1*day), 0)
	writeCertificate(t, directory, "future", certificateNow.Add(2*day), certificateNow.Add(400*day), 0)
	writeCertificate(t, directory, "weak", certificateNow.Add(-30*day), certificateNow.Add(300*day), 1024)
	findings, err := AuditCertificates(directory, certificateNow)
	if err != nil {
		t.Fatal(err)
	}
	if len(findings) != 5 {
		t.Fatalf("every certificate must be reported, got %d", len(findings))
	}
	expect := map[string]string{"healthy": "OK", "soon": "EXPIRING", "expired": "EXPIRED", "future": "NOT_YET_VALID", "weak": "WEAK"}
	for name, state := range expect {
		if got := findingFor(findings, name).State; got != state {
			t.Fatalf("%s: expected %s, got %s", name, state, got)
		}
	}
	if days := findingFor(findings, "soon").DaysRemaining; days != 10 {
		t.Fatalf("days remaining must be counted from the audit time, got %d", days)
	}
	if findingFor(findings, "healthy").Subject != "healthy.medicuria.hospital" {
		t.Fatalf("subject must be reported")
	}
	if len(findingFor(findings, "weak").Problems) == 0 {
		t.Fatal("a weak key must say why")
	}
}

func TestCertificateAuditReportsUnreadableFilesAndPrivateKeyHygiene(t *testing.T) {
	directory := t.TempDir()
	os.WriteFile(filepath.Join(directory, "broken.pem"), []byte("not a certificate"), 0600)
	os.WriteFile(filepath.Join(directory, "notes.txt"), []byte("ignored"), 0600)
	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	der, _ := x509.MarshalPKCS8PrivateKey(key)
	bundle := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})
	os.WriteFile(filepath.Join(directory, "leaked.pem"), bundle, 0600)
	findings, err := AuditCertificates(directory, certificateNow)
	if err != nil {
		t.Fatal(err)
	}
	if findingFor(findings, "broken").State != "UNREADABLE" {
		t.Fatalf("a file that is not a certificate must be reported, got %+v", findings)
	}
	leaked := findingFor(findings, "leaked")
	if leaked.State != "PRIVATE_KEY_PRESENT" {
		t.Fatalf("private key material in a certificate directory must be flagged, got %+v", leaked)
	}
	for _, finding := range findings {
		if strings.Contains(strings.Join(finding.Problems, " "), string(bundle[:20])) {
			t.Fatal("key material must never be copied into the report")
		}
	}
	if findingFor(findings, "notes").File != "" {
		t.Fatal("files that are not certificates must be ignored")
	}
}

func TestWeakSignatureAlgorithms(t *testing.T) {
	for _, algorithm := range []x509.SignatureAlgorithm{x509.MD5WithRSA, x509.SHA1WithRSA, x509.ECDSAWithSHA1, x509.DSAWithSHA1} {
		if !weakSignature(algorithm) {
			t.Fatalf("%v must be treated as weak", algorithm)
		}
	}
	for _, algorithm := range []x509.SignatureAlgorithm{x509.SHA256WithRSA, x509.ECDSAWithSHA256, x509.PureEd25519} {
		if weakSignature(algorithm) {
			t.Fatalf("%v must not be treated as weak", algorithm)
		}
	}
}

func TestCertificateSummaryDecidesWhetherRenewalIsNeeded(t *testing.T) {
	findings := []CertificateFinding{{State: "OK"}, {State: "EXPIRING"}}
	if !CertificatesNeedAttention(findings) {
		t.Fatal("an expiring certificate needs attention")
	}
	if CertificatesNeedAttention([]CertificateFinding{{State: "OK"}}) {
		t.Fatal("healthy certificates need no action")
	}
	if !CertificatesNeedAttention(nil) {
		t.Fatal("finding no certificates at all must not be reported as healthy")
	}
}
