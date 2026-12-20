-- MEDICURIA V1062 - drawing 21 Settings "Send for approval": whether a change of the device-reading setting needs a second person.
-- That choice is itself a facility setting, default OFF (extra approvals are off unless the hospital switches them on). When OFF a change
-- applies at once (V1061). When ON a change is a proposal; a different person approves it, which writes the V1061 version. Add-only except
-- the single decision PROPOSED -> APPROVED | REJECTED, by someone other than the proposer (never a setting).
CREATE TABLE observation_device_verification_approval_mode (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 second_person boolean NOT NULL,
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 512),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION observation_device_verification_approval_mode_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN RAISE EXCEPTION 'approval mode versions are append-only' USING ERRCODE = '23514'; END $g$;
CREATE TRIGGER observation_device_verification_approval_mode_guard BEFORE UPDATE OR DELETE ON observation_device_verification_approval_mode FOR EACH ROW EXECUTE FUNCTION observation_device_verification_approval_mode_guard();
CREATE TRIGGER observation_device_verification_approval_mode_no_truncate BEFORE TRUNCATE ON observation_device_verification_approval_mode FOR EACH STATEMENT EXECUTE FUNCTION observation_device_verification_approval_mode_guard();
ALTER TABLE observation_device_verification_approval_mode ENABLE ROW LEVEL SECURITY;
ALTER TABLE observation_device_verification_approval_mode FORCE ROW LEVEL SECURITY;
REVOKE ALL ON observation_device_verification_approval_mode FROM PUBLIC;
REVOKE ALL ON FUNCTION observation_device_verification_approval_mode_guard() FROM PUBLIC;

CREATE TABLE observation_device_verification_proposals (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 proposal_id uuid NOT NULL,
 command_id uuid NOT NULL,
 base_version bigint NOT NULL CHECK (base_version >= 0),
 required boolean NOT NULL,
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 512),
 status text NOT NULL CHECK (status IN ('PROPOSED','APPROVED','REJECTED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 decided_by uuid,
 decided_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, proposal_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK ((status = 'PROPOSED') = (decided_by IS NULL AND decided_at IS NULL)),
 CHECK (decided_by IS NULL OR decided_by <> proposed_by)
);
CREATE UNIQUE INDEX observation_device_verification_one_open ON observation_device_verification_proposals (tenant_id, facility_id) WHERE status = 'PROPOSED';
CREATE FUNCTION observation_device_verification_proposals_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'proposals are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'PROPOSED' OR NEW.status = 'PROPOSED' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.proposal_id,NEW.command_id,NEW.base_version,NEW.required,NEW.reason,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.proposal_id,OLD.command_id,OLD.base_version,OLD.required,OLD.reason,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'a proposal is decided once and its content never changes' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER observation_device_verification_proposals_guard BEFORE UPDATE OR DELETE ON observation_device_verification_proposals FOR EACH ROW EXECUTE FUNCTION observation_device_verification_proposals_guard();
CREATE TRIGGER observation_device_verification_proposals_no_truncate BEFORE TRUNCATE ON observation_device_verification_proposals FOR EACH STATEMENT EXECUTE FUNCTION observation_device_verification_proposals_guard();
ALTER TABLE observation_device_verification_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE observation_device_verification_proposals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON observation_device_verification_proposals FROM PUBLIC;
REVOKE ALL ON FUNCTION observation_device_verification_proposals_guard() FROM PUBLIC;
