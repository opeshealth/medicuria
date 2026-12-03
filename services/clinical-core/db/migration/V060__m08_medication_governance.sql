-- MEDICURIA V060 - M08 governed configuration and the command ledger. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Rule packages and the release policy are reviewed, versioned, maker-checker and immutable once ACTIVE. They ship EMPTY: with no ACTIVE row M08 refuses (never "no rule = allow").
-- NO clinical content is authored here. The trigger function is the platform one from V051, so the guarantees are identical. Additive; authority-free (see R060).
CREATE TABLE medication_governed_config (
 tenant_id uuid NOT NULL,
 config_kind text NOT NULL CHECK (config_kind IN ('M08_RULE_PACKAGE','M08_RELEASE_POLICY')),
 config_version integer NOT NULL CHECK (config_version >= 1),
 status text NOT NULL CHECK (status IN ('DRAFT','ACTIVE','RETIRED')),
 payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
 payload_hash text NOT NULL,
 evidence_ref text NOT NULL CHECK (evidence_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 approved_by uuid,
 approved_at timestamptz,
 retired_at timestamptz,
 PRIMARY KEY (tenant_id, config_kind, config_version),
 FOREIGN KEY (tenant_id) REFERENCES hospital_tenants(tenant_id),
 CHECK ((status = 'DRAFT') = (approved_by IS NULL AND approved_at IS NULL)),
 CHECK (approved_by IS NULL OR approved_by <> proposed_by),
 CHECK ((status = 'RETIRED') = (retired_at IS NOT NULL))
);
CREATE UNIQUE INDEX medication_governed_config_one_active ON medication_governed_config (tenant_id, config_kind) WHERE status = 'ACTIVE';
ALTER TABLE medication_governed_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_governed_config FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_governed_config FROM PUBLIC;

CREATE TRIGGER medication_governed_config_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_governed_config FOR EACH ROW EXECUTE FUNCTION safety_governed_config_guard();

-- The hash an assessment records is computed here, so a writer cannot choose it.
CREATE FUNCTION medication_config_hash() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 NEW.payload_hash := encode(sha256(convert_to(NEW.payload::text, 'UTF8')), 'hex');
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_config_hash BEFORE INSERT OR UPDATE OF payload ON medication_governed_config FOR EACH ROW EXECUTE FUNCTION medication_config_hash();

-- One row per command id: replay returns the stored result, the same id with another request conflicts (architecture T02/T03). Insert-only.
CREATE TABLE medication_commands (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 command_id uuid NOT NULL,
 operation text NOT NULL CHECK (operation ~ '^[a-z][a-z0-9_.]{2,63}$'),
 request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
 result jsonb NOT NULL CHECK (jsonb_typeof(result) = 'object'),
 actor_id uuid NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 occurred_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE medication_commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_commands FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_commands FROM PUBLIC;

CREATE FUNCTION medication_append_only() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER medication_commands_append_only BEFORE UPDATE OR DELETE ON medication_commands FOR EACH ROW EXECUTE FUNCTION medication_append_only();
