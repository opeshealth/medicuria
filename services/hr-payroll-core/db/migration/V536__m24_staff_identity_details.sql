-- M24 V536 (additive): the staff file's identity card (sex, birth date, nationality, identity card, marital status) and the
-- HR "Edit details" of someone else's file.
-- * staff_identity: one row per staff member, versioned. Sex is MALE or FEMALE only; not yet recorded is NULL (never an option).
-- * staff_detail_edits: append-only history of every HR edit (who, which fields, before and after); never updated or deleted.
-- * Nobody edits their own record through the HR edit: the editor is the session actor and is never the account linked to
--   the staff record (checked here as well as in StaffService).
BEGIN;
CREATE TABLE medicuria_hr.staff_identity(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 sex varchar(6) CHECK(sex IN ('MALE','FEMALE')),
 birth_date date CHECK(birth_date IS NULL OR birth_date>=DATE '1900-01-01'),
 nationality varchar(80), id_card varchar(40), marital_status varchar(12) CHECK(marital_status IN ('SINGLE','MARRIED','DIVORCED','WIDOWED','SEPARATED')),
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 version bigint NOT NULL CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,staff_id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id));

CREATE TABLE medicuria_hr.staff_detail_edits(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 edited_by uuid NOT NULL, before jsonb NOT NULL CHECK(jsonb_typeof(before)='object'), after jsonb NOT NULL CHECK(jsonb_typeof(after)='object'),
 staff_version bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id));
CREATE INDEX staff_detail_edits_staff ON medicuria_hr.staff_detail_edits(cell_id,facility_id,staff_id,created_at);

CREATE FUNCTION medicuria_hr.protect_staff_detail() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE actor uuid; editor uuid; sid uuid;
BEGIN
 IF TG_TABLE_NAME='staff_detail_edits' AND TG_OP<>'INSERT' THEN
  RAISE EXCEPTION 'm24_immutable_record: detail edits are only ever added to' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: identity details are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user = 'medicuria_hr_runtime' THEN
  actor := medicuria_hr.session_actor();
  IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
  editor := CASE WHEN TG_TABLE_NAME='staff_detail_edits' THEN NEW.edited_by ELSE NEW.updated_by END;
  IF editor<>actor THEN RAISE EXCEPTION 'm24_maker_checker: the editor must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
  sid := NEW.staff_id;
  IF EXISTS(SELECT 1 FROM medicuria_hr.staff WHERE id=sid AND user_ref=actor) THEN
   RAISE EXCEPTION 'm24_maker_checker: nobody edits their own staff record' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 IF TG_TABLE_NAME='staff_identity' AND TG_OP='UPDATE' AND NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm24_stale_version' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_TABLE_NAME='staff_identity' AND TG_OP='INSERT' AND NEW.version<>1 THEN
  RAISE EXCEPTION 'm24_invalid_transition: identity details start at version 1' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER staff_identity_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.staff_identity FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_staff_detail();
CREATE TRIGGER staff_detail_edits_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.staff_detail_edits FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_staff_detail();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['staff_identity','staff_detail_edits'] LOOP
  EXECUTE format('ALTER TABLE medicuria_hr.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_hr.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_hr.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY hr_scoped_access ON medicuria_hr.%I FOR ALL TO medicuria_hr_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
 GRANT SELECT,INSERT,UPDATE ON medicuria_hr.staff_identity TO medicuria_hr_runtime;
 GRANT SELECT,INSERT ON medicuria_hr.staff_detail_edits TO medicuria_hr_runtime;
END $rls$;
COMMIT;
