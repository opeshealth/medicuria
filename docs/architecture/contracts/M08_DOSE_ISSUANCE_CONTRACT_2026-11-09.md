# M08 dose issuance: contract for M09 (`DoseOrderPort`)

**[GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]** Engineering interface only. It supplies no clinical value.

## Issuance
`POST /api/v1/medication/orders/{orderId}/doses`, capability `medication:dose:issue`
```
{ "commandId": uuid, "ifVersion": int, "scheduledTimes": [ instant, ... ] }   // 1 to 100, distinct
```
`201`, or `200` with `"replay": true`: `{ "orderId", "orderVersion", "doses": [ { "doseId", "scheduledAt" } ] }`. Event `medication.dose.issued` (`aggregate_type` `medication_order_dose`).

`dose_id` is minted by M08 at this call and never at administration. The caller supplies the times: turning a frequency code into times is clinical content, and no schedule generator ships. Refusals: `order_not_active`, `stale_version`, `order_review_required`, `conflict` (a dose already exists at that time for that order), `invalid_order`.

## The adapter
M08 ships `org.medicuria.medication.MedicationDoses`, with `lockDose` and `dueDoses`. `org.medicuria.doseadministration.MedicationDoseOrderAdapter` connects it to the `DoseOrderPort` of M09.

## Semantics
* `lockDose` locks the order row on the caller's transaction. The caller must already hold the safety row. It returns empty when the dose is not in the caller's facility.
* `orderVersion` is the order's **current** version, so a hold and resume changes it and M09's `stale_version` applies.
* Only `AUTHORIZED` maps to `ACTIVE`. `HELD`, `COMPLETED`, `DISCONTINUED` and `CANCELLED` pass through and M09 refuses them.
* `alertFlags` is never null. It is `{"HIGH_ALERT"}` when M30 flagged the drug, otherwise empty. M09's `witnessRequiredFlags` policy must use that token.
* `dueDoses` takes no lock, is display only, and returns doses of `AUTHORIZED` and `HELD` orders.
* The M30 formulary port in M09 receives the system and code above with the version string.

## Capabilities
| Capability | Module | Meaning |
|---|---|---|
| `medication:order:check` | M08 | independent check of an order before authorization (renamed from `medication:check`) |
| `medication:check` | M09 | bedside dose check |
| `medication:read` | both | read |
| `medication:dose:issue` | M08 | issue doses |

The port methods check the module gate but no capability: M09 has already checked its own.

## Decision needed before enablement
M09 writes `m09.dose_event` through `advance`. M08 treats any later revision as making an authorized order review-required, so each recorded dose would queue every active order of that patient, and further issuance would refuse until reassessment. M09's own safety check at dose time is not blocked by this. Whether an administration should count is a clinical decision for the rule content owner; M08 keeps the conservative behaviour until it is made.
