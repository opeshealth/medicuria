-- M12 acquisition record (audit W5-07): contrast administration and radiation dose, as recorded by the technologist at the scanner.
-- Values are recorded, never computed or judged here: no dose reference level or contrast rule ships with the software.
-- Existing rows keep NULL (not recorded). A new row with contrast given must name the agent; a dose value is non-negative and carries its quantity.
BEGIN;
ALTER TABLE imaging_acquisitions
 ADD COLUMN contrast_given boolean,
 ADD COLUMN contrast_agent text CHECK (contrast_agent IS NULL OR length(btrim(contrast_agent)) BETWEEN 1 AND 120),
 ADD COLUMN contrast_volume_ml numeric(7,2) CHECK (contrast_volume_ml IS NULL OR contrast_volume_ml >= 0),
 ADD COLUMN ctdi_vol_mgy numeric(10,3) CHECK (ctdi_vol_mgy IS NULL OR ctdi_vol_mgy >= 0),
 ADD COLUMN dlp_mgy_cm numeric(12,3) CHECK (dlp_mgy_cm IS NULL OR dlp_mgy_cm >= 0),
 ADD COLUMN dap_gy_cm2 numeric(12,4) CHECK (dap_gy_cm2 IS NULL OR dap_gy_cm2 >= 0),
 ADD COLUMN fluoro_seconds integer CHECK (fluoro_seconds IS NULL OR fluoro_seconds BETWEEN 0 AND 86400),
 ADD CONSTRAINT imaging_acq_contrast_agent CHECK (contrast_given IS NOT TRUE OR contrast_agent IS NOT NULL),
 ADD CONSTRAINT imaging_acq_contrast_detail CHECK (contrast_given IS TRUE OR (contrast_agent IS NULL AND contrast_volume_ml IS NULL));
COMMIT;
