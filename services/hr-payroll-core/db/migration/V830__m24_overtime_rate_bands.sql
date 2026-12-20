-- M24 V830 (additive): each overtime rate names its labour-code band, so the pay run pays overtime hours band by band
-- (Cameroon: first hours of the week, next hours, beyond, night, Sunday and public holidays). Band hours come from the approved
-- attendance records inside authorised overtime shifts; the band limits and the night window are facility settings.
BEGIN;
ALTER TABLE medicuria_hr.overtime_rates ADD COLUMN band varchar(16)
 CHECK(band IS NULL OR band IN ('FIRST_8','NEXT_8','BEYOND_16','NIGHT','SUNDAY_HOLIDAY'));
-- at most one rate in use per band
CREATE UNIQUE INDEX overtime_rate_one_live_band ON medicuria_hr.overtime_rates(cell_id,facility_id,band) WHERE status='APPROVED' AND band IS NOT NULL;

-- the band is content: immutable like the other columns
CREATE OR REPLACE FUNCTION medicuria_hr.protect_pay_catalogue() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE n jsonb; o jsonb; k text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: % rows are never deleted', TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
 n := to_jsonb(NEW);
 IF TG_OP='INSERT' THEN
  IF n->>'status' NOT IN ('PROPOSED','PREPARED') THEN RAISE EXCEPTION 'm24_invalid_transition: % starts proposed', TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 o := to_jsonb(OLD);
 FOREACH k IN ARRAY ARRAY['id','cell_id','facility_id','code','name_en','name_fr','usual_amount','taxable','extra_percent','band','kind','pay_month','amount','currency','run_id','single_person_allowed','proposed_by','prepared_by','reason','note','created_at'] LOOP
  IF (n->k) IS DISTINCT FROM (o->k) THEN RAISE EXCEPTION 'm24_immutable_record: % is immutable on %', k, TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
 END LOOP;
 IF o->>'status' IN ('REJECTED','RETIRED','FILED') AND n IS DISTINCT FROM o THEN
  RAISE EXCEPTION 'm24_immutable_record: a closed % row is final', TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
 IF o->>'status'='APPROVED' AND n->>'status' NOT IN ('APPROVED','RETIRED') THEN
  RAISE EXCEPTION 'm24_invalid_transition: an approved row can only be retired' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.protect_pay_catalogue() FROM PUBLIC;
COMMIT;
