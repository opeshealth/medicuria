-- Settings of one facility for signatures and prints, edited on M31-S05. Each change is a further row and earlier ones stay readable.
-- Who signs, countersignatures, providers and key validity are proposals: a version counts only once a different person has approved exactly that version.
-- Print branding and the reopening window are changed by one person. No row means the documented default: nobody may sign internally.
BEGIN;
CREATE TABLE medicuria_operations.m31_signing_settings(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 settings_version bigint NOT NULL CHECK(settings_version>=1),
 settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object' AND jsonb_typeof(settings->'documentRules')='array'
  AND jsonb_typeof(settings->'nativeProvider')='boolean' AND jsonb_typeof(settings->'externalProvider')='boolean' AND octet_length(settings::text)<=65536),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,settings_version),
 UNIQUE(cell_id,facility_id,settings_version,changed_by)
);
CREATE TABLE medicuria_operations.m31_signing_settings_decisions(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 settings_version bigint NOT NULL,
 proposed_by uuid NOT NULL,
 approved boolean NOT NULL,
 decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,settings_version),
 -- the proposer is taken from the proposal itself, so a false proposer cannot stand in for the second person
 FOREIGN KEY(cell_id,facility_id,settings_version,proposed_by) REFERENCES medicuria_operations.m31_signing_settings(cell_id,facility_id,settings_version,changed_by),
 CONSTRAINT m31_settings_second_person CHECK(decided_by<>proposed_by)
);
CREATE TABLE medicuria_operations.m31_print_settings(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 settings_version bigint NOT NULL CHECK(settings_version>=1),
 branding jsonb NOT NULL CHECK(jsonb_typeof(branding)='object' AND octet_length(branding::text)<=16384),
 reopen_minutes integer NOT NULL CHECK(reopen_minutes BETWEEN 1 AND 60),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,settings_version)
);
CREATE FUNCTION medicuria_operations.m31_settings_decision_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m31_signing_settings s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.settings_version>NEW.settings_version) THEN
  RAISE EXCEPTION 'm31_settings_proposal_superseded' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m31_settings_decision_guard BEFORE INSERT ON medicuria_operations.m31_signing_settings_decisions FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_settings_decision_guard();
CREATE FUNCTION medicuria_operations.m31_print_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.settings_version<>1+(SELECT COALESCE(max(s.settings_version),0) FROM medicuria_operations.m31_print_settings s
   WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id) THEN RAISE EXCEPTION 'm31_settings_version_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m31_print_settings_guard BEFORE INSERT ON medicuria_operations.m31_print_settings FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_print_settings_guard();
CREATE FUNCTION medicuria_operations.m31_signing_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.settings_version<>1+(SELECT COALESCE(max(s.settings_version),0) FROM medicuria_operations.m31_signing_settings s
   WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id) THEN RAISE EXCEPTION 'm31_settings_version_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.settings->'documentRules') x WHERE (x->>'countersignatures')::int NOT BETWEEN 0 AND 5 OR x->>'countersignatures' IS NULL) THEN
  RAISE EXCEPTION 'm31_settings_countersignatures_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m31_signing_settings_guard BEFORE INSERT ON medicuria_operations.m31_signing_settings FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_signing_settings_guard();
DO $t$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['m31_signing_settings','m31_signing_settings_decisions','m31_print_settings'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation()',rel||'_append_only',rel);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_operations.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',rel);
 END LOOP;
END $t$;
-- Countersignatures a signed document needs before its counted print, by the approved settings: the rule of its template, else the rule without a template, else none.
CREATE FUNCTION medicuria_operations.m31_countersignatures_needed(cell uuid,facility uuid,template text) RETURNS integer LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT (x->>'countersignatures')::int FROM (SELECT s.settings FROM medicuria_operations.m31_signing_settings s
   JOIN medicuria_operations.m31_signing_settings_decisions d USING(cell_id,facility_id,settings_version) WHERE s.cell_id=cell AND s.facility_id=facility AND d.approved
   ORDER BY s.settings_version DESC LIMIT 1) l,jsonb_array_elements(l.settings->'documentRules') x WHERE x->>'templateRef'=template OR x->>'templateRef' IS NULL
  ORDER BY (x->>'templateRef' IS NULL) LIMIT 1),0)
$f$;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
