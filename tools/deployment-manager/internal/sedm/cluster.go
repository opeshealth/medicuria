package sedm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os/exec"
	"regexp"
	"sort"
	"strings"
	"time"
)

const clusterOutputLimit = 2 * 1024 * 1024

var clusterContextName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,127}$`)
var clusterResourceName = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$`)
var clusterQuantity = regexp.MustCompile(`^[0-9]+(?:[EPTGMK]i?|m)?$`)
var clusterVersion = regexp.MustCompile(`^v[0-9][A-Za-z0-9.+-]{0,79}$`)

type clusterReader interface {
	Read(context.Context, []string) ([]byte, error)
}

type kubectlReader struct{}

type limitedClusterBuffer struct {
	bytes.Buffer
	exceeded bool
}

func (b *limitedClusterBuffer) Write(data []byte) (int, error) {
	if len(data) > clusterOutputLimit-b.Len() {
		b.exceeded = true
		return 0, errors.New("cluster response exceeds size limit")
	}
	return b.Buffer.Write(data)
}

func (kubectlReader) Read(ctx context.Context, args []string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	command := exec.CommandContext(ctx, "kubectl", args...)
	command.WaitDelay = 2 * time.Second
	var output limitedClusterBuffer
	command.Stdout = &output
	// A provider error or authentication plugin may print credentials. Discard
	// stderr and return a bounded, provider-independent error to the caller.
	command.Stderr = io.Discard
	err := command.Run()
	if output.exceeded {
		return nil, errors.New("cluster response exceeds size limit")
	}
	if ctx.Err() != nil {
		return nil, errors.New("cluster observation cancelled or timed out")
	}
	if err != nil {
		return nil, errors.New("cluster read failed, verify the approved context and read-only RBAC")
	}
	return output.Bytes(), nil
}

type clusterMetadata struct {
	Name       string            `json:"name"`
	Namespace  string            `json:"namespace"`
	Labels     map[string]string `json:"labels"`
	Generation int64             `json:"generation"`
}

type clusterCondition struct {
	Type   string `json:"type"`
	Status string `json:"status"`
}

type clusterNode struct {
	Metadata clusterMetadata `json:"metadata"`
	Status   struct {
		Capacity    map[string]string  `json:"capacity"`
		Allocatable map[string]string  `json:"allocatable"`
		Conditions  []clusterCondition `json:"conditions"`
		NodeInfo    struct {
			KubeletVersion string `json:"kubeletVersion"`
		} `json:"nodeInfo"`
	} `json:"status"`
}

type clusterDeployment struct {
	Metadata clusterMetadata `json:"metadata"`
	Spec     struct {
		Replicas *int32 `json:"replicas"`
	} `json:"spec"`
	Status struct {
		ObservedGeneration int64              `json:"observedGeneration"`
		Replicas           int32              `json:"replicas"`
		UpdatedReplicas    int32              `json:"updatedReplicas"`
		AvailableReplicas  int32              `json:"availableReplicas"`
		ReadyReplicas      int32              `json:"readyReplicas"`
		Conditions         []clusterCondition `json:"conditions"`
	} `json:"status"`
}

func validateClusterScope(config Deployment) error {
	if !safeName.MatchString(config.Metadata.Name) || !safeName.MatchString(config.Spec.Installation.Namespace) || !clusterContextName.MatchString(config.Spec.Installation.Context) {
		return errors.New("cluster observation needs a valid explicit context, namespace and installation name")
	}
	if len(config.Spec.Nodes) == 0 || len(config.Spec.Nodes) > 128 {
		return errors.New("cluster observation needs configured hospital nodes")
	}
	seen := map[string]bool{}
	for _, node := range config.Spec.Nodes {
		if !clusterResourceName.MatchString(node.Name) || seen[node.Name] {
			return errors.New("invalid or duplicate configured cluster node")
		}
		seen[node.Name] = true
	}
	return nil
}

func clusterGetArguments(config Deployment, resource string) []string {
	args := []string{"--context", config.Spec.Installation.Context, "--request-timeout=15s", "get", resource, "--output=json"}
	if resource == "deployments" {
		args = append(args, "--namespace", config.Spec.Installation.Namespace, "--selector", "app.kubernetes.io/instance="+config.Metadata.Name)
	}
	return args
}

