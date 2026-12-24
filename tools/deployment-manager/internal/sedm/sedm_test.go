// Proves the core rules of the manager: configuration, plans, lock, approval, signed packages, sign-in and drafts. Needs only the Go
// tools.

package sedm

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func testRoot(t *testing.T) string {
	t.Helper()
	if root := os.Getenv("SEDM_TEST_ROOT"); root != "" {
		return root
	}
	_, file, _, _ := runtime.Caller(0)
	return filepath.Clean(filepath.Join(filepath.Dir(file), "../../../.."))
}

func testConfig(t *testing.T) Deployment {
	t.Helper()
	root := testRoot(t)
	data, err := os.ReadFile(filepath.Join(root, "tools/deployment-manager/schemas/medicuria-hospital-values.example.json"))
	if err != nil {
		t.Fatal(err)
	}
	config, err := Decode(data, filepath.Join(root, "tools/deployment-manager/schemas/medicuria-deployment-schema.json"))
	if err != nil {
		t.Fatal(err)
	}
	return config
}

func testStore(t *testing.T) *Store {
	t.Helper()
	store, err := NewStore(filepath.Join(t.TempDir(), "state"))
	if err != nil {
		t.Fatal(err)
	}
	return store
}

func TestConfigurationRejectsUnknownKeysAndReleaseBypass(t *testing.T) {
	config := testConfig(t)
	data, _ := json.Marshal(config)
	for _, payload := range []string{strings.Replace(string(data), `"kind":`, `"password":"do-not-store","kind":`, 1), strings.Replace(string(data), `"clinicalReleaseAuthorized":false`, `"clinicalReleaseAuthorized":true`, 1), string(data) + "\n---\n{}"} {
		if _, err := Decode([]byte(payload), filepath.Join(testRoot(t), "tools/deployment-manager/schemas/medicuria-deployment-schema.json")); err == nil {
			t.Fatal("unsafe configuration accepted")
		}
	}
}

func TestProfileRequiresIndependentQuorum(t *testing.T) {
	config := testConfig(t)
	config.Spec.Profile = "enterprise-ha"
	config.Spec.Database.HighAvailability = true
	config.Spec.Database.ReplicationEnabled = true
	config.Spec.Nodes = []Node{{"first", "10.0.0.1", []string{"application", "database", "coordination"}}, {"second", "10.0.0.2", []string{"application", "database", "coordination"}}}
	if ValidateProfile(testRoot(t), config) == nil {
		t.Fatal("two-vote quorum accepted")
	}
	config.Spec.Nodes = append(config.Spec.Nodes, Node{"witness", "10.0.0.3", []string{"coordination"}})
	if err := ValidateProfile(testRoot(t), config); err != nil {
		t.Fatal(err)
	}
}

func TestPlanPersistsConfigurationFingerprintAndRejectsTampering(t *testing.T) {
	store := testStore(t)
	op, err := store.Plan(testConfig(t), "install", "test-operator")
	if err != nil {
		t.Fatal(err)
	}
	loaded, err := store.Load(op.ID)
	if err != nil {
		t.Fatal(err)
	}
	if loaded.State != "PLANNED" || len(loaded.Steps) != 6 || len(loaded.Audit) != 1 {
		t.Fatal("plan missing durable checkpoints")
	}
	loaded.Steps[0].State = "COMPLETED"
	data, _ := json.Marshal(loaded)
	os.WriteFile(filepath.Join(store.Directory, op.ID+".json"), data, 0600)
	if _, err = store.Load(op.ID); err == nil {
		t.Fatal("checkpoint tampering accepted")
	}
}

func TestOperationLockSerializesWriters(t *testing.T) {
	path := filepath.Join(t.TempDir(), ".lock")
	unlock, err := lock(path)
	if err != nil {
		t.Fatal(err)
	}
	if other, err := lock(path); err == nil {
		other()
		t.Fatal("concurrent lock accepted")
	}
	unlock()
	other, err := lock(path)
	if err != nil {
		t.Fatal(err)
	}
	other()
}

type testRunner struct {
	calls []string
	fail  string
}

func (r *testRunner) Run(_ context.Context, binary string, args []string) error {
	r.calls = append(r.calls, binary+" "+strings.Join(args, " "))
	if strings.Contains(strings.Join(args, " "), r.fail) && r.fail != "" {
		return errors.New("controlled runner failure")
	}
	return nil
}

