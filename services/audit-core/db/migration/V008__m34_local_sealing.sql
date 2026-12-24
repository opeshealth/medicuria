-- MEDICURIA M34 V008 - local sealing: the hospital's own audit store admits its records without an outside proof publisher.
-- Until now a record was admitted only when an outside publisher had written its proof row. A hospital without such a publisher kept every
-- record waiting in the relay and the audit screens stayed empty (docs/specs/SPEC-advanced-audit-log.md, Design, audit-core).
-- 1. sealing_settings: the hospital setting "local sealing", one row per change, newest version in force. No row means the install default, ON.
--    Off means the store waits for the outside publisher, as before.
-- 2. With the setting on, the audit service writes the proof row itself, in the transaction that admits the record. The issuer LOCAL_SEAL
--    says so on the row, so an outside proof and a local one are never confused. The hash chain, the order of each stream and the refusal of
--    every change or removal stay exactly as they were.
-- 3. The database holds the same rule as the service: the runtime role can insert a LOCAL_SEAL proof only, only while the setting is on, and
--    only for itself as the fixed local sealer. It still cannot change, revoke or remove any proof.
-- Apply AFTER V007, before the audit service of the same release. The earlier service keeps working on this schema.
BEGIN;
CREATE TABLE medicuria_audit.sealing_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,version integer NOT NULL CHECK(version>=1),
 local_sealing boolean NOT NULL,
 changed_by uuid NOT NULL,reason varchar(300) NOT NULL CHECK(length(btrim(reason))>=5),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version)
);
CREATE TRIGGER sealing_settings_immutable BEFORE UPDATE OR DELETE ON medicuria_audit.sealing_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_audit.append_only();
CREATE TRIGGER sealing_settings_no_truncate BEFORE TRUNCATE ON medicuria_audit.sealing_settings
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_audit.append_only();
ALTER TABLE medicuria_audit.sealing_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_audit.sealing_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY m34_cell_boundary ON medicuria_audit.sealing_settings FOR SELECT TO medicuria_audit_runtime
 USING (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
REVOKE ALL ON medicuria_audit.sealing_settings FROM PUBLIC;
GRANT SELECT ON medicuria_audit.sealing_settings TO medicuria_audit_runtime;

-- The value in force. One place for the default, read by the service and by the guard below.
CREATE FUNCTION medicuria_audit.local_sealing_on(p_cell uuid,p_facility uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $f$
 SELECT COALESCE((SELECT s.local_sealing FROM medicuria_audit.sealing_settings s
  WHERE s.cell_id=p_cell AND s.facility_id=p_facility ORDER BY s.version DESC LIMIT 1),true)
$f$;
REVOKE ALL ON FUNCTION medicuria_audit.local_sealing_on(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_audit.local_sealing_on(uuid,uuid) TO medicuria_audit_runtime;

CREATE FUNCTION medicuria_audit.local_seal_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $f$
BEGIN
 IF NEW.issuer='LOCAL_SEAL' OR current_user='medicuria_audit_runtime' THEN
  IF NEW.issuer<>'LOCAL_SEAL' OR NEW.approved_by<>'4d333400-0000-4000-8000-5ea1ed000001'::uuid OR NEW.revoked_at IS NOT NULL
     OR NOT medicuria_audit.local_sealing_on(NEW.cell_id,NEW.facility_id) THEN
   RAISE EXCEPTION 'audit_local_seal_refused' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_audit.local_seal_guard() FROM PUBLIC;
CREATE TRIGGER m34_local_seal_guard BEFORE INSERT ON medicuria_audit.ingest_attestations
 FOR EACH ROW EXECUTE FUNCTION medicuria_audit.local_seal_guard();
GRANT INSERT ON medicuria_audit.ingest_attestations TO medicuria_audit_runtime;

-- Cover the new table by the cell write fence where the fence is installed (V005).
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_audit_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_audit_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