func decodeClusterList(data []byte, kind string, items any) error {
	if len(data) > clusterOutputLimit {
		return errors.New("cluster response exceeds size limit")
	}
	var list struct {
		Kind  string          `json:"kind"`
		Items json.RawMessage `json:"items"`
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	if err := decoder.Decode(&list); err != nil {
		return errors.New("cluster returned invalid JSON")
	}
	if list.Kind != kind {
		return errors.New("cluster returned an unexpected resource kind")
	}
	var extra any
	if decoder.Decode(&extra) != io.EOF {
		return errors.New("cluster returned more than one JSON document")
	}
	if len(list.Items) == 0 || bytes.Equal(bytes.TrimSpace(list.Items), []byte("null")) {
		return errors.New("cluster resource list is incomplete")
	}
	if err := json.Unmarshal(list.Items, items); err != nil {
		return errors.New("cluster resource list has an invalid shape")
	}
	return nil
}

func observedConditions(conditions []clusterCondition, allowed map[string]bool) map[string]string {
	result := map[string]string{}
	for _, condition := range conditions {
		if allowed[condition.Type] && (condition.Status == "True" || condition.Status == "False" || condition.Status == "Unknown") {
			result[condition.Type] = condition.Status
		}
	}
	return result
}

func observedQuantities(quantities map[string]string) map[string]string {
	result := map[string]string{}
	for _, key := range []string{"cpu", "memory", "pods", "ephemeral-storage"} {
		if clusterQuantity.MatchString(quantities[key]) {
			result[key] = quantities[key]
		}
	}
	return result
}

func readClusterNodes(ctx context.Context, config Deployment, reader clusterReader) ([]map[string]any, []string, error) {
	data, err := reader.Read(ctx, clusterGetArguments(config, "nodes"))
	if err != nil {
		return nil, nil, err
	}
	var nodes []clusterNode
	if err = decodeClusterList(data, "NodeList", &nodes); err != nil {
		return nil, nil, err
	}
	if len(nodes) > 2048 {
		return nil, nil, errors.New("cluster node list exceeds item limit")
	}
	configured := map[string]bool{}
	for _, node := range config.Spec.Nodes {
		configured[node.Name] = false
	}
	result := []map[string]any{}
	for _, node := range nodes {
		if _, present := configured[node.Metadata.Name]; !present {
			continue
		}
		if configured[node.Metadata.Name] {
			return nil, nil, errors.New("cluster returned a duplicate configured node")
		}
		configured[node.Metadata.Name] = true
		entry := map[string]any{
			"name":        node.Metadata.Name,
			"conditions":  observedConditions(node.Status.Conditions, map[string]bool{"Ready": true, "MemoryPressure": true, "DiskPressure": true, "PIDPressure": true, "NetworkUnavailable": true}),
			"capacity":    observedQuantities(node.Status.Capacity),
			"allocatable": observedQuantities(node.Status.Allocatable),
		}
		if clusterVersion.MatchString(node.Status.NodeInfo.KubeletVersion) {
			entry["kubeletVersion"] = node.Status.NodeInfo.KubeletVersion
		}
		result = append(result, entry)
	}
	missing := []string{}
	for name, present := range configured {
		if !present {
			missing = append(missing, name)
		}
	}
	sort.Strings(missing)
	sort.Slice(result, func(i, j int) bool { return result[i]["name"].(string) < result[j]["name"].(string) })
	return result, missing, nil
}

func readClusterDeployments(ctx context.Context, config Deployment, reader clusterReader) ([]map[string]any, error) {
	data, err := reader.Read(ctx, clusterGetArguments(config, "deployments"))
	if err != nil {
		return nil, err
	}
	var deployments []clusterDeployment
	if err = decodeClusterList(data, "DeploymentList", &deployments); err != nil {
		return nil, err
	}
	if len(deployments) > 2048 {
		return nil, errors.New("cluster deployment list exceeds item limit")
	}
	result := []map[string]any{}
	seen := map[string]bool{}
	for _, deployment := range deployments {
		if !clusterResourceName.MatchString(deployment.Metadata.Name) || deployment.Metadata.Namespace != config.Spec.Installation.Namespace || deployment.Metadata.Labels["app.kubernetes.io/instance"] != config.Metadata.Name || seen[deployment.Metadata.Name] {
			return nil, errors.New("cluster returned a deployment outside the approved installation scope")
		}
		seen[deployment.Metadata.Name] = true
		if deployment.Spec.Replicas == nil || *deployment.Spec.Replicas < 0 || deployment.Status.Replicas < 0 || deployment.Status.ReadyReplicas < 0 || deployment.Status.AvailableReplicas < 0 || deployment.Status.UpdatedReplicas < 0 {
			return nil, errors.New("cluster returned an incomplete deployment state")
		}
		result = append(result, map[string]any{
			"name":               deployment.Metadata.Name,
			"namespace":          deployment.Metadata.Namespace,
			"desiredReplicas":    *deployment.Spec.Replicas,
			"replicas":           deployment.Status.Replicas,
			"readyReplicas":      deployment.Status.ReadyReplicas,
			"availableReplicas":  deployment.Status.AvailableReplicas,
			"updatedReplicas":    deployment.Status.UpdatedReplicas,
			"observedGeneration": deployment.Status.ObservedGeneration,
			"generation":         deployment.Metadata.Generation,
			"conditions":         observedConditions(deployment.Status.Conditions, map[string]bool{"Available": true, "Progressing": true, "ReplicaFailure": true}),
		})
	}
	sort.Slice(result, func(i, j int) bool { return result[i]["name"].(string) < result[j]["name"].(string) })
	return result, nil
}

// ObserveCluster returns allow-listed infrastructure status only. A successful
// query is an observation and never grants commissioning or clinical acceptance.
func ObserveCluster(ctx context.Context, config Deployment) (map[string]any, error) {
	return observeCluster(ctx, config, kubectlReader{})
}

func observeCluster(ctx context.Context, config Deployment, reader clusterReader) (map[string]any, error) {
	if err := validateClusterScope(config); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, 35*time.Second)
	defer cancel()
	nodes, missing, err := readClusterNodes(ctx, config, reader)
	if err != nil {
		return nil, err
	}
	deployments, err := readClusterDeployments(ctx, config, reader)
	if err != nil {
		return nil, err
	}
	state := "OBSERVED"
	if len(missing) > 0 {
		state = "INCOMPLETE"
	}
	if len(deployments) == 0 {
		state = "NO_DATA"
	}
	return map[string]any{
		"observedAt":                time.Now().UTC(),
		"context":                   config.Spec.Installation.Context,
		"namespace":                 config.Spec.Installation.Namespace,
		"installation":              config.Metadata.Name,
		"nodes":                     nodes,
		"unreportedConfiguredNodes": missing,
		"deployments":               deployments,
		"observationState":          state,
		"capacityQualified":         false,
		"productionAuthorized":      false,
	}, nil
}

