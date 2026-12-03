package sedm

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"
)

type clusterFixtureReader struct {
	nodes       string
	deployments string
	failure     error
	calls       [][]string
}

func (r *clusterFixtureReader) Read(_ context.Context, args []string) ([]byte, error) {
	r.calls = append(r.calls, append([]string{}, args...))
	if r.failure != nil {
		return nil, r.failure
	}
	if args[4] == "nodes" {
		return []byte(r.nodes), nil
	}
	return []byte(r.deployments), nil
}

func clusterFixture() *clusterFixtureReader {
	return &clusterFixtureReader{
		nodes: `{"kind":"NodeList","items":[
		 {"metadata":{"name":"hospital-primary","annotations":{"secret":"never-return"}},"status":{"capacity":{"cpu":"8","memory":"32Gi","patient-label":"never-return"},"allocatable":{"cpu":"7800m"},"conditions":[{"type":"Ready","status":"True","message":"never-return"},{"type":"DiskPressure","status":"False"}],"nodeInfo":{"kubeletVersion":"v1.31.0","machineID":"never-return"}}},
		 {"metadata":{"name":"unrelated-hospital"},"status":{"conditions":[{"type":"Ready","status":"True"}]}}
		]}`,
		deployments: `{"kind":"DeploymentList","items":[{"metadata":{"name":"hospital-installation-web","namespace":"medicuria","generation":3,"labels":{"app.kubernetes.io/instance":"hospital-installation"},"annotations":{"token":"never-return"}},"spec":{"replicas":2,"template":{"spec":{"containers":[{"env":[{"name":"PASSWORD","value":"never-return"}]}]}}},"status":{"observedGeneration":3,"replicas":2,"readyReplicas":2,"availableReplicas":2,"updatedReplicas":2,"conditions":[{"type":"Available","status":"True","message":"never-return"}]}}]}`,
	}
}

func TestClusterObserverScopesQueriesAndSanitizesOutput(t *testing.T) {
	config := testConfig(t)
	reader := clusterFixture()
	value, err := observeCluster(context.Background(), config, reader)
	if err != nil {
		t.Fatal(err)
	}
	if len(reader.calls) != 2 {
		t.Fatal("expected exactly two read-only queries")
	}
	expected := []string{"--context", "hospital-staging", "--request-timeout=15s", "get", "deployments", "--output=json", "--namespace", "medicuria", "--selector", "app.kubernetes.io/instance=hospital-installation"}
	if !reflect.DeepEqual(reader.calls[1], expected) {
		t.Fatalf("unexpected deployment query: %q", reader.calls[1])
	}
	nodes := value["nodes"].([]map[string]any)
	if len(nodes) != 1 || nodes[0]["name"] != "hospital-primary" {
		t.Fatal("observer leaked an unconfigured node")
	}
	encoded, _ := json.Marshal(value)
	for _, forbidden := range []string{"never-return", "unrelated-hospital", "annotations", "containers", "PASSWORD", "machineID"} {
		if strings.Contains(string(encoded), forbidden) {
			t.Fatalf("sensitive or unrelated field returned: %s", forbidden)
		}
	}
	if value["productionAuthorized"] != false || value["capacityQualified"] != false {
		t.Fatal("observation fabricated acceptance")
	}
}

func TestClusterObserverRejectsInvalidScopeBeforeExecution(t *testing.T) {
	for _, invalid := range []string{"", "--all-contexts", "context\n--token=secret", "name with spaces"} {
		config := testConfig(t)
		config.Spec.Installation.Context = invalid
		reader := clusterFixture()
		if _, err := observeCluster(context.Background(), config, reader); err == nil || len(reader.calls) != 0 {
			t.Fatal("invalid context reached kubectl", invalid)
		}
	}
	config := testConfig(t)
	config.Metadata.Name = "--all"
	reader := clusterFixture()
	if _, err := observeCluster(context.Background(), config, reader); err == nil || len(reader.calls) != 0 {
		t.Fatal("unsafe installation selector accepted")
	}
}

func TestClusterObserverRejectsMalformedAndOversizedResponses(t *testing.T) {
	for _, response := range []string{
		`{"kind":"NodeList","items":[]} {"extra":true}`,
		`{"kind":"SecretList","items":[]}`,
		`{"kind":"NodeList","items":null}`,
		`{"kind":"NodeList","items":{}}`,
		`not-json`,
		strings.Repeat(" ", clusterOutputLimit+1),
	} {
		reader := clusterFixture()
		reader.nodes = response
		if _, err := observeCluster(context.Background(), testConfig(t), reader); err == nil {
			t.Fatal("malformed or oversized response accepted")
		}
	}
}

