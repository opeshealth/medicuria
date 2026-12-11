-- MEDICURIA V504 (M29, additive): the mass-casualty board. While the hospital is on ALERT or MASS_CASUALTY (V503, facility setting
-- M29/emergency_status) the emergency team registers each arriving casualty under a tag number (MC-001, MC-002 ...), sets the triage tag
-- (immediate, delayed, minimal, expectant, dead), links the patient record once the casualty is identified, and records where the casualty
-- went. A casualty belongs to one declaration (incident_version = the emergency_status version that declared it). Every change is an
-- append-only event with who and when. Patient identity stays in the patient register: this table holds only the patient id once linked
-- and a short description (clothing, injuries) for an unidentified casualty.
BEGIN;
CREATE TABLE medicuria_operations.m29_casualties(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 casualty_id uuid NOT NULL,
 incident_version bigint NOT NULL CHECK(incident_version>=1),
 tag_number integer NOT NULL CHECK(tag_number BETWEEN 1 AND 99999),
 triage_tag varchar(12) NOT NULL CHECK(triage_tag IN('IMMEDIATE','DELAYED','MINIMAL','EXPECTANT','DEAD')),
 sex varchar(7) NOT NULL CHECK(sex IN('MALE','FEMALE','UNKNOWN')),
 estimated_age integer CHECK(estimated_age BETWEEN 0 AND 120),
 description varchar(200),
 patient_id uuid,
 disposition varchar(14) NOT NULL DEFAULT 'IN_DEPARTMENT' CHECK(disposition IN('IN_DEPARTMENT','THEATRE','WARD','INTENSIVE_CARE','TRANSFERRED','DISCHARGED','DIED')),
 disposition_detail varchar(120),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 registered_by uuid NOT NULL,
 registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,casualty_id),
 UNIQUE(cell_id,facility_id,incident_version,tag_number)
);
CREATE INDEX m29_casualties_incident ON medicuria_operations.m29_casualties(cell_id,facility_id,incident_version,tag_number);

CREATE TABLE medicuria_operations.m29_casualty_events(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 casualty_id uuid NOT NULL,
 version bigint NOT NULL CHECK(version>=1),
 action varchar(12) NOT NULL CHECK(action IN('REGISTER','TRIAGE','IDENTIFY','DISPOSITION','DESCRIBE')),
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object' AND octet_length(snapshot::text)<=4096),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,event_id),
 UNIQUE(cell_id,facility_id,casualty_id,version),
 UNIQUE(cell_id,facility_id,actor_id,command_id),
 FOREIGN KEY(cell_id,facility_id,casualty_id) REFERENCES medicuria_operations.m29_casualties(cell_id,facility_id,casualty_id)
);

-- A casualty is never deleted and keeps its declaration, tag number and registration; the version grows by one on each change.
CREATE FUNCTION medicuria_operations.m29_casualty_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm29_casualty_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 OR (NEW.cell_id,NEW.facility_id,NEW.casualty_id,NEW.incident_version,NEW.tag_number,NEW.registered_by,NEW.registered_at)
    IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.casualty_id,OLD.incident_version,OLD.tag_number,OLD.registered_by,OLD.registered_at) THEN
  RAISE EXCEPTION 'm29_casualty_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m29_casualty_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m29_casualties FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m29_casualty_guard();
CREATE FUNCTION medicuria_operations.m29_casualty_event_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm29_casualty_event_append_only' USING ERRCODE='integrity_constraint_violation'; END $f$;
CREATE TRIGGER m29_casualty_event_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m29_casualty_events FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m29_casualty_event_guard();

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m29_casualties','m29_casualty_events'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
 END LOOP;
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m29_casualties TO medicuria_operations_runtime;
 GRANT SELECT,INSERT ON medicuria_operations.m29_casualty_events TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
