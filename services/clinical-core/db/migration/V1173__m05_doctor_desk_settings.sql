-- MEDICURIA V1173 - M05: hospital settings of the doctor's Orders and Results pages (registers/facility-settings.d/doctor-desk.json).
-- Append-only versions like V1166; without a row the defaults apply and they follow the drawing (2-doctor.html).
--   order_buttons   OTHER_SCREENS (default): only "New order" in the page head, the four other buttons in "Other screens". PAGE_HEAD: in the head.
--   result_lists    OTHER_SCREENS (default): laboratory reports, imaging requests and imaging reports open from "Other screens". TABS: as tabs.
--   review_actions  the answers to "What did you do?", one line each: CODE|English|French
--   *_role          the M37 role that receives "Ask the department" and "Remind" (who forms it is the M37 role route, m37.roleRecipients)
BEGIN;

CREATE TABLE doctor_desk_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 order_buttons text NOT NULL CHECK (order_buttons IN ('OTHER_SCREENS','PAGE_HEAD')),
 result_lists text NOT NULL CHECK (result_lists IN ('OTHER_SCREENS','TABS')),
 review_actions text NOT NULL CHECK (length(review_actions) BETWEEN 5 AND 4000),
 laboratory_role text NOT NULL CHECK (laboratory_role ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 imaging_role text NOT NULL CHECK (imaging_role ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 pharmacy_role text NOT NULL CHECK (pharmacy_role ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 blood_bank_role text NOT NULL CHECK (blood_bank_role ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION doctor_desk_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN RAISE EXCEPTION 'doctor desk settings are append-only' USING ERRCODE = '23514'; END $guard$;
CREATE TRIGGER doctor_desk_settings_guard BEFORE UPDATE OR DELETE ON doctor_desk_settings FOR EACH ROW EXECUTE FUNCTION doctor_desk_settings_guard();
ALTER TABLE doctor_desk_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_desk_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON doctor_desk_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION doctor_desk_settings_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
