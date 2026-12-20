-- M16: the drawn referral registers of drawing 17 (Referral worklist, Referral preparation, Acceptance, Transition handover, Follow-up and
-- closure) as recorded cases, for what the drawn forms carry (typed hospital names, free-text summaries) when the strict referral needs an
-- issued proof or coded reason. Same rules as the referral itself: the drawn steps only (register_transitions, also read by the service),
-- one permission per step, every step an append-only row, audit and outbox in one transaction. "Receiver acknowledges" needs a second
-- person (not the creator, not the previous actor) unless the hospital allows a single person (register_single_person_allowed, stamped).
-- "Send" to another hospital is a message to an outside party: it only writes an outbox row held for approval; nothing is transmitted.
-- The disclosure basis (patient consent or emergency) is a required field of every prepared referral.
BEGIN;
CREATE TABLE medicuria_referral.register_screens(
 screen varchar(24) PRIMARY KEY CHECK(screen ~ '^[a-z]{3,24}$'),
 start_status varchar(16) NOT NULL,
 create_permission varchar(40) NOT NULL,
 required_fields text[] NOT NULL,
 amount_field varchar(4),
 patient_field varchar(4)
);
CREATE TABLE medicuria_referral.register_transitions(
 screen varchar(24) NOT NULL REFERENCES medicuria_referral.register_screens(screen),
 step varchar(4) NOT NULL CHECK(step ~ '^a[0-9]$'),
 from_status varchar(16) NOT NULL,
 to_status varchar(16) NOT NULL,
 second_person boolean NOT NULL,
 reason_required boolean NOT NULL,
 outward boolean NOT NULL DEFAULT false,
 permission varchar(40) NOT NULL,
 PRIMARY KEY(screen,step,from_status)
);
INSERT INTO medicuria_referral.register_screens(screen,start_status,create_permission,required_fields,amount_field,patient_field) VALUES
 ('rworklist','NEW','m16:create','{f0,f1,f2,f3,f4}',NULL,'f0'),
 ('rprep','NEW','m16:create','{f0,f1,f2,f3,f4,f5}',NULL,'f0'),
 ('raccept','PENDING','m16:receiving_review','{f0,f1,f2}',NULL,NULL),
 ('rhandover','NEW','m16:transfer','{f0,f1,f2,f4}',NULL,'f0'),
 ('rfollow','OPEN','m16:attend','{f0,f1}',NULL,NULL);
INSERT INTO medicuria_referral.register_transitions(screen,step,from_status,to_status,second_person,reason_required,outward,permission) VALUES
 ('rworklist','a0','NEW','PROGRESS',false,false,false,'m16:receiving_review'),
 ('rworklist','a1','PROGRESS','CLOSED',false,true,false,'m16:close'),
 ('rprep','a0','NEW','PENDING',false,false,false,'m16:authorize'),
 ('rprep','a1','PENDING','SENT',false,false,true,'m16:send'),
 ('rprep','a2','NEW','REJECTED',false,true,false,'m16:cancel'),
 ('rprep','a2','PENDING','REJECTED',false,true,false,'m16:cancel'),
 ('raccept','a0','PENDING','OK',false,false,false,'m16:receiving_review'),
 ('raccept','a1','PENDING','REJECTED',false,true,false,'m16:receiving_review'),
 ('rhandover','a0','NEW','SENT',false,false,false,'m16:transfer'),
 ('rhandover','a1','SENT','DONE',true,true,false,'m16:attend'),
 ('rfollow','a0','OPEN','OPEN',false,true,false,'m16:attend'),
 ('rfollow','a1','OPEN','ALERT',false,true,false,'m16:escalate'),
 ('rfollow','a2','ALERT','OPEN',false,true,false,'m16:escalation_ack'),
 ('rfollow','a3','OPEN','CLOSED',false,true,false,'m16:close'),
 ('rfollow','a3','ALERT','CLOSED',false,true,false,'m16:close');

