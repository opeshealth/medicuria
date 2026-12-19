-- M20: the drawn insurance registers of drawing 17 (Eligibility, Authorisation requests, Authorisation tracking, Claim preparation,
-- Submission and answers, Appeals and settlement) as recorded cases. A case keeps the drawn fields as written by staff; its state moves
-- only along the drawn steps listed in register_transitions (the same table the service reads), each step with its own permission.
-- Every step is a row in register_steps (append-only). A second-person step is refused for the person who created the case or took
-- the previous step, unless the hospital allowed a single person (setting register_single_person_allowed, stamped on the step row).
-- A step that reaches an outside payer (Send to payer, Approve for sending, Send appeal) only writes an outbox row held for approval:
-- nothing is transmitted from here. The strict payer workflow (coverages, authorizations, claims) is unchanged.
BEGIN;
CREATE TABLE medicuria_insurance.register_screens(
 screen varchar(24) PRIMARY KEY CHECK(screen ~ '^[a-z]{3,24}$'),
 start_status varchar(16) NOT NULL,
 create_permission varchar(40) NOT NULL,
 required_fields text[] NOT NULL,
 amount_field varchar(4),
 patient_field varchar(4)
);
CREATE TABLE medicuria_insurance.register_transitions(
 screen varchar(24) NOT NULL REFERENCES medicuria_insurance.register_screens(screen),
 step varchar(4) NOT NULL CHECK(step ~ '^a[0-9]$'),
 from_status varchar(16) NOT NULL,
 to_status varchar(16) NOT NULL,
 second_person boolean NOT NULL,
 reason_required boolean NOT NULL,
 outward boolean NOT NULL DEFAULT false,
 permission varchar(40) NOT NULL,
 PRIMARY KEY(screen,step,from_status)
);
INSERT INTO medicuria_insurance.register_screens(screen,start_status,create_permission,required_fields,amount_field,patient_field) VALUES
 ('eligibility','NEW','m20:eligibility','{f0,f1,f2,f3,f4,f5}',NULL,'f0'),
 ('preauth','NEW','m20:auth_request','{f0,f1,f2,f3,f4,f5}','f4','f0'),
 ('tracking','PROGRESS','m20:auth_record','{f0,f1}','f2',NULL),
 ('claims','NEW','m20:claim_prepare','{f0,f1,f2,f3,f4,f5}','f5','f0'),
 ('submissions','SENT','m20:claim_submit','{f0,f1,f2}','f4',NULL),
 ('appeals','NEW','m20:appeal','{f0,f1,f2,f3}','f3',NULL);
INSERT INTO medicuria_insurance.register_transitions(screen,step,from_status,to_status,second_person,reason_required,outward,permission) VALUES
 ('eligibility','a0','NEW','OK',false,true,false,'m20:eligibility'),
 ('eligibility','a1','NEW','REJECTED',false,true,false,'m20:eligibility'),
 ('preauth','a0','NEW','SENT',false,false,true,'m20:auth_request'),
 ('preauth','a1','SENT','OK',false,true,false,'m20:auth_record'),
 ('preauth','a2','SENT','REJECTED',false,true,false,'m20:auth_record'),
 ('tracking','a0','PROGRESS','PROGRESS',false,true,false,'m20:auth_record'),
 ('tracking','a1','PROGRESS','DONE',false,true,false,'m20:auth_record'),
 ('claims','a0','NEW','PENDING',false,false,false,'m20:claim_validate'),
 ('claims','a1','PENDING','OK',true,false,true,'m20:claim_submit'),
 ('claims','a2','PENDING','NEW',false,true,false,'m20:claim_validate'),
 ('submissions','a0','SENT','DONE',false,true,false,'m20:adjudicate'),
 ('submissions','a1','SENT','ALERT',false,true,false,'m20:adjudicate'),
 ('submissions','a2','ALERT','SENT',false,true,true,'m20:claim_submit'),
 ('appeals','a0','NEW','SENT',false,false,true,'m20:appeal'),
 ('appeals','a1','SENT','DONE',false,true,false,'m20:appeal_record'),
 ('appeals','a2','SENT','PENDING',false,true,false,'m20:appeal_record'),
 ('appeals','a3','PENDING','CLOSED',true,true,false,'m20:settle');

