# Cameroon 2026 reference loads: what is here and what is missing

The five `cm_*_2026_load.sql` files in this folder copy rows from a **staging schema**, `medicuria_cm_ref_20261206`, into the
`medicuria_content` reference tables created by migrations V005 to V009. They are not migrations and no job runs them.

## What is missing from this repository

1. **The staging schema.** Nothing in this repository creates `medicuria_cm_ref_20261206` or its tables. The header of
   `cm_national_drugs_2026_load.sql` names its origin, `MEDICURIA_Cameroon_Reference.sql`. That file is not in the repository.
2. **The source rows.** The published sources the headers cite (DPML AMM directory, LNME 2022, MINSANTE 2022 laboratory standards and
   minimum packages, CPC Yaoundé 2024 test menu, the imaging snapshot, the hospital-operations master catalogue and the LOINC
   candidates) are not in the repository either.
3. **A loader.** There is no script that takes the source files and fills the staging schema.

The staging DDL is deliberately not reconstructed here. The load files show which columns they read, but not the column types,
keys or the remaining columns of the staging tables, and the rows cannot be derived at all. A guessed schema would let a load run
against data nobody checked. Do not invent either.

Until the owner supplies `MEDICURIA_Cameroon_Reference.sql` (or the sources and their staging DDL), a database built from this
repository has the national reference tables of V005 to V009 **empty**. If a database already holds these rows, nothing in
this repository put them there, and nothing here can rebuild them.

## Staging tables each load file reads

| Load file | Reads from `medicuria_cm_ref_20261206` | Writes to `medicuria_content` | Order stated in its header |
| --- | --- | --- | --- |
| `cm_national_drugs_2026_load.sql` | `amm_products`, `english_search_aliases`, `essential_list`, `essential_presentation_lines` | `national_drug_reference` (insert) | after V005 |
| `cm_national_imaging_2026_load.sql` | `imaging_reference` | `national_imaging_reference` (insert) | not stated (the table is created by V006) |
| `cm_national_lab_2026_load.sql` | `cpc_lab_menu`, `english_search_aliases`, `lab_source_exceptions`, `lnme_lab_annex`, `national_lab_standards`, `national_minimum_packages` | `national_lab_reference` (insert) | not stated (the table is created by V007) |
| `cm_reference_categories_2026_load.sql` | `amm_classification_review`, `lab_classification`, `lnme_classification` | `national_drug_reference`, `national_lab_reference` (fills empty categories only) | after V008, and after the drug and laboratory loads it updates |
| `cm_operations_reference_2026_load.sql` | `historical_consultation_keys`, `hospital_billing_reference`, `hospital_services`, `loinc_candidates`, `staff_titles` | `national_operations_reference`, `national_lab_loinc_candidate` (insert) | after V009 |

Every load is insert-only or fills empty values, and never deletes: institutional reference data is removed only by an administrator.
`cm_operations_reference_2026_load.sql` carries LOINC content (copyright Regenstrief Institute, Inc., http://loinc.org/license).

## Why the migrator must not pick these files up

The production migrator (`deploy/production/images/migrator/migrate.sh`) and the synthetic init (`deploy/synthetic/init/db-init.sh`)
apply only `db/migration/V<number>__*.sql` and `db/runtime-authority/R<number>__*.sql`. A load file applied by them would fail on
the missing staging schema and stop every later migration. Keep the loads in this folder, with names that do not start with `V` or
`R` and a digit. `tests/test_gapc_cm_reference_loads.py` checks this, and that this page lists every load file and staging table.