func testRelease(t *testing.T, root, keyDirectory string) string {
	t.Helper()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	publicDER, _ := x509.MarshalPKIXPublicKey(public)
	os.WriteFile(filepath.Join(keyDirectory, "release-trust.pub"), pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: publicDER}), 0600)
	privateDER, _ := x509.MarshalPKCS8PrivateKey(private)
	privatePath := filepath.Join(keyDirectory, "signer.pem")
	os.WriteFile(privatePath, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: privateDER}), 0600)
	manifest := ReleaseManifest{APIVersion: "deployment.medicuria.io/release-v1", Release: "synthetic-engineering-fixture"}
	err = filepath.WalkDir(root, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			return nil
		}
		info, _ := entry.Info()
		rel, _ := filepath.Rel(root, path)
		hash, _ := hashFile(path)
		manifest.Artifacts = append(manifest.Artifacts, Artifact{filepath.ToSlash(rel), hash, info.Size(), info.Mode().Perm()&0111 != 0})
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	data, _ := json.Marshal(manifest)
	path := filepath.Join(root, "medicuria-deployment-manifest.json")
	os.WriteFile(path, data, 0600)
	os.WriteFile(path+".signature", []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(private, data))), 0600)
	return privatePath
}

func executionFixture(t *testing.T) (*Store, Deployment, string) {
	t.Helper()
	store := testStore(t)
	config := testConfig(t)
	root := t.TempDir()
	chart := filepath.Join(root, "deploy/production/chart/medicuria")
	os.MkdirAll(chart, 0700)
	os.MkdirAll(filepath.Join(root, "services"), 0700)
	os.WriteFile(filepath.Join(root, "services/V001__synthetic_fixture.sql"), []byte("-- synthetic signed migration fixture"), 0600)
	os.WriteFile(filepath.Join(chart, "Chart.yaml"), []byte("apiVersion: v2\nname: fixture\nversion: 0.1.0\n"), 0600)
	config.Spec.Installation.ValuesFile = "values.yaml"
	data := []byte("fixture: true\n")
	os.WriteFile(filepath.Join(root, "values.yaml"), data, 0600)
	config.Spec.Installation.ValuesSHA256 = hashBytes(data)
	testRelease(t, root, store.Directory)
	manifestBytes, _ := os.ReadFile(filepath.Join(root, "medicuria-deployment-manifest.json"))
	config.Spec.Release.ManifestSHA256 = hashBytes(manifestBytes)
	return store, config, root
}

func approveTest(t *testing.T, store *Store, op Operation) {
	t.Helper()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	publicDER, _ := x509.MarshalPKIXPublicKey(public)
	authority := map[string]string{"actor": "independent-synthetic-reviewer", "publicKey": string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: publicDER}))}
	data, _ := json.Marshal(authority)
	os.WriteFile(filepath.Join(store.Directory, "approval-authority.json"), data, 0600)
	privateDER, _ := x509.MarshalPKCS8PrivateKey(private)
	path := filepath.Join(t.TempDir(), "approval-key.pem")
	os.WriteFile(path, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: privateDER}), 0600)
	if err = SignApproval(op, "independent-synthetic-reviewer", time.Now().Add(20*time.Minute), path, filepath.Join(store.Directory, op.ID+".approval")); err != nil {
		t.Fatal(err)
	}
}

func TestExecutionRequiresAuthorizationAndCompletedReplayDoesNotRepeat(t *testing.T) {
	store, config, root := executionFixture(t)
	op, err := store.Plan(config, "install", "operator")
	if err != nil {
		t.Fatal(err)
	}
	runner := &testRunner{}
	approveTest(t, store, op)
	op, err = store.Execute(context.Background(), op.ID, "operator", root, false, runner)
	if err != nil {
		t.Fatal(err)
	}
	if len(runner.calls) != 0 {
		t.Fatal("unauthorized host action")
	}
	op, err = store.Execute(context.Background(), op.ID, "operator", root, true, runner)
	if err != nil {
		t.Fatal(err)
	}
	if op.State != "COMPLETED" {
		t.Fatal(op.State)
	}
	calls := len(runner.calls)
	if calls != 5 {
		t.Fatal("missing allow-listed steps", calls)
	}
	_, err = store.Execute(context.Background(), op.ID, "operator", root, true, runner)
	if err != nil || len(runner.calls) != calls {
		t.Fatal("completed operation repeated")
	}
	for _, call := range runner.calls {
		if strings.Contains(call, "--atomic") {
			t.Fatal("unreviewed database rollback requested")
		}
	}
}

