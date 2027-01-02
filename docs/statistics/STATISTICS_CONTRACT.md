# Hospital statistician: shared contract (v1, 2026-12-08)

Every owning service exposes read-only aggregate figures over ITS OWN tables. No service reads another service's database.
Nothing here returns a patient name, phone, record number, patient id, encounter id, staff name or free text typed by staff.

## Endpoint
`GET <service base>/statistics/{area}?from=YYYY-MM-DD&to=YYYY-MM-DD&zone=<IANA zone>`

- `from`, `to`: inclusive local dates in `zone`; `to >= from`; at most 366 days. Missing or invalid -> 400 `invalid_period`.
- `zone`: IANA zone id (for example `Africa/Douala`); missing -> `UTC`; invalid -> 400 `invalid_zone`.
- A period is the half-open instant range [from 00:00 in zone, (to+1 day) 00:00 in zone).
- Permission: one NEW permission per service, named in that service's own style, meaning "view facility aggregates". It never implies patient-level reads.
- Scope: the caller's own facility only, enforced the way the service already enforces it (row-level security / bound connection). Never bypass it.
- Unknown area -> 404 `unknown_area`.

## Response (JSON)
```json
{
  "area": "inpatient",
  "from": "2026-12-01", "to": "2026-12-08", "zone": "Africa/Douala",
  "cutoff": "2026-12-08T11:02:00Z",
  "indicators": [
    {"key": "inpatient.admissions", "en": "Admissions", "fr": "Admissions", "unit": "COUNT", "counts": "EVENTS"}
  ],
  "rows": [
    {"indicator": "inpatient.admissions", "breakdown": {"ward": "MED"}, "value": "12",
     "numerator": null, "denominator": null, "status": "OBSERVED"}
  ],
  "notCaptured": [
    {"key": "inpatient.external_transfers", "en": "Transfers to another facility", "fr": "Transferts vers un autre établissement",
     "reason": "NO_SOURCE_FIELD"}
  ],
  "quality": [
    {"key": "inpatient.discharge_without_outcome", "en": "Stays ended without a confirmed outcome",
     "fr": "Séjours terminés sans issue confirmée", "count": 3}
  ]
}
```

- `cutoff`: the instant the figures were read (server clock).
- `indicators`: every indicator this area can produce, with English and French labels (proper French accents), `unit` one of
  `COUNT | PERCENT | RATIO | DAYS | HOURS | MINUTES | AMOUNT | QUANTITY`, and `counts` one of
  `PEOPLE | VISITS | EVENTS | ITEMS | BED_DAYS | MONEY | STOCK` (what one unit of the figure is: distinct people are never mixed with visits).
- `rows`: one row per indicator and breakdown combination. Always include the facility total as a row with `"breakdown": {}`.
  - `value`, `numerator`, `denominator`: decimal STRINGS (never floats) or null. A rate carries its numerator and denominator.
  - Breakdown keys (use only these): `service`, `ward`, `clinic`, `ageBand`, `sex`, `outcome`, `category`, `code`, `codeSystem`,
    `modality`, `priority`, `product`, `unit`, `currency`, `payer`, `facility`, `status`, `date`, `rank`.
  - Age bands (age at the event date): `0-28d`, `29d-11m`, `1-4`, `5-14`, `15-24`, `25-49`, `50-64`, `65+`, `unknown`.
  - Sex: `female`, `male`. These are the only two values (owner decision 2026-12-13). A record with no recorded sex (allowed only on the
    emergency and quick-entry registration paths, to be completed later) is in no sex row and is never shown as a sex: for every indicator
    with a sex breakdown the area writes the quality entry `<indicator>_sex_not_recorded` (zero included), so female + male + not recorded
    = the total. Registrations use `outpatient.registration_sex_not_recorded`; the facility-wide check is `quality.registration_sex_not_recorded`.
    The records endpoint refuses any other sex value as `invalid_breakdown` and returns `"sex": null` for a record with no recorded sex.
  - `status`:
    - `OBSERVED`: counted from records; `"0"` is a real zero.
    - `MISSING`: a record that should exist is absent or incomplete, so the figure cannot be trusted (value null).
    - `NOT_APPLICABLE`: the facility does not offer this (value null).
    - `UNDEFINED`: a rate whose denominator is zero (value null, numerator and denominator still given).
- `notCaptured`: indicators the specification asks for that this service cannot produce, each with a reason:
  `NO_SOURCE_FIELD` (not recorded anywhere), `RESTRICTED_SOURCE` (recorded but not readable facility-wide without weakening protection),
  `MODULE_DISABLED`, `NEEDS_HOSPITAL_DEFINITION` (needs an approved list or rule from the hospital).
- `quality`: counts of records needing attention for this area (no identifiers).
- Amounts: one row per currency with `breakdown.currency`; minor units converted to a decimal string; never add currencies together.
- The report layout names no currency: `{currency}` in a label and `HOSPITAL` in a breakdown stand for the currency of the figures, else the hospital's setting.
- `referrals.incoming` counts referrals received from hospitals on this system, by the date the other hospital wrote them. `finance.visits_covered_by_payer` counts
  distinct visits with an allocated or settled payer share in the period. `triage.emergency_registrations` always gives a `REFERRAL` row, `"0"` when there was none.
- No small-number suppression: statutory returns need exact counts and the reader is inside the facility.

## Indicator keys
`<area>.<snake_case>`. Areas: `outpatient`, `triage`, `inpatient`, `mortality`, `maternity`, `laboratory`, `imaging`, `pharmacy`,
`surgery`, `blood`, `referrals`, `programmes`, `finance`, `appointments`, `specialty`, `staff` (`staff.in_post`, `m24:statistics_read`: numbers only, by department; confidential files are not counted).

Deaths (`mortality.deaths` and what follows from it) are the confirmed outcomes of a stay, the deaths signed by a doctor and the deaths confirmed in the
emergency department, one per person. `mortality.brought_in_dead` counts the people brought in dead; they are in no figure of deaths.

The hospital mortality report (Print lists) is made from four of them, each adding up to `mortality.deaths` or to the part it names:
`mortality.deaths_by_place_age_and_sex` (`ward` of the last bed, or `category=OTHER` for a death never in a bed, with `ageBand`, then also with `sex`),
`mortality.deaths_by_time_since_admission` (admitted patients: `category`, and `ward` with `category`; the limits are the facility's early and late hours),
`mortality.deaths_by_coded_cause` (`code`, and place with `code`; the underlying cause, failing that the cause it was due to, then the direct one) and
`mortality.institutional_death_rate` (total and by `ward`).
