# Read-only hardware observations

`deploy/installer/redfish_inventory.py` supports the standard Redfish ComputerSystem collection for a separately authorized management endpoint. It reads manufacturer, model, processor summary, total memory, power state and aggregate health. It sends GET requests only, refuses redirects and remote member links, uses certificate verification with an optional local CA, caps responses/member count and applies an eight-second request timeout. Token material is read from a protected file and excluded from output. Proxy environment variables are ignored to prevent forwarding management credentials through an unexpected proxy.

```sh
python3 deploy/installer/redfish_inventory.py --endpoint https://management.hospital.example --token-file /secure/redfish-session-token --ca-file /secure/hospital-management-ca.pem
```

The management account must have read-only inventory permission. Obtain its session through the vendor's approved authentication procedure. Keep tokens out of shell arguments, source, support bundles and telemetry. On POSIX, token files must have no group/other access. On Windows, the hospital operator must restrict ACLs because POSIX mode checks cannot establish Windows custody.

Missing fields remain null. An empty or partial response does not establish healthy hardware. The adapter reports whether the collection was paginated and does not silently follow additional endpoints. RAID, disk topology, temperature, link speed, firmware compliance and sensor-specific details require additional reviewed read-only adapters. No RAID, power, boot or firmware action is supported by this utility.

Standard schema compatibility does not qualify a specific HPE ProLiant/iLO, Dell PowerEdge/iDRAC, Lenovo ThinkSystem/XClarity or generic server generation. Capture real read-only results and review the vendor's support contract before accepting a particular model. Inventory is separate from clinical workload capacity testing. The implemented fields follow the DMTF ComputerSystem and collection schemas. [DMTF ComputerSystem](https://redfish.dmtf.org/schemas/v1/ComputerSystem.v1_25_0.json) · [DMTF ComputerSystem collection](https://redfish.dmtf.org/schemas/v1/ComputerSystemCollection.json)
