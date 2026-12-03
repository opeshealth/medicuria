-- MEDICURIA V195 (M29 only, additive): shared facility profile with no other owner (hospital name, print identity, currency, language, date display).
-- The facility time zone stays in medicuria_schedule.facility_settings (M02) and is never copied here.
-- Every change is a new immutable version. The table ships EMPTY: no hospital name, currency or contact is invented.
-- facility_profile_audit is written by trigger in the same transaction and is pulled into M34 by the audit relay.
BEGIN;
CREATE TABLE medicuria_operations.facility_profile_versions(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK(version>=1),
 hospital_name varchar(160) NOT NULL CHECK(char_length(btrim(hospital_name)) BETWEEN 2 AND 160),
 default_currency char(3) NOT NULL CHECK(default_currency ~ '^[A-Z]{3}$'),
 default_language char(2) NOT NULL CHECK(default_language IN('en','fr')),
 date_format varchar(10) NOT NULL CHECK(date_format IN('DD/MM/YYYY','MM/DD/YYYY','YYYY-MM-DD')),
 time_format char(3) NOT NULL CHECK(time_format IN('24H','12H')),
 address varchar(400) CHECK(address IS NULL OR char_length(btrim(address))>=3),
 phone varchar(40) CHECK(phone IS NULL OR phone ~ '^[+0-9][0-9 ().-]{4,39}$'),
 email varchar(160) CHECK(email IS NULL OR email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
 logo_media_type varchar(10) CHECK(logo_media_type IS NULL OR logo_media_type IN('image/png','image/jpeg')),
 logo_base64 varchar(24000) CHECK(logo_base64 IS NULL OR logo_base64 ~ '^[A-Za-z0-9+/]+={0,2}$'),
 change_reason varchar(200) NOT NULL CHECK(char_length(btrim(change_reason)) BETWEEN 3 AND 200),
 command_id uuid NOT NULL,
 request_digest char(64) NOT NULL CHECK(request_digest ~ '^[0-9a-f]{64}$'),
 changed_fields text[] NOT NULL CHECK(cardinality(changed_fields)>=1),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version),
 UNIQUE(cell_id,facility_id,changed_by,command_id),
 CONSTRAINT facility_profile_logo_pair CHECK((logo_media_type IS NULL)=(logo_base64 IS NULL))
);
CREATE TABLE medicuria_operations.facility_profile_audit(
 audit_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, version bigint NOT NULL,
 event varchar(40) NOT NULL CHECK(event='FACILITY_PROFILE_CHANGED'),
 changed_fields text[] NOT NULL,
 content_digest char(64) NOT NULL,
 reason varchar(200) NOT NULL,
 command_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,version),
 FOREIGN KEY(cell_id,facility_id,version) REFERENCES medicuria_operations.facility_profile_versions(cell_id,facility_id,version)
);
CREATE FUNCTION medicuria_operations.m29_profile_next_version() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>(SELECT COALESCE(max(version),0)+1 FROM medicuria_operations.facility_profile_versions WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id) THEN
  RAISE EXCEPTION 'facility_profile_version_gap' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_operations.m29_profile_audited() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 INSERT INTO medicuria_operations.facility_profile_audit(audit_id,cell_id,facility_id,version,event,changed_fields,content_digest,reason,command_id,actor_id)
 VALUES(gen_random_uuid(),NEW.cell_id,NEW.facility_id,NEW.version,'FACILITY_PROFILE_CHANGED',NEW.changed_fields,NEW.request_digest,NEW.change_reason,NEW.command_id,NEW.changed_by);
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_operations.m29_profile_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'facility_profile_history_immutable' USING ERRCODE='23000'; END $f$;
CREATE TRIGGER m29_profile_next_version BEFORE INSERT ON medicuria_operations.facility_profile_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m29_profile_next_version();
CREATE TRIGGER m29_profile_audited AFTER INSERT ON medicuria_operations.facility_profile_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m29_profile_audited();
CREATE TRIGGER m29_profile_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.facility_profile_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m29_profile_immutable();
CREATE TRIGGER m29_profile_audit_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.facility_profile_audit
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m29_profile_immutable();
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['facility_profile_versions','facility_profile_audit'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY operations_scoped_m29 ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',rel);
 END LOOP;
END $rls$;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
