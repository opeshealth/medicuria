-- MEDICURIA V961 - M08 medication review due (drawing 21, Medication reassessment). A hospital setting: how many hours after an order is
-- authorised (or last reassessed) it becomes due for a prescriber's review. Industry default 72 hours (antimicrobial stewardship "review at
-- 48-72 h"); each hospital may set 12 to 720 hours, or switch the list off. A change is a new version with its author, time and reason (the
-- table is its own audit trail, append-only) and a clinical_outbox event in the same transaction. Without a row the default applies.
CREATE FUNCTION medication_review_default_hours() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 72 $d$;
REVOKE ALL ON FUNCTION medication_review_default_hours() FROM PUBLIC;

CREATE TABLE medication_review_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 enabled boolean NOT NULL,
 review_after_hours integer NOT NULL CHECK (review_after_hours BETWEEN 12 AND 720),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION medication_review_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN RAISE EXCEPTION 'medication review settings are append-only' USING ERRCODE = '23514'; END $g$;
CREATE TRIGGER medication_review_settings_guard BEFORE UPDATE OR DELETE ON medication_review_settings FOR EACH ROW EXECUTE FUNCTION medication_review_settings_guard();
CREATE TRIGGER medication_review_settings_no_truncate BEFORE TRUNCATE ON medication_review_settings FOR EACH STATEMENT EXECUTE FUNCTION medication_review_settings_guard();
ALTER TABLE medication_review_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_review_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_review_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION medication_review_settings_guard() FROM PUBLIC;
-- Review-due reads scan authorised orders by facility and last change.
CREATE INDEX IF NOT EXISTS medication_orders_review_due ON medication_orders (tenant_id, facility_id, updated_at) WHERE status = 'AUTHORIZED';
