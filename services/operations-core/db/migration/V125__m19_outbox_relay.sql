-- MEDICURIA M19 - V125: outbox relay (at-least-once delivery with lease + fence, retry/backoff, dead letter) and the
-- idempotent-consumer inbox. Built at the product owner's direction; source for M19 was unknown (Issue #71). Additive only.
-- Consumers (who receives which events, where) are CONFIGURATION that ships EMPTY and needs maker-checker approval:
-- with no ACTIVE consumer nothing is ever sent and every outbox row stays unpublished (fail closed, nothing is invented).
-- m19_outbox.published_at (V120) is stamped only when EVERY fan-out delivery of the event is DELIVERED. An event that matches no
-- ACTIVE consumer stays unpublished on purpose (a consumer approved later can still receive it); it costs nothing to the worker.
BEGIN;

CREATE TABLE medicuria_operations.m19_relay_consumers(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 consumer_id varchar(64) NOT NULL CHECK(consumer_id ~ '^[A-Za-z0-9_.:-]{1,64}$'),
 kind varchar(10) NOT NULL CHECK(kind IN('HTTPS','INPROCESS')),
 endpoint_url varchar(500),
 secret_env varchar(64) CHECK(secret_env IS NULL OR secret_env ~ '^[A-Z][A-Z0-9_]{0,63}$'),   -- NAME of the env var holding the HMAC secret; never the secret
 event_prefixes text[] NOT NULL CHECK(cardinality(event_prefixes) BETWEEN 1 AND 32),
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,consumer_id),
 CONSTRAINT m19_rc_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_rc_mc CHECK(approved_by IS NULL OR approved_by<>created_by),
 CONSTRAINT m19_rc_https CHECK(kind<>'HTTPS' OR (secret_env IS NOT NULL AND endpoint_url IS NOT NULL
   AND (endpoint_url ~ '^https://[^/ ]+' OR endpoint_url ~ '^http://(127\.0\.0\.1|localhost)(:[0-9]+)?(/|$)'))),
 CONSTRAINT m19_rc_inprocess CHECK(kind<>'INPROCESS' OR (endpoint_url IS NULL AND secret_env IS NULL))
);
CREATE FUNCTION medicuria_operations.m19_relay_consumer_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','approved_by','approved_at','retired_at'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_relay_consumer_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_relay_consumer_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' AND NEW.approved_by IS NOT NULL AND NEW.approved_by<>OLD.created_by THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_relay_consumer_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_relay_consumers_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_relay_consumers
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_relay_consumer_guard();
CREATE TRIGGER m19_relay_consumers_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_relay_consumers
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

-- one delivery per (event, consumer). fence increases on every lease; only the holder of the CURRENT fence may complete it.
CREATE TABLE medicuria_operations.m19_relay_deliveries(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 delivery_id uuid NOT NULL,
 event_id uuid NOT NULL REFERENCES medicuria_operations.m19_outbox(event_id),
 consumer_id varchar(64) NOT NULL,
 state varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(state IN('PENDING','LEASED','DELIVERED','DEAD')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 requeue_count integer NOT NULL DEFAULT 0 CHECK(requeue_count>=0),
 fence bigint NOT NULL DEFAULT 0 CHECK(fence>=0),
 next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_owner varchar(80),lease_expires_at timestamptz,
 last_error varchar(120),
 delivered_at timestamptz,dead_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,delivery_id),
 UNIQUE(cell_id,facility_id,event_id,consumer_id),
 FOREIGN KEY(cell_id,facility_id,consumer_id) REFERENCES medicuria_operations.m19_relay_consumers(cell_id,facility_id,consumer_id),
 CONSTRAINT m19_rd_lease CHECK((state='LEASED')=(lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)),
 CONSTRAINT m19_rd_done CHECK((state='DELIVERED')=(delivered_at IS NOT NULL)),
 CONSTRAINT m19_rd_dead CHECK((state='DEAD')=(dead_at IS NOT NULL))
);
CREATE INDEX m19_rd_due ON medicuria_operations.m19_relay_deliveries(cell_id,facility_id,next_attempt_at) WHERE state IN('PENDING','LEASED');
-- a delivered delivery can never move again; a delivery can never be deleted
CREATE FUNCTION medicuria_operations.m19_relay_delivery_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_relay_delivery_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.state='DELIVERED' THEN RAISE EXCEPTION 'm19_relay_delivered_is_final' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.fence<OLD.fence THEN RAISE EXCEPTION 'm19_relay_fence_monotonic' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.event_id<>OLD.event_id OR NEW.consumer_id<>OLD.consumer_id OR NEW.delivery_id<>OLD.delivery_id THEN
  RAISE EXCEPTION 'm19_relay_delivery_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_relay_deliveries_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_relay_deliveries
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_relay_delivery_guard();
CREATE TRIGGER m19_relay_deliveries_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_relay_deliveries
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

