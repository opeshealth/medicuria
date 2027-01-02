-- M24 V1590 (additive): the photo of a member of staff, on the staff file, the staff list, My profile and the identity card.
-- The service decodes the file, turns it upright, makes it small and writes it again as JPEG, so nothing of the original (place, camera,
-- date, name of the file) is stored. One row per photo: a new one REPLACES the earlier, a removed one is REMOVED, one Human Resources did not
-- accept is REFUSED. The picture itself is erased in those three cases; who did it and when stays.
--  * staff_photo_changed_by (default SELF,HR): who may add, replace or remove a photo. The database reads the setting itself.
--  * staff_photo_needs_confirmation (default 0): a photo the person added waits (WAITING) until somebody else confirms it. Stamped on the row.
--  * staff_photo_max_bytes (default 5 MiB): largest file accepted, stamped on the row.
-- Never a setting: nobody confirms their own photo.
-- Apply before the HR service of the same release; the earlier service does not read the table. Undo: U1590.
BEGIN;
SET LOCAL lock_timeout='15s';

CREATE TABLE medicuria_hr.staff_photos(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN ('WAITING','CURRENT','REPLACED','REMOVED','REFUSED')),
 content bytea, thumbnail bytea,
 width integer NOT NULL CHECK(width BETWEEN 1 AND 2000), height integer NOT NULL CHECK(height BETWEEN 1 AND 2000),
 received_bytes integer NOT NULL CHECK(received_bytes>=1), max_bytes_setting integer NOT NULL,
 self_uploaded boolean NOT NULL, confirmation_required boolean NOT NULL,
 uploaded_by uuid NOT NULL, uploaded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 ended_by uuid, ended_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CONSTRAINT staff_photo_within_limit CHECK(received_bytes<=max_bytes_setting),
 CONSTRAINT staff_photo_erased_when_ended CHECK((status IN ('WAITING','CURRENT'))=(content IS NOT NULL) AND (content IS NULL)=(thumbnail IS NULL)),
 CONSTRAINT staff_photo_ended_whole CHECK((status IN ('WAITING','CURRENT'))=(ended_at IS NULL) AND (ended_at IS NULL)=(ended_by IS NULL)),
 CONSTRAINT staff_photo_decided_whole CHECK((decided_at IS NULL)=(decided_by IS NULL)),
 CONSTRAINT staff_photo_refusal_says_why CHECK(status<>'REFUSED' OR (decided_by IS NOT NULL AND length(btrim(decision_note))>=3)),
 CONSTRAINT staff_photo_confirmed_by_another CHECK(decided_by IS NULL OR decided_by<>uploaded_by));
CREATE UNIQUE INDEX one_current_staff_photo ON medicuria_hr.staff_photos(cell_id,facility_id,staff_id) WHERE status='CURRENT';
CREATE UNIQUE INDEX one_waiting_staff_photo ON medicuria_hr.staff_photos(cell_id,facility_id,staff_id) WHERE status='WAITING';
COMMENT ON TABLE medicuria_hr.staff_photos IS 'Photos of staff, rewritten without the data of the original file. The picture of an ended row is erased';

CREATE FUNCTION medicuria_hr.staff_photo_setting(p_key text,p_default text) RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT COALESCE((SELECT btrim(f.value::text,'"') FROM medicuria_hr.facility_settings f WHERE f.setting_key=p_key),p_default)
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.staff_photo_setting(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.staff_photo_setting(text,text) TO medicuria_hr_runtime;

CREATE FUNCTION medicuria_hr.staff_photo_guard() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE own boolean; side text; actor uuid;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: the record of a staff photo is never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 actor := medicuria_hr.session_actor();
 own := medicuria_hr.leaving_is_own(NEW.staff_id);
 side := CASE WHEN own THEN 'SELF' ELSE 'HR' END;
 IF TG_OP='INSERT' THEN
  IF NEW.uploaded_by IS DISTINCT FROM actor OR NEW.self_uploaded<>own OR NEW.decided_by IS NOT NULL THEN
   RAISE EXCEPTION 'm24_maker_checker: a staff photo is recorded by the authenticated actor, undecided' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NOT side=ANY(string_to_array(medicuria_hr.staff_photo_setting('staff_photo_changed_by','SELF,HR'),',')) THEN
   RAISE EXCEPTION 'm24_staff_photo: this hospital does not let % change a staff photo',side USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NEW.confirmation_required<>(own AND medicuria_hr.staff_photo_setting('staff_photo_needs_confirmation','0') NOT IN ('0','false'))
     OR NEW.status<>(CASE WHEN NEW.confirmation_required THEN 'WAITING' ELSE 'CURRENT' END) THEN
   RAISE EXCEPTION 'm24_staff_photo: the confirmation this hospital asks for was not respected' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NEW.max_bytes_setting<>medicuria_hr.staff_photo_setting('staff_photo_max_bytes','5242880')::integer THEN
   RAISE EXCEPTION 'm24_staff_photo: the size limit is the setting in force' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status NOT IN ('WAITING','CURRENT') OR NEW.version<>OLD.version+1
    OR (NEW.id,NEW.cell_id,NEW.facility_id,NEW.staff_id,NEW.width,NEW.height,NEW.received_bytes,NEW.max_bytes_setting,NEW.self_uploaded,NEW.confirmation_required,NEW.uploaded_by,NEW.uploaded_at)
     IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.staff_id,OLD.width,OLD.height,OLD.received_bytes,OLD.max_bytes_setting,OLD.self_uploaded,OLD.confirmation_required,OLD.uploaded_by,OLD.uploaded_at)
    OR (NEW.content IS NOT NULL AND (NEW.content,NEW.thumbnail) IS DISTINCT FROM (OLD.content,OLD.thumbnail)) THEN
  RAISE EXCEPTION 'm24_immutable_record: a staff photo is only confirmed, refused, replaced or removed' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.ended_by IS NOT NULL AND NEW.ended_by IS DISTINCT FROM actor THEN
  RAISE EXCEPTION 'm24_maker_checker: ended_by must be the authenticated actor' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status IN ('CURRENT','REFUSED') THEN
  IF OLD.status<>'WAITING' OR own OR NEW.decided_by IS DISTINCT FROM actor THEN
   RAISE EXCEPTION 'm24_decider_is_subject: a waiting photo is decided by somebody else' USING ERRCODE='integrity_constraint_violation'; END IF;
 ELSIF (NEW.decided_by,NEW.decided_at,NEW.decision_note) IS DISTINCT FROM (OLD.decided_by,OLD.decided_at,OLD.decision_note) THEN
  RAISE EXCEPTION 'm24_immutable_record: the decision on a staff photo does not change' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NEW.status='REMOVED' AND NOT side=ANY(string_to_array(medicuria_hr.staff_photo_setting('staff_photo_changed_by','SELF,HR'),',')) THEN
  RAISE EXCEPTION 'm24_staff_photo: this hospital does not let % change a staff photo',side USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.staff_photo_guard() FROM PUBLIC;
CREATE TRIGGER staff_photos_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.staff_photos FOR EACH ROW EXECUTE FUNCTION medicuria_hr.staff_photo_guard();

ALTER TABLE medicuria_hr.staff_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.staff_photos FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.staff_photos FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.staff_photos FOR ALL TO medicuria_hr_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.staff_photos TO medicuria_hr_runtime;

DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
