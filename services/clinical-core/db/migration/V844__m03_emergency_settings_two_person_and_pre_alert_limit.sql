-- MEDICURIA V844 - M03 emergency settings: second-person approval (drawing 10-emergency.html "Emergency settings", subtitle: a change is
-- approved by a second person) and the ambulance pre-alert limit. Facility settings (registers/facility-settings.d/emergency.json):
--   emergency.settings_two_person      default true: a change is a proposal until somebody other than its author approves it
--   emergency.pre_alert_max_minutes    default 600: the longest "minutes to arrival" a pre-alert may announce (V843 stamps it per row)
-- Both are columns of the versioned emergency_settings row, so the rule in force is stamped on each version. A version made while two-person
-- approval was on names its approver, who is not its author (checked here and in org.medicuria.triage.EmergencySettings).
--   emergency_settings_proposals   one proposed version; never updated or deleted
--   emergency_settings_decisions   at most one decision per proposal (APPROVED or REJECTED), by somebody other than the proposer
ALTER TABLE emergency_settings ADD COLUMN pre_alert_max_minutes integer NOT NULL DEFAULT 600 CHECK (pre_alert_max_minutes BETWEEN 1 AND 1440);
ALTER TABLE emergency_settings ADD COLUMN settings_two_person boolean NOT NULL DEFAULT true;
-- Versions written before V844 were single-person: stamped false so the check below holds for them; new rows state it explicitly.
ALTER TABLE emergency_settings ADD COLUMN approved_under_two_person boolean NOT NULL DEFAULT false;
ALTER TABLE emergency_settings ALTER COLUMN approved_under_two_person DROP DEFAULT;
ALTER TABLE emergency_settings ADD COLUMN approved_by uuid;
ALTER TABLE emergency_settings ADD CONSTRAINT emergency_settings_second_person
 CHECK (NOT approved_under_two_person OR (approved_by IS NOT NULL AND approved_by <> changed_by));

CREATE OR REPLACE FUNCTION emergency_settings_limits_default() RETURNS TABLE(pre_alert_max_minutes integer, settings_two_person boolean)
 LANGUAGE sql IMMUTABLE AS $d$ SELECT 600, true $d$;

CREATE TABLE emergency_settings_proposals (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 proposal_id uuid NOT NULL,
 command_id uuid NOT NULL,
 expected_version bigint NOT NULL CHECK (expected_version >= 0),
 observation_beds text[] NOT NULL CHECK (cardinality(observation_beds) <= 60),
 arrival_modes text[] NOT NULL CHECK (cardinality(arrival_modes) BETWEEN 1 AND 30),
 common_concerns text[] NOT NULL CHECK (cardinality(common_concerns) <= 60),
 pre_alert_max_minutes integer NOT NULL CHECK (pre_alert_max_minutes BETWEEN 1 AND 1440),
 settings_two_person boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, proposal_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE TABLE emergency_settings_decisions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 proposal_id uuid NOT NULL,
 command_id uuid NOT NULL,
 decision text NOT NULL CHECK (decision IN ('APPROVED','REJECTED')),
 proposed_by uuid NOT NULL,
 decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, proposal_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, proposal_id) REFERENCES emergency_settings_proposals(tenant_id, facility_id, proposal_id),
 -- Not a setting (AGENTS.md section 5): nobody approves their own change.
 CHECK (decided_by <> proposed_by)
);
ALTER TABLE emergency_settings_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_settings_proposals FORCE ROW LEVEL SECURITY;
ALTER TABLE emergency_settings_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_settings_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON emergency_settings_proposals, emergency_settings_decisions FROM PUBLIC;
CREATE FUNCTION emergency_settings_proposal_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE p uuid;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'emergency settings proposals are append-only' USING ERRCODE = '23514'; END IF;
 IF TG_TABLE_NAME = 'emergency_settings_decisions' THEN
  SELECT x.proposed_by INTO p FROM emergency_settings_proposals x
   WHERE x.tenant_id = NEW.tenant_id AND x.facility_id = NEW.facility_id AND x.proposal_id = NEW.proposal_id;
  IF p IS NULL OR p <> NEW.proposed_by THEN RAISE EXCEPTION 'decision must name the proposer' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER emergency_settings_proposals_guard BEFORE INSERT OR UPDATE OR DELETE ON emergency_settings_proposals
 FOR EACH ROW EXECUTE FUNCTION emergency_settings_proposal_guard();
CREATE TRIGGER emergency_settings_decisions_guard BEFORE INSERT OR UPDATE OR DELETE ON emergency_settings_decisions
 FOR EACH ROW EXECUTE FUNCTION emergency_settings_proposal_guard();
REVOKE ALL ON FUNCTION emergency_settings_proposal_guard() FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