// ClusterCommand supports fixed read-only CLI views. Application services are
// represented by their existing Helm Deployments, not arbitrary Kubernetes kinds.
func ClusterCommand(ctx context.Context, config Deployment, kind, name string) (map[string]any, error) {
	return clusterCommand(ctx, config, kind, name, kubectlReader{})
}

func clusterCommand(ctx context.Context, config Deployment, kind, name string, reader clusterReader) (map[string]any, error) {
	if err := validateClusterScope(config); err != nil {
		return nil, err
	}
	if name != "" && !clusterResourceName.MatchString(name) {
		return nil, errors.New("invalid infrastructure resource name")
	}
	if strings.HasSuffix(kind, "inspect") && name == "" {
		return nil, errors.New("inspection requires an explicit resource name")
	}
	if (kind == "health" || strings.HasSuffix(kind, "list")) && name != "" {
		return nil, errors.New("resource name is only valid for inspection")
	}
	switch kind {
	case "health":
		return observeCluster(ctx, config, reader)
	case "nodes list", "nodes inspect":
		nodes, missing, err := readClusterNodes(ctx, config, reader)
		if err != nil {
			return nil, err
		}
		if kind == "nodes list" {
			return map[string]any{"nodes": nodes, "unreportedConfiguredNodes": missing}, nil
		}
		for _, node := range nodes {
			if node["name"] == name {
				return node, nil
			}
		}
		return nil, errors.New("configured node was not reported by the approved cluster")
	case "services list", "services inspect":
		deployments, err := readClusterDeployments(ctx, config, reader)
		if err != nil {
			return nil, err
		}
		if kind == "services list" {
			return map[string]any{"services": deployments}, nil
		}
		for _, deployment := range deployments {
			if deployment["name"] == name {
				return deployment, nil
			}
		}
		return nil, errors.New("application service was not reported in the approved installation")
	default:
		return nil, errors.New("cluster command is not in the read-only allow-list")
	}
}
