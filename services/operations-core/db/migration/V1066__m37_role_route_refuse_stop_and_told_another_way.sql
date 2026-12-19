-- MEDICURIA V1066 (M37, additive): the drawn steps of drawing 15 "Message templates and routing" and "Delivery failures".
-- 1. A proposed role route can be REFUSED by a second person (never the proposer), and an ACTIVE route can be STOPPED (RETIRED) with a reason.
--    "Change wording" proposes a new version through the existing proposal path, so it needs no schema change.
--    The decision and its reason are kept in notification_role_route_decisions (append-only); the status change is audited by the V202 trigger.
-- 2. A dead-lettered message can be marked "told another way" (phone call, in person...): the job stays DEAD_LETTERED as evidence and an
--    append-only row records how, by whom and when. One record per message.
-- Both write the M37 settings audit in the same transaction; the audit relay pulls it into M34 (outbox).
-- Rollback while the M37 worker is stopped: DROP the two new tables and restore the V202 guard function and the status check.
BEGIN;

ALTER TABLE medicuria_operations.notification_role_routes DROP CONSTRAINT IF EXISTS notification_role_routes_status_check;
ALTER TABLE medicuria_operations.notification_role_routes ADD CONSTRAINT notification_role_routes_status_check
 CHECK(status IN('PROPOSED','ACTIVE','SUPERSEDED','REJECTED','RETIRED'));

CREATE OR REPLACE FUNCTION medicuria_operations.m37_role_route_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'm37_role_route_immutable' USING ERRCODE='23514';END IF;
 IF ROW(NEW.cell_id,NEW.facility_id,NEW.role_key,NEW.version,NEW.resource_ids,NEW.escalation_ref,NEW.reason,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM ROW(OLD.cell_id,OLD.facility_id,OLD.role_key,OLD.version,OLD.resource_ids,OLD.escalation_ref,OLD.reason,OLD.proposed_by,OLD.proposed_at)
  OR NOT ((OLD.status='PROPOSED' AND NEW.status IN('ACTIVE','REJECTED'))
       OR (OLD.status='ACTIVE' AND NEW.status IN('SUPERSEDED','RETIRED')))
  OR (OLD.status='ACTIVE' AND ROW(NEW.approved_by,NEW.approved_at) IS DISTINCT FROM ROW(OLD.approved_by,OLD.approved_at))
 THEN RAISE EXCEPTION 'm37_role_route_immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m37_role_route_guard() FROM PUBLIC;

CREATE TABLE medicuria_operations.notification_role_route_decisions(
 decision_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 role_key varchar(64) NOT NULL, version integer NOT NULL,
 decision varchar(10) NOT NULL CHECK(decision IN('REJECT','RETIRE')),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,role_key,version) REFERENCES medicuria_operations.notification_role_routes(cell_id,facility_id,role_key,version),
 UNIQUE(cell_id,facility_id,command_id),
 UNIQUE(cell_id,facility_id,role_key,version,decision)
);

CREATE TABLE medicuria_operations.notification_told_another_way(
 record_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 how varchar(200) NOT NULL CHECK(char_length(btrim(how)) BETWEEN 3 AND 200),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,item_id),
 UNIQUE(cell_id,facility_id,command_id)
);

CREATE TRIGGER m37_role_route_decisions_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.notification_role_route_decisions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_role_evidence_immutable();
CREATE TRIGGER m37_told_another_way_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.notification_told_another_way
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_role_evidence_immutable();
CREATE TRIGGER m37_role_route_decisions_no_truncate BEFORE TRUNCATE ON medicuria_operations.notification_role_route_decisions
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m37_role_evidence_immutable();
CREATE TRIGGER m37_told_another_way_no_truncate BEFORE TRUNCATE ON medicuria_operations.notification_told_another_way
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m37_role_evidence_immutable();

-- Audit events: keep every existing value, add the new ones (same approach as V519).
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.notification_settings_audit'::regclass AND conname='notification_settings_audit_event_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z0-9_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z0-9_,]*)\}'),','))
  UNION SELECT unnest(ARRAY['M37_ROLE_ROUTE_REJECTED','M37_ROLE_ROUTE_RETIRED','M37_TOLD_ANOTHER_WAY'])) s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('M37_SETTINGS_CHANGED'=ANY(vals) AND 'M37_ROLE_ROUTE_ACTIVATED'=ANY(vals)) THEN RAISE EXCEPTION 'm37_audit_events_lost'; END IF;
 ALTER TABLE medicuria_operations.notification_settings_audit DROP CONSTRAINT notification_settings_audit_event_check;
 EXECUTE format('ALTER TABLE medicuria_operations.notification_settings_audit ADD CONSTRAINT notification_settings_audit_event_check CHECK(event::text = ANY(%L::text[]))',vals);
END $k$;

CREATE OR REPLACE FUNCTION medicuria_operations.m37_role_route_audited() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE
 kept jsonb:=jsonb_build_object('roleKey',NEW.role_key,'version',NEW.version,'resourceIds',to_jsonb(NEW.resource_ids),'escalationRef',NEW.escalation_ref,
  'status',NEW.status,'reason',NEW.reason,'proposedBy',NEW.proposed_by,'approvedBy',NEW.approved_by);
 ev text:=CASE NEW.status WHEN 'PROPOSED' THEN 'M37_ROLE_ROUTE_PROPOSED' WHEN 'ACTIVE' THEN 'M37_ROLE_ROUTE_ACTIVATED'
  WHEN 'REJECTED' THEN 'M37_ROLE_ROUTE_REJECTED' WHEN 'RETIRED' THEN 'M37_ROLE_ROUTE_RETIRED' ELSE 'M37_ROLE_ROUTE_SUPERSEDED' END;
BEGIN
 INSERT INTO medicuria_operations.notification_settings_audit(audit_id,cell_id,facility_id,event,revision,settings,content_digest,actor_id)
 VALUES(gen_random_uuid(),NEW.cell_id,NEW.facility_id,ev,NEW.version,kept,encode(sha256(convert_to(kept::text,'UTF8')),'hex'),
  CASE WHEN NEW.status='PROPOSED' THEN NEW.proposed_by ELSE COALESCE(NULLIF(current_setting('medicuria.actor',true),'')::uuid,NEW.approved_by) END);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m37_role_route_audited() FROM PUBLIC;

CREATE FUNCTION medicuria_operations.m37_told_another_way_audited() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE
 kept jsonb:=jsonb_build_object('itemId',NEW.item_id,'how',NEW.how,'actorId',NEW.actor_id,'commandId',NEW.command_id);
BEGIN
 INSERT INTO medicuria_operations.notification_settings_audit(audit_id,cell_id,facility_id,event,revision,settings,content_digest,actor_id)
 VALUES(gen_random_uuid(),NEW.cell_id,NEW.facility_id,'M37_TOLD_ANOTHER_WAY',1,kept,encode(sha256(convert_to(kept::text,'UTF8')),'hex'),NEW.actor_id);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m37_told_another_way_audited() FROM PUBLIC;
CREATE TRIGGER m37_told_another_way_audited AFTER INSERT ON medicuria_operations.notification_told_another_way
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_told_another_way_audited();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['notification_role_route_decisions','notification_told_another_way'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY m37_scope ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',rel);
 END LOOP;
END $rls$;
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;
COMMIT;
