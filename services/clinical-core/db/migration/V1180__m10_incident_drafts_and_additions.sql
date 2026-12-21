-- MEDICURIA V1180 (additive; R1180 holds grants and policies) - patient-safety incidents, M10 GATED BUILD (Issue #71), drawing 2-doctor "Incidents".
--  * incident_report_drafts: the report a person is still writing ("Save draft"). One per person, readable and writable by its author only (R1180).
--    content is NULL once it was sent or emptied. A draft is not a report: nobody is alerted by it. Emptied, never deleted.
--  * incident_report_additions: "Add information". The V514 report stays append-only and unchanged; what is learned later is a new row.
--    Nothing is added to a closed incident (V1120).
-- Audit chain and outbox rows are written by the same transaction (Java), without the text.
BEGIN;
CREATE TABLE incident_report_drafts (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 author_id uuid NOT NULL,
 draft_id uuid NOT NULL,
 revision bigint NOT NULL CHECK (revision >= 1),
 content jsonb CHECK (content IS NULL OR (jsonb_typeof(content) = 'object' AND octet_length(content::text) <= 65536)),
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 last_command_id uuid NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 saved_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, author_id),
 UNIQUE (tenant_id, facility_id, draft_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE incident_report_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_report_drafts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON incident_report_drafts FROM PUBLIC;
CREATE FUNCTION incident_report_drafts_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'an incident draft is emptied, never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.revision <> 1 THEN RAISE EXCEPTION 'an incident draft starts at revision 1' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.revision <> OLD.revision + 1 OR ROW(NEW.tenant_id,NEW.facility_id,NEW.author_id,NEW.draft_id) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.author_id,OLD.draft_id) THEN
  RAISE EXCEPTION 'incident draft revision must advance by one and keep its author' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER incident_report_drafts_guard BEFORE INSERT OR UPDATE OR DELETE ON incident_report_drafts FOR EACH ROW EXECUTE FUNCTION incident_report_drafts_guard();
REVOKE ALL ON FUNCTION incident_report_drafts_guard() FROM PUBLIC;

CREATE TABLE incident_report_additions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 addition_id uuid NOT NULL,
 incident_id uuid NOT NULL,
 command_id uuid NOT NULL,
 sequence_no bigint NOT NULL CHECK (sequence_no >= 1),
 body text NOT NULL CHECK (body = btrim(body) AND length(body) BETWEEN 1 AND 1000 AND body !~ '[[:cntrl:]]'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, addition_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, incident_id, sequence_no),
 FOREIGN KEY (tenant_id, facility_id, incident_id) REFERENCES incident_reports(tenant_id, facility_id, incident_id)
);
ALTER TABLE incident_report_additions ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_report_additions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON incident_report_additions FROM PUBLIC;
CREATE FUNCTION incident_report_additions_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'added information is append-only' USING ERRCODE = '23514'; END IF;
 IF EXISTS (SELECT 1 FROM incident_follow_up_events e WHERE e.tenant_id = NEW.tenant_id AND e.facility_id = NEW.facility_id
   AND e.incident_id = NEW.incident_id AND e.kind = 'CLOSE') THEN
  RAISE EXCEPTION 'incident is closed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER incident_report_additions_guard BEFORE INSERT OR UPDATE OR DELETE ON incident_report_additions FOR EACH ROW EXECUTE FUNCTION incident_report_additions_guard();
REVOKE ALL ON FUNCTION incident_report_additions_guard() FROM PUBLIC;

-- The new tables are covered by the M39 cell write fence (V145), same idempotent attach call as V1175.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