CREATE TABLE medicuria_insurance.register_cases(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 screen varchar(24) NOT NULL REFERENCES medicuria_insurance.register_screens(screen),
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
CREATE INDEX m20_register_cases_screen ON medicuria_insurance.register_cases(cell_id,facility_id,screen,updated_at DESC);
CREATE TABLE medicuria_insurance.register_steps(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,case_id uuid NOT NULL,
 screen varchar(24) NOT NULL,step varchar(4) NOT NULL,from_status varchar(16) NOT NULL,to_status varchar(16) NOT NULL,
 actor_id uuid NOT NULL,case_creator uuid NOT NULL,previous_actor uuid NOT NULL,
 second_person boolean NOT NULL,single_person_allowed boolean NOT NULL,
 note varchar(500),version bigint NOT NULL CHECK(version>=2),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_insurance.register_cases(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,case_id,version),
 CHECK(NOT second_person OR single_person_allowed OR (actor_id<>case_creator AND actor_id<>previous_actor))
);
CREATE INDEX m20_register_steps_case ON medicuria_insurance.register_steps(cell_id,facility_id,case_id,version);

-- The drawn steps are the only moves; who created a case and what it says are frozen.
CREATE FUNCTION medicuria_insurance.register_case_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.screen,NEW.fields,NEW.patient_ref,NEW.payer_id,NEW.amount_minor,
    NEW.currency,NEW.created_by,NEW.command_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.screen,OLD.fields,
    OLD.patient_ref,OLD.payer_id,OLD.amount_minor,OLD.currency,OLD.created_by,OLD.command_id,OLD.created_at)
  OR NOT EXISTS(SELECT 1 FROM medicuria_insurance.register_transitions t WHERE t.screen=OLD.screen AND t.from_status=OLD.status AND t.to_status=NEW.status)
 THEN RAISE EXCEPTION 'm20_invalid_register_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_register_case_guard BEFORE UPDATE ON medicuria_insurance.register_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_case_guard();
CREATE FUNCTION medicuria_insurance.register_case_no_delete() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm20_register_append_only' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m20_register_case_no_delete BEFORE DELETE ON medicuria_insurance.register_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_case_no_delete();
CREATE TRIGGER m20_register_steps_immutable BEFORE UPDATE OR DELETE ON medicuria_insurance.register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_case_no_delete();
-- A step row must match the drawn step (second person, reason) and every case change must have its step row (checked at commit).
CREATE FUNCTION medicuria_insurance.register_step_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE t record;
BEGIN
 SELECT * INTO t FROM medicuria_insurance.register_transitions WHERE screen=NEW.screen AND step=NEW.step AND from_status=NEW.from_status;
 IF NOT FOUND OR t.to_status<>NEW.to_status OR t.second_person<>NEW.second_person OR (t.reason_required AND NEW.note IS NULL)
 THEN RAISE EXCEPTION 'm20_register_step_mismatch' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_register_step_guard BEFORE INSERT ON medicuria_insurance.register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_step_guard();
CREATE FUNCTION medicuria_insurance.register_case_has_step() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_insurance.register_steps s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
   AND s.case_id=NEW.id AND s.version=NEW.version AND s.to_status=NEW.status AND s.actor_id=NEW.last_actor)
 THEN RAISE EXCEPTION 'm20_register_step_missing' USING ERRCODE='23514';END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER m20_register_case_has_step AFTER UPDATE ON medicuria_insurance.register_cases
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.register_case_has_step();

DO $policy$ DECLARE tbl text;BEGIN
 FOREACH tbl IN ARRAY ARRAY['register_cases','register_steps'] LOOP
  EXECUTE format('ALTER TABLE medicuria_insurance.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE medicuria_insurance.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY scope ON medicuria_insurance.%I USING
  (cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))',tbl);
 END LOOP;
 FOREACH tbl IN ARRAY ARRAY['register_screens','register_transitions'] LOOP
  EXECUTE format('ALTER TABLE medicuria_insurance.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE medicuria_insurance.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY read_all ON medicuria_insurance.%I FOR SELECT USING (true)',tbl);
 END LOOP;
END $policy$;
GRANT SELECT ON medicuria_insurance.register_screens,medicuria_insurance.register_transitions,
 medicuria_insurance.register_cases,medicuria_insurance.register_steps TO medicuria_insurance_runtime;
GRANT INSERT,UPDATE ON medicuria_insurance.register_cases TO medicuria_insurance_runtime;
GRANT INSERT ON medicuria_insurance.register_steps TO medicuria_insurance_runtime;
COMMIT;
