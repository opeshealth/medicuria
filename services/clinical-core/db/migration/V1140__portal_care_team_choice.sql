-- MEDICURIA V1140 (additive, authority-free; R1140 holds grants and policies) - the patient's portal CARE_TEAM_READ choice and the chart
-- openings made against it. Implied consent for treatment is the standard: an unset choice means allowed; only an explicit withdrawal
-- restricts, and even then the care team still opens the chart (treatment is never blocked): the opening is flagged and recorded here.
-- portal_care_team_choices: one row per m18.consent_choice.*_CARE_TEAM_READ event received from the portal outbox relay (never read from
-- portal tables). Idempotent on the portal event id; append-only; the newest row per patient is in force.
-- chart_openings_against_portal_choice: append-only audit of each chart opening while the choice is withdrawn (who, which encounter, when).
BEGIN;
CREATE TABLE portal_care_team_choices (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 given boolean NOT NULL,
 chosen_at timestamptz NOT NULL,
 received_by uuid NOT NULL,
 received_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, event_id)
);
CREATE INDEX portal_care_team_choices_now ON portal_care_team_choices(tenant_id, facility_id, patient_id, chosen_at DESC, event_id DESC);
CREATE TABLE chart_openings_against_portal_choice (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 opening_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 opened_by uuid NOT NULL,
 choice_event_id uuid NOT NULL,
 opened_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, opening_id),
 FOREIGN KEY (tenant_id, facility_id, choice_event_id) REFERENCES portal_care_team_choices(tenant_id, facility_id, event_id)
);
CREATE INDEX chart_openings_against_portal_choice_patient ON chart_openings_against_portal_choice(tenant_id, facility_id, patient_id, opened_at DESC);
CREATE FUNCTION portal_care_team_append_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'portal care team choice records are append-only' USING ERRCODE = '23514'; END $f$;
CREATE TRIGGER portal_care_team_choices_append_only BEFORE UPDATE OR DELETE ON portal_care_team_choices
 FOR EACH ROW EXECUTE FUNCTION portal_care_team_append_only();
CREATE TRIGGER portal_care_team_choices_no_truncate BEFORE TRUNCATE ON portal_care_team_choices
 FOR EACH STATEMENT EXECUTE FUNCTION portal_care_team_append_only();
CREATE TRIGGER chart_openings_against_portal_choice_append_only BEFORE UPDATE OR DELETE ON chart_openings_against_portal_choice
 FOR EACH ROW EXECUTE FUNCTION portal_care_team_append_only();
CREATE TRIGGER chart_openings_against_portal_choice_no_truncate BEFORE TRUNCATE ON chart_openings_against_portal_choice
 FOR EACH STATEMENT EXECUTE FUNCTION portal_care_team_append_only();
ALTER TABLE portal_care_team_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_care_team_choices FORCE ROW LEVEL SECURITY;
ALTER TABLE chart_openings_against_portal_choice ENABLE ROW LEVEL SECURITY;
ALTER TABLE chart_openings_against_portal_choice FORCE ROW LEVEL SECURITY;
REVOKE ALL ON portal_care_team_choices, chart_openings_against_portal_choice FROM PUBLIC;
REVOKE ALL ON FUNCTION portal_care_team_append_only() FROM PUBLIC;
COMMIT;
