-- MEDICURIA V1240 - the hospital stay from the signed order to the empty bed (audit of 22 December 2026, INP-01 to INP-18).
-- 1. M08: an order says whether it is for the ward or to take home; the hospital's round times turn a frequency into doses at signing.
-- 2. M04: a signed discharge can be taken back while the patient is still in the bed, with a reason. Two new outcomes: the patient left without
--    telling anyone (ABSCONDED: the bed is freed at once, the debt stays owed) and the patient was sent to another hospital (TRANSFERRED_OUT).
-- 3. M04 fluid balance: start and end of an infusion. M09 dose record: who supplied the medicine.
-- 4. M10: a second person for a care plan is a hospital setting, off by default; a handover without a published shift is kept and says so.
-- Grants and policies: R1240. Apply after V1231. Rollback: the settings; no existing row is changed.
BEGIN;
-- 1 ------------------------------------------------------------------------------------------------ medication orders and round times
-- As FHIR MedicationRequest.category. NULL = an order written before V1240: the service then reads it as a ward order while the stay is open.
ALTER TABLE medication_orders ADD COLUMN category text CONSTRAINT medication_orders_category_check CHECK (category IN ('INPATIENT','OUTPATIENT','DISCHARGE'));
CREATE FUNCTION medication_order_category_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.category IS DISTINCT FROM OLD.category THEN RAISE EXCEPTION 'the category of an order is immutable' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION medication_order_category_guard() FROM PUBLIC;
CREATE TRIGGER medication_order_category_guard BEFORE UPDATE ON medication_orders FOR EACH ROW EXECUTE FUNCTION medication_order_category_guard();
CREATE INDEX medication_orders_open_by_visit ON medication_orders (tenant_id, facility_id, encounter_id) WHERE status IN ('DRAFT','AUTHORIZED','HELD');

