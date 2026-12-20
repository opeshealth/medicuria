-- MEDICURIA V920: the drawn transport registers of drawing 17 (Transport requests, Dispatch assignment, Trips and handover, Delays and
-- exceptions) as recorded cases (M25), for what the drawn forms carry (typed places, crew, vehicle, free-text care) when the trip workflow
-- needs a trip identifier and coded values. The drawn steps only (transport_register_transitions, also read by the service), one
-- permission per step, every step an append-only row; the service writes audit_events and an outbox row in the same transaction.
-- Resolving an exception needs a second person (not the reporter, not the previous actor), as the trip exceptions already do, unless the
-- hospital allows a single person (register_single_person_allowed, stamped on the step). FORCE row-level security per cell and facility.
BEGIN;
CREATE TABLE medicuria_operations.transport_register_screens(
 screen varchar(24) PRIMARY KEY CHECK(screen ~ '^[a-z]{3,24}$'),
 start_status varchar(16) NOT NULL,
 create_permission varchar(40) NOT NULL,
 required_fields text[] NOT NULL,
 amount_field varchar(4),
 patient_field varchar(4)
);
CREATE TABLE medicuria_operations.transport_register_transitions(
 screen varchar(24) NOT NULL REFERENCES medicuria_operations.transport_register_screens(screen),
 step varchar(4) NOT NULL CHECK(step ~ '^a[0-9]$'),
 from_status varchar(16) NOT NULL,
 to_status varchar(16) NOT NULL,
 second_person boolean NOT NULL,
 reason_required boolean NOT NULL,
 outward boolean NOT NULL DEFAULT false,
 permission varchar(40) NOT NULL,
 PRIMARY KEY(screen,step,from_status)
);
INSERT INTO medicuria_operations.transport_register_screens(screen,start_status,create_permission,required_fields,amount_field,patient_field) VALUES
 ('trequest','NEW','m25:read','{f1,f2,f3,f4,f5}',NULL,'f0'),
 ('assign','NEW','m25:assign','{f0,f1,f2,f3,f4}',NULL,NULL),
 ('trips','SENT','m25:respond','{f0,f1}',NULL,NULL),
 ('exceptions','OPEN','m25:respond','{f0,f1}',NULL,NULL);
INSERT INTO medicuria_operations.transport_register_transitions(screen,step,from_status,to_status,second_person,reason_required,outward,permission) VALUES
 ('trequest','a0','NEW','PROGRESS',false,false,false,'m25:dispatch'),
 ('trequest','a1','NEW','REJECTED',false,true,false,'m25:cancel'),
 ('trequest','a1','PROGRESS','REJECTED',false,true,false,'m25:cancel'),
 ('assign','a0','NEW','OK',false,false,false,'m25:respond'),
 ('assign','a1','OK','SENT',false,false,false,'m25:dispatch'),
 ('trips','a0','SENT','SENT',false,true,false,'m25:track'),
 ('trips','a0','PROGRESS','PROGRESS',false,true,false,'m25:track'),
 ('trips','a1','SENT','PROGRESS',false,false,false,'m25:arrive'),
 ('trips','a2','PROGRESS','DONE',false,false,false,'m25:handover'),
 ('exceptions','a0','OPEN','ALERT',false,true,false,'m25:escalate'),
 ('exceptions','a1','OPEN','CLOSED',true,true,false,'m25:resolve'),
 ('exceptions','a1','ALERT','CLOSED',true,true,false,'m25:resolve');

