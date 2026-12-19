-- MEDICURIA V610 (operations, additive): what the director's workspace lists and no service held until now.
--  * complaints: registered, assigned, answered and closed; a complaint is closed only once it has an answer;
--  * follow-up actions the director gives to a person, with a due date, marked done by that person or the giver;
--  * budgets by department and period (amount in minor units of the hospital currency), each change a new version.
-- Contract: contracts/openapi/medicuria-director-governance-v1.yaml. Service: org.medicuria.operations.DirectorGovernance.
-- Every change writes gov_audit_events and gov_outbox in the same transaction. One command id per actor and intent (replay-safe).
-- Audit and outbox rows are append-only. Row level security is FORCED and scoped to the cell and facility of the transaction.
BEGIN;

CREATE TABLE medicuria_operations.gov_complaints(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, complaint_id uuid NOT NULL,
 code varchar(40) NOT NULL,
 source varchar(20) NOT NULL CHECK(source IN('PATIENT','FAMILY','STAFF','VISITOR','OTHER')),
 subject varchar(200) NOT NULL CHECK(length(btrim(subject))>=3),
 detail varchar(2000) NOT NULL CHECK(length(btrim(detail))>=3),
 department_id uuid,
 state varchar(12) NOT NULL DEFAULT 'OPEN' CHECK(state IN('OPEN','ASSIGNED','ANSWERED','CLOSED')),
 assigned_to uuid, response varchar(2000), answered_by uuid, answered_at timestamptz,
 closed_by uuid, closed_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,complaint_id), UNIQUE(cell_id,facility_id,code),
 CONSTRAINT gov_complaint_assigned CHECK(state='OPEN' OR assigned_to IS NOT NULL),
 CONSTRAINT gov_complaint_answer CHECK(state NOT IN('ANSWERED','CLOSED') OR (length(btrim(COALESCE(response,'')))>=3 AND answered_by IS NOT NULL)),
 CONSTRAINT gov_complaint_closed CHECK(state<>'CLOSED' OR closed_by IS NOT NULL)
);
CREATE INDEX gov_complaints_state ON medicuria_operations.gov_complaints(cell_id,facility_id,state,created_at);

CREATE TABLE medicuria_operations.gov_actions(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, action_id uuid NOT NULL,
 title varchar(200) NOT NULL CHECK(length(btrim(title))>=3),
 owner_id uuid NOT NULL, due_on date NOT NULL,
 state varchar(8) NOT NULL DEFAULT 'OPEN' CHECK(state IN('OPEN','DONE')),
 done_by uuid, done_at timestamptz, done_note varchar(500),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,action_id),
 CONSTRAINT gov_action_done CHECK(state<>'DONE' OR done_by IS NOT NULL)
);
CREATE INDEX gov_actions_state ON medicuria_operations.gov_actions(cell_id,facility_id,state,due_on);

CREATE TABLE medicuria_operations.gov_budgets(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, budget_id uuid NOT NULL,
 department_id uuid NOT NULL, period_from date NOT NULL, period_to date NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0), currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,budget_id), UNIQUE(cell_id,facility_id,department_id,period_from),
 CONSTRAINT gov_budget_period CHECK(period_to>=period_from AND period_to<=period_from+366)
);

CREATE TABLE medicuria_operations.gov_audit_events(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, event_id uuid NOT NULL,
 subject varchar(80) NOT NULL, action varchar(40) NOT NULL, from_state varchar(12), to_state varchar(12), subject_version bigint,
 actor_id uuid NOT NULL, command_id uuid NOT NULL, detail_digest char(64) NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,event_id), UNIQUE(cell_id,facility_id,actor_id,command_id)
);
CREATE INDEX gov_audit_subject ON medicuria_operations.gov_audit_events(cell_id,facility_id,subject,occurred_at);

CREATE TABLE medicuria_operations.gov_outbox(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, event_id uuid NOT NULL,
 event_type varchar(80) NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,event_id),
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.gov_audit_events(cell_id,facility_id,event_id)
);

CREATE FUNCTION medicuria_operations.gov_forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'gov_append_only'; END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.gov_forbid_mutation() FROM PUBLIC;
CREATE TRIGGER gov_audit_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.gov_audit_events FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();
CREATE TRIGGER gov_outbox_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.gov_outbox FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();
CREATE TRIGGER gov_complaints_no_delete BEFORE DELETE ON medicuria_operations.gov_complaints FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();
CREATE TRIGGER gov_actions_no_delete BEFORE DELETE ON medicuria_operations.gov_actions FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();
CREATE TRIGGER gov_budgets_no_delete BEFORE DELETE ON medicuria_operations.gov_budgets FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();

-- A closed complaint and a done action do not change again; identity columns never change; each update is one version up.
CREATE FUNCTION medicuria_operations.gov_row_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'gov_stale_version'; END IF;
 IF TG_TABLE_NAME='gov_complaints' THEN
  IF OLD.state='CLOSED' THEN RAISE EXCEPTION 'gov_complaint_closed'; END IF;
  IF (NEW.code,NEW.created_by,NEW.created_at,NEW.subject,NEW.detail) IS DISTINCT FROM (OLD.code,OLD.created_by,OLD.created_at,OLD.subject,OLD.detail) THEN RAISE EXCEPTION 'gov_immutable'; END IF;
 ELSIF TG_TABLE_NAME='gov_actions' THEN
  IF OLD.state='DONE' THEN RAISE EXCEPTION 'gov_action_done'; END IF;
  IF (NEW.created_by,NEW.created_at,NEW.owner_id) IS DISTINCT FROM (OLD.created_by,OLD.created_at,OLD.owner_id) THEN RAISE EXCEPTION 'gov_immutable'; END IF;
 ELSE
  IF (NEW.department_id,NEW.period_from) IS DISTINCT FROM (OLD.department_id,OLD.period_from) THEN RAISE EXCEPTION 'gov_immutable'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.gov_row_guard() FROM PUBLIC;
CREATE TRIGGER gov_complaints_guard BEFORE UPDATE ON medicuria_operations.gov_complaints FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_row_guard();
CREATE TRIGGER gov_actions_guard BEFORE UPDATE ON medicuria_operations.gov_actions FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_row_guard();
CREATE TRIGGER gov_budgets_guard BEFORE UPDATE ON medicuria_operations.gov_budgets FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_row_guard();

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['gov_complaints','gov_actions','gov_budgets','gov_audit_events','gov_outbox'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.gov_complaints,medicuria_operations.gov_actions,medicuria_operations.gov_budgets TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.gov_audit_events,medicuria_operations.gov_outbox TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
