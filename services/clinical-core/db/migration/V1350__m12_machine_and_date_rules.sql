-- MEDICURIA V1350 (M12, additive): two settings that were listed for the hospital but that nothing read.
--  * imaging_settings.machine_required (default false, the behaviour until now): with it on, a scan is recorded only with the machine used.
--  * imaging_settings.date_locale (default '', the behaviour until now): one date format for the imaging screens, as a language tag such as fr-FR.
-- Off, the machine stays optional (V1188). A scan is refused here as well as in the service, so no path goes around the setting.
-- No new grant: the columns belong to a table whose scoped SELECT and INSERT the runtime role already holds.
BEGIN;
ALTER TABLE imaging_settings
 ADD COLUMN machine_required boolean NOT NULL DEFAULT false,
 ADD COLUMN date_locale text NOT NULL DEFAULT '' CHECK (date_locale ~ '^([a-z]{2,3}(-[A-Z]{2})?)?$');

CREATE OR REPLACE FUNCTION imaging_acquisitions_machine_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.machine_id IS NULL AND COALESCE((SELECT st.machine_required FROM imaging_settings st
     WHERE st.tenant_id = NEW.tenant_id AND st.facility_id = NEW.facility_id ORDER BY st.version DESC LIMIT 1), false) THEN
  RAISE EXCEPTION 'the machine used is not named (facility setting)' USING ERRCODE = '23514'; END IF;
 IF NEW.machine_id IS NOT NULL AND EXISTS (SELECT 1 FROM imaging_machines m WHERE m.tenant_id = NEW.tenant_id AND m.facility_id = NEW.facility_id
     AND m.machine_id = NEW.machine_id AND m.state_code = 'OUT_OF_SERVICE') THEN
  RAISE EXCEPTION 'the machine is out of service' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
COMMIT;
