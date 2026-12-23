-- Clinical database, run by rollback.sh (mode=off) and by the next deploy.sh (mode=on). Never by hand on a stack that runs the present release.
-- Why: from clinical V1231 and V1249 on, the database itself refuses a sample, a scan and the freeing of a bed until the clinical service has written that
-- billing was asked. A clinical service from before those migrations never writes that, so after going back to it every one of the three would be refused.
-- off: one new version of each rule, switched off, only where it is on now. on: switches on again what "off" switched off, and nothing else: a rule that an
-- administrator changed afterwards keeps the administrator's choice. Rules are append-only: nothing is changed or removed, and each row names this script.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('medicuria.rules_mode', :'mode', true) AS mode \gset asked_
DO $rules$
DECLARE
 m text := current_setting('medicuria.rules_mode');
 script constant uuid := md5('medicuria-release:payment-rules')::uuid;
 h record; k text; last clinical_workflow_rules%ROWTYPE; s imaging_settings%ROWTYPE; n integer := 0;
BEGIN
 IF m NOT IN ('on','off') THEN RAISE EXCEPTION 'mode is on or off'; END IF;
 FOR h IN SELECT tenant_id, facility_id FROM hospital_facilities LOOP
  -- Only the rules this database knows: before V1231 or V1249 there is nothing to switch.
  FOR k IN SELECT c.rule_key FROM clinical_workflow_rule_catalogue() c WHERE c.rule_key IN ('discharge.payment_before_bed_release','lab.payment_before_collection') LOOP
   SELECT * INTO last FROM clinical_workflow_rules r WHERE r.tenant_id = h.tenant_id AND r.facility_id = h.facility_id AND r.rule_key = k ORDER BY r.version DESC LIMIT 1;
   CONTINUE WHEN m = 'off' AND NOT clinical_workflow_rule_on(h.tenant_id, h.facility_id, k);
   CONTINUE WHEN m = 'on' AND last.reason_code IS DISTINCT FROM 'RELEASE_WENT_BACK';
   INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at)
    VALUES (h.tenant_id, h.facility_id, k, COALESCE(last.version, 0) + 1, gen_random_uuid(), m = 'on',
     CASE m WHEN 'on' THEN 'RELEASE_APPLIED_AGAIN' ELSE 'RELEASE_WENT_BACK' END, script, clock_timestamp());
   n := n + 1;
  END LOOP;
  CONTINUE WHEN NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'imaging_settings' AND column_name = 'payment_rule_saved');
  SELECT * INTO s FROM imaging_settings i WHERE i.tenant_id = h.tenant_id AND i.facility_id = h.facility_id ORDER BY i.version DESC LIMIT 1;
  CONTINUE WHEN m = 'off' AND NOT imaging_payment_before_scan(h.tenant_id, h.facility_id);
  CONTINUE WHEN m = 'on' AND s.reason_code IS DISTINCT FROM 'RELEASE_WENT_BACK';
  IF s.version IS NULL THEN
   -- No settings were ever saved: the first version repeats the service's own starting values (ImagingSettings.DEFAULT); the other columns keep theirs.
   INSERT INTO imaging_settings(tenant_id,facility_id,version,command_id,ack_minutes,vetting_required,reason_code,changed_by,changed_at,payment_before_scan,payment_rule_saved)
    VALUES (h.tenant_id, h.facility_id, 1, gen_random_uuid(), 30, false, 'RELEASE_WENT_BACK', script, clock_timestamp(), false, true);
  ELSE
   INSERT INTO imaging_settings SELECT (jsonb_populate_record(s, jsonb_build_object('version', s.version + 1, 'command_id', gen_random_uuid(),
    'payment_before_scan', m = 'on', 'payment_rule_saved', true, 'reason_code', CASE m WHEN 'on' THEN 'RELEASE_APPLIED_AGAIN' ELSE 'RELEASE_WENT_BACK' END,
    'changed_by', script, 'changed_at', clock_timestamp()))).*;
  END IF;
  n := n + 1;
 END LOOP;
 RAISE NOTICE 'payment rules switched %: %', m, n;
END
$rules$;
COMMIT;
