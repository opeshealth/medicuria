-- MEDICURIA V081 (M14, additive): theatre cases and their DB-enforced lifecycle.
-- proposed -> booked -> pre-op verified -> in-procedure -> recovery -> completed; cancellable before the procedure starts
-- (a cancelled case keeps every preparation record). patient_ref is an OPAQUE external reference: no patient identity is stored or resolved here.
BEGIN;
CREATE TABLE medicuria_operations.m14_cases(
 case_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 patient_ref varchar(160) NOT NULL CHECK(length(btrim(patient_ref))>0),
 procedure_code varchar(80) NOT NULL,
 laterality varchar(14) NOT NULL CHECK(laterality IN('LEFT','RIGHT','BILATERAL','MIDLINE','NOT_APPLICABLE')),
 surgeon_id uuid NOT NULL,
 priority varchar(10) NOT NULL CHECK(priority IN('ELECTIVE','URGENT','EMERGENCY')),
 resource_needs varchar(2000),
 room_code varchar(80), scheduled_start timestamptz, scheduled_end timestamptz,
 state varchar(20) NOT NULL DEFAULT 'PROPOSED' CHECK(state IN('PROPOSED','BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE','RECOVERY','COMPLETED','CANCELLED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 booked_by uuid NOT NULL, cancel_reason varchar(500),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,case_id),
 CONSTRAINT m14_case_slot CHECK((room_code IS NULL)=(scheduled_start IS NULL) AND (scheduled_start IS NULL)=(scheduled_end IS NULL) AND (scheduled_end IS NULL OR scheduled_end>scheduled_start)),
 CONSTRAINT m14_case_booked_has_slot CHECK(state IN('PROPOSED','CANCELLED') OR room_code IS NOT NULL),
 CONSTRAINT m14_case_cancel_reason CHECK((state='CANCELLED')=(cancel_reason IS NOT NULL))
);
CREATE INDEX m14_cases_schedule ON medicuria_operations.m14_cases(cell_id,facility_id,scheduled_start,case_id);
CREATE INDEX m14_cases_room ON medicuria_operations.m14_cases(cell_id,facility_id,room_code,scheduled_start) WHERE state IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE');

CREATE FUNCTION medicuria_operations.m14_case_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE cfg medicuria_operations.m14_config_entries%ROWTYPE;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm14_case_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'PROPOSED' OR NEW.version<>1 OR NEW.room_code IS NOT NULL THEN RAISE EXCEPTION 'm14_case_must_start_proposed'; END IF;
 ELSE
  IF ROW(NEW.case_id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.procedure_code,NEW.laterality,NEW.surgeon_id,NEW.priority,NEW.booked_by,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.case_id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.procedure_code,OLD.laterality,OLD.surgeon_id,OLD.priority,OLD.booked_by,OLD.created_at) THEN
   RAISE EXCEPTION 'm14_case_identity_frozen'; END IF;
  IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm14_case_version_must_increment'; END IF;
  IF NOT ((OLD.state='PROPOSED' AND NEW.state IN('BOOKED','CANCELLED')) OR (OLD.state='BOOKED' AND NEW.state IN('BOOKED','PRE_OP_VERIFIED','CANCELLED'))
       OR (OLD.state='PRE_OP_VERIFIED' AND NEW.state IN('IN_PROCEDURE','CANCELLED')) OR (OLD.state='IN_PROCEDURE' AND NEW.state='RECOVERY')
       OR (OLD.state='RECOVERY' AND NEW.state='COMPLETED')) THEN
   RAISE EXCEPTION 'm14_invalid_case_transition'; END IF;
  IF OLD.state NOT IN('PROPOSED','BOOKED') AND ROW(NEW.room_code,NEW.scheduled_start,NEW.scheduled_end) IS DISTINCT FROM ROW(OLD.room_code,OLD.scheduled_start,OLD.scheduled_end) THEN
   RAISE EXCEPTION 'm14_case_slot_frozen'; END IF;
  NEW.updated_at=clock_timestamp();
 END IF;
 IF TG_OP='INSERT' OR NEW.procedure_code IS DISTINCT FROM OLD.procedure_code OR TG_OP='INSERT' THEN
  SELECT * INTO cfg FROM medicuria_operations.m14_config_entries WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND kind='PROCEDURE' AND code=NEW.procedure_code AND status='ACTIVE';
  IF NOT FOUND THEN RAISE EXCEPTION 'm14_procedure_not_configured'; END IF;
  IF cfg.requires_laterality AND NEW.laterality='NOT_APPLICABLE' THEN RAISE EXCEPTION 'm14_laterality_required'; END IF;
 END IF;
 IF NEW.state='BOOKED' THEN
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND kind='ROOM' AND code=NEW.room_code AND status='ACTIVE') THEN
   RAISE EXCEPTION 'm14_room_not_configured'; END IF;
 END IF;
 IF NEW.state IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE') THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.cell_id::text||NEW.facility_id::text||NEW.room_code,14));
  IF EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.room_code=NEW.room_code
     AND c.case_id<>NEW.case_id AND c.state IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE')
     AND c.scheduled_start<NEW.scheduled_end AND NEW.scheduled_start<c.scheduled_end) THEN
   RAISE EXCEPTION 'm14_room_conflict'; END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_case_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m14_cases FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_case_guard();
CREATE TRIGGER m14_case_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_cases FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
ALTER TABLE medicuria_operations.m14_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m14_cases FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m14_cases FROM PUBLIC;
CREATE POLICY m14_scoped ON medicuria_operations.m14_cases FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m14_cases TO medicuria_operations_runtime;
COMMIT;
