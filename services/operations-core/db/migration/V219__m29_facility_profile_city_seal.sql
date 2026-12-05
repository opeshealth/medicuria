-- MEDICURIA V219 (M29 only, additive): the facility profile gains a city line and an optional seal of the hospital's own.
-- Both are optional. With no seal uploaded, prints and screens use the default Medicuria seal drawn by the application; nothing is stored for it.
-- An uploaded seal is a PNG so it can keep a transparent background. Existing versions stay untouched (new columns are NULL); history stays immutable.
BEGIN;
ALTER TABLE medicuria_operations.facility_profile_versions
 ADD COLUMN city varchar(60) CHECK(city IS NULL OR char_length(btrim(city)) BETWEEN 2 AND 60),
 ADD COLUMN seal_media_type varchar(10) CHECK(seal_media_type IS NULL OR seal_media_type='image/png'),
 ADD COLUMN seal_base64 varchar(88000) CHECK(seal_base64 IS NULL OR seal_base64 ~ '^[A-Za-z0-9+/]+={0,2}$'),
 ADD CONSTRAINT facility_profile_seal_pair CHECK((seal_media_type IS NULL)=(seal_base64 IS NULL));
COMMIT;
