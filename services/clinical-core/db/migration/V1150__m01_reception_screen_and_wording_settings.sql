-- MEDICURIA V1150: two more reception desk settings (M01-S01), owner decision of 20 December 2026 made configurable.
--  stock_requests_screen: STOCK_REQUESTS shows the real M22 stock request page in the reception menu (default); HIDDEN takes the item away.
--  french_wording: CORRECTED keeps the corrected French labels (default); DRAWING uses the reception drawing's literal French where they differ.
-- Existing versions keep the defaults. The append-only trigger (V1148) does not fire for ADD COLUMN, and new versions are still only inserted.
BEGIN;
ALTER TABLE patient_reception_settings
 ADD COLUMN stock_requests_screen text NOT NULL DEFAULT 'STOCK_REQUESTS' CHECK (stock_requests_screen IN ('STOCK_REQUESTS','HIDDEN')),
 ADD COLUMN french_wording text NOT NULL DEFAULT 'CORRECTED' CHECK (french_wording IN ('CORRECTED','DRAWING'));
COMMIT;
