-- MEDICURIA R1450 (runtime-authority overlay) - "Told another way" (V1450). Apply AFTER V1450 and BEFORE the service version that reads the table.
-- The clinical service reads and adds rows of its own facility, in the name of the signed-in person. The dispatcher only reads: its daily message
-- leaves out what was told another way.
BEGIN;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('medicuria_clinical_runtime','medicuria_outbox_dispatcher'))<>2 THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime and medicuria_outbox_dispatcher before applying R1450';
 END IF;
END $guard$;
DROP POLICY IF EXISTS outbox_told_select ON clinical_outbox_told_another_way;
CREATE POLICY outbox_told_select ON clinical_outbox_told_another_way FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS outbox_told_insert ON clinical_outbox_told_another_way;
CREATE POLICY outbox_told_insert ON clinical_outbox_told_another_way FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND told_by=NULLIF(current_setting('app.actor_id',true),'')::uuid
  AND EXISTS (SELECT 1 FROM clinical_outbox o WHERE o.tenant_id=clinical_outbox_told_another_way.tenant_id AND o.facility_id=clinical_outbox_told_another_way.facility_id
   AND o.event_id=clinical_outbox_told_another_way.event_id AND o.dead_lettered_at=clinical_outbox_told_another_way.dead_lettered_at));
GRANT SELECT,INSERT ON clinical_outbox_told_another_way TO medicuria_clinical_runtime;
DROP POLICY IF EXISTS outbox_told_dispatcher_read ON clinical_outbox_told_another_way;
CREATE POLICY outbox_told_dispatcher_read ON clinical_outbox_told_another_way FOR SELECT TO medicuria_outbox_dispatcher USING (true);
GRANT SELECT ON clinical_outbox_told_another_way TO medicuria_outbox_dispatcher;
COMMIT;