CREATE TABLE medicuria_referral.register_cases(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 screen varchar(24) NOT NULL REFERENCES medicuria_referral.register_screens(screen),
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
CREATE INDEX m16_register_cases_screen ON medicuria_referral.register_cases(cell_id,facility_id,screen,updated_at DESC);
CREATE TABLE medicuria_referral.register_steps(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,case_id uuid NOT NULL,
 screen varchar(24) NOT NULL,step varchar(4) NOT NULL,from_status varchar(16) NOT NULL,to_status varchar(16) NOT NULL,
 actor_id uuid NOT NULL,case_creator uuid NOT NULL,previous_actor uuid NOT NULL,
 second_person boolean NOT NULL,single_person_allowed boolean NOT NULL,
 note varchar(500),version bigint NOT NULL CHECK(version>=2),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_referral.register_cases(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,case_id,version),
 CHECK(NOT second_person OR single_person_allowed OR (actor_id<>case_creator AND actor_id<>previous_actor))
);
CREATE INDEX m16_register_steps_case ON medicuria_referral.register_steps(cell_id,facility_id,case_id,version);

-- The drawn steps are the only moves; who created a case and what it says are frozen.
CREATE FUNCTION medicuria_referral.register_case_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.screen,NEW.fields,NEW.patient_ref,NEW.payer_id,NEW.amount_minor,
    NEW.currency,NEW.created_by,NEW.command_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.screen,OLD.fields,
    OLD.patient_ref,OLD.payer_id,OLD.amount_minor,OLD.currency,OLD.created_by,OLD.command_id,OLD.created_at)
  OR NOT EXISTS(SELECT 1 FROM medicuria_referral.register_transitions t WHERE t.screen=OLD.screen AND t.from_status=OLD.status AND t.to_status=NEW.status)
 THEN RAISE EXCEPTION 'm16_invalid_register_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m16_register_case_guard BEFORE UPDATE ON medicuria_referral.register_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.register_case_guard();
CREATE FUNCTION medicuria_referral.register_case_no_delete() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm16_register_append_only' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m16_register_case_no_delete BEFORE DELETE ON medicuria_referral.register_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.register_case_no_delete();
CREATE TRIGGER m16_register_steps_immutable BEFORE UPDATE OR DELETE ON medicuria_referral.register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.register_case_no_delete();
-- A step row must match the drawn step (second person, reason) and every case change must have its step row (checked at commit).
CREATE FUNCTION medicuria_referral.register_step_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE t record;
BEGIN
 SELECT * INTO t FROM medicuria_referral.register_transitions WHERE screen=NEW.screen AND step=NEW.step AND from_status=NEW.from_status;
 IF NOT FOUND OR t.to_status<>NEW.to_status OR t.second_person<>NEW.second_person OR (t.reason_required AND NEW.note IS NULL)
 THEN RAISE EXCEPTION 'm16_register_step_mismatch' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m16_register_step_guard BEFORE INSERT ON medicuria_referral.register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.register_step_guard();
CREATE FUNCTION medicuria_referral.register_case_has_step() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_referral.register_steps s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
   AND s.case_id=NEW.id AND s.version=NEW.version AND s.to_status=NEW.status AND s.actor_id=NEW.last_actor)
 THEN RAISE EXCEPTION 'm16_register_step_missing' USING ERRCODE='23514';END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER m16_register_case_has_step AFTER UPDATE ON medicuria_referral.register_cases
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_referral.register_case_has_step();

DO $policy$ DECLARE tbl text;BEGIN
 FOREACH tbl IN ARRAY ARRAY['register_cases','register_steps'] LOOP
  EXECUTE format('ALTER TABLE medicuria_referral.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE medicuria_referral.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY scope ON medicuria_referral.%I USING
  (cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))',tbl);
 END LOOP;
 FOREACH tbl IN ARRAY ARRAY['register_screens','register_transitions'] LOOP
  EXECUTE format('ALTER TABLE medicuria_referral.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE medicuria_referral.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY read_all ON medicuria_referral.%I FOR SELECT USING (true)',tbl);
 END LOOP;
END $policy$;
GRANT SELECT ON medicuria_referral.register_screens,medicuria_referral.register_transitions,
 medicuria_referral.register_cases,medicuria_referral.register_steps TO medicuria_referral_runtime;
GRANT INSERT,UPDATE ON medicuria_referral.register_cases TO medicuria_referral_runtime;
GRANT INSERT ON medicuria_referral.register_steps TO medicuria_referral_runtime;
COMMIT;
