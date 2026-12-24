// The configuration of one hospital installation: its fields, its checks and its fingerprint. Every plan starts from it.
// It cannot switch on a gated clinical module or grant a clinical release.

package sedm

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	_ "time/tzdata"

	"github.com/santhosh-tekuri/jsonschema/v5"
	"gopkg.in/yaml.v3"
)

const Version = "0.1.0"

type Deployment struct {
	APIVersion string `json:"apiVersion"`
	Kind       string `json:"kind"`
	Metadata   struct {
		Name string `json:"name"`
	} `json:"metadata"`
	Spec struct {
		Profile  string `json:"profile"`
		Hospital struct {
			Name               string   `json:"name"`
			Country            string   `json:"country"`
			Timezone           string   `json:"timezone"`
			DefaultLanguage    string   `json:"defaultLanguage"`
			SupportedLanguages []string `json:"supportedLanguages"`
		} `json:"hospital"`
		Network struct {
			Hostname         string `json:"hostname"`
			InternetRequired bool   `json:"internetRequired"`
			TLSEnabled       bool   `json:"tlsEnabled"`
		} `json:"network"`
		Nodes    []Node `json:"nodes"`
		Database struct {
			Engine             string `json:"engine"`
			Version            string `json:"version"`
			ReplicationEnabled bool   `json:"replicationEnabled"`
			HighAvailability   bool   `json:"highAvailability"`
		} `json:"database"`
		Security struct {
			OIDCEnabled    bool   `json:"oidcEnabled"`
			KMSRequired    bool   `json:"kmsRequired"`
			TLSRequired    bool   `json:"tlsRequired"`
			SecretProvider string `json:"secretProvider"`
		} `json:"security"`
		Backups struct {
			Enabled                     bool   `json:"enabled"`
			ContinuousWALArchiving      bool   `json:"continuousWalArchiving"`
			EncryptionRequired          bool   `json:"encryptionRequired"`
			RestoreVerificationRequired bool   `json:"restoreVerificationRequired"`
			DestinationRef              string `json:"destinationRef"`
		} `json:"backups"`
		Observability struct {
			MetricsEnabled  bool `json:"metricsEnabled"`
			AlertingEnabled bool `json:"alertingEnabled"`
			AuditEnabled    bool `json:"auditEnabled"`
		} `json:"observability"`
		Release struct {
			Channel                   string `json:"channel"`
			RequireSignedArtifacts    bool   `json:"requireSignedArtifacts"`
			ManifestSHA256            string `json:"manifestSHA256"`
			ClinicalReleaseAuthorized bool   `json:"clinicalReleaseAuthorized"`
		} `json:"release"`
		Installation struct {
			Namespace    string `json:"namespace"`
			Context      string `json:"context"`
			ValuesFile   string `json:"valuesFile"`
			ValuesSHA256 string `json:"valuesSHA256"`
		} `json:"installation"`
	} `json:"spec"`
}

type Node struct {
	Name    string   `json:"name"`
	Address string   `json:"address"`
	Roles   []string `json:"roles"`
}

// Decode reads one YAML or JSON configuration, checks it against the local schema and then against Validate. It never uses the network.
func Decode(data []byte, schemaPath string) (Deployment, error) {
	var config Deployment
	if len(data) > 1024*1024 {
		return config, errors.New("configuration exceeds 1 MiB")
	}
	var raw any
	decoder := yaml.NewDecoder(bytes.NewReader(data))
	if err := decoder.Decode(&raw); err != nil {
		return config, fmt.Errorf("configuration parse: %w", err)
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return config, errors.New("exactly one configuration document is required")
	}
	encoded, err := json.Marshal(raw)
	if err != nil {
		return config, errors.New("configuration must have string keys")
	}
	compiler := jsonschema.NewCompiler()
	// Validation never downloads schemas from the network.
	compiler.LoadURL = func(string) (io.ReadCloser, error) { return nil, errors.New("remote schemas are forbidden") }
	schemaBytes, err := os.ReadFile(schemaPath)
	if err != nil {
		return config, err
	}
	if err = compiler.AddResource("https://deployment.medicuria.io/schema/v1", bytes.NewReader(schemaBytes)); err != nil {
		return config, err
	}
	schema, err := compiler.Compile("https://deployment.medicuria.io/schema/v1")
	if err != nil {
		return config, err
	}
	var value any
	if err = json.Unmarshal(encoded, &value); err != nil {
		return config, err
	}
	if err = schema.Validate(value); err != nil {
		return config, fmt.Errorf("configuration schema: %w", err)
	}
	if err = json.Unmarshal(encoded, &config); err != nil {
		return config, err
	}
	return config, config.Validate()
}

