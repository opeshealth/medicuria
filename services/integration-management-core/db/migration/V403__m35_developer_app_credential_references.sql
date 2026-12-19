-- Drawing 15 Developer applications "Renew secret" (M35). Owner decision 2026-12-19: a credential-reference rotation. The service never holds
-- or returns a usable secret (V001): the secret itself lives in the hospital's secret store; this table keeps only an opaque reference to it,
-- a generation number (1, 2, 3... per application, no gaps), who rotated it and why. Rotating issues the next generation and revokes the
-- previous one in the same row (revokes_generation). Rows are append-only. Audit and outbox are written by the service in the same transaction.
-- Only an APPROVED application can have a credential; checked by the service and by the trigger below.
BEGIN;
CREATE TABLE medicuria_integration.developer_app_credentials(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 app_id uuid NOT NULL,
 generation integer NOT NULL CHECK(generation>=1),
 credential_ref varchar(160) NOT NULL CHECK(credential_ref ~ '^[A-Za-z0-9._:/-]{8,160}$'),
 revokes_generation integer CHECK(revokes_generation IS NULL OR revokes_generation=generation-1),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 rotated_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((generation=1)=(revokes_generation IS NULL)),
 UNIQUE(cell_id,facility_id,app_id,generation),
 UNIQUE(cell_id,facility_id,credential_ref),
 FOREIGN KEY(cell_id,facility_id,app_id) REFERENCES medicuria_integration.developer_apps(cell_id,facility_id,id)
);
CREATE FUNCTION medicuria_integration.app_credential_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE st text; last integer;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm35_credential_append_only' USING ERRCODE='23514'; END IF;
 SELECT status INTO st FROM medicuria_integration.developer_apps WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.app_id;
 IF st IS DISTINCT FROM 'APPROVED' THEN RAISE EXCEPTION 'm35_app_not_approved' USING ERRCODE='23514'; END IF;
 SELECT max(generation) INTO last FROM medicuria_integration.developer_app_credentials
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND app_id=NEW.app_id;
 IF NEW.generation<>COALESCE(last,0)+1 THEN RAISE EXCEPTION 'm35_credential_generation_gap' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m35_app_credential_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_integration.developer_app_credentials
 FOR EACH ROW EXECUTE FUNCTION medicuria_integration.app_credential_guard();
REVOKE ALL ON FUNCTION medicuria_integration.app_credential_guard() FROM PUBLIC;
ALTER TABLE medicuria_integration.developer_app_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_integration.developer_app_credentials FORCE ROW LEVEL SECURITY;
CREATE POLICY hospital_scope ON medicuria_integration.developer_app_credentials TO medicuria_integration_runtime
 USING (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_integration.developer_app_credentials TO medicuria_integration_runtime;
-- M39 cell write fence on the new table, as V007/V009 and the V560 fence migrations do. Idempotent: an already fenced table is skipped.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_integration_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_integration_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
