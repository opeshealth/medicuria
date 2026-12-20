-- MEDICURIA M18 V330: drawing 20 "My profile". (1) Consents and family: the patient gives or withdraws three portal consents
-- (care team can read my record, messages by SMS, sharing with a family member). Each choice is an append-only row; the newest row
-- per consent is in force, and the m18.consent_choice outbox event carries it to the consent service. (2) Security: "Change PIN"
-- is a request to the registration desk (profile request PIN_CHANGE); the PIN itself is never sent or stored here.
BEGIN;
CREATE TABLE medicuria_portal.consent_choices(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 account_id uuid NOT NULL,subject_ref uuid NOT NULL,
 consent_code varchar(20) NOT NULL CHECK(consent_code IN ('CARE_TEAM_READ','SMS_MESSAGES','FAMILY_SHARING')),
 given boolean NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX m18_consent_choices_now ON medicuria_portal.consent_choices(cell_id,facility_id,subject_ref,consent_code,created_at DESC);
CREATE FUNCTION medicuria_portal.consent_choice_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'portal_consent_choice_append_only' USING ERRCODE='23514'; END $f$;
CREATE TRIGGER m18_consent_choice_guard BEFORE UPDATE OR DELETE ON medicuria_portal.consent_choices
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.consent_choice_guard();
CREATE TRIGGER m18_consent_choice_no_truncate BEFORE TRUNCATE ON medicuria_portal.consent_choices
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_portal.consent_choice_guard();
ALTER TABLE medicuria_portal.consent_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_portal.consent_choices FORCE ROW LEVEL SECURITY;
CREATE POLICY cell_facility_boundary ON medicuria_portal.consent_choices TO medicuria_portal_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_portal.consent_choices TO medicuria_portal_runtime;
REVOKE ALL ON FUNCTION medicuria_portal.consent_choice_guard() FROM PUBLIC;

ALTER TABLE medicuria_portal.profile_requests DROP CONSTRAINT profile_requests_field_code_check;
ALTER TABLE medicuria_portal.profile_requests ADD CONSTRAINT profile_requests_field_code_check
 CHECK(field_code IN ('IDENTITY','CONTACT','EMERGENCY_CONTACT','INSURANCE','PROXY_END','PIN_CHANGE'));
COMMIT;
