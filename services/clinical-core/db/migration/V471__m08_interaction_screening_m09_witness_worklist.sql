-- MEDICURIA V471 - M08 drug-drug interaction screening (mechanism only) and the M09 "doses awaiting my witness" read. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- NO interaction pair, severity or override reason is authored here or anywhere in the code. Interaction content is the hospital's reviewed source, loaded as a new governed
-- configuration kind (M08_INTERACTION_CONTENT) through the existing maker-checker life cycle of medication_governed_config (V060 + the V051 guard): a version is used only after a
-- DIFFERENT person approves it, and with no ACTIVE version every screening answers NOT_CONFIGURED, which must be acknowledged by the person acting ("not checked"), never a silent pass.
-- medication_interaction_screens keeps every screening that let a prescription be authorized (stage PRESCRIBE) or that a pharmacist reviewed before release (stage PHARMACY_VERIFY):
-- the content version it used, the findings, an acknowledgement of "not configured" and the override reason. Append-only. Refusals are in the hash-chained safety_command_audit.
-- Additive; authority-free (R471 holds the policies and grants). Rollback while empty: DROP TABLE medication_interaction_screens; DROP FUNCTION medication_interaction_screens_guard();
-- and restore the V060 config_kind check.
BEGIN;
ALTER TABLE medication_governed_config DROP CONSTRAINT IF EXISTS medication_governed_config_config_kind_check;
ALTER TABLE medication_governed_config ADD CONSTRAINT medication_governed_config_config_kind_check CHECK (config_kind IN ('M08_RULE_PACKAGE','M08_RELEASE_POLICY','M08_INTERACTION_CONTENT'));

CREATE TABLE medication_interaction_screens (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 screen_id uuid NOT NULL,
 command_id uuid NOT NULL,
 order_id uuid NOT NULL,
 order_version integer NOT NULL CHECK (order_version >= 1),
 patient_id uuid NOT NULL,
 stage text NOT NULL CHECK (stage IN ('PRESCRIBE','PHARMACY_VERIFY')),
 -- NOT_CONFIGURED: no ACTIVE interaction content, nothing was checked. CLEAR: content screened, nothing found. FINDINGS: content screened, see findings.
 status text NOT NULL CHECK (status IN ('NOT_CONFIGURED','CLEAR','FINDINGS')),
 content_version integer CHECK (content_version IS NULL OR content_version >= 1),
 content_hash text CHECK (content_hash IS NULL OR content_hash ~ '^[0-9a-f]{64}$'),
 findings jsonb NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
 not_configured_acknowledged boolean NOT NULL,
 override_reason_code text CHECK (override_reason_code IS NULL OR override_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 screened_by uuid NOT NULL,
 screened_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, facility_id, screen_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((status = 'NOT_CONFIGURED') = (content_version IS NULL)),
 CHECK ((content_version IS NULL) = (content_hash IS NULL)),
 -- "Not checked" is recorded only with the person's acknowledgement; a screened order never carries one.
 CHECK ((status = 'NOT_CONFIGURED') = not_configured_acknowledged),
 CHECK (status <> 'CLEAR' OR (findings = '[]'::jsonb AND override_reason_code IS NULL)),
 CHECK (status <> 'NOT_CONFIGURED' OR (findings = '[]'::jsonb AND override_reason_code IS NULL))
);
CREATE INDEX medication_interaction_screens_order_idx ON medication_interaction_screens (tenant_id, order_id, order_version, stage, screened_at DESC);
ALTER TABLE medication_interaction_screens ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_interaction_screens FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_interaction_screens FROM PUBLIC;

CREATE FUNCTION medication_interaction_screens_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'interaction screenings are append-only' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER medication_interaction_screens_guard BEFORE UPDATE OR DELETE ON medication_interaction_screens FOR EACH ROW EXECUTE FUNCTION medication_interaction_screens_guard();

-- M09: the witness worklist reads checks that still need a second person, newest validity first. Display only; the witness command re-checks everything under the lock.
CREATE INDEX medication_dose_checks_witness_idx ON medication_dose_checks (tenant_id, facility_id, valid_until) WHERE witness_required;
CREATE INDEX medication_dose_witness_check_idx ON medication_dose_witness_attestations (tenant_id, facility_id, check_id) WHERE check_id IS NOT NULL;

-- Tables created after the cell write fence get its trigger at once (the production migrator repeats this after every run).
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM public.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
