# Read-only hardware observations

`deploy/installer/redfish_inventory.py` supports the standard Redfish ComputerSystem collection for a separately authorized management endpoint. It reads manufacturer, model, processor summary, total memory, power state and aggregate health. It sends GET requests only, refuses redirects and remote member links, uses certificate verification with an optional local CA, caps responses/member count and applies an eight-second request timeout. Token material is read from a protected file and excluded from output. Proxy environment variables are ignored to prevent forwarding management credentials through an unexpected proxy.

```sh
python3 deploy/installer/redfish_inventory.py --endpoint https://management.hospital.example --token-file /secure/redfish-session-token --ca-file /secure/hospital-management-ca.pem
```

The management account must have read-only inventory permission. Obtain its session through the vendor's approved authentication procedure. Keep tokens out of shell arguments, source, support bundles and telemetry. On POSIX, token files must have no group/other access. On Windows, the hospital operator must restrict ACLs because POSIX mode checks cannot establish Windows custody.

Missing fields remain null. An empty or partial response does not establish healthy hardware. The adapter reports whether the collection was paginated and does not silently follow additional endpoints. RAID, disk topology, temperature, link speed, firmware compliance and sensor-specific details require additional reviewed read-only adapters. No RAID, power, boot or firmware action is supported by this utility.

Standard schema compatibility does not qualify a specific HPE ProLiant/iLO, Dell PowerEdge/iDRAC, Lenovo ThinkSystem/XClarity or generic server generation. Capture real read-only results and review the vendor's support contract before accepting a particular model. Inventory is separate from clinical workload capacity testing. The implemented fields follow the DMTF ComputerSystem and collection schemas. [DMTF ComputerSystem](https://redfish.dmtf.org/schemas/v1/ComputerSystem.v1_25_0.json) · [DMTF ComputerSystem collection](https://redfish.dmtf.org/schemas/v1/ComputerSystemCollection.json)

## Supported servers

Any x86-64 server that meets the minimums is compatible: HPE ProLiant, Dell PowerEdge, Lenovo ThinkSystem, Supermicro, Cisco, Fujitsu, other white-box servers and virtual machines. UEFI and legacy BIOS are both accepted. `medicuriactl doctor` reports `hardwareCompatibility` (architecture, processors, memory, storage, network, boot mode). The vendor and model are recorded for the commissioning record and never decide the result; a unit test proves this. Values that cannot be observed are `UNVERIFIED`, not a pass.

The single-server minimums are 8 logical processors, 32 GiB memory, 500 GiB storage and one linked network interface. These are engineering minimums, not a capacity qualification: measure the actual server under load before go-live. HPE ProLiant Gen11 is the first physical qualification target, not the only supported hardware. Each model still needs its own captured read-only inventory and the vendor's support contract reviewed.
