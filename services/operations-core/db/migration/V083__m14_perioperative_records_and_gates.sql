-- MEDICURIA V083 (M14, additive): anaesthesia entries, intra-operative record, recovery assessments and handover, plus the
-- DB-enforced case gates. Monitoring fields, count items, recovery criteria and destinations come ONLY from approved
-- configuration (V080); with none configured the corresponding step is refused (fail closed). No clinical threshold exists here.
BEGIN;
CREATE TABLE medicuria_operations.m14_anaesthesia_entries(
 entry_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 entry_kind varchar(10) NOT NULL CHECK(entry_kind IN('ASSESSMENT','RECORD')),
 field_code varchar(80) NOT NULL, value_text varchar(500) NOT NULL CHECK(length(btrim(value_text))>0),
 observed_at timestamptz NOT NULL, clinician_id uuid NOT NULL,
 corrects_entry_id uuid REFERENCES medicuria_operations.m14_anaesthesia_entries(entry_id),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id)
);
CREATE INDEX m14_anaes_case ON medicuria_operations.m14_anaesthesia_entries(cell_id,facility_id,case_id,observed_at);
CREATE FUNCTION medicuria_operations.m14_anaes_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE st varchar;
BEGIN
 SELECT state INTO st FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF st NOT IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE','RECOVERY') THEN RAISE EXCEPTION 'm14_anaesthesia_wrong_case_state'; END IF;
 IF NEW.entry_kind='RECORD' AND st NOT IN('IN_PROCEDURE','RECOVERY') THEN RAISE EXCEPTION 'm14_anaesthesia_record_needs_procedure'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='MONITORING_FIELD' AND e.code=NEW.field_code AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm14_monitoring_field_not_configured'; END IF;
 IF NEW.observed_at>clock_timestamp()+interval '2 minutes' THEN RAISE EXCEPTION 'm14_observed_in_future'; END IF;
 IF NEW.corrects_entry_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_anaesthesia_entries o WHERE o.entry_id=NEW.corrects_entry_id AND o.case_id=NEW.case_id AND o.cell_id=NEW.cell_id AND o.facility_id=NEW.facility_id) THEN
  RAISE EXCEPTION 'm14_correction_target_invalid'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_anaes_guard BEFORE INSERT ON medicuria_operations.m14_anaesthesia_entries FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_anaes_guard();
CREATE TRIGGER m14_anaes_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_anaesthesia_entries FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

CREATE TABLE medicuria_operations.m14_intraop_events(
 event_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 event_kind varchar(12) NOT NULL CHECK(event_kind IN('TEAM_MEMBER','COUNT','SPECIMEN','EVENT')),
 staff_id uuid, item_code varchar(80), text_value varchar(500), note varchar(500),
 count_before integer CHECK(count_before>=0), count_after integer CHECK(count_after>=0),
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 CONSTRAINT m14_intraop_shape CHECK(
  (event_kind='TEAM_MEMBER' AND staff_id IS NOT NULL AND length(btrim(COALESCE(text_value,'')))>0 AND item_code IS NULL AND count_before IS NULL AND count_after IS NULL) OR
  (event_kind='COUNT' AND item_code IS NOT NULL AND count_before IS NOT NULL AND count_after IS NOT NULL AND staff_id IS NULL
    AND (count_before=count_after OR length(btrim(COALESCE(note,'')))>0)) OR
  (event_kind='SPECIMEN' AND length(btrim(COALESCE(text_value,'')))>0 AND item_code IS NULL AND staff_id IS NULL AND count_before IS NULL AND count_after IS NULL) OR
  (event_kind='EVENT' AND length(btrim(COALESCE(text_value,'')))>0 AND item_code IS NULL AND staff_id IS NULL AND count_before IS NULL AND count_after IS NULL))
);
CREATE FUNCTION medicuria_operations.m14_intraop_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id AND c.state='IN_PROCEDURE') THEN
  RAISE EXCEPTION 'm14_intraop_wrong_case_state'; END IF;
 IF NEW.event_kind='COUNT' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='COUNT_ITEM' AND e.code=NEW.item_code AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm14_count_item_not_configured'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_intraop_guard BEFORE INSERT ON medicuria_operations.m14_intraop_events FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_intraop_guard();
CREATE TRIGGER m14_intraop_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_intraop_events FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

