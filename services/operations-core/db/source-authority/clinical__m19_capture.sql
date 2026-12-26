-- Run once by the clinical database owner, after creating the login medicuria_m19_capture_reader (NOSUPERUSER NOBYPASSRLS).
-- Read-only, only the columns charge capture needs, only the facility the worker sets; names only for the patients it asks for.
BEGIN;
GRANT SELECT (tenant_id,facility_id,aggregate_type,aggregate_id,event_type,created_at) ON clinical_outbox TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,order_id,patient_id,encounter_id,status,requested_at) ON lab_orders TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,item_id,order_id,test_code) ON lab_order_items TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,request_id,patient_id,encounter_id,procedure_code,procedure_display,cancelled_at) ON imaging_requests TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,entry_id,patient_id,point_id,encounter_id,state,started_at) ON consultation_queue_entries TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,point_id,code,name_en) ON consultation_points TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,assignment_id,bed_id,encounter_id,patient_id,assigned_at) ON bed_assignments TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,bed_id,ward_id) ON ward_beds TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,ward_id,ward_code,ward_name) ON ward_units TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,patient_id,legal_name) ON patient_registration_demographics TO medicuria_m19_capture_reader;
-- The hospital patient number printed beside the name (clinical V1380, operations V1380).
GRANT SELECT (tenant_id,facility_id,patient_id,patient_number) ON patient_hospital_numbers TO medicuria_m19_capture_reader;
-- Consultation fee before triage (operations V486): the revision-one ARRIVAL event of each triage case. References and time only, no clinical content.
GRANT SELECT (tenant_id,facility_id,patient_id,case_id,event_type,created_at) ON medicuria_triage_secure_outbox_quarantine TO medicuria_m19_capture_reader;
-- Consultation fee at reception (operations V1277, setting consultation_fee_charge_point=RECEPTION): the identified arrival and the payment choice
-- reception made for it. References, codes, the pay-later reason and its author only; no declared name, phone or intake answers.
GRANT SELECT (tenant_id,facility_id,arrival_id,patient_id,state,payment_intent,pay_later_reason,updated_by,updated_at) ON consultation_arrivals TO medicuria_m19_capture_reader;
-- One fee per arrival, from its consultation point (operations V1321, ConsultationFeePoints): the point and visit type of the arrival, and the
-- triage case and queue time of the ticket that says where the patient was sent. Codes, references and times only. Running this file again is safe.
GRANT SELECT (point_id,visit_type,recorded_at) ON consultation_arrivals TO medicuria_m19_capture_reader;
GRANT SELECT (triage_case_id,queued_at) ON consultation_queue_entries TO medicuria_m19_capture_reader;
-- Cancelled tests, births and deceased patients sent to the mortuary (operations V1330): times, references and the way of birth only, never a cause of death.
GRANT SELECT (cancelled_at) ON lab_orders TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,birth_id,mode,mother_patient_id,born_at) ON maternity_births TO medicuria_m19_capture_reader;
-- One delivery for twins, read by the time it was written up (clinical V1242), and antenatal visits (operations V1332): references and times only.
GRANT SELECT (baby_number,written_at) ON maternity_births TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,visit_id,pregnancy_id,visited_at) ON maternity_antenatal_visits TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,pregnancy_id,patient_id) ON maternity_pregnancies TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,patient_id,confirmed_at,sent_to_mortuary) ON death_confirmations TO medicuria_m19_capture_reader;
-- The active tests of the laboratory, for the list of services without a price: code, name and state only.
GRANT SELECT (tenant_id,facility_id,config_kind,test_code,display,status) ON lab_config_versions TO medicuria_m19_capture_reader;
-- Who is treated before paying (clinical V1249, patient_pays_later), asked at the moment a service is given: beds, emergency arrivals and cases, and how they
-- ended. References, codes and times only; the notes of a case and the reason of an outcome are not readable.
GRANT SELECT (released_at,release_reason) ON bed_assignments TO medicuria_m19_capture_reader;
GRANT SELECT (service_day,entry_id) ON consultation_arrivals TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,patient_id,case_id,created_at) ON m03_emergency_intakes TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,patient_id,case_id,recorded_at) ON m03_emergency_known_arrivals TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,event_id,case_id,kind,code,recorded_at) ON emergency_case_events TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,encounter_id,status,confirmed_at) ON encounter_outcomes TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,version,options) ON consultation_arrival_settings TO medicuria_m19_capture_reader;
-- The emergency mark of the triage nurse, on the ticket and on the case, and whose newborn a patient is (clinical V1388): references, yes or no, times.
GRANT SELECT (emergency) ON consultation_queue_entries TO medicuria_m19_capture_reader;
-- When a consultation ended and which ticket it follows: an emergency ends with its visit (clinical V1395).
GRANT SELECT (ended_at,return_of) ON consultation_queue_entries TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,patient_id,case_id,revision,emergency,recorded_at) ON triage_emergency_changes TO medicuria_m19_capture_reader;
GRANT SELECT (tenant_id,facility_id,patient_id,reason,mother_patient_id,recorded_at) ON patient_provisional_reasons TO medicuria_m19_capture_reader;
-- A woman in labour and her newborn pay later (clinical V1530): references, state and times only.
GRANT SELECT (tenant_id,facility_id,patient_id,started_at,state,closed_at) ON maternity_labours TO medicuria_m19_capture_reader;
GRANT EXECUTE ON FUNCTION patient_pays_later(uuid,uuid,uuid,timestamptz), patient_in_emergency(uuid,uuid,uuid,timestamptz) TO medicuria_m19_capture_reader;
-- The records of one person count together (clinical V1394): which record was merged into which. References only; the pointer may lead to a record that
-- another facility opened first, so this one policy asks for the tenant alone.
GRANT SELECT (tenant_id,patient_id,merged_into_patient_id) ON patient_master_index TO medicuria_m19_capture_reader;
GRANT EXECUTE ON FUNCTION patient_chart_records(uuid), patient_record_holder(uuid) TO medicuria_m19_capture_reader;
DROP POLICY IF EXISTS m19_capture_read ON patient_master_index;
CREATE POLICY m19_capture_read ON patient_master_index FOR SELECT TO medicuria_m19_capture_reader
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);
-- Planned antenatal visits and births that are paid first (clinical V1396): references, kind, way of birth, state and times only.
GRANT SELECT (tenant_id,facility_id,plan_id,kind,patient_id,birth_mode,planned_at,state,ended_at) ON maternity_planned_care TO medicuria_m19_capture_reader;
DO $p$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['maternity_labours','triage_emergency_changes','patient_provisional_reasons','m03_emergency_intakes','m03_emergency_known_arrivals','emergency_case_events','encounter_outcomes','consultation_arrival_settings','clinical_outbox','lab_orders','lab_order_items','imaging_requests','consultation_queue_entries','consultation_points','bed_assignments','ward_beds','ward_units','patient_registration_demographics','patient_hospital_numbers','medicuria_triage_secure_outbox_quarantine','consultation_arrivals','maternity_births','maternity_antenatal_visits','maternity_pregnancies','maternity_planned_care','death_confirmations','lab_config_versions'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS m19_capture_read ON %I',t);
  EXECUTE format($q$CREATE POLICY m19_capture_read ON %I FOR SELECT TO medicuria_m19_capture_reader
   USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)$q$,t);
 END LOOP;
END $p$;
COMMIT;
