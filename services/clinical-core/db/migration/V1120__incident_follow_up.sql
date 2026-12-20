-- MEDICURIA V1120 (additive, authority-free; R1120 holds grants and policies) - patient-safety incident follow-up, M10 GATED BUILD (Issue #71).
-- Drawing 12-director, Quality and safety: "Assign" (who follows the incident up) and "Close incident". The V514 report stays append-only and
-- unchanged; follow-up is a separate append-only list of events per incident. Each event carries the incident's next revision (the report is
-- revision 1), so a stale writer is refused by the unique (incident, revision) key and by the guard below. The incident's state is derived:
-- CLOSED once a CLOSE event exists, else ASSIGNED once an ASSIGN event exists, else REPORTED.
-- Rules the database enforces (not settings, AGENTS §5): nothing is added after CLOSE; nobody closes an incident they reported (an
-- independent person closes it); a CLOSE needs a note. Audit (nursing_audit_chain) and outbox are written by the same transaction (Java).
BEGIN;
CREATE TABLE incident_follow_up_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 incident_id uuid NOT NULL,
 command_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('ASSIGN','CLOSE')),
 revision bigint NOT NULL CHECK (revision >= 2),
 assignee_id uuid,
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 1 AND 1000 AND note !~ '[[:cntrl:]]')),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, event_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, incident_id, revision),
 FOREIGN KEY (tenant_id, facility_id, incident_id) REFERENCES incident_reports(tenant_id, facility_id, incident_id),
 CHECK ((kind = 'ASSIGN') = (assignee_id IS NOT NULL)),
 CHECK (kind <> 'CLOSE' OR note IS NOT NULL)
);
CREATE INDEX incident_follow_up_events_incident_idx ON incident_follow_up_events(tenant_id, facility_id, incident_id, revision DESC);
ALTER TABLE incident_follow_up_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_follow_up_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON incident_follow_up_events FROM PUBLIC;

CREATE FUNCTION incident_follow_up_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE last_rev bigint; closed boolean; reporter uuid;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'incident follow-up is append-only' USING ERRCODE = '23514'; END IF;
 SELECT reported_by INTO reporter FROM incident_reports
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND incident_id = NEW.incident_id FOR SHARE;
 SELECT COALESCE(max(revision), 1), COALESCE(bool_or(kind = 'CLOSE'), false) INTO last_rev, closed FROM incident_follow_up_events
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND incident_id = NEW.incident_id;
 IF closed THEN RAISE EXCEPTION 'incident is closed' USING ERRCODE = '23514'; END IF;
 IF NEW.revision <> last_rev + 1 THEN RAISE EXCEPTION 'incident revision is stale' USING ERRCODE = '40001'; END IF;
 IF NEW.kind = 'CLOSE' AND NEW.recorded_by = reporter THEN
  RAISE EXCEPTION 'nobody closes an incident they reported' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER incident_follow_up_guard BEFORE INSERT OR UPDATE OR DELETE ON incident_follow_up_events
 FOR EACH ROW EXECUTE FUNCTION incident_follow_up_guard();
REVOKE ALL ON FUNCTION incident_follow_up_guard() FROM PUBLIC;
COMMIT;