func TestInterruptedMutationRequiresIntervention(t *testing.T) {
	store, config, root := executionFixture(t)
	op, err := store.Plan(config, "install", "operator")
	if err != nil {
		t.Fatal(err)
	}
	op, err = store.Load(op.ID)
	if err != nil {
		t.Fatal(err)
	}
	approveTest(t, store, op)
	op.Steps[4].State = "RUNNING"
	op.State = "RUNNING"
	if err = store.save(&op, "operator", "synthetic-crash"); err != nil {
		t.Fatal(err)
	}
	runner := &testRunner{}
	op, err = store.Execute(context.Background(), op.ID, "operator", root, true, runner)
	if err == nil || op.State != "REQUIRES_INTERVENTION" {
		t.Fatalf("interrupted mutation must block execution: state=%s err=%v", op.State, err)
	}
	loaded, err := store.Load(op.ID)
	if err != nil {
		t.Fatal(err)
	}
	if loaded.State != "REQUIRES_INTERVENTION" || len(runner.calls) != 0 {
		t.Fatal("uncertain mutation repeated")
	}
}

func TestChangedValuesAndQuarantinedMigrationsDenyExecution(t *testing.T) {
	store, config, root := executionFixture(t)
	op, _ := store.Plan(config, "install", "operator")
	approveTest(t, store, op)
	os.WriteFile(filepath.Join(root, "values.yaml"), []byte("changed"), 0600)
	runner := &testRunner{}
	if _, err := store.Execute(context.Background(), op.ID, "operator", root, true, runner); err == nil || len(runner.calls) != 0 {
		t.Fatal("changed values accepted")
	}
	store, config, root = executionFixture(t)
	op, _ = store.Plan(config, "install", "operator")
	approveTest(t, store, op)
	os.WriteFile(filepath.Join(root, "services/V001__quarantine.sql"), []byte("-- restricted"), 0600)
	if _, err := store.Execute(context.Background(), op.ID, "operator", root, true, runner); err == nil {
		t.Fatal("quarantined migration accepted")
	}
}

func TestSignedOfflineRoundTripAndTamperRejection(t *testing.T) {
	root := t.TempDir()
	keys := t.TempDir()
	os.WriteFile(filepath.Join(root, "payload.txt"), []byte("synthetic payload"), 0600)
	key := testRelease(t, root, keys)
	os.Remove(filepath.Join(root, "medicuria-deployment-manifest.json"))
	os.Remove(filepath.Join(root, "medicuria-deployment-manifest.json.signature"))
	bundle := filepath.Join(t.TempDir(), "bundle.tar.gz")
	if err := BuildBundle(root, bundle, key, "fixture"); err != nil {
		t.Fatal(err)
	}
	destination := filepath.Join(t.TempDir(), "imported")
	if err := ImportBundle(bundle, destination, filepath.Join(keys, "release-trust.pub")); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(destination, "payload.txt"), []byte("tampered"), 0600)
	if VerifyRelease(filepath.Join(destination, "medicuria-deployment-manifest.json"), filepath.Join(destination, "medicuria-deployment-manifest.json.signature"), filepath.Join(keys, "release-trust.pub"), destination) == nil {
		t.Fatal("tampered bundle accepted")
	}
}

func TestSigningKeyCannotBePackagedUnderInnocentName(t *testing.T) {
	root := t.TempDir()
	keys := t.TempDir()
	os.WriteFile(filepath.Join(root, "payload.txt"), []byte("fixture"), 0600)
	key := testRelease(t, root, keys)
	data, _ := os.ReadFile(key)
	inside := filepath.Join(root, "innocent.txt")
	os.WriteFile(inside, data, 0600)
	if BuildBundle(root, filepath.Join(t.TempDir(), "bundle.tar.gz"), inside, "fixture") == nil {
		t.Fatal("packaged signing key")
	}
}

