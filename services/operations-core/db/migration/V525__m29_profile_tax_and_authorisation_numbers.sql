-- M29 V525: the drawn universal letterhead's tax number (NIU) and authorisation (licence) number become
-- writable facility-profile values (they were letterhead.json "gap" settings with no column). Printed under
-- the hospital name on every document when set; empty (null) prints nothing. Rollback: drop the two columns.
BEGIN;

ALTER TABLE medicuria_operations.facility_profile_versions ADD COLUMN tax_number varchar(120);
ALTER TABLE medicuria_operations.facility_profile_versions ADD COLUMN authorisation_number varchar(120);
ALTER TABLE medicuria_operations.facility_profile_versions ADD CONSTRAINT facility_profile_tax_number_ck
 CHECK(tax_number IS NULL OR length(btrim(tax_number))>=1);
ALTER TABLE medicuria_operations.facility_profile_versions ADD CONSTRAINT facility_profile_authorisation_number_ck
 CHECK(authorisation_number IS NULL OR length(btrim(authorisation_number))>=1);

COMMIT;
