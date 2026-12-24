-- MEDICURIA V1181 - M10: the maternity calls that must reach the doctor (14-wards-maternity.html: "Emergency caesarean requested", fetal heart
-- outside the limits, "Check the mother now"). Additive: the shared report to the doctor (V1165) accepts three more kinds.
--  * CAESAREAN_CALLED: source_id is the call (maternity_caesarean_calls), note is the indication.
--  * LABOUR_ALERT: source_id is the reading (maternity_labour_readings), note holds the figures.
--  * MOTHER_ALERT: source_id is the birth (maternity_births), note holds the figures.
-- Nothing that was accepted before is refused now. No new table, grant or policy: R1165 already covers the rows and their event.
BEGIN;
ALTER TABLE nurse_doctor_reports DROP CONSTRAINT nurse_doctor_reports_kind_check;
ALTER TABLE nurse_doctor_reports ADD CONSTRAINT nurse_doctor_reports_kind_check
 CHECK (kind IN ('DEATH','DOSE_NOT_GIVEN','SIDE_EFFECT','WARD_CONCERN','VITAL_SIGN','ORDER_NOT_DONE','CAESAREAN_CALLED','LABOUR_ALERT','MOTHER_ALERT'));
ALTER TABLE nurse_doctor_reports ADD CONSTRAINT nurse_doctor_reports_maternity_check
 CHECK (kind NOT IN ('CAESAREAN_CALLED','LABOUR_ALERT','MOTHER_ALERT') OR (source_id IS NOT NULL AND note IS NOT NULL));
COMMIT;
