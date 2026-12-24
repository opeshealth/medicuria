// Looks at the machine and the repository before an installation: hardware, tools, topology and the list of services.
// What was not observed is reported as unverified, never as passed.

package sedm

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

type Check struct {
	ID          string `json:"id"`
	Status      string `json:"status"`
	Message     string `json:"message"`
	Remediation string `json:"remediation,omitempty"`
}

// Discover reports what this machine is. A value that cannot be read is left out.
func Discover() map[string]any {
	result := map[string]any{"os": runtime.GOOS, "architecture": runtime.GOARCH, "logicalCPUs": runtime.NumCPU(), "observedAt": time.Now().UTC(), "capacityQualified": false}
	if data, err := os.ReadFile("/proc/meminfo"); err == nil {
		for _, line := range strings.Split(string(data), "\n") {
			fields := strings.Fields(line)
			if len(fields) >= 2 && (fields[0] == "MemTotal:" || fields[0] == "MemAvailable:") {
				value, err := strconv.ParseUint(fields[1], 10, 64)
				if err == nil {
					result[strings.TrimSuffix(fields[0], ":")+"Bytes"] = value * 1024
				}
			}
		}
	}
	if data, err := os.ReadFile("/proc/cpuinfo"); err == nil {
		for _, line := range strings.Split(string(data), "\n") {
			fields := strings.SplitN(line, ":", 2)
			if len(fields) == 2 && strings.TrimSpace(fields[0]) == "model name" {
				result["cpuModel"] = strings.TrimSpace(fields[1])
				break
			}
		}
	}
	if data, err := os.ReadFile("/etc/os-release"); err == nil {
		values := map[string]string{}
		scanner := bufio.NewScanner(strings.NewReader(string(data)))
		for scanner.Scan() {
			parts := strings.SplitN(scanner.Text(), "=", 2)
			if len(parts) == 2 && (parts[0] == "ID" || parts[0] == "VERSION_ID" || parts[0] == "PRETTY_NAME") {
				values[parts[0]] = strings.Trim(parts[1], `"`)
			}
		}
		result["distribution"] = values
	}
	interfaces := []map[string]any{}
	if list, err := net.Interfaces(); err == nil {
		for _, item := range list {
			entry := map[string]any{"name": item.Name, "mtu": item.MTU, "up": item.Flags&net.FlagUp != 0, "loopback": item.Flags&net.FlagLoopback != 0}
			if speed, err := os.ReadFile(filepath.Join("/sys/class/net", item.Name, "speed")); err == nil {
				entry["linkSpeedMbps"] = strings.TrimSpace(string(speed))
			}
			interfaces = append(interfaces, entry)
		}
	}
	result["interfaces"] = interfaces
	facts := observeHardware(result, interfaces)
	result["hardware"] = facts
	result["hardwareCompatibility"] = EvaluateHardware(facts, StandaloneMinimums)
	result["tools"] = ToolAvailability()
	result["unobserved"] = []string{"RAID controller health", "hardware capacity qualification", "backup destination access", "local registry health", "DNS and time-source qualification", "replication lag", "RPO and RTO"}
	return result
}

func ToolAvailability() map[string]bool {
	result := map[string]bool{}
	for _, name := range []string{"helm", "kubectl", "ansible-playbook", "psql", "pgbackrest", "docker"} {
		_, err := exec.LookPath(name)
		result[name] = err == nil
	}
	return result
}

type Profile struct {
	MinimumNodes                   int  `json:"minimumNodes"`
	MinimumApplicationNodes        int  `json:"minimumApplicationNodes"`
	MinimumDatabaseNodes           int  `json:"minimumDatabaseNodes"`
	MinimumCoordinationNodes       int  `json:"minimumCoordinationNodes"`
	MinimumControlPlaneNodes       int  `json:"minimumControlPlaneNodes"`
	IndependentCoordinatorRequired bool `json:"independentCoordinatorRequired"`
}

// ValidateProfile compares the configured nodes with the reviewed minimum of the chosen profile.
func ValidateProfile(root string, config Deployment) error {
	data, err := os.ReadFile(filepath.Join(root, "deploy/profiles/profiles.json"))
	if err != nil {
		return err
	}
	var profiles struct {
		Profiles map[string]Profile `json:"profiles"`
	}
	if err = json.Unmarshal(data, &profiles); err != nil {
		return err
	}
	profile, ok := profiles.Profiles[config.Spec.Profile]
	if !ok {
		return errors.New("deployment profile has no reviewed topology contract")
	}
	counts := map[string]int{}
	independent := false
	for _, node := range config.Spec.Nodes {
		roles := map[string]bool{}
		for _, role := range node.Roles {
			counts[role]++
			roles[role] = true
		}
		if roles["coordination"] && !roles["application"] && !roles["database"] {
			independent = true
		}
	}
	if len(config.Spec.Nodes) < profile.MinimumNodes || counts["application"] < profile.MinimumApplicationNodes || counts["database"] < profile.MinimumDatabaseNodes || counts["coordination"] < profile.MinimumCoordinationNodes || counts["control-plane"] < profile.MinimumControlPlaneNodes {
		return errors.New("node roles do not meet the selected profile contract")
	}
	if profile.IndependentCoordinatorRequired && !independent {
		return errors.New("selected profile requires an independent coordinator")
	}
	return nil
}

