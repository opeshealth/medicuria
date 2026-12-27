-- MEDICURIA V1544 (M04) - how many days ahead a nurse may be assigned to a ward or a bed is the hospital's choice (m04.wards.shiftPlanDays).
-- Until now 14 days, written in the service. The value joins the ward list settings (V660): each change is a new version with its author, time and reason, and its audit
-- record (V1280). Unchanged: one assignment covers at most 24 hours (V494). Every version stored so far means 14 days, as before.
-- Grants: none needed (R660 grants the table). Undo: U1544.
BEGIN;
ALTER TABLE adt_ward_list_settings ADD COLUMN shift_plan_days integer NOT NULL DEFAULT 14
 CONSTRAINT adt_ward_list_settings_shift_plan_days CHECK (shift_plan_days BETWEEN 1 AND 90);
COMMENT ON COLUMN adt_ward_list_settings.shift_plan_days IS 'Days ahead a nurse shift may be planned (V1544)';
COMMIT;
