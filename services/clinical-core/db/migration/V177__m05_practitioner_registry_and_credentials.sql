-- MEDICURIA V177 - M05 practitioner registry, professional credentials verified by a second person, and the binding of every new signing privilege (V046 grant)
-- to a verified credential. The registry ships EMPTY: no practitioner, credential type or privilege code is invented here.
-- Binding at commit: every consumer already reads professional_authority_grants inside its own writing transaction, so the credential rules are applied to the grant
-- row itself. A grant cannot be written without a verified, current credential, cannot outlast it, and is closed in the same transaction that revokes it.
-- Basis: verification by someone other than the practitioner and the person who entered the data (primary source verification practice, four eyes); one-way
-- revocation; no deletion. Additive; authority-free (grants and policies live in db/runtime-authority/R177).

CREATE TABLE practitioner_registry (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 practitioner_id uuid NOT NULL,
 command_id uuid NOT NULL,
 display_name text NOT NULL CHECK (display_name = btrim(display_name) AND length(display_name) BETWEEN 2 AND 200 AND display_name !~ '[[:cntrl:]<>]'),
 profession_code text NOT NULL CHECK (profession_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, practitioner_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE TABLE practitioner_credentials (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 credential_id uuid NOT NULL,
 command_id uuid NOT NULL,
 practitioner_id uuid NOT NULL,
 credential_code text NOT NULL CHECK (credential_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 issuing_body text NOT NULL CHECK (length(btrim(issuing_body)) BETWEEN 2 AND 200 AND issuing_body !~ '[[:cntrl:]<>]'),
 credential_number text NOT NULL CHECK (credential_number ~ '^[A-Za-z0-9][A-Za-z0-9 :/_.\-]{0,79}$'),
 evidence_ref text NOT NULL CHECK (evidence_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 valid_from timestamptz NOT NULL,
 valid_until timestamptz,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verification text CHECK (verification IN ('VERIFIED','REJECTED')),
 verification_ref text CHECK (verification_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 verified_by uuid,
 verified_at timestamptz,
 revoked_by uuid,
 revoked_at timestamptz,
 revoke_reason text CHECK (revoke_reason ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 PRIMARY KEY (tenant_id, facility_id, credential_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, practitioner_id) REFERENCES practitioner_registry(tenant_id, facility_id, practitioner_id),
 CHECK (valid_until IS NULL OR valid_until > valid_from),
 CHECK (num_nonnulls(verification, verification_ref, verified_by, verified_at) IN (0,4)),
 CHECK (verified_by IS NULL OR (verified_by <> recorded_by AND verified_by <> practitioner_id)),
 CHECK (num_nonnulls(revoked_by, revoked_at, revoke_reason) IN (0,3)),
 CHECK (revoked_at IS NULL OR verification = 'VERIFIED')
);
CREATE INDEX practitioner_credentials_lookup ON practitioner_credentials(tenant_id, facility_id, practitioner_id);
CREATE UNIQUE INDEX practitioner_credentials_live_number ON practitioner_credentials(tenant_id, facility_id, issuing_body, credential_number)
 WHERE revoked_at IS NULL AND verification IS DISTINCT FROM 'REJECTED';
ALTER TABLE practitioner_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE practitioner_registry FORCE ROW LEVEL SECURITY;
ALTER TABLE practitioner_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE practitioner_credentials FORCE ROW LEVEL SECURITY;
REVOKE ALL ON practitioner_registry, practitioner_credentials FROM PUBLIC;

CREATE FUNCTION practitioner_registry_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'practitioner entries are permanent' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER practitioner_registry_guard BEFORE UPDATE OR DELETE ON practitioner_registry FOR EACH ROW EXECUTE FUNCTION practitioner_registry_guard();

CREATE FUNCTION practitioner_credentials_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE fixed_old jsonb; fixed_new jsonb;
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.verification IS NOT NULL OR NEW.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'a credential starts unverified' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'credentials are never deleted' USING ERRCODE = '23514'; END IF;
 fixed_old := to_jsonb(OLD) - ARRAY['verification','verification_ref','verified_by','verified_at','revoked_by','revoked_at','revoke_reason'];
 fixed_new := to_jsonb(NEW) - ARRAY['verification','verification_ref','verified_by','verified_at','revoked_by','revoked_at','revoke_reason'];
 IF fixed_old IS DISTINCT FROM fixed_new OR OLD.revoked_at IS NOT NULL
    OR (OLD.verification IS NULL AND (NEW.verification IS NULL OR NEW.revoked_at IS NOT NULL))
    OR (OLD.verification IS NOT NULL AND (ROW(NEW.verification,NEW.verification_ref,NEW.verified_by,NEW.verified_at)
         IS DISTINCT FROM ROW(OLD.verification,OLD.verification_ref,OLD.verified_by,OLD.verified_at) OR NEW.revoked_at IS NULL)) THEN
  RAISE EXCEPTION 'a credential is verified once and revoked once; nothing else changes' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER practitioner_credentials_guard BEFORE INSERT OR UPDATE OR DELETE ON practitioner_credentials FOR EACH ROW EXECUTE FUNCTION practitioner_credentials_guard();

ALTER TABLE professional_authority_grants ADD COLUMN credential_id uuid,
 ADD CONSTRAINT professional_authority_credential FOREIGN KEY (tenant_id, facility_id, credential_id) REFERENCES practitioner_credentials(tenant_id, facility_id, credential_id);
CREATE INDEX professional_authority_by_credential ON professional_authority_grants(tenant_id, facility_id, credential_id) WHERE credential_id IS NOT NULL;

-- Locks the credential, so a grant and a revocation of the same credential cannot pass each other.
CREATE FUNCTION professional_authority_credential_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE c practitioner_credentials;
BEGIN
 IF TG_OP = 'UPDATE' THEN
  IF NEW.credential_id IS DISTINCT FROM OLD.credential_id THEN RAISE EXCEPTION 'credential_binding_permanent' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.credential_id IS NULL THEN
  -- Rows written by the database owner before this migration, and synthetic seeds, carry no credential. The application can no longer add one.
  IF current_user = 'medicuria_clinical_runtime' THEN RAISE EXCEPTION 'credential_required' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO c FROM practitioner_credentials WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND credential_id = NEW.credential_id FOR SHARE;
 IF NOT FOUND OR c.practitioner_id <> NEW.practitioner_id THEN RAISE EXCEPTION 'credential_not_found' USING ERRCODE = '23514'; END IF;
 IF c.verification IS DISTINCT FROM 'VERIFIED' OR c.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'credential_not_verified' USING ERRCODE = '23514'; END IF;
 IF NEW.valid_from < c.valid_from OR (c.valid_until IS NOT NULL AND (NEW.valid_until IS NULL OR NEW.valid_until > c.valid_until)) THEN
  RAISE EXCEPTION 'privilege_outlasts_credential' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER professional_authority_credential_guard BEFORE INSERT OR UPDATE ON professional_authority_grants
 FOR EACH ROW EXECUTE FUNCTION professional_authority_credential_guard();

-- Runs with the caller's rights: the runtime role may only close grants of its own facility. Waits for a signature that holds one of the grants.
CREATE FUNCTION practitioner_credential_revocation() RETURNS trigger LANGUAGE plpgsql AS $close$
BEGIN
 UPDATE professional_authority_grants SET revoked_by = NEW.revoked_by, revoked_at = clock_timestamp(), revoke_reason = 'CREDENTIAL_REVOKED'
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND credential_id = NEW.credential_id AND revoked_at IS NULL;
 RETURN NULL;
END
$close$;
CREATE TRIGGER practitioner_credential_revocation AFTER UPDATE ON practitioner_credentials FOR EACH ROW
 WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL) EXECUTE FUNCTION practitioner_credential_revocation();

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM public.m39_attach_cell_write_fence(); END IF;
END $fence$;
