# Interoperability

**Stage: 1 Written.** The IT administrator can register a partner, propose field mappings, and the hospital director can check and approve them, but no message can leave the hospital.

**Next step to the following stage:** give the sending part its message content: no class supplies it (`OutboundPayloadSource`), so the FHIR and HL7 senders cannot be switched on.

**Needed on the first days of the hospital (reception, cashier, triage, doctor):** no.

## What it is for

Connects Medicuria to other organisations, such as insurers and laboratories, with checked partners, agreed field mappings and controlled resending. For the IT administrator and the hospital director.

## How the work goes

1. The IT administrator registers a partner. The hospital director verifies it and switches it on. It can be suspended or retired.
2. A data service and the mapping of its fields are approved by a second person, unless the hospital switched that off. Access of an application and its key reference always need another person.
3. A message that is doubtful is held for review. Sending it again needs a request and an approval.
4. A message that is due is sent when a person presses **Run due deliveries now**; nothing sends by itself on a timer. After the last try it stops and waits for a person.

Without a sender switched on, every delivery is recorded as not configured. It is never shown as delivered. Approving an application issues no access key.

## Screens

| Screen | Address |
|---|---|
| Partners | `/workforce/integrations/partner-integration-directory` |
| Data services | `/workforce/integrations/developer-api-catalogue` |
| Partner applications | `/workforce/integrations/developer-application-and-credentials` |
| Messages | `/workforce/integrations/integration-message-monitor` |
| Field mappings | `/workforce/integrations/mapping-and-contract-validation` |
| Held messages and resending | `/workforce/integrations/quarantine-and-replay-review` |

## Settings

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `default_deadline_seconds` | Delivery deadline when none is given, in seconds | `3600` | on a page |
| `partner_types` | Partner types | `[{"code": "HOSPITAL", "en": "Hospital", "fr": "Hôpital"},...` | on a page |
| `retry_base_seconds` | Seconds before the first delivery retry | `30` | on a page |
| `retry_cap_seconds` | Longest wait between delivery retries, in seconds | `900` | on a page |
| `delivery_max_attempts` | Tries before a message stops and waits for a person | `3` | on a page |
| `partner_needs_second_person` | A partner is verified and enabled by other people than the one who registered it (if not, the same person may) | `1` | on a page |
| `api_publish_needs_second_person` | An interface is published by another person than its author (if not, the same person may) | `1` | on a page |
| `mapping_needs_second_person` | A translation of fields is validated and approved by other people than its author (if not, the same person may) | `1` | on a page |
| `message_review_needs_second_person` | A message held aside is accepted by another person than the one who received it (if not, the same person may) | `1` | on a page |
| `replay_review_needs_second_person` | Sending a message again is approved by another person than the one who asked (if not, the same person may) | `1` | on a page |
| `event_type_needs_second_person` | A kind of message is put in use or taken out of use by another person than its author (if not, the same person may) | `1` | on a page |
| `dead_letter_needs_second_person` | An undelivered message is settled by another person than the one who recorded it (if not, the same person may) | `1` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: integration-management-core. Contract: 23 operations. The exchange with OHN has its own contract and belongs to the [health programmes](health-programmes.md).
<!-- BEGIN FROM MODULE-MAP -->
- Tables (17, in the database of integration-management-core, schema `medicuria_integration`): every table.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->

## Not built or not proven

- The content of outgoing messages, automatic sending, and keys for partners.
- A FHIR server: other systems cannot read from Medicuria by FHIR.
- No partner is connected.
- Automatic tests use invented data; they are not hospital approval.

## Done when

- [ ] The IT administrator registers a partner, and the hospital director verifies it and switches it on.
- [ ] A real message reaches the partner, and the partner confirms the right patient and values.
- [ ] A message that fails is tried again, then stops and is shown to a person; sending it again makes no duplicate at the partner.
- [ ] A suspended partner receives nothing.
- [ ] The person who proposed a partner or mapping cannot approve it, unless the hospital switched that off; a nurse or cashier is refused the pages.
- [ ] All pages are correct in French.

## Reference

| Item | Values |
|---|---|
| Module | M35, `interoperability` |
| Contracts (`contracts/openapi/`) | `medicuria-m35-integrations-v1.yaml`, `medicuria-ohn-exchange-v1.yaml` |