CREATE TABLE medicuria_operations.m14_operative_outcomes(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 completed_at timestamptz NOT NULL, summary varchar(2000) NOT NULL CHECK(length(btrim(summary))>0),
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,case_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id)
);
CREATE FUNCTION medicuria_operations.m14_outcome_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id AND c.state='IN_PROCEDURE') THEN
  RAISE EXCEPTION 'm14_outcome_wrong_case_state'; END IF;
 IF NEW.completed_at>clock_timestamp()+interval '2 minutes' THEN RAISE EXCEPTION 'm14_completed_in_future'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='COUNT_ITEM' AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm14_counts_not_configured'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='COUNT_ITEM' AND e.status='ACTIVE'
    AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_intraop_events i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.case_id=NEW.case_id AND i.event_kind='COUNT' AND i.item_code=e.code)) THEN
  RAISE EXCEPTION 'm14_counts_incomplete'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_outcome_guard BEFORE INSERT ON medicuria_operations.m14_operative_outcomes FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_outcome_guard();
CREATE TRIGGER m14_outcome_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_operative_outcomes FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

CREATE TABLE medicuria_operations.m14_recovery_assessments(
 assessment_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 criterion_code varchar(80) NOT NULL, met boolean NOT NULL, observation varchar(500),
 assessed_by uuid NOT NULL, assessed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id)
);
CREATE INDEX m14_recovery_case ON medicuria_operations.m14_recovery_assessments(cell_id,facility_id,case_id,criterion_code,assessed_at DESC);
CREATE FUNCTION medicuria_operations.m14_recovery_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id AND c.state='RECOVERY') THEN
  RAISE EXCEPTION 'm14_recovery_wrong_case_state'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='RECOVERY_CRITERION' AND e.code=NEW.criterion_code AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm14_recovery_criterion_not_configured'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_recovery_guard BEFORE INSERT ON medicuria_operations.m14_recovery_assessments FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_recovery_guard();
CREATE TRIGGER m14_recovery_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_recovery_assessments FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

CREATE TABLE medicuria_operations.m14_handovers(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 destination_code varchar(80) NOT NULL, receiver_name varchar(200) NOT NULL CHECK(length(btrim(receiver_name))>0), receiver_id uuid,
 completed_by uuid NOT NULL, completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,case_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 CONSTRAINT m14_handover_receiver_distinct CHECK(receiver_id IS NULL OR receiver_id<>completed_by)
);
CREATE FUNCTION medicuria_operations.m14_handover_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id AND c.state='RECOVERY') THEN
  RAISE EXCEPTION 'm14_handover_wrong_case_state'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='DESTINATION' AND e.code=NEW.destination_code AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm14_destination_not_configured'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='RECOVERY_CRITERION' AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm14_recovery_criteria_not_configured'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='RECOVERY_CRITERION' AND e.status='ACTIVE'
    AND NOT COALESCE((SELECT a.met FROM medicuria_operations.m14_recovery_assessments a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.case_id=NEW.case_id
                      AND a.criterion_code=e.code ORDER BY a.assessed_at DESC,a.assessment_id DESC LIMIT 1),false)) THEN
  RAISE EXCEPTION 'm14_recovery_criteria_not_met'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_handover_guard BEFORE INSERT ON medicuria_operations.m14_handovers FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_handover_guard();
CREATE TRIGGER m14_handover_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_handovers FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

-- Case gates: a case cannot advance without the evidence for the step it is leaving.
CREATE FUNCTION medicuria_operations.m14_case_gates() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.state=OLD.state THEN RETURN NEW; END IF;
 IF NEW.state='PRE_OP_VERIFIED' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_readiness_reviews r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.case_id=NEW.case_id) THEN
  RAISE EXCEPTION 'm14_gate_readiness_review_missing'; END IF;
 IF NEW.state='IN_PROCEDURE' AND medicuria_operations.m14_phase_status(NEW.cell_id,NEW.facility_id,NEW.case_id,'TIME_OUT')<>'OK' THEN
  RAISE EXCEPTION 'm14_gate_time_out_not_complete'; END IF;
 IF NEW.state='RECOVERY' THEN
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_operative_outcomes o WHERE o.cell_id=NEW.cell_id AND o.facility_id=NEW.facility_id AND o.case_id=NEW.case_id) THEN
   RAISE EXCEPTION 'm14_gate_outcome_missing'; END IF;
  IF medicuria_operations.m14_phase_status(NEW.cell_id,NEW.facility_id,NEW.case_id,'SIGN_OUT')<>'OK' THEN RAISE EXCEPTION 'm14_gate_sign_out_not_complete'; END IF;
 END IF;
 IF NEW.state='COMPLETED' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_handovers h WHERE h.cell_id=NEW.cell_id AND h.facility_id=NEW.facility_id AND h.case_id=NEW.case_id) THEN
  RAISE EXCEPTION 'm14_gate_handover_missing'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_case_gates BEFORE UPDATE ON medicuria_operations.m14_cases FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_case_gates();

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['m14_anaesthesia_entries','m14_intraop_events','m14_operative_outcomes','m14_recovery_assessments','m14_handovers'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY m14_scoped ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',t);
 END LOOP;
END $$;
COMMIT;
