-- MEDICURIA V202 (M37, additive): role recipients such as role:M06_ON_DUTY_TEAM.
-- A role is addressable only through an ACTIVE route: the M02 resources whose current roster shifts form the role, and the escalation
-- target used when nobody is on duty. A route is proposed by one person and activated by another (two-person rule, enforced here as well
-- as in the service). At send time the role is resolved to the people on shift; when nobody is on duty the message is held, the hold and the
-- escalation are recorded and the message is tried again. It is never dropped. Rollback while the M37 worker is stopped: DROP the three tables.
BEGIN;
CREATE TABLE medicuria_operations.notification_role_routes(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 role_key varchar(64) NOT NULL CHECK(role_key ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 version integer NOT NULL CHECK(version>=1),
 resource_ids uuid[] NOT NULL CHECK(cardinality(resource_ids) BETWEEN 1 AND 32),
 escalation_ref varchar(80) NOT NULL CHECK(escalation_ref ~ '^(staff:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|role:[A-Z][A-Z0-9_]{2,63})$'),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 status varchar(12) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN('PROPOSED','ACTIVE','SUPERSEDED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,
 approved_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,role_key,version),
 CHECK(escalation_ref<>'role:'||role_key),
 CHECK((status='PROPOSED')=(approved_by IS NULL) AND (approved_by IS NULL)=(approved_at IS NULL)),
 CHECK(approved_by IS NULL OR approved_by<>proposed_by)
);
CREATE UNIQUE INDEX notification_role_route_one_active ON medicuria_operations.notification_role_routes(cell_id,facility_id,role_key) WHERE status='ACTIVE';
-- Who received a role message: one row per person, written in the delivery transaction. 'ROLE' = on duty for the role, 'ESCALATION' = the escalation target.
CREATE TABLE medicuria_operations.notification_role_deliveries(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL, staff_ref uuid NOT NULL,
 role_key varchar(64) NOT NULL, route_version integer NOT NULL,
 via varchar(10) NOT NULL CHECK(via IN('ROLE','ESCALATION')),
 delivered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id,staff_ref)
);
-- Every time a role message could not reach anyone: why, and the escalation target asked (null when the role has no active route).
CREATE TABLE medicuria_operations.notification_role_holds(
 hold_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 role_key varchar(64) NOT NULL, route_version integer,
 reason varchar(32) NOT NULL CHECK(reason IN('role_not_addressable','nobody_on_duty','roster_unavailable')),
 escalation_ref varchar(80),
 outcome varchar(12) NOT NULL CHECK(outcome IN('HELD','ESCALATED')),
 held_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(outcome='HELD' OR escalation_ref IS NOT NULL)
);
CREATE INDEX notification_role_holds_item ON medicuria_operations.notification_role_holds(cell_id,facility_id,item_id,held_at);

CREATE FUNCTION medicuria_operations.m37_role_route_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'm37_role_route_immutable' USING ERRCODE='23514';END IF;
 IF ROW(NEW.cell_id,NEW.facility_id,NEW.role_key,NEW.version,NEW.resource_ids,NEW.escalation_ref,NEW.reason,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM ROW(OLD.cell_id,OLD.facility_id,OLD.role_key,OLD.version,OLD.resource_ids,OLD.escalation_ref,OLD.reason,OLD.proposed_by,OLD.proposed_at)
  OR NOT ((OLD.status='PROPOSED' AND NEW.status='ACTIVE') OR (OLD.status='ACTIVE' AND NEW.status='SUPERSEDED'))
  OR (OLD.status='ACTIVE' AND ROW(NEW.approved_by,NEW.approved_at) IS DISTINCT FROM ROW(OLD.approved_by,OLD.approved_at))
 THEN RAISE EXCEPTION 'm37_role_route_immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m37_role_route_guard BEFORE UPDATE OR DELETE ON medicuria_operations.notification_role_routes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_role_route_guard();
CREATE FUNCTION medicuria_operations.m37_role_evidence_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm37_role_evidence_immutable' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m37_role_deliveries_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.notification_role_deliveries
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_role_evidence_immutable();
CREATE TRIGGER m37_role_holds_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.notification_role_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_role_evidence_immutable();
CREATE TRIGGER m37_role_routes_no_truncate BEFORE TRUNCATE ON medicuria_operations.notification_role_routes
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m37_role_evidence_immutable();
CREATE TRIGGER m37_role_deliveries_no_truncate BEFORE TRUNCATE ON medicuria_operations.notification_role_deliveries
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m37_role_evidence_immutable();
CREATE TRIGGER m37_role_holds_no_truncate BEFORE TRUNCATE ON medicuria_operations.notification_role_holds
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m37_role_evidence_immutable();

-- Route proposals and activations go to the M37 settings audit (V194) in the same transaction; the audit relay pulls it into M34.
ALTER TABLE medicuria_operations.notification_settings_audit DROP CONSTRAINT notification_settings_audit_event_check,
 ADD CONSTRAINT notification_settings_audit_event_check CHECK(event IN('M37_SETTINGS_CHANGED','M37_LIMITS_CHANGED','M37_ALLOCATION_CHANGED',
  'M37_ROLE_ROUTE_PROPOSED','M37_ROLE_ROUTE_ACTIVATED','M37_ROLE_ROUTE_SUPERSEDED'));
CREATE FUNCTION medicuria_operations.m37_role_route_audited() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE
 kept jsonb:=jsonb_build_object('roleKey',NEW.role_key,'version',NEW.version,'resourceIds',to_jsonb(NEW.resource_ids),'escalationRef',NEW.escalation_ref,
  'status',NEW.status,'reason',NEW.reason,'proposedBy',NEW.proposed_by,'approvedBy',NEW.approved_by);
 ev text:=CASE NEW.status WHEN 'PROPOSED' THEN 'M37_ROLE_ROUTE_PROPOSED' WHEN 'ACTIVE' THEN 'M37_ROLE_ROUTE_ACTIVATED' ELSE 'M37_ROLE_ROUTE_SUPERSEDED' END;
BEGIN
 INSERT INTO medicuria_operations.notification_settings_audit(audit_id,cell_id,facility_id,event,revision,settings,content_digest,actor_id)
 VALUES(gen_random_uuid(),NEW.cell_id,NEW.facility_id,ev,NEW.version,kept,encode(sha256(convert_to(kept::text,'UTF8')),'hex'),
  CASE WHEN NEW.status='PROPOSED' THEN NEW.proposed_by ELSE COALESCE(NULLIF(current_setting('medicuria.actor',true),'')::uuid,NEW.approved_by) END);
 RETURN NEW;
END $f$;
CREATE TRIGGER m37_role_route_audited AFTER INSERT OR UPDATE ON medicuria_operations.notification_role_routes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_role_route_audited();
REVOKE ALL ON FUNCTION medicuria_operations.m37_role_route_audited() FROM PUBLIC;

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['notification_role_routes','notification_role_deliveries','notification_role_holds'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY m37_role_scope ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT ON medicuria_operations.notification_role_routes TO medicuria_operations_runtime;
GRANT UPDATE(status,approved_by,approved_at) ON medicuria_operations.notification_role_routes TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.notification_role_deliveries,medicuria_operations.notification_role_holds TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.m37_role_route_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m37_role_evidence_immutable() FROM PUBLIC;
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;
COMMIT;
