package main

// This command validates the existing SEDM signed release envelope for exactly
// one inert M17 review artifact. It does not install definitions, issue grants,
// query a clinical service, or use a private key.
import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"strings"
	"unicode/utf8"
)

const (
	manifestName   = "medicuria-deployment-manifest.json"
	signatureName  = manifestName + ".signature"
	definitionName = "m17-package-definition.json"
	maxManifest    = 8192
	maxSignature   = 1024
	maxDefinition  = 65536
	maxKey         = 16384
	maxReceipt     = 128 * 1024
)

type reviewEntry struct {
	Code        string
	Revision    int
	Predecessor string
	Digest      string
	Size        int
	FieldGroups int
}

type reviewSummary struct {
	Schema                string `json:"schemaVersion"`
	Status                string `json:"status"`
	ClinicalApproval      string `json:"clinicalApproval"`
	Activation            string `json:"activation"`
	PackageID             string `json:"packageId"`
	PackageCode           string `json:"packageCode"`
	Revision              int    `json:"definitionRevision"`
	Predecessor           string `json:"predecessorSha256"`
	DefinitionSHA256      string `json:"definitionSha256"`
	ReleaseManifestSHA256 string `json:"releaseManifestSha256"`
	SignerFingerprint     string `json:"signerPublicKeySha256"`
	RegistrySHA256        string `json:"registrySha256"`
	DesignSHA256          string `json:"designSpecSha256"`
	FieldGroups           int    `json:"fieldGroups"`
}

// A deterministic evidence receipt stores the exact signed bytes for later
// re-verification. A receipt is never a source of clinical authority. The
// future installer must independently check current trust, M30 decisions,
// active installed revisions, and the target facility before any DB mutation.
type verifiedReview struct {
	Review     reviewSummary `json:"review"`
	Manifest   []byte        `json:"signedManifestBase64"`
	Signature  []byte        `json:"signatureFileBase64"`
	Definition []byte        `json:"definitionBase64"`
}

func digest(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}
func validDigest(s string) bool {
	if len(s) != 64 || s != strings.ToLower(s) {
		return false
	}
	_, err := hex.DecodeString(s)
	return err == nil
}
func bounded(b []byte, max int) bool { return len(b) > 0 && len(b) <= max }

// Exact, case-sensitive JSON object keys, including duplicate refusal. The
// existing release manifest type is small; never use a generic map overwrite
// or case-insensitive struct matching to select an artifact.
func exactObject(raw []byte, keys ...string) (map[string]json.RawMessage, error) {
	if !utf8.Valid(raw) {
		return nil, errors.New("invalid_utf8")
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	allowed := map[string]bool{}
	for _, key := range keys {
		allowed[key] = true
	}
	t, err := d.Token()
	if err != nil || t != json.Delim('{') {
		return nil, errors.New("object_required")
	}
	out := map[string]json.RawMessage{}
	for d.More() {
		t, err = d.Token()
		key, ok := t.(string)
		if err != nil || !ok || !allowed[key] {
			return nil, errors.New("unexpected_json_field")
		}
		if _, exists := out[key]; exists {
			return nil, errors.New("duplicate_json_field")
		}
		var value json.RawMessage
		if err = d.Decode(&value); err != nil {
			return nil, errors.New("invalid_json_value")
		}
		if bytes.Equal(bytes.TrimSpace(value), []byte("null")) {
			return nil, errors.New("null_json_field")
		}
		out[key] = value
	}
	t, err = d.Token()
	if err != nil || t != json.Delim('}') || len(out) != len(keys) {
		return nil, errors.New("missing_json_field")
	}
	var trailing any
	if d.Decode(&trailing) != io.EOF {
		return nil, errors.New("trailing_json_content")
	}
	return out, nil
}
func asString(raw json.RawMessage) (string, error) {
	var s string
	if err := json.Unmarshal(raw, &s); err != nil {
		return "", errors.New("string_required")
	}
	return s, nil
}

func trustedKey(pemBytes []byte, expectedFingerprint string) (ed25519.PublicKey, error) {
	if !bounded(pemBytes, maxKey) || !validDigest(expectedFingerprint) {
		return nil, errors.New("trust_pin_required")
	}
	trimmed := bytes.TrimSpace(pemBytes)
	if !bytes.HasPrefix(trimmed, []byte("-----BEGIN PUBLIC KEY-----")) || bytes.Count(trimmed, []byte("-----BEGIN PUBLIC KEY-----")) != 1 || bytes.Count(trimmed, []byte("-----END PUBLIC KEY-----")) != 1 {
		return nil, errors.New("pkix_public_key_required")
	}
	block, rest := pem.Decode(trimmed)
	if block == nil || block.Type != "PUBLIC KEY" || len(block.Headers) != 0 || len(bytes.TrimSpace(rest)) != 0 {
		return nil, errors.New("one_pkix_public_key_required")
	}
	if digest(block.Bytes) != expectedFingerprint {
		return nil, errors.New("trust_pin_mismatch")
	}
	parsed, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return nil, errors.New("invalid_pkix_public_key")
	}
	key, ok := parsed.(ed25519.PublicKey)
	if !ok || len(key) != ed25519.PublicKeySize {
		return nil, errors.New("ed25519_key_required")
	}
	return key, nil
}

