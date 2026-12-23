# Interoperability

**State:** Built; not accepted. Checked against the code on 23 December 2026. No partner connected; no FHIR server. All modules: [module table](README.md).

## Purpose

Connects Medicuria to partners (OHN, payers, laboratories) with scoped credentials, contracts and controlled replay; later offers a FHIR facade.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Hospital director, IT administrator.
- Users named in the source architecture: Integration operator; authorized partner developer.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Partner integration directory | `/workforce/integrations/partner-integration-directory` | Partner, contracts, scopes, environment, status and owner | Open partner integration |
| Developer API catalogue | `/workforce/integrations/developer-api-catalogue` | Versioned contracts, examples, authentication, quotas, changelog and deprecation | Open endpoint documentation |
| Developer application and credentials | `/workforce/integrations/developer-application-and-credentials` | Application, environment, approved scopes, credential expiry and callback domains | Request scoped credentials |
| Integration message monitor | `/workforce/integrations/integration-message-monitor` | Correlation ID, source, destination, contract, processing status and redacted error | Open message trace |
| Mapping and contract validation | `/workforce/integrations/mapping-and-contract-validation` | Source fields, target fields, terminology mappings, fixture results and version | Approve mapping version |
| Quarantine and replay review | `/workforce/integrations/quarantine-and-replay-review` | Failure, original event, deduplication, external effects, proposed replay scope | Authorize controlled replay |

## Main workflows

- Life cycle: partner onboarded → tested → enabled → suspended → retired; versioned contract and replay controls.
- Onboard partner, scope credentials, test contracts, enable traffic; failed messages quarantine and replay requires effect-aware review.
- Partner data leaves the hospital only after the partner is enabled.

## Settings

Made from the settings register on 23 December 2026 (4 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `default_deadline_seconds` | Delivery deadline when none is given, in seconds | `3600` | Yes |
| `partner_types` | Partner types | `[{"code": "HOSPITAL", "en": "Hospital", "fr": "Hôpital"},...` | Yes |
| `retry_base_seconds` | Seconds before the first delivery retry | `30` | Yes |
| `retry_cap_seconds` | Longest wait between delivery retries, in seconds | `900` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| Partner enablement and outbound mappings approved by a second person | `workflowRules.integration.partner_enablement_second_person` | On | hardcoded | Data leaves the hospital. |
| Message replay and dead-letter handling approved by a second person | `workflowRules.integration.replay_second_person` | Off | hardcoded | Shortest real path. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Post-restore repeated external action.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: integration-management-core. Contract: 2 files, 27 operations, 12 with a described answer.
- Acceptance: 0 of 44 items in `registers/acceptance/modules/interoperability.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- No FHIR facade, no partner credentials, no SDK.
- API product layer (catalogue, sandbox keys, quotas) not built.

## Open decisions for the owner

None recorded.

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
