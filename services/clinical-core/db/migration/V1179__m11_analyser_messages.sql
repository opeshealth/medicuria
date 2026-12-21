-- MEDICURIA V1179 - M11 analyser messages whose sample number the laboratory does not know (drawing 6-laboratory.html, Analyser results: state
-- "Unmatched", "Match to a sample", connection log). Additive: one new table and one new column. R1179 holds the grants and row policies.
--
-- Before this migration such a message was refused and lost. Now it is kept here until a person decides:
--   WAITING   received, no sample of this facility carries the number
--   MATCHED   a person tied it to a received sample and said how they checked; the value became an ENTERED result in that person's name, so somebody
--             ELSE must verify it (V092). result_id names it. It is stored as a MANUAL_ENTRY of that person; this row keeps what the machine sent.
--   REJECTED  a person closed it with a reason
-- What the machine sent is never edited. machine_note is the flag text the machine itself gave ("Platelet clumps suspected").
BEGIN;
ALTER TABLE lab_results ADD COLUMN machine_note text CHECK (machine_note IS NULL OR (length(btrim(machine_note)) BETWEEN 1 AND 200 AND source = 'INBOUND_SUBMISSION'));

CREATE TABLE lab_analyser_messages (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 message_id uuid NOT NULL,
 command_id uuid NOT NULL,
 source_system text NOT NULL CHECK (source_system ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{2,63}$'),
 source_message_id text NOT NULL CHECK (source_message_id ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,127}$'),
 accession_no text NOT NULL CHECK (accession_no ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 test_code text NOT NULL CHECK (test_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 analyte_code text NOT NULL CHECK (analyte_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 value_kind text NOT NULL CHECK (value_kind IN ('QUANTITY','TEXT','NOT_PERFORMED')),
 value_text text NOT NULL CHECK (length(value_text) BETWEEN 1 AND 400),
 unit text CHECK (unit IS NULL OR unit ~ '^[^\s]{1,64}$'),
 method_code text CHECK (method_code IS NULL OR method_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 analyzer_code text CHECK (analyzer_code IS NULL OR analyzer_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 observed_at timestamptz NOT NULL,
 machine_note text CHECK (machine_note IS NULL OR length(btrim(machine_note)) BETWEEN 1 AND 200),
 status text NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','MATCHED','REJECTED')),
 received_by uuid NOT NULL,
 received_at timestamptz NOT NULL,
 decided_by uuid,
 decided_at timestamptz,
 checked_how text CHECK (checked_how IS NULL OR length(btrim(checked_how)) BETWEEN 3 AND 300),
 reject_reason_code text CHECK (reject_reason_code IS NULL OR reject_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 result_id uuid,
 PRIMARY KEY (tenant_id, facility_id, message_id),
 UNIQUE (tenant_id, facility_id, command_id),
 CONSTRAINT lab_analyser_messages_one_per_source_message UNIQUE (tenant_id, facility_id, source_system, source_message_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, result_id) REFERENCES lab_results(tenant_id, facility_id, result_id),
 CHECK ((status = 'WAITING') = (decided_by IS NULL)),
 CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
 -- The identity that sent the message never decides on it.
 CONSTRAINT lab_analyser_messages_two_people CHECK (decided_by IS NULL OR decided_by <> received_by),
 CHECK ((status = 'MATCHED') = (result_id IS NOT NULL AND checked_how IS NOT NULL)),
 CHECK ((status = 'REJECTED') = (reject_reason_code IS NOT NULL))
);
CREATE INDEX lab_analyser_messages_recent_idx ON lab_analyser_messages(tenant_id, facility_id, status, received_at DESC);
ALTER TABLE lab_analyser_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_analyser_messages FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_analyser_messages FROM PUBLIC;
CREATE FUNCTION lab_analyser_messages_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'analyser messages are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'WAITING' THEN RAISE EXCEPTION 'the decision on an analyser message is final' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.message_id,NEW.command_id,NEW.source_system,NEW.source_message_id,NEW.accession_no,NEW.test_code,NEW.analyte_code,NEW.value_kind,NEW.value_text,NEW.unit,NEW.method_code,NEW.analyzer_code,NEW.observed_at,NEW.machine_note,NEW.received_by,NEW.received_at)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.message_id,OLD.command_id,OLD.source_system,OLD.source_message_id,OLD.accession_no,OLD.test_code,OLD.analyte_code,OLD.value_kind,OLD.value_text,OLD.unit,OLD.method_code,OLD.analyzer_code,OLD.observed_at,OLD.machine_note,OLD.received_by,OLD.received_at) THEN
  RAISE EXCEPTION 'what the analyser sent is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_analyser_messages_guard() FROM PUBLIC;
CREATE TRIGGER lab_analyser_messages_guard BEFORE UPDATE OR DELETE ON lab_analyser_messages FOR EACH ROW EXECUTE FUNCTION lab_analyser_messages_guard();

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
