# M17 shared-record ownership

The specialty workspace saves an external order, result or referral only after the owning service issues a matching correlation. M17 keeps the external identifier and the proof used when the link was made. The owning service retains the clinical record.

## Producer contract

V102 adds `medicuria_specialty.correlation_issuers` and `medicuria_specialty.record_correlations`. Both enforce row-level security. The database migration starts with an empty issuer register. The release operator binds one dedicated, restricted PostgreSQL login to one source module, cell and facility using its role OID and name. Connect the owner integration over the site's authenticated TLS network. Use a separate login for every approved scope.

The issuer needs schema USAGE, SELECT on its own issuer binding, and column-level INSERT on `record_correlations(cell_id, facility_id, patient_ref, episode_id, owner_module, link_kind, external_ref, source_revision, expires_at, confirmed)`. The authenticated database session supplies the issuer identity. Only the release operator manages the binding. The publisher confirms correlation from its own authoritative record and the episode association. Browser submissions and identifiers alone do not establish either fact.

Issue a strictly increasing correlation revision per cell, facility, module, record kind and external ID. Commit the exact patient and receiving episode along with a validity window of up to five minutes. Send a higher revision with `confirmed=false` to withdraw the assertion. When changing the association, publish a higher revision. A stale assertion cannot authorize a link after the correction. The unique revision key prevents contradictory submissions of the same revision. A publisher retry should reconcile a duplicate revision with its own durable send record.

For enrolment from an M16 referral, use a patient-bound REFERRAL with a null episode. Enrolment consumes that referral for one episode, and a second enrolment returns HTTP 409 `referral_already_used`. Cancelling the episode releases the referral, and enrolling again still needs a current owner confirmation. Subsequent links to an existing episode require its exact identifier. The clinician's existing authorization, patient verification, pathway checks, idempotency key and audit still apply.

## After a link is saved

M17 reads the owner's highest revision every time an episode is opened. `owner_status` on each link, and `referral_owner_status` on the episode, report:

- `CONFIRMED`: the highest revision is confirmed for this patient, and for this episode or for no named episode.
- `WITHDRAWN`: the owner later sent `confirmed=false`, or moved the record to another patient or episode. The workbench tells staff in English and French not to rely on the link. The row and its original proof remain as history.
- `HISTORICAL`: the owner never attested the row.

The five-minute expiry only limits new links. This follows HL7 FHIR R5 resource status, where `entered-in-error` keeps the record but stops its use.

## Upgrade and site verification

Apply V102 before the updated service. Old rows keep their original history. The web workbench labels links without an owner proof as historical. The service returns HTTP 422 and `record_owner_unverified` when confirmation is missing, withdrawn, expired or mismatched. This response reveals no metadata about the external record.

The acceptance matrix and Issue #71 remain open. Each real publishing service still needs to be connected and exercised with its own identity and the site's approved referral and order associations. Record a positive link and a corrected or withdrawn reference for each enabled producer before enabling the workflow at a hospital.
