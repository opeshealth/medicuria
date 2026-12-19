-- MEDICURIA V660 - M04 ward list settings: how many days of ended stays the ward Discharges page ("Left" card) shows, per facility.
-- Facility setting m04.wards.leftListDays (registers/facility-settings.d/ward-stays.json). Install default 30 days (common ward practice: the last
-- month, for follow-up calls and returned results); allowed 1-90, the window the outcomes-confirmed read already accepts.
-- Without a row the default applies. Each change is a new version with author, time and reason (the table is its own audit trail, as V504),
-- append-only, applied to the next read at once.
CREATE TABLE adt_ward_list_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 left_list_days integer NOT NULL CHECK (left_list_days BETWEEN 1 AND 90),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION adt_ward_list_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'ward list settings are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER adt_ward_list_settings_guard BEFORE INSERT OR UPDATE OR DELETE ON adt_ward_list_settings FOR EACH ROW EXECUTE FUNCTION adt_ward_list_settings_guard();
ALTER TABLE adt_ward_list_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE adt_ward_list_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON adt_ward_list_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION adt_ward_list_settings_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
