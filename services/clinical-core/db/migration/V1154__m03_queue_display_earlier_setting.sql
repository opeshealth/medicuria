-- MEDICURIA V1154 - M03: how many earlier ticket numbers the waiting-room display lists (drawing 4-reception, Waiting room screen:
-- "Earlier · Déjà appelés"). Setting m03.queueDisplay.earlierCount (registers/facility-settings.d/queue-display.json), install default 6,
-- 0 lists no number (the line shows a dash), at most 20. Stored per facility as append-only versions (author, time, reason), like nursing_task_reopen_settings
-- (V1153). Without a row the default applies. The Java service (QueueCalls.changeDisplaySettings) checks the same range as the CHECK below.
-- The earlier numbers themselves are read from consultation_queue_calls (V490): ticket numbers only, never a name or a patient id.
BEGIN;

CREATE TABLE consultation_display_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 earlier_count integer NOT NULL CHECK (earlier_count BETWEEN 0 AND 20),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION consultation_display_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'queue display settings are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER consultation_display_settings_guard BEFORE UPDATE OR DELETE ON consultation_display_settings FOR EACH ROW EXECUTE FUNCTION consultation_display_settings_guard();
ALTER TABLE consultation_display_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_display_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON consultation_display_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION consultation_display_settings_guard() FROM PUBLIC;

COMMIT;
