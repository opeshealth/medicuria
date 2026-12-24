// Reads the certificates of an installation and says which expire soon, are weak, or lie beside a private key.
// It reads only and never copies key material into its report.

package sedm

import (
	"crypto/ecdsa"
	"crypto/rsa"
	"crypto/x509"
	"encoding/pem"
	"fmt"
	"io/fs"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// CertificateExpiryWarning is how many days before expiry a certificate is reported as needing renewal.
const CertificateExpiryWarning = 30

type CertificateFinding struct {
	File          string    `json:"file"`
	Subject       string    `json:"subject,omitempty"`
	NotAfter      time.Time `json:"notAfter,omitempty"`
	DaysRemaining int       `json:"daysRemaining"`
	State         string    `json:"state"`
	Problems      []string  `json:"problems,omitempty"`
}

func weakSignature(algorithm x509.SignatureAlgorithm) bool {
	switch algorithm {
	case x509.MD2WithRSA, x509.MD5WithRSA, x509.SHA1WithRSA, x509.ECDSAWithSHA1, x509.DSAWithSHA1:
		return true
	}
	return false
}

var certificateExtensions = map[string]bool{".crt": true, ".pem": true, ".cer": true}

// AuditCertificates reads certificates under a directory and reports expiry, validity window and strength.
// It reads only. It never copies key material into the report: a private key found in a certificate
// directory is flagged by name alone.
func AuditCertificates(directory string, now time.Time) ([]CertificateFinding, error) {
	findings := []CertificateFinding{}
	count := 0
	err := filepath.WalkDir(directory, func(file string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() || !certificateExtensions[strings.ToLower(filepath.Ext(file))] {
			return nil
		}
		if entry.Type()&fs.ModeSymlink != 0 {
			return nil
		}
		count++
		if count > 1000 {
			return fmt.Errorf("more than 1000 certificate files under %s", directory)
		}
		relative, _ := filepath.Rel(directory, file)
		data, err := boundedFile(file, 1<<20)
		if err != nil {
			findings = append(findings, CertificateFinding{File: relative, State: "UNREADABLE", Problems: []string{err.Error()}})
			return nil
		}
		findings = append(findings, auditCertificateFile(relative, data, now)...)
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Slice(findings, func(i, j int) bool { return findings[i].File < findings[j].File })
	return findings, nil
}

// auditCertificateFile judges every certificate in one file. The worst finding names the state; a private key beside it outranks all.
func auditCertificateFile(name string, data []byte, now time.Time) []CertificateFinding {
	var certificates []*x509.Certificate
	privateKey := false
	var parseProblems []string
	rest := data
	for {
		var block *pem.Block
		block, rest = pem.Decode(rest)
		if block == nil {
			break
		}
		switch {
		case strings.Contains(block.Type, "PRIVATE KEY"):
			privateKey = true
		case block.Type == "CERTIFICATE":
			certificate, err := x509.ParseCertificate(block.Bytes)
			if err != nil {
				parseProblems = append(parseProblems, "a certificate block could not be parsed")
				continue
			}
			certificates = append(certificates, certificate)
		}
	}
	if len(certificates) == 0 {
		if privateKey {
			return []CertificateFinding{{File: name, State: "PRIVATE_KEY_PRESENT", Problems: []string{"the file holds private key material and no certificate: keep keys out of certificate directories"}}}
		}
		return []CertificateFinding{{File: name, State: "UNREADABLE", Problems: append(parseProblems, "no certificate found in the file")}}
	}
	findings := make([]CertificateFinding, 0, len(certificates))
	for _, certificate := range certificates {
		finding := CertificateFinding{File: name, Subject: certificate.Subject.CommonName, NotAfter: certificate.NotAfter}
		finding.DaysRemaining = int(certificate.NotAfter.Sub(now).Hours() / 24)
		finding.State = "OK"
		if weakSignature(certificate.SignatureAlgorithm) {
			finding.Problems = append(finding.Problems, "weak signature algorithm "+certificate.SignatureAlgorithm.String())
			finding.State = "WEAK"
		}
		switch key := certificate.PublicKey.(type) {
		case *rsa.PublicKey:
			if key.N.BitLen() < 2048 {
				finding.Problems = append(finding.Problems, fmt.Sprintf("RSA key of %d bits is below the 2048 bit minimum", key.N.BitLen()))
				finding.State = "WEAK"
			}
		case *ecdsa.PublicKey:
			if key.Curve.Params().BitSize < 256 {
				finding.Problems = append(finding.Problems, "elliptic curve is smaller than P-256")
				finding.State = "WEAK"
			}
		}
		if finding.State == "OK" && finding.DaysRemaining <= CertificateExpiryWarning {
			finding.State = "EXPIRING"
			finding.Problems = append(finding.Problems, fmt.Sprintf("expires in %d days", finding.DaysRemaining))
		}
		if now.Before(certificate.NotBefore) {
			finding.State = "NOT_YET_VALID"
			finding.Problems = append(finding.Problems, "not valid until "+certificate.NotBefore.UTC().Format(time.RFC3339))
		}
		if now.After(certificate.NotAfter) {
			finding.State = "EXPIRED"
			finding.Problems = append(finding.Problems, "expired on "+certificate.NotAfter.UTC().Format(time.RFC3339))
		}
		if privateKey {
			finding.State = "PRIVATE_KEY_PRESENT"
			finding.Problems = append(finding.Problems, "the file also holds private key material")
		}
		findings = append(findings, finding)
	}
	return findings
}

// CertificatesNeedAttention is true unless at least one certificate was found and every one is healthy.
// Finding nothing is never reported as healthy.
func CertificatesNeedAttention(findings []CertificateFinding) bool {
	if len(findings) == 0 {
		return true
	}
	for _, finding := range findings {
		if finding.State != "OK" {
			return true
		}
	}
	return false
}
