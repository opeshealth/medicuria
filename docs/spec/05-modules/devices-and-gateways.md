# Devices and gateways

**Stage: 1 Written.** The biomedical technician can enrol a device and link it to a patient, and the head of that department decides on held readings, but an accepted reading stays in this module and does not reach the patient's vital signs or laboratory results.

**Next step to the following stage:** make vital signs (M06) and laboratory (M11) receive the accepted readings; today no service copies them.

**Needed on the first days of the hospital (reception, cashier, triage, doctor):** no. Staff type the values from the machine.

## What it is for

Enrols analysers, monitors and bedside devices, links them to patients and checks their clock and units before a reading is accepted. Used by the biomedical technician, the head of that department and the IT administrator; the hospital director reads.

## How the work goes

1. A device model and its field mapping are proposed and approved. The device or gateway is enrolled with its own key and activated.
2. The device is linked to a patient for a time, and another person confirms the link.
3. A reading with no confirmed link, a doubtful clock or a wrong unit is held. The head of the department releases or refuses it.
4. A gateway reports its contact and faults. A device can be blocked, put back in use or retired.

## Screens

| Screen | Address |
|---|---|
| Devices and gateways | `/workforce/devices/device-and-gateway-fleet` |
| Enrolment and mapping | `/workforce/devices/device-enrolment-and-mapping` |
| Link to a patient | `/workforce/devices/patient-device-association` |
| Held readings | `/workforce/devices/device-data-review-and-quarantine` |
| Gateway diagnostics | `/workforce/devices/gateway-diagnostics` |

## Settings

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m36.facilityPolicy` | Device clock and heartbeat limits | none (the hospital enters it) | on a page |
| `device_enrolment_needs_second_person` | Another person approves a device model and activates the device | `1` | on a page |
| `device_patient_link_needs_second_person` | Another person confirms the link between device and patient | `1` | on a page |
| `device_reading_needs_second_person` | Another person decides on a held reading | `1` | on a page |
| `device_release_needs_second_person` | Another person puts a blocked device back in use | `1` | on a page |

The four second-person settings are kept with the hospital settings (M29).

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Runs only when `MEDICURIA_M36_ENABLED` and `MEDICURIA_M36_AUTHORIZATION_REF` are set ([quality and release](../06-quality-and-release.md)).
<!-- BEGIN FROM MODULE-MAP -->
- Tables (13, in the database of operations-core, schema `medicuria_operations`): `m36_*`.
- Sends: `m36.reading.accepted` and others, own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Vital signs (M06) can ask whether a device is active and linked to the patient, and medication administration (M09) can check a product scan here. Neither copies a measurement.
- The equipment itself is in [assets and maintenance](assets-and-maintenance.md).

## Not built or not proven

- The way from an accepted reading to the patient's record.
- The API contract file.
- The bedside screens do not send the device yet: see [observations and vitals](observations-and-vitals.md).
- No real machine has been tried.
- Automatic tests use invented data; they are not hospital approval.

## Done when

- [ ] The biomedical technician enrols a real machine of the hospital, and a second person activates it.
- [ ] It is linked to a patient at the bedside, and a second person confirms the link.
- [ ] A reading appears in the right patient's record with the machine's own value, unit and time; the nurse compares it with the machine's display.
- [ ] A reading without a confirmed link, or with a wrong clock, is held and does not reach the record.
- [ ] After the link ends, no further reading goes to that patient.
- [ ] A person without the right is refused, also when they open the address directly.
- [ ] All pages are correct in French.

## Reference

| Item | Values |
|---|---|
| Module | M36, `devices-and-gateways` |
| Contracts (`contracts/openapi/`) | none |
