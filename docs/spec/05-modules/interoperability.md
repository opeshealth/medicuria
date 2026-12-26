# Interoperability

**State on 24 December 2026:** built; not accepted. All modules: [module table](README.md).

## What it is for

Connects Medicuria to partners such as OHN, payers and laboratories, with limited credentials, contracts and controlled resending.

## Who uses it

- The IT administrator and hospital director.
- Jobs with its pages in their menu: Hospital director, IT administrator.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A partner is added, tested and then switched on. No data leaves before that.
- Messages are sent with retries. A message that keeps failing is put aside.
- Resending is asked for and approved after a check of its effect.
- Partners can be paused or ended.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Partner integration directory | `/workforce/integrations/partner-integration-directory` | Partner, contracts, scopes, environment, status and owner | Open partner integration |
| Developer API catalogue | `/workforce/integrations/developer-api-catalogue` | Versioned contracts, examples, authentication, quotas, changelog and deprecation | Open endpoint documentation |
| Developer application and credentials | `/workforce/integrations/developer-application-and-credentials` | Application, environment, approved scopes, credential expiry and callback domains | Request scoped credentials |
| Integration message monitor | `/workforce/integrations/integration-message-monitor` | Correlation ID, source, destination, contract, processing status and redacted error | Open message trace |
| Mapping and contract validation | `/workforce/integrations/mapping-and-contract-validation` | Source fields, target fields, terminology mappings, fixture results and version | Approve mapping version |
| Quarantine and replay review | `/workforce/integrations/quarantine-and-replay-review` | Failure, original event, deduplication, external effects, proposed replay scope | Authorize controlled replay |

## Settings

4 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `default_deadline_seconds` | Delivery deadline when none is given, in seconds | `3600` | on a page |
| `partner_types` | Partner types | `[{"code": "HOSPITAL", "en": "Hospital", "fr": "Hôpital"},...` | on a page |
| `retry_base_seconds` | Seconds before the first delivery retry | `30` | on a page |
| `retry_cap_seconds` | Longest wait between delivery retries, in seconds | `900` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: integration-management-core. Contract: 2 files, 27 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (17, in the database of integration-management-core, schema `medicuria_integration`): every table.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- FHIR R4 and HL7 messages can be sent out by adapters that exist in the code and are off.
- The OHN exchange of the [health programmes](health-programmes.md) uses its own contract.

## Not built or not proven

- No partner is connected.
- There is no FHIR server: other systems cannot read from Medicuria by FHIR.
- None of the 44 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M35 |
| File stem | interoperability |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m35-integrations-v1.yaml`, `medicuria-ohn-exchange-v1.yaml` |
| Screens | M35-S01, M35-S02, M35-S03, M35-S04, M35-S05, M35-S06 |
| Requirement IDs (`registers/acceptance/specifications/interoperability.json`) | M35-SPEC-LIFECYCLE, M35-UX-PERSONAS, M35-UX-WORKFLOW, M35-S01-FIELDS, M35-S01-ACTION, M35-S02-FIELDS, M35-S02-ACTION, M35-S03-FIELDS, M35-S03-ACTION, M35-S04-FIELDS, M35-S04-ACTION, M35-S05-FIELDS, M35-S05-ACTION, M35-S06-FIELDS, M35-S06-ACTION, M35-SAFETY-H10, M35-UX01, M35-UX02, M35-UX03, M35-UX04, M35-UX05, M35-UX06, M35-UX07, M35-UX08, M35-UX09, M35-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-H10 |
| Other acceptance items (`registers/acceptance/modules/interoperability.json`) | M35-LIFECYCLE, M35-GATE-FUNCTIONAL, M35-GATE-API, M35-GATE-DATABASE, M35-GATE-WEB, M35-GATE-NATIVE, M35-GATE-SECURITY, M35-GATE-RELIABILITY, M35-GATE-INTEGRATION, M35-GATE-REPORTS, M35-GATE-OPERATIONS, M35-GATE-CLINICAL |
