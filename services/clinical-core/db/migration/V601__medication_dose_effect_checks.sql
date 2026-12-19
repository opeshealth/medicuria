-- V601: the effect check after a dose (drawn 3-nurse medication round "Effect after 30 minutes": helped / no change /
-- side effect, with a note). Append-only: a check is never edited or deleted; a later check is a new row. A check is
-- linked to an ADMINISTERED dose record (V070) of the same patient; the database refuses anything else.
BEGIN;

CREATE TABLE medication_dose_effect_checks(
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 effect_check_id uuid NOT NULL,
 command_id uuid NOT NULL,
 dose_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 effect_code varchar(16) NOT NULL CHECK (effect_code IN ('HELPED','NO_CHANGE','SIDE_EFFECT')),
 note varchar(1000) CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 1000),
 checked_by uuid NOT NULL,
 checked_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, effect_check_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, dose_id) REFERENCES medication_dose_records(tenant_id, facility_id, dose_id)
);
CREATE INDEX medication_dose_effect_checks_dose_idx ON medication_dose_effect_checks(tenant_id, facility_id, dose_id, checked_at);

CREATE FUNCTION medication_dose_effect_checks_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'effect checks are append-only' USING ERRCODE='23514'; END IF;
 SELECT r.outcome, r.patient_id INTO o FROM medication_dose_records r
  WHERE r.tenant_id=NEW.tenant_id AND r.facility_id=NEW.facility_id AND r.dose_id=NEW.dose_id;
 IF NOT FOUND OR o.outcome <> 'ADMINISTERED' THEN RAISE EXCEPTION 'an effect check needs an administered dose' USING ERRCODE='23514'; END IF;
 IF o.patient_id <> NEW.patient_id THEN RAISE EXCEPTION 'effect check patient differs from the dose' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER medication_dose_effect_checks_insert BEFORE INSERT ON medication_dose_effect_checks FOR EACH ROW EXECUTE FUNCTION medication_dose_effect_checks_guard();
CREATE TRIGGER medication_dose_effect_checks_frozen BEFORE UPDATE OR DELETE ON medication_dose_effect_checks FOR EACH ROW EXECUTE FUNCTION medication_dose_effect_checks_guard();

ALTER TABLE medication_dose_effect_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_dose_effect_checks FORCE ROW LEVEL SECURITY;

COMMIT;
