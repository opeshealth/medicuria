-- MEDICURIA V1572 (M09) - a dose recorded without the batch, expiry or place on the body that the hospital asks for says so.
-- The rule medication.dose_batch_and_expiry (V1500) was asked by the forms only. The service now refuses such a dose from the web. The phone app in use cannot send these
-- details, and a paper record of a downtime may not hold them: there the dose is accepted, because a dose given must never be lost, and it carries a mark the ward manager sees.
-- entered_on: PHONE when the dose came through the phone gateway, else NULL. missing_details: BATCH, EXPIRY, SITE; NULL when nothing is missing and on earlier rows.
-- The database works out BATCH and EXPIRY itself from the hospital's rule; SITE is told by the service, which knows the route. A dose record is only ever added to: unchanged.
-- No stored row changes. Grants: none needed (R070 grants the table). Undo: U1572.
BEGIN;
ALTER TABLE medication_dose_records ADD COLUMN entered_on text CONSTRAINT medication_dose_records_entered_on CHECK (entered_on IS NULL OR entered_on = 'PHONE');
ALTER TABLE medication_dose_records ADD COLUMN missing_details text[] CONSTRAINT medication_dose_records_missing_details
 CHECK (missing_details IS NULL OR (outcome = 'ADMINISTERED' AND cardinality(missing_details) BETWEEN 1 AND 3 AND missing_details <@ ARRAY['BATCH','EXPIRY','SITE']));
COMMENT ON COLUMN medication_dose_records.missing_details IS 'What the hospital asks for and this dose was recorded without (V1572); NULL when nothing is missing and on rows before V1572';
CREATE INDEX medication_dose_records_missing_details_idx ON medication_dose_records (tenant_id, facility_id, recorded_at) WHERE missing_details IS NOT NULL;
-- What the caller sent about batch and expiry is ignored: the mark follows the row and the rule.
CREATE FUNCTION medication_dose_records_details_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
DECLARE missing text[] := ARRAY[]::text[];
BEGIN
 IF NEW.outcome = 'ADMINISTERED' THEN
  IF clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'medication.dose_batch_and_expiry') THEN
   IF NEW.batch_number IS NULL THEN missing := missing || 'BATCH'::text; END IF;
   IF NEW.product_expiry IS NULL THEN missing := missing || 'EXPIRY'::text; END IF;
  END IF;
  IF NEW.site_code IS NULL AND 'SITE' = ANY (NEW.missing_details) THEN missing := missing || 'SITE'::text; END IF;
 END IF;
 NEW.missing_details := NULLIF(missing, ARRAY[]::text[]);
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION medication_dose_records_details_stamp() FROM PUBLIC;
CREATE TRIGGER a_dose_record_details_stamp BEFORE INSERT ON medication_dose_records FOR EACH ROW EXECUTE FUNCTION medication_dose_records_details_stamp();
COMMIT;
