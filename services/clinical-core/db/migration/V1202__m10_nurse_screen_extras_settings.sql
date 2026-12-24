-- MEDICURIA V1202 - M10: three display settings of the nurse's screens, added to the nurse report settings (V1166/R1166), which already
-- carry append-only versions with author, time, reason, audit row and outbox event. Additive only: existing rows take the defaults.
-- The defaults follow the approved drawing (3-nurse.html), which shows none of these extras:
--   home_extras  m10.nurseScreens.homeExtras: "Start medication round" and the day chooser on My work (both stay reachable elsewhere).
--   day_chooser  m10.nurseScreens.dayChooser: the day chooser on Reports (the drawing shows today only).
--   row_extras   m10.nurseScreens.rowExtras: a second row action "Patient record" on Inpatients and the "All readings" link on the
--                ward round (the drawing has one Open button that opens the bedside).
-- Row-level security, grants and the runtime policies of R1166 cover the whole table, so no new runtime-scope file is needed.
BEGIN;

ALTER TABLE nurse_doctor_report_settings
 ADD COLUMN home_extras boolean NOT NULL DEFAULT false,
 ADD COLUMN day_chooser boolean NOT NULL DEFAULT false,
 ADD COLUMN row_extras boolean NOT NULL DEFAULT false;

COMMIT;