var safeName = regexp.MustCompile(`^[a-z][a-z0-9-]{0,61}$`)

// Validate checks the rules a schema cannot express: distinct nodes, enough nodes for the profile, and every protection switched on.
func (d Deployment) Validate() error {
	if _, err := time.LoadLocation(d.Spec.Hospital.Timezone); err != nil {
		return errors.New("hospital timezone must be an installed IANA timezone")
	}
	if !safeName.MatchString(d.Metadata.Name) || !safeName.MatchString(d.Spec.Installation.Namespace) {
		return errors.New("invalid installation name or namespace")
	}
	if strings.HasPrefix(d.Spec.Installation.Context, "-") || strings.TrimSpace(d.Spec.Installation.Context) == "" {
		return errors.New("explicit Kubernetes context is required")
	}
	seen := map[string]bool{}
	addresses := map[string]bool{}
	counts := map[string]int{}
	for _, n := range d.Spec.Nodes {
		if seen[n.Name] {
			return errors.New("duplicate node name")
		}
		seen[n.Name] = true
		if addresses[n.Address] {
			return errors.New("node addresses must identify distinct machines")
		}
		addresses[n.Address] = true
		roles := map[string]bool{}
		for _, role := range n.Roles {
			if roles[role] {
				return errors.New("duplicate node role")
			}
			roles[role] = true
			counts[role]++
		}
	}
	languageSupported := false
	for _, language := range d.Spec.Hospital.SupportedLanguages {
		if language == d.Spec.Hospital.DefaultLanguage {
			languageSupported = true
		}
	}
	if !languageSupported {
		return errors.New("default language must be included in supportedLanguages")
	}
	ha := d.Spec.Profile == "enterprise-ha" || d.Spec.Profile == "mission-critical"
	if ha && (counts["database"] < 2 || counts["application"] < 2 || counts["coordination"] < 3 || counts["coordination"]%2 == 0 || !d.Spec.Database.HighAvailability || !d.Spec.Database.ReplicationEnabled) {
		return errors.New("HA needs two database/application nodes and an odd coordination quorum of at least three")
	}
	if d.Spec.Profile == "mission-critical" && len(d.Spec.Nodes) < 3 {
		return errors.New("mission-critical needs at least three nodes")
	}
	if counts["application"] == 0 || counts["database"] == 0 {
		return errors.New("application and database nodes are required")
	}
	if d.Spec.Profile == "air-gapped" && d.Spec.Network.InternetRequired {
		return errors.New("air-gapped deployment cannot require internet")
	}
	if !d.Spec.Security.OIDCEnabled || !d.Spec.Security.KMSRequired || !d.Spec.Security.TLSRequired || !d.Spec.Network.TLSEnabled || !d.Spec.Backups.Enabled || !d.Spec.Backups.EncryptionRequired || !d.Spec.Backups.RestoreVerificationRequired || !d.Spec.Release.RequireSignedArtifacts || !d.Spec.Observability.AuditEnabled {
		return errors.New("OIDC, KMS, TLS, encrypted verified backups, signed artifacts and audit must be enabled")
	}
	if d.Spec.Release.ClinicalReleaseAuthorized {
		return errors.New("configuration cannot grant clinical production authorization")
	}
	return nil
}

// Fingerprint is the SHA-256 of a value's JSON. Plans, approvals and the audit chain are bound to it.
func Fingerprint(v any) string {
	data, _ := json.Marshal(v)
	hash := sha256.Sum256(data)
	return hex.EncodeToString(hash[:])
}

// checkHelmGovernance refuses values that switch on a gated clinical module.
func checkHelmGovernance(data []byte) error {
	var values struct {
		GatedModules map[string]struct {
			Enabled bool `yaml:"enabled"`
		} `yaml:"gatedModules"`
	}
	if err := yaml.Unmarshal(data, &values); err != nil {
		return errors.New("Helm values could not be validated for module authority")
	}
	for _, module := range values.GatedModules {
		if module.Enabled {
			return errors.New("SEDM cannot activate gated clinical modules without independently verified governance authority")
		}
	}
	return nil
}

// Within resolves a path and refuses one that leaves the root, also through a symbolic link.
func Within(root, path string) (string, error) {
	root, err := filepath.Abs(root)
	if err != nil {
		return "", err
	}
	if !filepath.IsAbs(path) {
		path = filepath.Join(root, path)
	}
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		return "", err
	}
	root, err = filepath.EvalSymlinks(root)
	if err != nil {
		return "", err
	}
	rel, err := filepath.Rel(root, resolved)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(os.PathSeparator)) {
		return "", errors.New("path escapes repository")
	}
	return resolved, nil
}
