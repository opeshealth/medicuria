-- TEST revisions acquire an explicit, reviewed panel. Historical versions remain unknown.
BEGIN;
ALTER TABLE lab_config_versions ADD COLUMN required_analytes text[];
CREATE FUNCTION lab_panel_definition_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.required_analytes IS DISTINCT FROM OLD.required_analytes THEN
  RAISE EXCEPTION 'panel membership is immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.config_kind='TEST' THEN
  IF (TG_OP='INSERT' OR NEW.status='ACTIVE') AND (
      NEW.required_analytes IS NULL OR cardinality(NEW.required_analytes) NOT BETWEEN 1 AND 50
      OR array_ndims(NEW.required_analytes)<>1
      OR EXISTS (SELECT FROM unnest(NEW.required_analytes) a WHERE a IS NULL OR a !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$')
      OR cardinality(NEW.required_analytes)<>(SELECT count(DISTINCT a) FROM unnest(NEW.required_analytes) a)) THEN
   RAISE EXCEPTION 'panel_definition_required' USING ERRCODE='23514';
  END IF;
 ELSIF NEW.required_analytes IS NOT NULL THEN
  RAISE EXCEPTION 'only TEST revisions define a panel' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lab_panel_definition_guard BEFORE INSERT OR UPDATE ON lab_config_versions
 FOR EACH ROW EXECUTE FUNCTION lab_panel_definition_guard();

-- New order items always pin a defined panel. Items recorded before this migration keep their unknown panel.
CREATE FUNCTION lab_order_item_panel_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (SELECT FROM lab_config_versions c WHERE (c.tenant_id,c.facility_id,c.config_id)=(NEW.tenant_id,NEW.facility_id,NEW.test_config_id)
   AND c.required_analytes IS NULL) THEN
  RAISE EXCEPTION 'panel_definition_required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lab_order_item_panel_guard BEFORE INSERT ON lab_order_items FOR EACH ROW EXECUTE FUNCTION lab_order_item_panel_guard();

-- HL7 FHIR R4 Observation.dataAbsentReason: a panel member that could not be measured is recorded with a reason code and verified like any other result.
ALTER TABLE lab_results DROP CONSTRAINT lab_results_value_kind_check, DROP CONSTRAINT lab_results_check1,
 ADD CONSTRAINT lab_results_value_kind_check CHECK (value_kind IN ('QUANTITY','TEXT','NOT_PERFORMED')),
 ADD CONSTRAINT lab_results_text_value_check CHECK ((value_kind IN ('TEXT','NOT_PERFORMED')) = (value_text IS NOT NULL AND value_numeric IS NULL AND unit IS NULL)),
 ADD CONSTRAINT lab_results_not_performed_check CHECK (value_kind <> 'NOT_PERFORMED' OR value_text ~ '^[A-Z][A-Z0-9_]{2,63}$');

-- correction=true is used only to amend an already released report: a TEST revision recorded before this migration has an unknown panel, which must not stop a
-- wrong released result from being corrected (ISO 15189 amended reports). An unknown panel never allows a first release.
CREATE FUNCTION lab_panel_complete(t uuid,f uuid,o uuid,correction boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (SELECT FROM lab_order_items i WHERE (i.tenant_id,i.facility_id,i.order_id)=(t,f,o))
 AND NOT EXISTS (
  SELECT FROM lab_order_items i JOIN lab_config_versions c
    ON (c.tenant_id,c.facility_id,c.config_id)=(i.tenant_id,i.facility_id,i.test_config_id)
  WHERE (i.tenant_id,i.facility_id,i.order_id)=(t,f,o)
    AND ((c.required_analytes IS NULL AND NOT (correction AND EXISTS (
      SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(t,f,o,i.test_code) AND r.status='VERIFIED')))
     OR EXISTS (
     SELECT FROM unnest(c.required_analytes) a WHERE NOT EXISTS (
      SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code,r.analyte_code)=(t,f,o,i.test_code,a)
       AND r.status='VERIFIED'))))
 AND NOT EXISTS (SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id)=(t,f,o) AND r.status='ENTERED')
