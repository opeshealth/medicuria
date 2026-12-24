-- V1334 (M15, additive).
-- 1) Emergency release of blood: a doctor signs, with a reason, that blood is given before the group and crossmatch are known. The blood bank
--    may then reserve only the units its own approved rules name for a patient whose group is not known (compatibility rule with the recipient
--    code GROUP_NOT_KNOWN; none is shipped). The release is reviewed afterwards by another person. The two bedside checks do not change.
-- 2) One person may validate a blood group or a crossmatch when the hospital allows it (M15 setting blood_lab_one_person_allowed, default 0).
--    The row says so for good, and another person confirms it afterwards.
BEGIN;

CREATE TABLE medicuria_operations.blood_emergency_releases(
 release_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 request_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=3),
 signed_by uuid NOT NULL,
 signed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 reviewed_by uuid,
 reviewed_at timestamptz,
 review_outcome varchar(16) CHECK(review_outcome IS NULL OR review_outcome IN('JUSTIFIED','NOT_JUSTIFIED')),
 review_note varchar(500),
 review_command_id uuid,
 FOREIGN KEY(cell_id,facility_id,request_id) REFERENCES medicuria_operations.blood_requests(cell_id,facility_id,request_id),
 UNIQUE(cell_id,facility_id,request_id),
 UNIQUE(cell_id,facility_id,release_id),
 CONSTRAINT blood_emergency_review_complete CHECK((reviewed_by IS NULL)=(reviewed_at IS NULL) AND (reviewed_by IS NULL)=(review_outcome IS NULL)
  AND (reviewed_by IS NULL)=(review_command_id IS NULL) AND (review_note IS NULL OR reviewed_by IS NOT NULL)),
 CONSTRAINT blood_emergency_review_second_person CHECK(reviewed_by IS NULL OR reviewed_by<>signed_by)
);
CREATE TABLE medicuria_operations.blood_emergency_release_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 release_id uuid NOT NULL,
 action varchar(16) NOT NULL CHECK(action IN('SIGNED','REVIEWED')),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 evidence_hash char(64) NOT NULL CHECK(evidence_hash ~ '^[a-f0-9]{64}$'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,release_id) REFERENCES medicuria_operations.blood_emergency_releases(cell_id,facility_id,release_id),
 UNIQUE(cell_id,facility_id,release_id,action)
);

CREATE FUNCTION medicuria_operations.blood_emergency_release_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE q record;
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'blood_append_only_record' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT patient_ref,status INTO q FROM medicuria_operations.blood_requests
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND request_id=NEW.request_id FOR UPDATE;
  IF NOT FOUND OR q.patient_ref<>NEW.patient_ref THEN RAISE EXCEPTION 'blood_request_patient_mismatch' USING ERRCODE='23514'; END IF;
  IF q.status IN('CLOSED','CANCELLED','REFUSED') THEN RAISE EXCEPTION 'blood_request_closed' USING ERRCODE='23514'; END IF;
  IF NEW.reviewed_by IS NOT NULL THEN RAISE EXCEPTION 'blood_emergency_review_comes_after' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.reviewed_by IS NOT NULL OR NEW.reviewed_by IS NULL
  OR ROW(NEW.release_id,NEW.cell_id,NEW.facility_id,NEW.request_id,NEW.patient_ref,NEW.reason,NEW.signed_by,NEW.signed_at,NEW.command_id)
   IS DISTINCT FROM ROW(OLD.release_id,OLD.cell_id,OLD.facility_id,OLD.request_id,OLD.patient_ref,OLD.reason,OLD.signed_by,OLD.signed_at,OLD.command_id) THEN
  RAISE EXCEPTION 'blood_emergency_release_fixed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER blood_emergency_release_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.blood_emergency_releases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_emergency_release_guard();
CREATE TRIGGER blood_emergency_release_no_truncate BEFORE TRUNCATE ON medicuria_operations.blood_emergency_releases
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.blood_emergency_release_guard();
CREATE TRIGGER blood_emergency_release_events_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.blood_emergency_release_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_append_only();

-- A reservation has the patient's group, or it stands on a signed emergency release.
ALTER TABLE medicuria_operations.blood_reservations
 ADD COLUMN emergency_release_id uuid,
 ALTER COLUMN grouping_evidence_id DROP NOT NULL,
 ADD CONSTRAINT blood_reservation_emergency_release FOREIGN KEY(cell_id,facility_id,emergency_release_id)
  REFERENCES medicuria_operations.blood_emergency_releases(cell_id,facility_id,release_id),
 ADD CONSTRAINT blood_reservation_group_or_release CHECK((grouping_evidence_id IS NULL)=(emergency_release_id IS NOT NULL)
  AND (emergency_release_id IS NULL OR crossmatch_evidence_id IS NULL));
CREATE INDEX blood_reservation_release ON medicuria_operations.blood_reservations(cell_id,facility_id,emergency_release_id) WHERE emergency_release_id IS NOT NULL;