// Preflight lists the checks before an installation. What only a live test can prove is always listed as UNVERIFIED.
func Preflight(root string, config Deployment) []Check {
	checks := []Check{}
	if err := config.Validate(); err != nil {
		checks = append(checks, Check{"configuration", "FAIL", err.Error(), "Correct the deployment specification"})
	} else {
		checks = append(checks, Check{"configuration", "PASS", "Configuration invariants validated", ""})
	}
	if err := ValidateProfile(root, config); err != nil {
		checks = append(checks, Check{"topology", "FAIL", err.Error(), "Provide the required independent failure domains"})
	} else {
		checks = append(checks, Check{"topology", "PASS", "Configured roles meet candidate topology minima", ""})
	}
	for tool, available := range ToolAvailability() {
		status := "PASS"
		message := "Tool is on the local path"
		if !available {
			status = "WARNING"
			message = "Tool is unavailable"
		}
		checks = append(checks, Check{tool, status, message, "Use the approved pinned local package manifest"})
	}
	if runtime.GOOS != "linux" {
		checks = append(checks, Check{"installation-host", "BLOCKED", "Host provisioning targets Ubuntu Server LTS", "Run host provisioning against an approved Linux target"})
	}
	for _, id := range []string{"identity", "kms", "database-rls", "restore-rehearsal", "cluster-network", "clinical-release"} {
		checks = append(checks, Check{id, "UNVERIFIED", "Independent live evidence has not been supplied", "Complete the existing platform acceptance process"})
	}
	return checks
}

// RepositoryInventory scans the checkout, or reads the stored inventory when this is an offline release without Git.
func RepositoryInventory(ctx context.Context, root string) (json.RawMessage, error) {
	if _, err := os.Stat(filepath.Join(root, ".git")); os.IsNotExist(err) {
		data, readErr := boundedFile(filepath.Join(root, "medicuria-deployment-inventory.json"), 8<<20)
		if readErr != nil {
			return nil, errors.New("offline release requires its source-derived deployment inventory")
		}
		var inventory struct {
			APIVersion string `json:"apiVersion"`
		}
		if err = json.Unmarshal(data, &inventory); err != nil || inventory.APIVersion != "medicuria.sedm.inventory.v1" {
			return nil, errors.New("invalid offline source inventory")
		}
		return data, nil
	}
	script, err := Within(root, "tools/deployment-manager/inventory/scan.py")
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	command := exec.CommandContext(ctx, "python", script, "--root", root)
	command.Dir = root
	command.Env = append(os.Environ(), "PYTHONUTF8=1", "PYTHONIOENCODING=utf-8")
	output, err := command.Output()
	if err != nil {
		return nil, errors.New("repository inventory scan failed, Python 3 is required for source inventory")
	}
	if !json.Valid(output) || len(output) > 8<<20 {
		return nil, errors.New("inventory output is invalid or oversized")
	}
	return output, nil
}

func readTrimmed(path string) string {
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(data))
}

// observeHardware reads vendor-neutral facts. DMI strings identify the vendor for the record only.
func observeHardware(result map[string]any, interfaces []map[string]any) HardwareFacts {
	facts := HardwareFacts{Architecture: runtime.GOARCH, LogicalCPUs: runtime.NumCPU(), SystemDiskBytes: systemDiskBytes()}
	if memory, ok := result["MemTotalBytes"].(uint64); ok {
		facts.MemoryBytes = memory
	}
	facts.Vendor = readTrimmed("/sys/class/dmi/id/sys_vendor")
	facts.Model = readTrimmed("/sys/class/dmi/id/product_name")
	if _, err := os.Stat("/sys/firmware/efi"); err == nil {
		facts.BootMode = "UEFI"
	} else if _, err := os.Stat("/sys/class/dmi/id"); err == nil {
		facts.BootMode = "BIOS"
	}
	if data, err := os.ReadFile("/proc/cpuinfo"); err == nil && strings.Contains(string(data), " hypervisor") {
		facts.Virtual = true
	}
	for _, entry := range interfaces {
		if entry["up"] == true && entry["loopback"] == false {
			facts.LinkedNetworkInterfaces++
		}
	}
	return facts
}