func TestArchiveTraversalCannotEscapeStaging(t *testing.T) {
	path := filepath.Join(t.TempDir(), "evil.tar.gz")
	file, _ := os.Create(path)
	gz := gzip.NewWriter(file)
	archive := tar.NewWriter(gz)
	archive.WriteHeader(&tar.Header{Name: "../escape", Mode: 0600, Size: 1})
	archive.Write([]byte("x"))
	archive.Close()
	gz.Close()
	file.Close()
	if ImportBundle(path, filepath.Join(t.TempDir(), "import"), "unused") == nil {
		t.Fatal("traversal accepted")
	}
}

func TestManagementSessionCSRFAndHostAuthorization(t *testing.T) {
	store := testStore(t)
	server := &Server{Store: store, Root: testRoot(t), Actor: "synthetic-admin", BootstrapToken: "synthetic-bootstrap-fixture", Origin: "http://127.0.0.1:8765"}
	handler := server.Handler()
	request := func(path, method, body string, cookie *http.Cookie, csrf string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://127.0.0.1:8765"+path, strings.NewReader(body))
		r.RemoteAddr = "127.0.0.1:40000"
		if cookie != nil {
			r.AddCookie(cookie)
		}
		if csrf != "" {
			r.Header.Set("X-CSRF-Token", csrf)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	if request("/api/status", "GET", "", nil, "").Code != 401 {
		t.Fatal("anonymous status allowed")
	}
	login := request("/api/session", "POST", `{"token":"synthetic-bootstrap-fixture"}`, nil, "")
	if login.Code != 200 {
		t.Fatal(login.Body.String())
	}
	cookie := login.Result().Cookies()[0]
	if !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode {
		t.Fatal("unsafe cookie")
	}
	if request("/api/session", "POST", `{"token":"synthetic-bootstrap-fixture"}`, nil, "").Code != 401 {
		t.Fatal("bootstrap token reused")
	}
	var session map[string]any
	json.Unmarshal(login.Body.Bytes(), &session)
	csrf := session["csrfToken"].(string)
	config, _ := json.Marshal(testConfig(t))
	if request("/api/plan", "POST", string(config), cookie, "").Code != 403 {
		t.Fatal("missing CSRF accepted")
	}
	plan := request("/api/plan", "POST", string(config), cookie, csrf)
	if plan.Code != 201 {
		t.Fatal(plan.Body.String())
	}
	var op Operation
	json.Unmarshal(plan.Body.Bytes(), &op)
	if request("/api/execute", "POST", `{"operationId":"`+op.ID+`"}`, cookie, csrf).Code != 403 {
		t.Fatal("implicit host changes authorized")
	}
	status := request("/api/status", "GET", "", cookie, "")
	if status.Code != 200 || bytes.Contains(status.Body.Bytes(), []byte("synthetic-bootstrap-fixture")) {
		t.Fatal("status unavailable or credential disclosed")
	}
}

func TestDraftPersistsAcrossStoreReopenAndRejectsStaleSave(t *testing.T) {
	store := testStore(t)
	configuration := `{"metadata":{"name":"unfinished"},"spec":{"hospital":{"name":"Synthetic Hospital"}}}`
	saved, err := store.SaveDraft(0, configuration)
	if err != nil {
		t.Fatal(err)
	}
	reopened, err := NewStore(store.Directory)
	if err != nil {
		t.Fatal(err)
	}
	loaded, err := reopened.ReadDraft()
	if err != nil || loaded.Configuration != configuration || loaded.Version != 1 {
		t.Fatal("saved draft was not recovered", err)
	}
	if _, err = reopened.SaveDraft(0, `{}`); !errors.Is(err, ErrDraftConflict) {
		t.Fatal("stale draft overwrite accepted")
	}
	if _, err = reopened.SaveDraft(saved.Version, `{"password":"forbidden"}`); err == nil {
		t.Fatal("credential field saved")
	}
	if _, err = reopened.List(); err != nil {
		t.Fatal("draft treated as operation", err)
	}
}

func TestUnrecognizedStateDirectoryIsNeverRepermissioned(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "unrelated.txt"), []byte("preserve"), 0600)
	if _, err := NewStore(dir); err == nil {
		t.Fatal("unrelated directory accepted as state")
	}
}