CREATE FUNCTION medicuria_operations.blood_emergency_reservation_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE pol record; rel record; bag record;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF ROW(NEW.emergency_release_id,NEW.grouping_evidence_id,NEW.crossmatch_evidence_id,NEW.compat_policy_id)
   IS DISTINCT FROM ROW(OLD.emergency_release_id,OLD.grouping_evidence_id,OLD.crossmatch_evidence_id,OLD.compat_policy_id) THEN
   RAISE EXCEPTION 'blood_reservation_basis_fixed' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT product_code,recipient_group_code,unit_group_code,crossmatch_required,revoked_at,valid_from,valid_until INTO pol
  FROM medicuria_operations.blood_compat_policy WHERE policy_id=NEW.compat_policy_id AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id;
 IF NEW.emergency_release_id IS NULL THEN
  IF pol.recipient_group_code='GROUP_NOT_KNOWN' THEN RAISE EXCEPTION 'blood_emergency_release_required' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT e.request_id,e.patient_ref,q.units INTO rel FROM medicuria_operations.blood_emergency_releases e
  JOIN medicuria_operations.blood_requests q ON q.cell_id=e.cell_id AND q.facility_id=e.facility_id AND q.request_id=e.request_id
  WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.release_id=NEW.emergency_release_id FOR UPDATE OF q;
 IF NOT FOUND OR rel.patient_ref<>NEW.patient_ref OR rel.request_id::text<>NEW.request_ref THEN
  RAISE EXCEPTION 'blood_emergency_release_required' USING ERRCODE='23514'; END IF;
 SELECT product_code,group_code INTO bag FROM medicuria_operations.blood_units
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND unit_id=NEW.unit_id;
 IF pol.recipient_group_code IS DISTINCT FROM 'GROUP_NOT_KNOWN' OR pol.crossmatch_required OR pol.product_code<>bag.product_code
  OR pol.unit_group_code<>bag.group_code OR pol.revoked_at IS NOT NULL OR pol.valid_from>clock_timestamp() OR pol.valid_until<=clock_timestamp() THEN
  RAISE EXCEPTION 'blood_emergency_unit_not_allowed' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM medicuria_operations.blood_reservations x WHERE x.cell_id=NEW.cell_id AND x.facility_id=NEW.facility_id
   AND x.request_ref=NEW.request_ref AND x.status NOT IN('RELEASED','RETURNED'))>=rel.units THEN
  RAISE EXCEPTION 'blood_emergency_release_used' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER blood_emergency_reservation_guard BEFORE INSERT OR UPDATE ON medicuria_operations.blood_reservations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_emergency_reservation_guard();

-- One person validating a group or a crossmatch: only while the hospital allows it, and confirmed afterwards by another person.
ALTER TABLE medicuria_operations.blood_lab_results
 ADD COLUMN single_person boolean NOT NULL DEFAULT false,
 ADD COLUMN second_checked_by uuid,
 ADD COLUMN second_checked_at timestamptz,
 DROP CONSTRAINT blood_lab_result_second_person,
 ADD CONSTRAINT blood_lab_result_second_person CHECK(COALESCE(decided_by=recorded_by,false)=single_person),
 ADD CONSTRAINT blood_lab_result_second_check CHECK((second_checked_by IS NULL)=(second_checked_at IS NULL)
  AND (second_checked_by IS NULL OR (single_person AND second_checked_by<>recorded_by)));

CREATE OR REPLACE FUNCTION medicuria_operations.blood_lab_result_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'blood lab results are permanent' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.row_version=OLD.row_version+1
    AND ROW(NEW.result_id,NEW.cell_id,NEW.facility_id,NEW.kind,NEW.patient_ref,NEW.group_code,NEW.unit_id,NEW.result_code,NEW.sample_ref,NEW.valid_until,NEW.recorded_by,NEW.command_id,NEW.recorded_at)
        IS NOT DISTINCT FROM
        ROW(OLD.result_id,OLD.cell_id,OLD.facility_id,OLD.kind,OLD.patient_ref,OLD.group_code,OLD.unit_id,OLD.result_code,OLD.sample_ref,OLD.valid_until,OLD.recorded_by,OLD.command_id,OLD.recorded_at) THEN
  IF OLD.status='RECORDED' AND NEW.status IN('VERIFIED','REJECTED') AND NEW.second_checked_by IS NULL THEN
   IF NEW.single_person AND NOT EXISTS(SELECT 1 FROM medicuria_operations.facility_settings s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
      AND s.module_id='M15' AND s.setting_key='blood_lab_one_person_allowed' AND s.value=to_jsonb(1)) THEN
    RAISE EXCEPTION 'blood lab result needs a second person' USING ERRCODE='23514'; END IF;
   RETURN NEW;
  END IF;
  IF OLD.status='VERIFIED' AND ROW(NEW.decided_by,NEW.decided_at,NEW.decision_note,NEW.evidence_id,NEW.single_person)
     IS NOT DISTINCT FROM ROW(OLD.decided_by,OLD.decided_at,OLD.decision_note,OLD.evidence_id,OLD.single_person) THEN
   IF NEW.status='REVOKED' AND ROW(NEW.second_checked_by,NEW.second_checked_at) IS NOT DISTINCT FROM ROW(OLD.second_checked_by,OLD.second_checked_at) THEN RETURN NEW; END IF;
   IF NEW.status='VERIFIED' AND OLD.second_checked_by IS NULL AND NEW.second_checked_by IS NOT NULL THEN RETURN NEW; END IF;
  END IF;
 END IF;
 RAISE EXCEPTION 'blood lab result is frozen' USING ERRCODE='integrity_constraint_violation';
END $g$;

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['blood_emergency_releases','blood_emergency_release_events'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY blood_cell_facility ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT ON medicuria_operations.blood_emergency_releases,medicuria_operations.blood_emergency_release_events TO medicuria_operations_runtime;
GRANT UPDATE(reviewed_by,reviewed_at,review_outcome,review_note,review_command_id) ON medicuria_operations.blood_emergency_releases TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.blood_emergency_release_guard(),medicuria_operations.blood_emergency_reservation_guard() FROM PUBLIC;
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;
COMMIT;