// verifyReview works exclusively on bounded byte snapshots. No unsigned path
// from a manifest is ever opened. The catalog pins the *full exact bytes* of
// each projected draft, not only a label, revision, or caller-supplied hash.
func verifyReview(manifest, signatureFile, definition, keyPEM []byte, fingerprint string) (verifiedReview, error) {
	refuse := func(code string) (verifiedReview, error) { return verifiedReview{}, errors.New(code) }
	if !bounded(manifest, maxManifest) || !bounded(signatureFile, maxSignature) || !bounded(definition, maxDefinition) {
		return refuse("input_size_limit")
	}
	key, err := trustedKey(keyPEM, fingerprint)
	if err != nil {
		return verifiedReview{}, err
	}
	encoded := strings.TrimSpace(string(signatureFile))
	signature, err := base64.StdEncoding.Strict().DecodeString(encoded)
	if err != nil || len(signature) != ed25519.SignatureSize || base64.StdEncoding.EncodeToString(signature) != encoded {
		return refuse("invalid_signature_encoding")
	}
	if !ed25519.Verify(key, manifest, signature) {
		return refuse("signature_verification_failed")
	}
	obj, err := exactObject(manifest, "apiVersion", "release", "artifacts")
	if err != nil {
		return verifiedReview{}, err
	}
	api, err := asString(obj["apiVersion"])
	if err != nil || api != "deployment.medicuria.io/release-v1" {
		return refuse("unsupported_release_envelope")
	}
	release, err := asString(obj["release"])
	if err != nil {
		return verifiedReview{}, err
	}
	var artifacts []json.RawMessage
	if err := json.Unmarshal(obj["artifacts"], &artifacts); err != nil || len(artifacts) != 1 {
		return refuse("exactly_one_definition_artifact_required")
	}
	a, err := exactObject(artifacts[0], "path", "sha256", "size", "executable")
	if err != nil {
		return verifiedReview{}, err
	}
	path, err := asString(a["path"])
	if err != nil || path != definitionName {
		return refuse("unexpected_artifact_path")
	}
	if !bytes.Equal(bytes.TrimSpace(a["executable"]), []byte("false")) {
		return refuse("executable_artifact_refused")
	}
	var size int
	if err := json.Unmarshal(a["size"], &size); err != nil || size != len(definition) {
		return refuse("artifact_size_mismatch")
	}
	sha, err := asString(a["sha256"])
	if err != nil || !validDigest(sha) || sha != digest(definition) {
		return refuse("artifact_digest_mismatch")
	}
	var packageID string
	var expected reviewEntry
	for id, e := range reviewCatalog {
		if e.Digest == sha && e.Size == size {
			packageID = id
			expected = e
			break
		}
	}
	if packageID == "" {
		return refuse("unknown_or_modified_definition")
	}
	// The bytes already match a generated, strictly validated draft. Check the
	// release identity too: re-labelling a signed draft is not a version upgrade.
	wantedRelease := strings.ToLower(packageID) + "-r" + revisionString(expected.Revision)
	if release != wantedRelease {
		return refuse("release_identity_mismatch")
	}
	return verifiedReview{Review: reviewSummary{
		Schema: "medicuria.m17.review-receipt.v1", Status: "SIGNATURE_VERIFIED_REVIEW_ONLY", ClinicalApproval: "NOT_GRANTED", Activation: "DENIED",
		PackageID: packageID, PackageCode: expected.Code, Revision: expected.Revision, Predecessor: expected.Predecessor,
		DefinitionSHA256: sha, ReleaseManifestSHA256: digest(manifest), SignerFingerprint: fingerprint, RegistrySHA256: registrySHA256, DesignSHA256: designSpecSHA256, FieldGroups: expected.FieldGroups,
	}, Manifest: bytes.Clone(manifest), Signature: bytes.Clone(signatureFile), Definition: bytes.Clone(definition)}, nil
}
