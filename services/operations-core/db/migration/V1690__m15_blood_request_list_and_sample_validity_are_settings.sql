-- MEDICURIA V1690 (M15, additive): fixed blood bank values become the hospital's own settings.
--  1. blood_request_products (ships packed red cells, whole blood, platelets, plasma, as V600 fixed them): the products a doctor may ask for.
--  2. blood_request_max_units (ships 20, as V600 fixed it): the largest number of units of one request. The number in force is stamped on the request.
--  3. blood_sample_validity_days (ships 3, common blood bank practice): how long a blood sample may be used for a group or a cross-match. Until now the person typed
--     any date. The number in force is stamped on the result; the last day counts to its end, hence one day more in the check.
--  4. blood_sample_after_validity (ships WARN): what happens when a later date is chosen. WARN = it is accepted, marked, and kept with the reason that was given, so this
--     update refuses nothing that was accepted before; an app that sends no reason is accepted too. REFUSE = the later date is refused, when the hospital chooses it.
--     A patient with an open EMERGENCY request is never refused. What was in force for that row is stamped on it.
-- The stamps always come from the settings and never from what the writer sent. Stored rows are not changed: earlier results carry no stamp and are not checked again.
-- The earlier service keeps working inside these limits. Needs V1326 (hospital_setting). Undo: U1690.
BEGIN;
ALTER TABLE medicuria_operations.blood_requests ADD COLUMN max_units integer NOT NULL DEFAULT 20 CHECK(max_units BETWEEN 1 AND 100);
COMMENT ON COLUMN medicuria_operations.blood_requests.max_units IS 'M15 blood_request_max_units when the request was sent (V1690)';
ALTER TABLE medicuria_operations.blood_requests DROP CONSTRAINT blood_requests_units_check;
ALTER TABLE medicuria_operations.blood_requests ADD CONSTRAINT blood_requests_units_check CHECK(units BETWEEN 1 AND max_units);
ALTER TABLE medicuria_operations.blood_requests DROP CONSTRAINT blood_requests_product_check;
ALTER TABLE medicuria_operations.blood_requests ADD CONSTRAINT blood_requests_product_check CHECK(product ~ '^[A-Z][A-Z0-9_]{1,23}$');

CREATE FUNCTION medicuria_operations.blood_request_limits() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE offered jsonb;
BEGIN
 IF TG_OP='UPDATE' THEN NEW.max_units:=OLD.max_units; RETURN NEW; END IF;
 NEW.max_units:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M15','blood_request_max_units',20)::integer;
 SELECT s.value INTO offered FROM medicuria_operations.facility_settings s
  WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.module_id='M15' AND s.setting_key='blood_request_products';
 IF offered IS NULL THEN
  IF NEW.product NOT IN('PACKED_RED_CELLS','WHOLE_BLOOD','PLATELETS','PLASMA') THEN RAISE EXCEPTION 'blood_product_not_offered' USING ERRCODE='23514'; END IF;
 ELSIF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(offered) e WHERE e->>'code'=NEW.product) THEN
  RAISE EXCEPTION 'blood_product_not_offered' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.blood_request_limits() FROM PUBLIC;
CREATE TRIGGER a_blood_request_limits BEFORE INSERT OR UPDATE ON medicuria_operations.blood_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_request_limits();

ALTER TABLE medicuria_operations.blood_lab_results ADD COLUMN sample_validity_days integer CHECK(sample_validity_days BETWEEN 1 AND 90),
 ADD COLUMN sample_validity_enforced boolean NOT NULL DEFAULT false,
 ADD COLUMN past_validity_reason text CHECK(past_validity_reason IS NULL OR char_length(btrim(past_validity_reason)) BETWEEN 3 AND 300);
COMMENT ON COLUMN medicuria_operations.blood_lab_results.sample_validity_enforced IS 'true: a later end was refused when this result was recorded (blood_sample_after_validity = REFUSE and no open emergency request of the patient, V1690)';
COMMENT ON COLUMN medicuria_operations.blood_lab_results.past_validity_reason IS 'Why the sample is used longer than the number of days in force (V1690); empty when it is not, or when no reason was sent';
COMMENT ON COLUMN medicuria_operations.blood_lab_results.sample_validity_days IS 'M15 blood_sample_validity_days when the result was recorded (V1690); empty on earlier results';
ALTER TABLE medicuria_operations.blood_lab_results ADD CONSTRAINT blood_lab_results_sample_validity
 CHECK(NOT sample_validity_enforced OR sample_validity_days IS NULL OR valid_until<=recorded_at+make_interval(hours=>(sample_validity_days+1)*24));
CREATE FUNCTION medicuria_operations.blood_lab_sample_validity() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' THEN NEW.sample_validity_days:=OLD.sample_validity_days; NEW.sample_validity_enforced:=OLD.sample_validity_enforced;
  NEW.past_validity_reason:=OLD.past_validity_reason; RETURN NEW; END IF;
 NEW.sample_validity_days:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M15','blood_sample_validity_days',3)::integer;
 NEW.sample_validity_enforced:=EXISTS(SELECT 1 FROM medicuria_operations.facility_settings s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
   AND s.module_id='M15' AND s.setting_key='blood_sample_after_validity' AND s.value #>> '{}'='REFUSE')
  AND NOT EXISTS(SELECT 1 FROM medicuria_operations.blood_requests r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.patient_ref=NEW.patient_ref
   AND r.urgency='EMERGENCY' AND r.status NOT IN('CLOSED','CANCELLED','REFUSED'));
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.blood_lab_sample_validity() FROM PUBLIC;
CREATE TRIGGER a_blood_lab_sample_validity BEFORE INSERT OR UPDATE ON medicuria_operations.blood_lab_results
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_lab_sample_validity();
COMMIT;
