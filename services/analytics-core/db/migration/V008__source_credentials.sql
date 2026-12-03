-- M28: each approved source has its own short-lived feed credentials. Only their SHA-256 is stored.
-- A credential exists only for a VERIFIED source. Suspending the source revokes every credential in the same transaction.
CREATE TABLE medicuria_analytics.source_credentials(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, source_id uuid NOT NULL,
 secret_hash char(64) NOT NULL CHECK(secret_hash ~ '^[0-9a-f]{64}$'),
 issued_to uuid NOT NULL, issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz,
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,source_id,secret_hash),
 FOREIGN KEY(cell_id,facility_id,source_id) REFERENCES medicuria_analytics.sources(cell_id,facility_id,id),
 CONSTRAINT credential_short_lived CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '1 hour'));

CREATE FUNCTION medicuria_analytics.protect_source_credential() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.revoked_at IS NOT NULL OR NOT EXISTS(SELECT 1 FROM medicuria_analytics.sources s
    WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.id=NEW.source_id AND s.status='VERIFIED')
  THEN RAISE EXCEPTION 'm28_source_not_verified: no credential for this source' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='DELETE' OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR to_jsonb(NEW)-'revoked_at' IS DISTINCT FROM to_jsonb(OLD)-'revoked_at'
 THEN RAISE EXCEPTION 'm28_immutable_record: a credential can only be revoked' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER source_credentials_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_analytics.source_credentials
 FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.protect_source_credential();
CREATE TRIGGER source_credentials_no_truncate BEFORE TRUNCATE ON medicuria_analytics.source_credentials
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.forbid_mutation();

-- PENDING -> VERIFIED or SUSPENDED (rejected); VERIFIED -> SUSPENDED; SUSPENDED -> PENDING, which needs a fresh independent approval.
CREATE FUNCTION medicuria_analytics.protect_source() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF NEW.id<>OLD.id OR NEW.source_key<>OLD.source_key OR NEW.domain<>OLD.domain THEN
  RAISE EXCEPTION 'm28_immutable_record: source identity is fixed' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='PENDING' AND NEW.status IN ('VERIFIED','SUSPENDED')) OR (OLD.status='VERIFIED' AND NEW.status='SUSPENDED')
   OR (OLD.status='SUSPENDED' AND NEW.status='PENDING' AND NEW.verified_by IS NULL AND NEW.verified_at IS NULL)) THEN
  RAISE EXCEPTION 'm28_invalid_transition: % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NOT (OLD.status='SUSPENDED' AND NEW.status='PENDING')
   AND to_jsonb(NEW)-'status'-'verified_by'-'verified_at'-'version' IS DISTINCT FROM to_jsonb(OLD)-'status'-'verified_by'-'verified_at'-'version' THEN
  RAISE EXCEPTION 'm28_immutable_record: a contract changes only with a new submission' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER sources_protect BEFORE UPDATE ON medicuria_analytics.sources FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.protect_source();
CREATE FUNCTION medicuria_analytics.revoke_source_credentials() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 UPDATE medicuria_analytics.source_credentials SET revoked_at=clock_timestamp()
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND source_id=NEW.id AND revoked_at IS NULL;
 RETURN NULL;
END $t$;
CREATE TRIGGER sources_revoke_credentials AFTER UPDATE ON medicuria_analytics.sources FOR EACH ROW
 WHEN (OLD.status='VERIFIED' AND NEW.status<>'VERIFIED') EXECUTE FUNCTION medicuria_analytics.revoke_source_credentials();

GRANT SELECT,INSERT,UPDATE ON medicuria_analytics.source_credentials TO medicuria_analytics_runtime;
ALTER TABLE medicuria_analytics.source_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_analytics.source_credentials FORCE ROW LEVEL SECURITY;
CREATE POLICY analytics_scoped_access ON medicuria_analytics.source_credentials FOR ALL TO medicuria_analytics_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);

-- How the feed worker of one facility works. No row means the documented defaults (30 s, 5 min, 200 events, 100 pages). Every change is audited with its values.
CREATE TABLE medicuria_analytics.feed_settings(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 run_interval_seconds int NOT NULL DEFAULT 30 CHECK(run_interval_seconds BETWEEN 10 AND 3600),
 overlap_minutes int NOT NULL DEFAULT 5 CHECK(overlap_minutes BETWEEN 1 AND 1440),
 batch_size int NOT NULL DEFAULT 200 CHECK(batch_size BETWEEN 1 AND 500),
 max_pages int NOT NULL DEFAULT 100 CHECK(max_pages BETWEEN 1 AND 1000),
 version bigint NOT NULL CHECK(version>=1), updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id));
GRANT SELECT,INSERT,UPDATE ON medicuria_analytics.feed_settings TO medicuria_analytics_runtime;
ALTER TABLE medicuria_analytics.feed_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_analytics.feed_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY analytics_scoped_access ON medicuria_analytics.feed_settings FOR ALL TO medicuria_analytics_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
SELECT medicuria_analytics_fence.m39_attach_cell_write_fence();
