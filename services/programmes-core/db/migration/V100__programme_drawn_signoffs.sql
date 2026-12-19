-- Drawn sign-off steps on programme records that already belong to another aggregate of this service (MAL care links and interventions). The
-- source record is never changed by these steps: its own commands (withdraw, void) stay the only way to change it. The drawn workflow state of
-- each source record is one row here, created by its first step. Allowed transitions per drawn screen are checked by the database
-- (programme_signoff_transition), a second-person step needs another person than the one who took the maker step unless single_person_allowed was
-- stamped from register_single_person_verify, and every step is also kept in programme_register_steps (append only).
BEGIN;
CREATE TABLE medicuria_programmes.programme_signoffs(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 screen varchar(12) NOT NULL CHECK(screen IN('pregnancy','vaccine','delivery','plan','severe','mtest','labreview')),
 record_id uuid NOT NULL, source_author uuid NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN('PENDING','DONE','REJECTED')),
 single_person_allowed boolean NOT NULL, maker_by uuid NOT NULL, verified_by uuid,
 last_step varchar(8) NOT NULL, last_reason varchar(300), last_by uuid NOT NULL, last_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,screen,record_id),
 CHECK(verified_by IS NULL OR single_person_allowed OR (verified_by<>maker_by AND verified_by<>source_author)));

-- The drawn transitions, the only ones allowed (lib/programmes/drawn/spec.generated.ts). A new row starts from the drawn start state NEW.
CREATE FUNCTION medicuria_programmes.programme_signoff_transition() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE from_status text := CASE WHEN TG_OP='INSERT' THEN 'NEW' ELSE OLD.status END;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.screen<>OLD.screen OR NEW.record_id<>OLD.record_id) THEN
  RAISE EXCEPTION 'programmes_immutable_record: programme_signoffs' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NOT ((NEW.screen||':'||from_status||'>'||NEW.status) = ANY(ARRAY[
   'pregnancy:NEW>DONE','vaccine:NEW>DONE','plan:NEW>DONE','severe:NEW>DONE',
   'delivery:NEW>PENDING','delivery:PENDING>DONE','mtest:NEW>PENDING','mtest:PENDING>DONE',
   'labreview:NEW>DONE','labreview:NEW>REJECTED'])) THEN
  RAISE EXCEPTION 'programmes_invalid_transition: % % to %',NEW.screen,from_status,NEW.status USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE INDEX programme_signoffs_record ON medicuria_programmes.programme_signoffs(cell_id,facility_id,screen,record_id);
CREATE TRIGGER programme_signoffs_transition BEFORE INSERT OR UPDATE ON medicuria_programmes.programme_signoffs FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.programme_signoff_transition();
CREATE TRIGGER programme_signoffs_row BEFORE UPDATE OR DELETE ON medicuria_programmes.programme_signoffs FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version');

-- "Correct with a reason": a correction note on a signed record. Append only; the signed record itself is never edited.
CREATE TABLE medicuria_programmes.programme_corrections(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 screen varchar(12) NOT NULL CHECK(screen IN('fever','events','plan','outcome','outcomes','pregnancy','vaccine')),
 record_id uuid NOT NULL, reason varchar(300) NOT NULL CHECK(length(btrim(reason))>0), actor_id uuid NOT NULL, command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(cell_id,facility_id,command_id));
CREATE INDEX programme_corrections_record ON medicuria_programmes.programme_corrections(cell_id,facility_id,screen,record_id,recorded_at);
CREATE TRIGGER programme_corrections_immutable BEFORE UPDATE OR DELETE ON medicuria_programmes.programme_corrections FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_mutation();

DO $protect$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['programme_signoffs','programme_corrections'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_programmes.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_programmes.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY programmes_scoped_access ON medicuria_programmes.%I FOR ALL TO medicuria_programmes_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $protect$;
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.programme_signoffs TO medicuria_programmes_runtime;
GRANT SELECT,INSERT ON medicuria_programmes.programme_corrections TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
