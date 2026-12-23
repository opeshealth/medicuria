-- M29 V1395: three values the drawn letterhead reads had no column, so the hospital could not set them: the opening hours, the
-- confidentiality line and the pale seal behind the page. Empty prints nothing; the seal stays shown unless the hospital hides it.
-- The earlier service names its columns when it writes, so it keeps working: its versions carry no line and show the seal.
BEGIN;

ALTER TABLE medicuria_operations.facility_profile_versions ADD COLUMN opening_hours varchar(120);
ALTER TABLE medicuria_operations.facility_profile_versions ADD COLUMN confidentiality_line varchar(240);
ALTER TABLE medicuria_operations.facility_profile_versions ADD COLUMN seal_watermark boolean NOT NULL DEFAULT true;
ALTER TABLE medicuria_operations.facility_profile_versions ADD CONSTRAINT facility_profile_opening_hours_ck
 CHECK(opening_hours IS NULL OR length(btrim(opening_hours))>=1);
ALTER TABLE medicuria_operations.facility_profile_versions ADD CONSTRAINT facility_profile_confidentiality_line_ck
 CHECK(confidentiality_line IS NULL OR length(btrim(confidentiality_line))>=1);

COMMIT;
