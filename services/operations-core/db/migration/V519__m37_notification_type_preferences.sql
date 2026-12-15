-- M37 V519: per-person per-type notification preferences (the bell settings of the staff drawings: one toggle per notification
-- type; urgent and critical messages are always on and have no row here - the service refuses to disable them and the inbox never
-- hides them). One upsertable row per person and ordinary type; no row means the type is enabled (the install default).
-- A person changes only their own row (updated_by = actor_id, enforced here as well as in the service). Every change writes the M37
-- settings audit (V194) in the same transaction through the trigger below. Rollback while the M37 worker is stopped: DROP the table
-- and the audit event from the check.
BEGIN;

CREATE TABLE medicuria_operations.notification_type_preferences(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 notification_type varchar(24) NOT NULL CHECK(notification_type IN('RESULTS','IMAGING','PATIENTS','APPOINTMENTS','STOCK','TASKS','HANDOVER','MEDICINES','PATIENT_SAFETY','PRESCRIPTIONS','ARRIVALS','CLAIMS','PAYMENTS','APPROVALS','MESSAGES','SYSTEM','OTHER')),
 enabled boolean NOT NULL,
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,notification_type),
 CHECK(updated_by=actor_id)
);

-- Every preference change is audited in the transaction of the change (V194 settings audit).
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.notification_settings_audit'::regclass AND conname='notification_settings_audit_event_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z0-9_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z_,]*)\}'),','))
  UNION SELECT 'M37_TYPE_PREFERENCE_CHANGED') s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('M37_SETTINGS_CHANGED'=ANY(vals) AND 'M37_TYPE_PREFERENCE_CHANGED'=ANY(vals)) THEN RAISE EXCEPTION 'm37_audit_events_lost'; END IF;
 ALTER TABLE medicuria_operations.notification_settings_audit DROP CONSTRAINT notification_settings_audit_event_check;
 EXECUTE format('ALTER TABLE medicuria_operations.notification_settings_audit ADD CONSTRAINT notification_settings_audit_event_check CHECK(event::text = ANY(%L::text[]))',vals);
END $k$;

CREATE FUNCTION medicuria_operations.m37_type_preference_audited() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE
 kept jsonb:=jsonb_build_object('actorId',NEW.actor_id,'type',NEW.notification_type,'enabled',NEW.enabled,'revision',NEW.revision);
BEGIN
 INSERT INTO medicuria_operations.notification_settings_audit(audit_id,cell_id,facility_id,event,revision,settings,content_digest,actor_id)
 VALUES(gen_random_uuid(),NEW.cell_id,NEW.facility_id,'M37_TYPE_PREFERENCE_CHANGED',NEW.revision,kept,
        encode(sha256(convert_to(kept::text,'UTF8')),'hex'),NEW.updated_by);
 RETURN NEW;
END $f$;
CREATE TRIGGER m37_type_preference_audited AFTER INSERT OR UPDATE ON medicuria_operations.notification_type_preferences
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_type_preference_audited();
REVOKE ALL ON FUNCTION medicuria_operations.m37_type_preference_audited() FROM PUBLIC;

ALTER TABLE medicuria_operations.notification_type_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.notification_type_preferences FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.notification_type_preferences FROM PUBLIC;
CREATE POLICY operations_scoped_m37 ON medicuria_operations.notification_type_preferences FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.notification_type_preferences TO medicuria_operations_runtime;
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;
COMMIT;
