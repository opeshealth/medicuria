# M22 medication boundary guard (follow-up to the M13 boundary finding, PR #241)

M22 is general (non-medication) stores. Before this change nothing in operations-core checked an item's medication
status, so the exclusion was by convention only. This is a minimal, fail-closed guard. It does NOT define a pharmacy
classification and is not clinical approval.

## Behaviour
* Item fields `stockClass` (closed list) and `medication` (boolean; only `false` accepted) are allowed on M22 records.
* Closed list (provisional, clearly non-medication): `GENERAL_SUPPLIES`, `HOUSEKEEPING`, `LINEN`, `STATIONERY`, `MAINTENANCE_SPARES`, `LABORATORY_SUPPLIES` (V1620: tubes, slides, reagents).
* Registering a `STOCK_ITEM` without `stockClass` is refused. Existing items without a class default safe (treated as `GENERAL_SUPPLIES`).
* Stable error codes (WorkflowViolation message / PostgreSQL exception message, SQLSTATE 23514):
  `m22_medication_item_refused` (medication flag not false, or a class containing MEDIC/PHARM/DRUG/SYRINGE/DRESSING/IV_/INFUSION/GAS/NARCOTIC/CONTROLLED/VACCINE/STERILE),
  `m22_stock_class_not_allowed` (any other class outside the closed list), `m22_stock_class_required`.
* Enforcement points: field validation on create/transition (service), stored-item check before every stock movement
  (receive/reserve/issue/release/return) and in the lot, reorder, adjustment and transfer paths, plus DB triggers (V027) on
  `items` (insert/update) and `stock_movements` (insert, covers adjustment decisions) so a bypass of the service is still refused.

## Open reviewer questions (not decided here)
1. Are syringes and dressings (including gauze) general stores or medication/clinical consumables? Treated as refused when named so; existing synthetic test fixtures only use `GENERAL_SUPPLIES`.
2. Are medical gases and IV fluids M13 only, or a separate class with its own controls?
3. Is a bulk pharmacy store a distinct stores class or strictly M13? Currently refused.
4. Who owns the authoritative class list (reference data under M29 configuration versus code), and how are legacy class-less items reviewed and back-filled?
5. Is the token list a sufficient lexical net, or should only the closed list govern (token list only selects the error code)?
