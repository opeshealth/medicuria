-- V194 - M37 settings changes in the central audit log, and scope discovery for the scheduled escalation sweep. Additive, M37-owned. Apply after V193.
-- notification_settings_audit is written by trigger in the transaction of the change and is pulled into M34 by the audit relay.
BEGIN;
CREATE TABLE medicuria_operations.notification_settings_audit(
 audit_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 event varchar(40) NOT NULL CHECK(event IN('M37_SETTINGS_CHANGED','M37_LIMITS_CHANGED','M37_ALLOCATION_CHANGED')),
 revision bigint NOT NULL CHECK(revision>=1),
 settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object'),
 content_digest char(64) NOT NULL CHECK(content_digest ~ '^[0-9a-f]{64}$'),
 actor_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX notification_settings_audit_scope ON medicuria_operations.notification_settings_audit(cell_id,facility_id,occurred_at,audit_id);
-- TG_ARGV: event, actor column. These tables hold no secret, recipient or message content; the stored values are the settings after the change.
CREATE FUNCTION medicuria_operations.m37_settings_audited() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE
 v jsonb:=to_jsonb(NEW);
 kept jsonb:=v-ARRAY['cell_id','facility_id','revision','actor_id','updated_by','updated_at','changed_at'];
BEGIN
 INSERT INTO medicuria_operations.notification_settings_audit(audit_id,cell_id,facility_id,event,revision,settings,content_digest,actor_id)
 VALUES(gen_random_uuid(),NEW.cell_id,NEW.facility_id,TG_ARGV[0],NEW.revision,kept,encode(sha256(convert_to(kept::text,'UTF8')),'hex'),(v->>TG_ARGV[1])::uuid);
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_operations.m37_settings_audit_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'notification_settings_audit_immutable' USING ERRCODE='23000'; END $f$;
CREATE TRIGGER m37_settings_audited AFTER INSERT OR UPDATE ON medicuria_operations.notification_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_settings_audited('M37_SETTINGS_CHANGED','updated_by');
CREATE TRIGGER m37_limits_audited AFTER INSERT ON medicuria_operations.notification_limit_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_settings_audited('M37_LIMITS_CHANGED','actor_id');
CREATE TRIGGER m37_allocation_audited AFTER INSERT ON medicuria_operations.notification_allocation_history
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_settings_audited('M37_ALLOCATION_CHANGED','actor_id');
CREATE TRIGGER m37_settings_audit_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.notification_settings_audit
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_settings_audit_immutable();
ALTER TABLE medicuria_operations.notification_settings_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.notification_settings_audit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.notification_settings_audit FROM PUBLIC;
CREATE POLICY operations_scoped_m37 ON medicuria_operations.notification_settings_audit FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.notification_settings_audit TO medicuria_operations_runtime;

-- The sweep worker is not bound to one facility. It learns WHICH facilities have open messages through this function only (ids, no message data), as V125 does
-- for the M19 relay. The sweep itself runs per facility under FORCE RLS as the restricted runtime role.
CREATE POLICY m37_sweep_owner ON medicuria_operations.notification_jobs FOR SELECT TO CURRENT_USER USING(true);
CREATE FUNCTION medicuria_operations.m37_sweep_scopes() RETURNS TABLE(cell_id uuid,facility_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $f$
 SELECT DISTINCT j.cell_id,j.facility_id FROM medicuria_operations.notification_jobs j
 WHERE (j.state='DELIVERED' AND j.ack_deadline_at<clock_timestamp()) OR (j.state='DEAD_LETTERED' AND j.escalated_at IS NULL)
  OR (j.channel<>'internal' AND j.local_escalated_at IS NULL AND j.state IN('QUEUED','FAILED','RETRYING','SENT','DEAD_LETTERED'))
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.m37_sweep_scopes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m37_sweep_scopes() TO medicuria_operations_runtime;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
