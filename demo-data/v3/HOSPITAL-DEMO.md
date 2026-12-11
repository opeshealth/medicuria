# MEDICURIA hospital-wide demo dataset

The package includes the original 100 fictional patients, 20 doctor profiles and 100 departments, plus a second layer of hospital-wide walkthrough fixtures. The baseline JSON contains linked patient, encounter, pharmacy, ward, laboratory and finance records. The walkthrough layer adds department, actor, workflow status, display text and ordered predecessor links. A reference encounter is a chart navigation anchor. Each walkthrough is an independent scenario and its events do not modify the historical encounter.

## Start here

1. Use COVERAGE.md to find a department and its scenario IDs. Open medicuria-demo-v2.json and resolve those IDs in scenarios and scenario_records.
2. Start with DEMO-CASE-001 for emergency through theatre, ICU, step-down and discharge. DEMO-CASE-002 covers maternal and newborn services. DEMO-CASE-003 exercises rejection, recollection and a blood-bank exception. DEMO-CASE-004 covers purchasing, stock and equipment. DEMO-CASE-005 covers claims, chart access and exchange. DEMO-CASE-006 covers end-of-life, custody and release review.
3. Use scenario_accounts to find staff and external personas. These are disabled identities for demo display. The roles are illustrative and carry no platform permissions.

## Reproduce

Run python3 -I generate.py medicuria-demo.json, then python3 -I expand.py, then python3 -I expand_v3.py. Expansion verifies that all 100 departments have a scenario, and checks scenario links, actor references and ordered predecessors. The base generator verifies the detailed clinical and financial fixture separately. expand_v3.py verifies the module fixtures and writes verification.json with the SHA-256 of medicuria-demo-v3.json; two runs produce identical bytes (seed 20261110, fixed clock).

## Complete native coverage

This package covers every department in the example directory at scenario level. Version 3 adds native module fixtures for 26 modules, described below, but it is still not a complete native seed for every MEDICURIA module. The walkthrough records are generic fixtures. For example, the neonatal walkthrough contains a registration request rather than a persisted newborn chart, and the access-denial walkthrough contains an expected outcome rather than a tested authorization result.

Pin the repository revision and enumerate its module contracts, role and permission registry, screens, entities, document formats, APIs and events. Match each to a seed record or action in a coverage register. Generate native commands and binary assets where required. Verify expected states and visibility for authorized users, forbidden roles and cross-cell access. Replay through the demo cell and compare projections. Treat unmapped entries and unexecuted checks as open.

## Version 3 module fixtures

medicuria-demo-v3.json keeps every v2 section and adds `modules`, keyed by module and then by table. Each requested type has 100 records: M07 allergies; M09 medication administrations; M10 care plans, tasks and handovers; M12 imaging requests, bookings and reports; M14 theatre lists and cases; M15 donors and blood units; M17 specialty episodes; M18 portal accounts; M20 payers, policies and coverages; M21 suppliers and catalogue items; M22 stock items and balances; M23 assets; M24 contracts, rosters, leave and attendance; M25 vehicles and drivers; M26 menus and diet orders; M27 mortuary cases; M28 metric definitions; M30 drug, lab-test and imaging catalogues and order sets; M31 templates; M33 staff accounts; M36 devices and readings; M37 notifications; M38 offline devices; M39 cells; and M40 backups. Baseline M08 prescriptions are topped up from 61 to 100. COVERAGE.md lists the counts.

Records link to the existing patients, encounters, consultations, prescriptions, departments, doctors and nurses. The first 24 M12 requests point to the baseline imaging orders. M09 doses follow their prescription route and time, and M26 diet orders exclude the patient's active M07 food allergens. M39 adds a second facility, the MEDICURIA Demonstration Annex, and its cells. M27 decedents are fictional references that are not linked to the 100 demo patients.

Field names follow the module tables in services/*/db/migration where they exist. M33 role mappings use only the permission strings in permission-vocabulary.json, taken from the repository at the pinned revision. Portal and staff accounts have login disabled.

All records are fictional and carry `synthetic_label: SYNTHETIC-DEMO`. Drug, lab and imaging entries use generic names. Every dose, strength, reference range, coverage rate and rule value is marked "SYNTHETIC-DEMO, not for clinical use". Catalogues, order sets and templates are DRAFT with no approver. Contracts, policies, reports, templates and mortuary cases are marked as not approved clinical or legal content.
