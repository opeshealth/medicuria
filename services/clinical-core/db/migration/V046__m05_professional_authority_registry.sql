-- MEDICURIA V046 - M05 professional-authority registry for note signing privileges. The registry ships EMPTY: no authority, profession or privilege code is
-- invented here; the hospital's credentialing process supplies them (privilege_code is shape-checked only). A grant needs a verification evidence reference and
-- a granting actor other than the practitioner; revocation is a one-way close. The gate that reads this table denies when nothing matches (fail closed).
-- Additive; authority-free (grants and policies live in db/runtime-authority/R046).

CREATE TABLE professional_authority_grants (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 grant_id uuid NOT NULL,
 command_id uuid NOT NULL,
 practitioner_id uuid NOT NULL,
 privilege_code text NOT NULL CHECK (privilege_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 evidence_ref text NOT NULL CHECK (evidence_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 valid_from timestamptz NOT NULL,
 valid_until timestamptz,
 granted_by uuid NOT NULL,
 granted_at timestamptz NOT NULL,
 revoked_by uuid,
 revoked_at timestamptz,
 revoke_reason text CHECK (revoke_reason IS NULL OR revoke_reason ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 PRIMARY KEY (tenant_id, facility_id, grant_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK (granted_by <> practitioner_id),
 CHECK (valid_until IS NULL OR valid_until > valid_from),
 CHECK ((revoked_at IS NOT NULL) = (revoked_by IS NOT NULL AND revoke_reason IS NOT NULL) AND (revoked_at IS NOT NULL OR (revoked_by IS NULL AND revoke_reason IS NULL)))
);
CREATE INDEX professional_authority_lookup ON professional_authority_grants(tenant_id, facility_id, practitioner_id, privilege_code);
ALTER TABLE professional_authority_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE professional_authority_grants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON professional_authority_grants FROM PUBLIC;

CREATE FUNCTION professional_authority_grants_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'authority grants are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.grant_id,NEW.command_id,NEW.practitioner_id,NEW.privilege_code,NEW.evidence_ref,NEW.valid_from,NEW.valid_until,NEW.granted_by,NEW.granted_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.grant_id,OLD.command_id,OLD.practitioner_id,OLD.privilege_code,OLD.evidence_ref,OLD.valid_from,OLD.valid_until,OLD.granted_by,OLD.granted_at) THEN
  RAISE EXCEPTION 'an authority grant is immutable; only a one-way revocation is allowed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER professional_authority_grants_guard BEFORE UPDATE OR DELETE ON professional_authority_grants FOR EACH ROW EXECUTE FUNCTION professional_authority_grants_guard();