-- Times are the hospital's own ("institution specified times" of the HL7 v3 GTSAbbreviation codes BID, TID, QID). Without a row the service's defaults
-- apply: the day divided into equal intervals. A change is a new version with its author, time and reason.
CREATE FUNCTION medication_round_times_valid(t text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $v$
 SELECT t ~ '^([01][0-9]|2[0-3]):[0-5][0-9](,([01][0-9]|2[0-3]):[0-5][0-9]){0,11}$'
$v$;
REVOKE ALL ON FUNCTION medication_round_times_valid(text) FROM PUBLIC;
CREATE TABLE medication_round_times (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 once_daily text NOT NULL CHECK (medication_round_times_valid(once_daily) AND once_daily !~ ','),
 twice_daily text NOT NULL CHECK (medication_round_times_valid(twice_daily) AND length(twice_daily) = 11),
 three_times_daily text NOT NULL CHECK (medication_round_times_valid(three_times_daily) AND length(three_times_daily) = 17),
 four_times_daily text NOT NULL CHECK (medication_round_times_valid(four_times_daily) AND length(four_times_daily) = 23),
 bedtime text NOT NULL CHECK (medication_round_times_valid(bedtime) AND bedtime !~ ','),
 days_ahead integer NOT NULL CHECK (days_ahead BETWEEN 1 AND 30),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);

-- 2 ------------------------------------------------------------------------------------------------ outcomes and the discharge taken back
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'encounter_outcomes'::regclass AND contype = 'c' AND position('ADMISSION_CANCELLED' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE encounter_outcomes DROP CONSTRAINT %I', n);
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'bed_assignments'::regclass AND contype = 'c' AND position('BED_OUT_OF_SERVICE' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE bed_assignments DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE encounter_outcomes
 ADD CONSTRAINT encounter_outcomes_outcome_check CHECK (outcome IN ('DISCHARGED','LEFT_AGAINST_ADVICE','DECEASED','ADMISSION_CANCELLED','ABSCONDED','TRANSFERRED_OUT')),
 ADD COLUMN last_seen_at timestamptz,
 ADD COLUMN told text CHECK (told IS NULL OR length(btrim(told)) BETWEEN 2 AND 200),
 ADD COLUMN destination text CHECK (destination IS NULL OR length(btrim(destination)) BETWEEN 2 AND 200),
 ADD CONSTRAINT encounter_outcomes_details_check CHECK (
  CASE outcome WHEN 'ABSCONDED' THEN last_seen_at IS NOT NULL AND told IS NOT NULL AND destination IS NULL
   WHEN 'TRANSFERRED_OUT' THEN destination IS NOT NULL AND last_seen_at IS NULL AND told IS NULL
   ELSE last_seen_at IS NULL AND told IS NULL AND destination IS NULL END);
CREATE FUNCTION encounter_outcome_details_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF ROW(NEW.last_seen_at,NEW.told,NEW.destination) IS DISTINCT FROM ROW(OLD.last_seen_at,OLD.told,OLD.destination) THEN
  RAISE EXCEPTION 'outcome details are immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION encounter_outcome_details_guard() FROM PUBLIC;
CREATE TRIGGER encounter_outcome_details_guard BEFORE UPDATE ON encounter_outcomes FOR EACH ROW EXECUTE FUNCTION encounter_outcome_details_guard();

ALTER TABLE bed_assignments ADD CONSTRAINT bed_assignments_release_reason_check
 CHECK (release_reason IS NULL OR release_reason IN ('DISCHARGED','TRANSFERRED','BED_CHANGE','ASSIGNED_IN_ERROR','DECEASED','BED_OUT_OF_SERVICE','ABSCONDED','TRANSFERRED_OUT'));
-- Read at commit, beside bed_release_payment_checked (V1231): these two reasons need the outcome they come from, and a patient sent to another hospital
-- needs the discharge payment check like any other patient who leaves alive. A patient who left without telling anyone never waits: the debt stays owed.
CREATE FUNCTION bed_release_outcome_checked() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.release_reason NOT IN ('ABSCONDED','TRANSFERRED_OUT') THEN RETURN NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id = NEW.tenant_id AND o.facility_id = NEW.facility_id AND o.encounter_id = NEW.encounter_id
   AND o.confirm_command_id = NEW.release_command_id AND o.outcome = NEW.release_reason) THEN
  RAISE EXCEPTION 'record the outcome before the bed is freed' USING ERRCODE = '23514';
 END IF;
 IF NEW.release_reason = 'TRANSFERRED_OUT' AND NEW.discharge_payment_required IS TRUE AND NOT EXISTS (SELECT 1 FROM discharge_payment_checks k
   WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id AND k.release_command_id = NEW.release_command_id AND k.encounter_id = NEW.encounter_id) THEN
  RAISE EXCEPTION 'the bed of a patient who leaves is freed only after billing was asked' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END $guard$;
REVOKE ALL ON FUNCTION bed_release_outcome_checked() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER bed_release_outcome_checked AFTER UPDATE ON bed_assignments DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.released_at IS NULL AND NEW.released_at IS NOT NULL) EXECUTE FUNCTION bed_release_outcome_checked();

CREATE TABLE adt_discharge_cancellations (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 cancellation_id uuid NOT NULL,
 command_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
 cancelled_by uuid NOT NULL,
 cancelled_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, cancellation_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX adt_discharge_cancellations_visit ON adt_discharge_cancellations (tenant_id, facility_id, encounter_id);
CREATE INDEX adt_discharge_cancellations_patient ON adt_discharge_cancellations (tenant_id, patient_id);

-- 3 ------------------------------------------------------------------------------------------------ infusion times, who supplied the medicine
ALTER TABLE adt_fluid_balance_entries
 ADD COLUMN started_at timestamptz,
 ADD COLUMN ended_at timestamptz,
 ADD CONSTRAINT adt_fluid_balance_infusion_times CHECK ((started_at IS NULL AND ended_at IS NULL)
  OR (direction = 'IN' AND started_at IS NOT NULL AND (ended_at IS NULL OR ended_at >= started_at)));
ALTER TABLE medication_dose_records
 ADD COLUMN supplied_by text,
 ADD CONSTRAINT medication_dose_records_supplied_by_check CHECK (supplied_by IS NULL OR (supplied_by IN ('HOSPITAL','FAMILY') AND outcome = 'ADMINISTERED'));

-- 4 ------------------------------------------------------------------------------------------------ nursing: care plan and handover
CREATE TABLE nursing_care_plan_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 second_person boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION nursing_care_plan_second_person(t uuid, f uuid) RETURNS boolean LANGUAGE sql STABLE AS $rule$
 SELECT COALESCE((SELECT s.second_person FROM nursing_care_plan_settings s WHERE s.tenant_id = t AND s.facility_id = f ORDER BY s.version DESC LIMIT 1), false)
$rule$;
REVOKE ALL ON FUNCTION nursing_care_plan_second_person(uuid, uuid) FROM PUBLIC;
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'nursing_care_plan_revisions'::regclass AND contype = 'c' AND position('decided_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE nursing_care_plan_revisions DROP CONSTRAINT %I', n);
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'nursing_handovers'::regclass AND contype = 'c' AND position('decision_shift_id IS NOT NULL' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE nursing_handovers DROP CONSTRAINT %I', n);
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'nursing_ward_handovers'::regclass AND contype = 'c' AND position('decision_shift_id IS NOT NULL' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE nursing_ward_handovers DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE nursing_care_plan_revisions ADD COLUMN second_person_required boolean;
CREATE FUNCTION nursing_care_plan_second_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'UPDATE' AND NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by THEN NEW.second_person_required := OLD.second_person_required; RETURN NEW; END IF;
 NEW.second_person_required := CASE WHEN NEW.decided_by IS NULL THEN NULL ELSE nursing_care_plan_second_person(NEW.tenant_id, NEW.facility_id) END;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION nursing_care_plan_second_person_stamp() FROM PUBLIC;
CREATE TRIGGER a_second_person_stamp BEFORE INSERT OR UPDATE ON nursing_care_plan_revisions FOR EACH ROW EXECUTE FUNCTION nursing_care_plan_second_person_stamp();
ALTER TABLE nursing_care_plan_revisions ADD CONSTRAINT nursing_care_plan_revisions_second_person
 CHECK (decided_by IS NULL OR decided_by <> proposed_by OR second_person_required IS FALSE);
-- NULL = the shift was not verified (no published roster covers this person); the handover says so. The receiver is still never the sender.
ALTER TABLE nursing_handovers ALTER COLUMN sender_shift_id DROP NOT NULL,
 ADD CONSTRAINT nursing_handovers_acknowledged_by_receiver CHECK (status <> 'ACKNOWLEDGED' OR (decided_by = receiver_id AND decided_by <> sender_id));
ALTER TABLE nursing_ward_handovers ALTER COLUMN sender_shift_id DROP NOT NULL,
 ADD CONSTRAINT nursing_ward_handovers_acknowledged_by_receiver CHECK (status <> 'ACKNOWLEDGED' OR (decided_by = receiver_id AND decided_by <> sender_id));

-- --------------------------------------------------------------------------------------------------- the three new tables are append-only
CREATE FUNCTION hospital_stay_append_only() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '23514'; END $guard$;
REVOKE ALL ON FUNCTION hospital_stay_append_only() FROM PUBLIC;
CREATE TRIGGER medication_round_times_append_only BEFORE UPDATE OR DELETE ON medication_round_times FOR EACH ROW EXECUTE FUNCTION hospital_stay_append_only();
CREATE TRIGGER adt_discharge_cancellations_append_only BEFORE UPDATE OR DELETE ON adt_discharge_cancellations FOR EACH ROW EXECUTE FUNCTION hospital_stay_append_only();
CREATE TRIGGER nursing_care_plan_settings_append_only BEFORE UPDATE OR DELETE ON nursing_care_plan_settings FOR EACH ROW EXECUTE FUNCTION hospital_stay_append_only();
ALTER TABLE medication_round_times ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_round_times FORCE ROW LEVEL SECURITY;
ALTER TABLE adt_discharge_cancellations ENABLE ROW LEVEL SECURITY;
ALTER TABLE adt_discharge_cancellations FORCE ROW LEVEL SECURITY;
ALTER TABLE nursing_care_plan_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_care_plan_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_round_times, adt_discharge_cancellations, nursing_care_plan_settings FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
