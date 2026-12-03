-- MEDICURIA V053 - PLATFORM: create the patient_safety_state row together with the patient (architecture 26.1 "created with patient"). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- The only M01 touch point. It is a database trigger, so every registration path (provisional registration, emergency intake, any future writer) is covered without
-- changing M01 code, and it is GUARDED: it runs with the caller's rights inside a sub-transaction and swallows its own failure, so the dark safety platform can
-- never block or roll back a registration. The row it creates is inert (revision 1, no writer, no inputs, no clinical content); the writer helper also creates the
-- row lazily if it is missing, so a swallowed failure is self-healing. Existing patients: run backfill_patient_safety_state(batch) as the migration owner.
CREATE FUNCTION patient_safety_state_for_new_patient() RETURNS trigger LANGUAGE plpgsql AS $hook$
BEGIN
 BEGIN
  INSERT INTO patient_safety_state (tenant_id, facility_id, patient_id, safety_revision) VALUES (NEW.tenant_id, NEW.home_facility_id, NEW.patient_id, 1)
   ON CONFLICT (tenant_id, patient_id) DO NOTHING;
 EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'patient_safety_state not created with patient (sqlstate %); it will be created on first use', SQLSTATE;
 END;
 RETURN NULL;
END
$hook$;
CREATE TRIGGER patient_safety_state_for_new_patient AFTER INSERT ON patient_master_index FOR EACH ROW EXECUTE FUNCTION patient_safety_state_for_new_patient();

-- Resumable, idempotent backfill for patients that predate the platform. Owner/maintenance use only (no grant is issued to any runtime role).
CREATE FUNCTION backfill_patient_safety_state(p_batch integer) RETURNS integer LANGUAGE plpgsql AS $bf$
DECLARE n integer;
BEGIN
 IF p_batch IS NULL OR p_batch < 1 OR p_batch > 10000 THEN RAISE EXCEPTION 'batch must be 1..10000'; END IF;
 WITH missing AS (
  SELECT m.tenant_id, m.home_facility_id, m.patient_id FROM patient_master_index m
  WHERE NOT EXISTS (SELECT 1 FROM patient_safety_state s WHERE s.tenant_id = m.tenant_id AND s.patient_id = m.patient_id)
  ORDER BY m.tenant_id, m.patient_id LIMIT p_batch)
 INSERT INTO patient_safety_state (tenant_id, facility_id, patient_id, safety_revision)
  SELECT tenant_id, home_facility_id, patient_id, 1 FROM missing ON CONFLICT (tenant_id, patient_id) DO NOTHING;
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN n;
END
$bf$;
REVOKE ALL ON FUNCTION backfill_patient_safety_state(integer) FROM PUBLIC;