func TestArchiveRejectsWindowsDeviceAndAliasedPaths(t *testing.T) {
	for _, path := range []string{"CON", "NUL.txt", "sub/COM1.bin", "CONIN$", "CONOUT$.txt", "COM¹", "LPT².bin", "sub/file.", "sub/file ", "bad\x00name", "C:/escape"} {
		if safeArchivePath(path) {
			t.Fatal("unsafe path accepted", path)
		}
	}
}

func TestPrivateReleaseSnapshotRetainsVerifiedBytes(t *testing.T) {
	store, config, root := executionFixture(t)
	destination := filepath.Join(store.Directory, "releases", "synthetic-snapshot")
	trustKey := filepath.Join(store.Directory, "release-trust.pub")
	if err := snapshotRelease(root, destination, trustKey); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(root, "deploy/production/chart/medicuria/Chart.yaml"), []byte("tampered chart"), 0600)
	if err := verifyInstallation(destination, trustKey, config); err != nil {
		t.Fatal("snapshot changed with source checkout", err)
	}
	if err := verifyInstallation(root, trustKey, config); err == nil {
		t.Fatal("tampered checkout accepted")
	}
}

func TestMissingSignedMigrationSourcesBlockInstallation(t *testing.T) {
	store, config, root := executionFixture(t)
	os.RemoveAll(filepath.Join(root, "services"))
	if err := verifyInstallation(root, filepath.Join(store.Directory, "release-trust.pub"), config); err == nil {
		t.Fatal("incomplete migration release accepted")
	}
}

func TestExecutableMetadataSurvivesWindowsPackaging(t *testing.T) {
	path := filepath.Join(t.TempDir(), "installer")
	if err := os.WriteFile(path, []byte{0x7f, 'E', 'L', 'F', 0, 0}, 0600); err != nil {
		t.Fatal(err)
	}
	info, _ := os.Stat(path)
	executable, err := releaseExecutable(path, info.Mode())
	if err != nil || !executable {
		t.Fatal("ELF execution metadata lost", err)
	}
}

func TestLocalInfrastructureApprovalCannotActivateClinicalGates(t *testing.T) {
	if err := checkHelmGovernance([]byte("gatedModules:\n  M07:\n    enabled: true\n    authorizationRef: claimed-local-approval\n")); err == nil {
		t.Fatal("infrastructure operator self-authorized clinical activation")
	}
	if err := checkHelmGovernance([]byte("gatedModules:\n  M07:\n    enabled: false\n")); err != nil {
		t.Fatal(err)
	}
}

func TestCorruptCompressionTrailerIsRefused(t *testing.T) {
	root := t.TempDir()
	keys := t.TempDir()
	os.WriteFile(filepath.Join(root, "payload.txt"), []byte("synthetic payload"), 0600)
	key := testRelease(t, root, keys)
	os.Remove(filepath.Join(root, "medicuria-deployment-manifest.json"))
	os.Remove(filepath.Join(root, "medicuria-deployment-manifest.json.signature"))
	bundle := filepath.Join(t.TempDir(), "bundle.tar.gz")
	if err := BuildBundle(root, bundle, key, "synthetic"); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(bundle)
	if err != nil {
		t.Fatal(err)
	}
	data[len(data)-1] ^= 0xff
	os.WriteFile(bundle, data, 0600)
	if err := ImportBundle(bundle, filepath.Join(t.TempDir(), "import"), filepath.Join(keys, "release-trust.pub")); err == nil {
		t.Fatal("corrupt gzip trailer accepted")
	}
}

func TestSigningKeyHardlinkIsRefused(t *testing.T) {
	root := t.TempDir()
	keys := t.TempDir()
	os.WriteFile(filepath.Join(root, "payload.txt"), []byte("synthetic release"), 0600)
	key := testRelease(t, root, keys)
	os.Remove(filepath.Join(root, "medicuria-deployment-manifest.json"))
	os.Remove(filepath.Join(root, "medicuria-deployment-manifest.json.signature"))
	if err := os.Link(key, filepath.Join(root, "authority-data")); err != nil {
		t.Skip("hardlink not supported on this filesystem")
	}
	if err := BuildBundle(root, filepath.Join(t.TempDir(), "release.tar.gz"), key, "synthetic"); err == nil {
		t.Fatal("private signing key hardlink packaged")
	}
}