$$;
CREATE FUNCTION lab_result_panel_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || NEW.facility_id::text || NEW.order_id::text, 143));
 IF NOT EXISTS (
   SELECT FROM lab_order_items i JOIN lab_config_versions c
   ON (c.tenant_id,c.facility_id,c.config_id)=(i.tenant_id,i.facility_id,i.test_config_id)
   JOIN lab_specimens sp ON (sp.tenant_id,sp.facility_id,sp.order_id)=(i.tenant_id,i.facility_id,i.order_id)
   WHERE (i.tenant_id,i.facility_id,i.order_id,i.test_code)=(NEW.tenant_id,NEW.facility_id,NEW.order_id,NEW.test_code)
    AND sp.specimen_id=NEW.specimen_id AND sp.specimen_type_code=c.specimen_type_code
    AND (c.required_analytes IS NULL OR NEW.analyte_code=ANY(c.required_analytes))) THEN
   RAISE EXCEPTION 'analyte_not_in_panel' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
-- One current VERIFIED value per ordered analyte. Only its amendment may be entered or verified beside it, so a report can never carry two values.
CREATE FUNCTION lab_result_single_value_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || NEW.facility_id::text || NEW.order_id::text, 143));
 IF EXISTS (SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code,r.analyte_code)=
   (NEW.tenant_id,NEW.facility_id,NEW.order_id,NEW.test_code,NEW.analyte_code)
   AND r.status='VERIFIED' AND r.result_id<>NEW.result_id AND r.result_id IS DISTINCT FROM NEW.amends_result_id) THEN
  RAISE EXCEPTION 'result_already_verified' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lab_result_single_value_insert BEFORE INSERT ON lab_results FOR EACH ROW EXECUTE FUNCTION lab_result_single_value_guard();
CREATE TRIGGER lab_result_single_value_verify BEFORE UPDATE OF status ON lab_results FOR EACH ROW
 WHEN (NEW.status='VERIFIED') EXECUTE FUNCTION lab_result_single_value_guard();
CREATE TRIGGER lab_result_panel_guard BEFORE INSERT ON lab_results FOR EACH ROW EXECUTE FUNCTION lab_result_panel_guard();
CREATE FUNCTION lab_panel_release_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || NEW.facility_id::text || NEW.order_id::text, 143));
 IF NOT lab_panel_complete(NEW.tenant_id,NEW.facility_id,NEW.order_id,TG_TABLE_NAME='lab_reports' AND to_jsonb(NEW)->>'amends_report_id' IS NOT NULL) THEN
  RAISE EXCEPTION 'results_incomplete' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lab_order_panel_guard BEFORE UPDATE OF status ON lab_orders FOR EACH ROW
 WHEN (NEW.status='VERIFIED') EXECUTE FUNCTION lab_panel_release_guard();
CREATE TRIGGER lab_report_panel_guard BEFORE INSERT ON lab_reports FOR EACH ROW EXECUTE FUNCTION lab_panel_release_guard();
CREATE FUNCTION lab_report_panel_members_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (
  SELECT result_id FROM lab_results WHERE (tenant_id,facility_id,order_id)=(NEW.tenant_id,NEW.facility_id,NEW.order_id) AND status='VERIFIED'
  EXCEPT SELECT result_id FROM lab_report_results WHERE (tenant_id,facility_id,report_id)=(NEW.tenant_id,NEW.facility_id,NEW.report_id)
 ) THEN RAISE EXCEPTION 'results_incomplete' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER lab_report_panel_members_guard AFTER INSERT ON lab_reports DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION lab_report_panel_members_guard();
REVOKE ALL ON FUNCTION lab_panel_complete(uuid,uuid,uuid,boolean) FROM PUBLIC;
COMMIT;