func TestClusterObserverDoesNotAcceptCrossInstallationOrNamespaceResponses(t *testing.T) {
	for _, replacement := range []struct{ old, next string }{
		{`"namespace":"medicuria"`, `"namespace":"other"`},
		{`"app.kubernetes.io/instance":"hospital-installation"`, `"app.kubernetes.io/instance":"other-hospital"`},
		{`"replicas":2`, `"replicas":-1`},
		{`"replicas":2`, `"unrecognized":2`},
	} {
		reader := clusterFixture()
		reader.deployments = strings.Replace(reader.deployments, replacement.old, replacement.next, 1)
		if _, err := observeCluster(context.Background(), testConfig(t), reader); err == nil {
			t.Fatal("unsafe deployment state accepted", replacement)
		}
	}
}

func TestClusterMissingNodesRemainExplicitlyUnreported(t *testing.T) {
	reader := clusterFixture()
	reader.nodes = `{"kind":"NodeList","items":[]}`
	value, err := observeCluster(context.Background(), testConfig(t), reader)
	if err != nil {
		t.Fatal(err)
	}
	missing := value["unreportedConfiguredNodes"].([]string)
	if len(value["nodes"].([]map[string]any)) != 0 || !reflect.DeepEqual(missing, []string{"hospital-primary"}) {
		t.Fatal("missing node was fabricated as available")
	}
	if value["observationState"] != "INCOMPLETE" {
		t.Fatal("missing node was not marked incomplete")
	}
	reader.deployments = `{"kind":"DeploymentList","items":[]}`
	value, err = observeCluster(context.Background(), testConfig(t), reader)
	if err != nil || value["observationState"] != "NO_DATA" {
		t.Fatal("absent workloads were not marked NO_DATA", err)
	}
}

func TestClusterCommandsAreFixedReadOnlyViews(t *testing.T) {
	config := testConfig(t)
	for _, command := range []string{"nodes list", "services list", "health"} {
		if _, err := clusterCommand(context.Background(), config, command, "", clusterFixture()); err != nil {
			t.Fatal(command, err)
		}
	}
	for _, request := range []struct{ kind, name string }{
		{"nodes inspect", "hospital-primary"},
		{"services inspect", "hospital-installation-web"},
	} {
		if _, err := clusterCommand(context.Background(), config, request.kind, request.name, clusterFixture()); err != nil {
			t.Fatal(request, err)
		}
	}
	for _, request := range []struct{ kind, name string }{
		{"nodes drain", "hospital-primary"},
		{"services restart", "hospital-installation-web"},
		{"secrets list", ""},
		{"services inspect", "--all"},
		{"services inspect", ""},
		{"nodes list", "hospital-primary"},
	} {
		if _, err := clusterCommand(context.Background(), config, request.kind, request.name, clusterFixture()); err == nil {
			t.Fatal("unsupported or malformed command accepted", request)
		}
	}
}

func TestClusterDeniedReadDoesNotFabricateStatus(t *testing.T) {
	reader := clusterFixture()
	reader.failure = errors.New("controlled read denial")
	if value, err := observeCluster(context.Background(), testConfig(t), reader); err == nil || value != nil {
		t.Fatal("denied observation returned a fabricated report")
	}
}

func TestClusterOutputWriterEnforcesBound(t *testing.T) {
	var writer limitedClusterBuffer
	if _, err := writer.Write(make([]byte, clusterOutputLimit)); err != nil {
		t.Fatal(err)
	}
	if _, err := writer.Write([]byte{1}); err == nil || !writer.exceeded || writer.Len() != clusterOutputLimit {
		t.Fatal("output limit was not enforced")
	}
}

func TestClusterProcessFailureDoesNotExposeProviderOutput(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	_, err := (kubectlReader{}).Read(context.Background(), []string{"--context", "fixture", "get", "nodes", "--output=json"})
	if err == nil || err.Error() != "cluster read failed, verify the approved context and read-only RBAC" {
		t.Fatal("provider process failure was not sanitized", err)
	}
}
