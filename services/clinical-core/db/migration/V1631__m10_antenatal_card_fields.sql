-- MEDICURIA V1631 (M10 maternity, additive): the fields of a standard antenatal card that the visit did not have (launch test MA2): protein on the
-- urine strip, haemoglobin, the dose of malaria prevention (SP) and of tetanus vaccine given at the visit, iron and folic acid given, and how the baby
-- lies. All are optional: NULL (every stored row) means "not tested", "none given" or "not felt yet", never a made-up value. They raise no alert of
-- their own; the warning of a visit stays the one of V1242 (pressure and fetal heart against the hospital's settings).
-- The earlier service does not write them. The rights and policies of R524 are on the whole table and cover the columns. Undo: U1631.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE maternity_antenatal_visits
 ADD COLUMN urine_protein text CHECK (urine_protein IS NULL OR urine_protein IN ('NEGATIVE','TRACE','PLUS_1','PLUS_2','PLUS_3')),
 ADD COLUMN haemoglobin_g_dl numeric(3,1) CHECK (haemoglobin_g_dl IS NULL OR haemoglobin_g_dl BETWEEN 2 AND 25),
 ADD COLUMN malaria_prevention_dose integer CHECK (malaria_prevention_dose IS NULL OR malaria_prevention_dose BETWEEN 1 AND 8),
 ADD COLUMN tetanus_dose integer CHECK (tetanus_dose IS NULL OR tetanus_dose BETWEEN 1 AND 5),
 ADD COLUMN iron_folate_given boolean,
 ADD COLUMN presentation text CHECK (presentation IS NULL OR presentation IN ('CEPHALIC','BREECH','TRANSVERSE','OBLIQUE'));
COMMENT ON COLUMN maternity_antenatal_visits.urine_protein IS 'Protein on the urine strip at this visit; NULL: not tested';
COMMENT ON COLUMN maternity_antenatal_visits.haemoglobin_g_dl IS 'Haemoglobin in g/dL measured at this visit; NULL: not measured';
COMMENT ON COLUMN maternity_antenatal_visits.malaria_prevention_dose IS 'Number of the dose of intermittent preventive treatment of malaria (SP) given at this visit; NULL: none given';
COMMENT ON COLUMN maternity_antenatal_visits.tetanus_dose IS 'Number of the tetanus vaccine dose given at this visit; NULL: none given';
COMMENT ON COLUMN maternity_antenatal_visits.iron_folate_given IS 'Iron and folic acid given at this visit; NULL: not recorded';
COMMENT ON COLUMN maternity_antenatal_visits.presentation IS 'How the baby lies at this visit; NULL: not felt yet';
COMMIT;
