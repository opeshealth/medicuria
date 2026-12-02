-- MEDICURIA V104 - M12 imaging event ledger: append-only, hash-chained per request, every row carrying the authorization reference under which the command ran
-- (MEDICURIA_M12_AUTHORIZATION_REF at the time). This is the amendment / cancellation / booking-release / PACS-refusal HISTORY the lifecycle requires.
-- detail holds identifiers and codes only (never findings text, never study bytes). The sequence number and digest are assigned by the trigger, not by the caller:
-- digest = sha256(prev_digest || canonical fields), so a gap or an edit is detectable by recomputation (built-in sha256, no extension). Additive; authority-free (R104).

CREATE TABLE imaging_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 request_id uuid NOT NULL,
 seq bigint NOT NULL CHECK (seq >= 1),
 command_id uuid,
 event_type text NOT NULL CHECK (event_type IN ('REQUESTED','SCREENING_REVIEWED','BOOKED','BOOKING_RELEASED','ACQUIRED','CANCELLED','REPORT_DRAFTED','REPORT_EDITED',
   'REPORT_SUBMITTED','REPORT_VERIFIED','REPORT_RETURNED','CRITICAL_FINDING_FLAGGED','PACS_LAUNCHED','PACS_LAUNCH_REFUSED')),
 actor_id uuid NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 occurred_at timestamptz NOT NULL,
 detail jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(detail) = 'object' AND pg_column_size(detail) <= 2048),
 prev_digest bytea,
 digest bytea NOT NULL CHECK (octet_length(digest) = 32),
 PRIMARY KEY (tenant_id, facility_id, event_id),
 UNIQUE (tenant_id, facility_id, request_id, seq),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id),
 CHECK ((seq = 1) = (prev_digest IS NULL))
);
-- One effect per command id and event type (idempotent replay); BOOKING_RELEASED / CRITICAL_FINDING_FLAGGED are secondary effects of a command and carry no command id.
CREATE UNIQUE INDEX imaging_events_command_once ON imaging_events(tenant_id, facility_id, command_id, event_type) WHERE command_id IS NOT NULL;
ALTER TABLE imaging_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_events FROM PUBLIC;

CREATE FUNCTION imaging_events_chain() RETURNS trigger LANGUAGE plpgsql AS $chain$
DECLARE last_seq bigint; last_digest bytea;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the imaging event ledger is append-only' USING ERRCODE = '23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || NEW.facility_id::text || NEW.request_id::text, 0));
 SELECT seq, digest INTO last_seq, last_digest FROM imaging_events
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND request_id = NEW.request_id ORDER BY seq DESC LIMIT 1;
 NEW.seq := COALESCE(last_seq, 0) + 1;
 NEW.prev_digest := last_digest;
 NEW.digest := sha256(COALESCE(last_digest, ''::bytea) || convert_to(concat_ws('|', NEW.tenant_id, NEW.facility_id, NEW.event_id, NEW.request_id, NEW.seq, COALESCE(NEW.command_id::text, ''),
   NEW.event_type, NEW.actor_id, NEW.authorization_ref, to_char(NEW.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), NEW.detail::text), 'UTF8'));
 RETURN NEW;
END
$chain$;
CREATE TRIGGER imaging_events_chain BEFORE INSERT OR UPDATE OR DELETE ON imaging_events FOR EACH ROW EXECUTE FUNCTION imaging_events_chain();

-- No M12 table can be emptied in one statement (the append-only / never-deleted guarantee also covers TRUNCATE).
CREATE FUNCTION imaging_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'imaging tables are never truncated' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER imaging_config_items_no_truncate BEFORE TRUNCATE ON imaging_config_items FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();
CREATE TRIGGER imaging_accession_counters_no_truncate BEFORE TRUNCATE ON imaging_accession_counters FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();
CREATE TRIGGER imaging_requests_no_truncate BEFORE TRUNCATE ON imaging_requests FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();
CREATE TRIGGER imaging_screening_reviews_no_truncate BEFORE TRUNCATE ON imaging_screening_reviews FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();
CREATE TRIGGER imaging_bookings_no_truncate BEFORE TRUNCATE ON imaging_bookings FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();
CREATE TRIGGER imaging_acquisitions_no_truncate BEFORE TRUNCATE ON imaging_acquisitions FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();
CREATE TRIGGER imaging_report_versions_no_truncate BEFORE TRUNCATE ON imaging_report_versions FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();
CREATE TRIGGER imaging_events_no_truncate BEFORE TRUNCATE ON imaging_events FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();
