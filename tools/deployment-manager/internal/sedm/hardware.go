package sedm

import "fmt"

// HardwareFacts is what the manager observed about the machine. Vendor and model are recorded for the
// commissioning record only. They never decide compatibility: any x86-64 server (HPE, Dell, Lenovo, Supermicro,
// Cisco, Fujitsu, a white-box server or a virtual machine) that meets the minimums is compatible.
type HardwareFacts struct {
	Vendor                  string `json:"vendor,omitempty"`
	Model                   string `json:"model,omitempty"`
	Architecture            string `json:"architecture"`
	LogicalCPUs             int    `json:"logicalCpus"`
	MemoryBytes             uint64 `json:"memoryBytes"`
	SystemDiskBytes         uint64 `json:"systemDiskBytes"`
	BootMode                string `json:"bootMode,omitempty"`
	LinkedNetworkInterfaces int    `json:"linkedNetworkInterfaces"`
	Virtual                 bool   `json:"virtual"`
}

type HardwareMinimums struct {
	Architecture      string `json:"architecture"`
	LogicalCPUs       int    `json:"logicalCpus"`
	MemoryBytes       uint64 `json:"memoryBytes"`
	SystemDiskBytes   uint64 `json:"systemDiskBytes"`
	NetworkInterfaces int    `json:"networkInterfaces"`
}

// StandaloneMinimums are engineering minimums for the single-server air-gapped profile: the production chart asks
// for about 12 GiB of memory before PostgreSQL, the cluster and identity services. They are not a capacity
// qualification, which needs a measured load test on the actual server.
var StandaloneMinimums = HardwareMinimums{Architecture: "amd64", LogicalCPUs: 8, MemoryBytes: 32 << 30, SystemDiskBytes: 500 << 30, NetworkInterfaces: 1}

func gib(value uint64) string { return fmt.Sprintf("%.0f GiB", float64(value)/float64(1<<30)) }

// EvaluateHardware compares observed facts with the minimums. A value that was not observed is UNVERIFIED, never a pass.
func EvaluateHardware(facts HardwareFacts, minimums HardwareMinimums) []Check {
	checks := []Check{}
	add := func(id, status, message, remediation string) {
		checks = append(checks, Check{ID: id, Status: status, Message: message, Remediation: remediation})
	}
	if facts.Architecture == "" {
		add("hardware-architecture", "UNVERIFIED", "Processor architecture was not observed", "Run the check on the target server")
	} else if facts.Architecture != minimums.Architecture {
		add("hardware-architecture", "FAIL", fmt.Sprintf("Processor architecture is %s, the package is built for %s", facts.Architecture, minimums.Architecture), "Use an x86-64 server")
	} else {
		add("hardware-architecture", "PASS", "x86-64 processor", "")
	}
	if facts.LogicalCPUs == 0 {
		add("hardware-cpu", "UNVERIFIED", "Processor count was not observed", "Run the check on the target server")
	} else if facts.LogicalCPUs < minimums.LogicalCPUs {
		add("hardware-cpu", "FAIL", fmt.Sprintf("%d logical processors, at least %d required", facts.LogicalCPUs, minimums.LogicalCPUs), "Use a server with more processor cores")
	} else {
		add("hardware-cpu", "PASS", fmt.Sprintf("%d logical processors", facts.LogicalCPUs), "")
	}
	if facts.MemoryBytes == 0 {
		add("hardware-memory", "UNVERIFIED", "Memory size was not observed", "Run the check on the target server")
	} else if facts.MemoryBytes < minimums.MemoryBytes {
		add("hardware-memory", "FAIL", fmt.Sprintf("%s of memory, at least %s required", gib(facts.MemoryBytes), gib(minimums.MemoryBytes)), "Add memory or use a larger server")
	} else {
		add("hardware-memory", "PASS", gib(facts.MemoryBytes)+" of memory", "")
	}
	if facts.SystemDiskBytes == 0 {
		add("hardware-storage", "UNVERIFIED", "Storage capacity was not observed", "Run the check on the target server")
	} else if facts.SystemDiskBytes < minimums.SystemDiskBytes {
		add("hardware-storage", "FAIL", fmt.Sprintf("%s of storage, at least %s required", gib(facts.SystemDiskBytes), gib(minimums.SystemDiskBytes)), "Add storage. Use mirrored or RAID-protected disks")
	} else {
		add("hardware-storage", "PASS", gib(facts.SystemDiskBytes)+" of storage", "")
	}
	if facts.LinkedNetworkInterfaces < minimums.NetworkInterfaces {
		add("hardware-network", "FAIL", "No network interface with a link", "Connect the server to the hospital network")
	} else {
		add("hardware-network", "PASS", fmt.Sprintf("%d network interface(s) with a link", facts.LinkedNetworkInterfaces), "")
	}
	// UEFI and legacy BIOS servers are both accepted, so older enterprise servers are not excluded.
	add("hardware-boot-mode", "PASS", "Boot mode "+orUnknown(facts.BootMode)+" is accepted", "")
	identity := "Vendor and model are recorded for the commissioning record only and do not affect compatibility"
	add("hardware-vendor", "PASS", identity, "")
	return checks
}

func orUnknown(value string) string {
	if value == "" {
		return "unknown"
	}
	return value
}
