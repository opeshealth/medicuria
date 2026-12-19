-- MEDICURIA V539 (M14, additive): theatre case incidents and implants of the drawing 13-theatre.html (Case Summary "Incidents on this case",
-- form "Report an incident"; Operation record "Specimens and implants", form "Implant"; Incident register and Implant register).
-- Contract: contracts/openapi/medicuria-m14-case-records-v1.json. Both are append-only evidence: a wrong implant line is corrected by a new
-- line that names the one it corrects, never by editing it. Audit and outbox reuse m14_audit_events / m14_outbox (V080) in the same transaction.
-- Incident kinds are the M14 facility setting theatre_incident_kinds; the chosen code is stored on the row.
-- Why not the clinical incident service (clinical-core, medicuria-incidents-v1): it belongs to another deployable (reached only through its API
-- or events, never its tables), rides the M10 gate with incident:* grants, has no theatre case link and a different list of kinds. The
-- m14.case_incident_reported outbox event carries the case and kind so that service, or the notification service, can take it up.
BEGIN;

CREATE TABLE medicuria_operations.m14_case_incidents(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, incident_id uuid NOT NULL, case_id uuid NOT NULL,
 kind varchar(40) NOT NULL CHECK(kind ~ '^[A-Z0-9_]{2,40}$'),
 narrative varchar(2000) NOT NULL CHECK(length(btrim(narrative))>=3),
 reported_by uuid NOT NULL, reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,incident_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id)
);
CREATE INDEX m14_case_incidents_case ON medicuria_operations.m14_case_incidents(cell_id,facility_id,case_id,reported_at);
CREATE INDEX m14_case_incidents_time ON medicuria_operations.m14_case_incidents(cell_id,facility_id,reported_at);

CREATE TABLE medicuria_operations.m14_case_implants(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, implant_id uuid NOT NULL, case_id uuid NOT NULL,
 description varchar(200) NOT NULL CHECK(length(btrim(description))>=1),
 lot_or_serial varchar(80) NOT NULL CHECK(length(btrim(lot_or_serial))>=1),
 corrects_implant_id uuid, correction_reason varchar(500),
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,implant_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 FOREIGN KEY(cell_id,facility_id,corrects_implant_id) REFERENCES medicuria_operations.m14_case_implants(cell_id,facility_id,implant_id),
 CONSTRAINT m14_implant_correction_reason CHECK((corrects_implant_id IS NULL)=(correction_reason IS NULL) AND (correction_reason IS NULL OR length(btrim(correction_reason))>=8))
);
CREATE INDEX m14_case_implants_case ON medicuria_operations.m14_case_implants(cell_id,facility_id,case_id,recorded_at);
CREATE INDEX m14_case_implants_time ON medicuria_operations.m14_case_implants(cell_id,facility_id,recorded_at);
CREATE UNIQUE INDEX m14_case_implants_one_correction ON medicuria_operations.m14_case_implants(cell_id,facility_id,corrects_implant_id) WHERE corrects_implant_id IS NOT NULL;

-- An implant is recorded during the operation or in recovery, and a correction stays on the same case.
CREATE FUNCTION medicuria_operations.m14_implant_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id
   AND c.state IN('IN_PROCEDURE','RECOVERY','COMPLETED')) THEN RAISE EXCEPTION 'm14_implant_wrong_case_state'; END IF;
 IF NEW.corrects_implant_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_case_implants p WHERE p.cell_id=NEW.cell_id
   AND p.facility_id=NEW.facility_id AND p.implant_id=NEW.corrects_implant_id AND p.case_id=NEW.case_id) THEN RAISE EXCEPTION 'm14_implant_correction_mismatch'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_case_implants_guard BEFORE INSERT ON medicuria_operations.m14_case_implants FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_implant_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m14_implant_guard() FROM PUBLIC;

CREATE TRIGGER m14_case_incidents_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_case_incidents FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_case_incidents_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_case_incidents FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_case_implants_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_case_implants FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_case_implants_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_case_implants FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['m14_case_incidents','m14_case_implants'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',t);
 END LOOP;
END $$;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
