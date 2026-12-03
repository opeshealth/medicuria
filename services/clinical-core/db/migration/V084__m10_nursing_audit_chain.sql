-- MEDICURIA V084 - M10 nursing command audit: an append-only, HASH-CHAINED ledger per tenant/facility (GATED BUILD, Issue #71). Additive,
-- authority-free (R084 holds grants/policies). Every M10 command writes one entry in the SAME transaction as its business state and outbox
-- event. The chain is computed by a BEFORE INSERT trigger, not by the caller: sequence, previous hash and entry hash cannot be supplied or
-- forged by the application role, and a per-facility advisory lock serialises appenders so the chain never forks.
-- The existing clinical_read_audit table / AuditWriteJdbc is a patient-READ audit (its CHECK allows only 'patient:read') and is left untouched;
-- M04/M05 command paths should adopt an equivalent chain (reviewer / integration-lead item).
-- No PHI: ids, machine operation names and the authorization reference only.

CREATE TABLE nursing_audit_chain (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 seq bigint NOT NULL CHECK (seq >= 1),
 event_id uuid NOT NULL,
 command_id uuid,
 actor_id uuid NOT NULL,
 operation text NOT NULL CHECK (operation ~ '^nursing_[a-z_]+\.[a-z_]+$'),
 aggregate_type text NOT NULL CHECK (length(btrim(aggregate_type)) BETWEEN 1 AND 80),
 aggregate_id uuid NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 occurred_at timestamptz NOT NULL,
 prev_hash text NOT NULL CHECK (prev_hash ~ '^[0-9a-f]{64}$'),
 entry_hash text NOT NULL CHECK (entry_hash ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY (tenant_id, facility_id, seq),
 UNIQUE (tenant_id, facility_id, event_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE nursing_audit_chain ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_audit_chain FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_audit_chain FROM PUBLIC;

CREATE FUNCTION nursing_audit_chain_hash(p_prev text, p_seq bigint, p_event uuid, p_command uuid, p_actor uuid, p_op text, p_agg_type text, p_agg uuid, p_auth text, p_at timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE AS $f$
 SELECT encode(sha256(convert_to(concat_ws('|', p_prev, p_seq::text, p_event::text, coalesce(p_command::text,'-'), p_actor::text, p_op, p_agg_type, p_agg::text, p_auth,
   to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')), 'UTF8')), 'hex')
$f$;

CREATE FUNCTION nursing_audit_chain_append() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE last_seq bigint; last_hash text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('nursing_audit_chain:' || NEW.tenant_id::text || ':' || NEW.facility_id::text, 0));
 SELECT seq, entry_hash INTO last_seq, last_hash FROM nursing_audit_chain WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY seq DESC LIMIT 1;
 NEW.seq := COALESCE(last_seq, 0) + 1;
 NEW.prev_hash := COALESCE(last_hash, repeat('0', 64));
 NEW.occurred_at := transaction_timestamp();
 NEW.entry_hash := nursing_audit_chain_hash(NEW.prev_hash, NEW.seq, NEW.event_id, NEW.command_id, NEW.actor_id, NEW.operation, NEW.aggregate_type, NEW.aggregate_id, NEW.authorization_ref, NEW.occurred_at);
 RETURN NEW;
END
$t$;
CREATE TRIGGER nursing_audit_chain_append BEFORE INSERT ON nursing_audit_chain FOR EACH ROW EXECUTE FUNCTION nursing_audit_chain_append();

CREATE FUNCTION nursing_audit_chain_immutable() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 RAISE EXCEPTION 'the nursing audit chain is append-only' USING ERRCODE = '23514';
END
$t$;
CREATE TRIGGER nursing_audit_chain_immutable BEFORE UPDATE OR DELETE ON nursing_audit_chain FOR EACH ROW EXECUTE FUNCTION nursing_audit_chain_immutable();

-- Verification (read-only): the first broken sequence number of a facility chain, or NULL when the chain is intact.
CREATE FUNCTION nursing_audit_chain_first_break(p_tenant uuid, p_facility uuid) RETURNS bigint LANGUAGE plpgsql STABLE AS $v$
DECLARE r record; expected_prev text := repeat('0', 64); expected_seq bigint := 1;
BEGIN
 FOR r IN SELECT * FROM nursing_audit_chain WHERE tenant_id = p_tenant AND facility_id = p_facility ORDER BY seq LOOP
  IF r.seq <> expected_seq OR r.prev_hash <> expected_prev
     OR r.entry_hash <> nursing_audit_chain_hash(r.prev_hash, r.seq, r.event_id, r.command_id, r.actor_id, r.operation, r.aggregate_type, r.aggregate_id, r.authorization_ref, r.occurred_at) THEN
   RETURN r.seq;
  END IF;
  expected_prev := r.entry_hash; expected_seq := expected_seq + 1;
 END LOOP;
 RETURN NULL;
END
$v$;
