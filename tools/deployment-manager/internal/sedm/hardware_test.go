// Proves that any suitable server passes whatever its make, and that an unknown value is not reported as good. Needs only the Go tools.

package sedm

import "testing"

func statusOf(checks []Check, id string) string {
	for _, check := range checks {
		if check.ID == id {
			return check.Status
		}
	}
	return "MISSING"
}

func serverFacts(vendor, model string) HardwareFacts {
	return HardwareFacts{Vendor: vendor, Model: model, Architecture: "amd64", LogicalCPUs: 32, MemoryBytes: 128 << 30,
		SystemDiskBytes: 2 << 40, BootMode: "UEFI", LinkedNetworkInterfaces: 2}
}

func TestAnyCompatibleX8664ServerPassesWhateverTheVendor(t *testing.T) {
	servers := []HardwareFacts{
		serverFacts("HPE", "ProLiant DL380 Gen11"),
		serverFacts("Dell Inc.", "PowerEdge R760"),
		serverFacts("Lenovo", "ThinkSystem SR650 V3"),
		serverFacts("Supermicro", "SYS-121C-TN10R"),
		serverFacts("Cisco Systems Inc", "UCSC-C220-M7"),
		serverFacts("Fujitsu", "PRIMERGY RX2540 M7"),
		serverFacts("", ""),
	}
	virtual := serverFacts("VMware, Inc.", "VMware20,1")
	virtual.Virtual = true
	servers = append(servers, virtual)
	for _, facts := range servers {
		checks := EvaluateHardware(facts, StandaloneMinimums)
		for _, check := range checks {
			if check.Status != "PASS" {
				t.Fatalf("%s %s: check %s is %s (%s), vendor must never gate compatibility", facts.Vendor, facts.Model, check.ID, check.Status, check.Message)
			}
		}
	}
}

func TestVendorNeverChangesAnyCheckOutcome(t *testing.T) {
	weak := serverFacts("HPE", "ProLiant")
	weak.MemoryBytes = 8 << 30
	other := weak
	other.Vendor, other.Model = "Dell Inc.", "PowerEdge R660"
	a, b := EvaluateHardware(weak, StandaloneMinimums), EvaluateHardware(other, StandaloneMinimums)
	for index := range a {
		if a[index].ID != b[index].ID || a[index].Status != b[index].Status {
			t.Fatalf("check %s differs between vendors: %s vs %s", a[index].ID, a[index].Status, b[index].Status)
		}
	}
	if statusOf(a, "hardware-memory") != "FAIL" {
		t.Fatal("8 GiB must fail the single-server memory minimum for every vendor")
	}
}

func TestIncompatibleOrUnobservedHardwareIsReportedHonestly(t *testing.T) {
	arm := serverFacts("Ampere", "Altra")
	arm.Architecture = "arm64"
	if statusOf(EvaluateHardware(arm, StandaloneMinimums), "hardware-architecture") != "FAIL" {
		t.Fatal("the offline package is built for x86-64, ARM must fail")
	}
	few := serverFacts("Dell Inc.", "PowerEdge")
	few.LogicalCPUs = 2
	few.SystemDiskBytes = 100 << 30
	few.LinkedNetworkInterfaces = 0
	checks := EvaluateHardware(few, StandaloneMinimums)
	for _, id := range []string{"hardware-cpu", "hardware-storage", "hardware-network"} {
		if statusOf(checks, id) != "FAIL" {
			t.Fatalf("%s must fail, got %s", id, statusOf(checks, id))
		}
	}
	unknown := HardwareFacts{Architecture: "amd64"}
	checks = EvaluateHardware(unknown, StandaloneMinimums)
	for _, id := range []string{"hardware-cpu", "hardware-memory", "hardware-storage"} {
		if statusOf(checks, id) != "UNVERIFIED" {
			t.Fatalf("a value that was not observed must be UNVERIFIED, not a pass: %s=%s", id, statusOf(checks, id))
		}
	}
	if statusOf(EvaluateHardware(serverFacts("x", "y"), StandaloneMinimums), "hardware-boot-mode") != "PASS" {
		t.Fatal("UEFI must pass")
	}
	bios := serverFacts("Lenovo", "older server")
	bios.BootMode = "BIOS"
	if statusOf(EvaluateHardware(bios, StandaloneMinimums), "hardware-boot-mode") != "PASS" {
		t.Fatal("legacy BIOS servers must be accepted")
	}
}