-- append-only dead-letter history (a requeue never erases it)
CREATE TABLE medicuria_operations.m19_relay_dead_letters(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 dead_letter_id uuid NOT NULL,
 delivery_id uuid NOT NULL,event_id uuid NOT NULL,consumer_id varchar(64) NOT NULL,
 attempts integer NOT NULL,reason varchar(120) NOT NULL,
 dead_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,dead_letter_id),
 FOREIGN KEY(cell_id,facility_id,delivery_id) REFERENCES medicuria_operations.m19_relay_deliveries(cell_id,facility_id,delivery_id)
);
CREATE TRIGGER m19_relay_dead_letters_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_relay_dead_letters
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_relay_dead_letters_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_relay_dead_letters
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

-- idempotent-consumer contract for in-process consumers: record the event id in the SAME transaction as the consumer's effect
CREATE TABLE medicuria_operations.m19_consumer_inbox(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 consumer_id varchar(64) NOT NULL,event_id uuid NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,consumer_id,event_id)
);
CREATE TRIGGER m19_consumer_inbox_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_consumer_inbox
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_relay_consumers','m19_relay_deliveries','m19_relay_dead_letters','m19_consumer_inbox'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
 END LOOP;
END $g$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_relay_consumers,medicuria_operations.m19_relay_deliveries TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m19_relay_dead_letters,medicuria_operations.m19_consumer_inbox TO medicuria_operations_runtime;

-- The relay worker is not bound to one facility. It discovers WHICH scopes have work through this function only: it returns
-- scope ids (no payloads, no patient data) and runs with the owner's rights (the migration role must bypass RLS, as a superuser
-- does). All real work still happens per scope under FORCE RLS as the restricted runtime role.
CREATE FUNCTION medicuria_operations.m19_relay_scopes(max_rows integer) RETURNS TABLE(cell_id uuid,facility_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_operations AS $f$
 SELECT s.cell_id,s.facility_id FROM (
  SELECT o.cell_id,o.facility_id FROM medicuria_operations.m19_outbox o
   JOIN medicuria_operations.m19_relay_consumers k ON k.cell_id=o.cell_id AND k.facility_id=o.facility_id AND k.status='ACTIVE'
   WHERE o.published_at IS NULL AND EXISTS(SELECT 1 FROM unnest(k.event_prefixes) f WHERE starts_with(o.event_type,f))
     AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_relay_deliveries d WHERE d.cell_id=o.cell_id AND d.facility_id=o.facility_id AND d.event_id=o.event_id AND d.consumer_id=k.consumer_id)
  UNION
  SELECT d.cell_id,d.facility_id FROM medicuria_operations.m19_relay_deliveries d
   JOIN medicuria_operations.m19_relay_consumers k ON k.cell_id=d.cell_id AND k.facility_id=d.facility_id AND k.consumer_id=d.consumer_id AND k.status='ACTIVE'
   WHERE d.state IN('PENDING','LEASED')
 ) s ORDER BY 1,2 LIMIT LEAST(GREATEST(max_rows,1),500)
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_relay_scopes(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m19_relay_scopes(integer) TO medicuria_operations_runtime;
COMMIT;