CREATE TABLE medicuria_operations.transport_register_cases(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 screen varchar(24) NOT NULL REFERENCES medicuria_operations.transport_register_screens(screen),
 status varchar(16) NOT NULL,
 fields jsonb NOT NULL CHECK(jsonb_typeof(fields)='object' AND length(fields::text)<=20000),
 patient_ref uuid,payer_id uuid,
 amount_minor bigint CHECK(amount_minor IS NULL OR amount_minor>=0),
 currency char(3) CHECK(currency IS NULL OR currency ~ '^[A-Z]{3}$'),
 CHECK((amount_minor IS NULL)=(currency IS NULL)),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL,command_id uuid NOT NULL,last_actor uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,created_by,command_id)
);
CREATE INDEX m25_register_cases_screen ON medicuria_operations.transport_register_cases(cell_id,facility_id,screen,updated_at DESC);
CREATE TABLE medicuria_operations.transport_register_steps(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,case_id uuid NOT NULL,
 screen varchar(24) NOT NULL,step varchar(4) NOT NULL,from_status varchar(16) NOT NULL,to_status varchar(16) NOT NULL,
 actor_id uuid NOT NULL,case_creator uuid NOT NULL,previous_actor uuid NOT NULL,
 second_person boolean NOT NULL,single_person_allowed boolean NOT NULL,
 note varchar(500),version bigint NOT NULL CHECK(version>=2),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.transport_register_cases(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,case_id,version),
 CHECK(NOT second_person OR single_person_allowed OR (actor_id<>case_creator AND actor_id<>previous_actor))
);
CREATE INDEX m25_register_steps_case ON medicuria_operations.transport_register_steps(cell_id,facility_id,case_id,version);

-- The drawn steps are the only moves; who created a case and what it says are frozen.
CREATE FUNCTION medicuria_operations.transport_register_case_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.screen,NEW.fields,NEW.patient_ref,NEW.payer_id,NEW.amount_minor,
    NEW.currency,NEW.created_by,NEW.command_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.screen,OLD.fields,
    OLD.patient_ref,OLD.payer_id,OLD.amount_minor,OLD.currency,OLD.created_by,OLD.command_id,OLD.created_at)
  OR NOT EXISTS(SELECT 1 FROM medicuria_operations.transport_register_transitions t WHERE t.screen=OLD.screen AND t.from_status=OLD.status AND t.to_status=NEW.status)
 THEN RAISE EXCEPTION 'm25_invalid_register_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m25_register_case_guard BEFORE UPDATE ON medicuria_operations.transport_register_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_register_case_guard();
CREATE FUNCTION medicuria_operations.transport_register_case_no_delete() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm25_register_append_only' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m25_register_case_no_delete BEFORE DELETE ON medicuria_operations.transport_register_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_register_case_no_delete();
CREATE TRIGGER m25_register_steps_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.transport_register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_register_case_no_delete();
-- A step row must match the drawn step (second person, reason) and every case change must have its step row (checked at commit).
CREATE FUNCTION medicuria_operations.transport_register_step_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE t record;
BEGIN
 SELECT * INTO t FROM medicuria_operations.transport_register_transitions WHERE screen=NEW.screen AND step=NEW.step AND from_status=NEW.from_status;
 IF NOT FOUND OR t.to_status<>NEW.to_status OR t.second_person<>NEW.second_person OR (t.reason_required AND NEW.note IS NULL)
 THEN RAISE EXCEPTION 'm25_register_step_mismatch' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m25_register_step_guard BEFORE INSERT ON medicuria_operations.transport_register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_register_step_guard();
CREATE FUNCTION medicuria_operations.transport_register_case_has_step() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.transport_register_steps s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
   AND s.case_id=NEW.id AND s.version=NEW.version AND s.to_status=NEW.status AND s.actor_id=NEW.last_actor)
 THEN RAISE EXCEPTION 'm25_register_step_missing' USING ERRCODE='23514';END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER m25_register_case_has_step AFTER UPDATE ON medicuria_operations.transport_register_cases
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_register_case_has_step();

DO $rls$ DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['transport_register_cases','transport_register_steps']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
 FOREACH rel IN ARRAY ARRAY['transport_register_screens','transport_register_transitions']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY operations_read_reference ON medicuria_operations.%I FOR SELECT TO medicuria_operations_runtime USING (true)',rel);
 END LOOP;
END $rls$;
GRANT SELECT ON medicuria_operations.transport_register_screens,medicuria_operations.transport_register_transitions TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.transport_register_cases TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.transport_register_steps TO medicuria_operations_runtime;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
