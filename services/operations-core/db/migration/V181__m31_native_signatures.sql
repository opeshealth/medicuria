-- Decision 23: a signature provider inside the hospital's own installation. Each signer has an Ed25519 key pair whose private half is stored
-- only AES-256-GCM wrapped under a key mounted from the hospital's secret store; this database never sees either key in clear. A second
-- person activates a key. A signature covers a canonical text that names the stored content by SHA-256. Signatures and their revocations
-- are append-only. Additive: no existing row or table changes, and externally verified evidence keeps working beside it.
BEGIN;
CREATE TABLE medicuria_operations.m31_signer_credentials(
 credential_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 signer_id uuid NOT NULL,
 public_key bytea NOT NULL CHECK(octet_length(public_key)=44),
 wrapped_key bytea NOT NULL CHECK(octet_length(wrapped_key) BETWEEN 49 AND 256),
 wrap_iv bytea NOT NULL CHECK(octet_length(wrap_iv)=12),
 kek_id varchar(80) NOT NULL CHECK(kek_id ~ '^[A-Za-z0-9._-]{1,80}$'),
 status varchar(10) NOT NULL DEFAULT 'REQUESTED' CHECK(status IN('REQUESTED','ACTIVE','REJECTED','REVOKED')),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,
 decided_at timestamptz,
 valid_until timestamptz,
 revoked_by uuid,
 revoked_at timestamptz,
 revoke_reason varchar(40) CHECK(revoke_reason IN('SIGNER_LEFT','REPLACED','PRIVILEGE_ENDED','KEY_COMPROMISE')),
 UNIQUE(cell_id,facility_id,credential_id),
 CONSTRAINT m31_credential_shape CHECK(
  (status='REQUESTED' AND decided_by IS NULL AND decided_at IS NULL AND valid_until IS NULL AND revoked_at IS NULL) OR
  (status='REJECTED' AND decided_by IS NOT NULL AND decided_at IS NOT NULL AND valid_until IS NULL AND revoked_at IS NULL) OR
  (status='ACTIVE' AND decided_by IS NOT NULL AND decided_at IS NOT NULL AND valid_until IS NOT NULL AND revoked_at IS NULL) OR
  (status='REVOKED' AND decided_by IS NOT NULL AND decided_at IS NOT NULL AND valid_until IS NOT NULL AND revoked_at IS NOT NULL)),
 CONSTRAINT m31_credential_revocation CHECK((revoked_at IS NULL)=(revoked_by IS NULL) AND (revoked_at IS NULL)=(revoke_reason IS NULL)),
 CONSTRAINT m31_credential_second_person CHECK(decided_by IS NULL OR decided_by<>signer_id),
 CONSTRAINT m31_credential_at_most_a_year CHECK(valid_until IS NULL OR (valid_until>decided_at AND valid_until<=decided_at+interval '366 days'))
);
CREATE UNIQUE INDEX m31_one_open_credential ON medicuria_operations.m31_signer_credentials(cell_id,facility_id,signer_id) WHERE status IN('REQUESTED','ACTIVE');
-- ACTIVE to REVOKED with KEY_COMPROMISE is also reachable after another revocation, because a leak may be found later.
CREATE FUNCTION medicuria_operations.m31_credential_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'REQUESTED' THEN RAISE EXCEPTION 'm31_credential_starts_requested' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.credential_id,NEW.cell_id,NEW.facility_id,NEW.signer_id,NEW.public_key,NEW.requested_at,NEW.wrapped_key,NEW.wrap_iv,NEW.kek_id)
   IS DISTINCT FROM (OLD.credential_id,OLD.cell_id,OLD.facility_id,OLD.signer_id,OLD.public_key,OLD.requested_at,OLD.wrapped_key,OLD.wrap_iv,OLD.kek_id)
  OR NOT((OLD.status='REQUESTED' AND NEW.status IN('ACTIVE','REJECTED')) OR (OLD.status='ACTIVE' AND NEW.status='REVOKED')
   OR (OLD.status='REVOKED' AND NEW.status='REVOKED' AND OLD.revoke_reason<>'KEY_COMPROMISE' AND NEW.revoke_reason='KEY_COMPROMISE'))
  OR (OLD.decided_by IS NOT NULL AND (NEW.decided_by,NEW.decided_at,NEW.valid_until) IS DISTINCT FROM (OLD.decided_by,OLD.decided_at,OLD.valid_until)) THEN
  RAISE EXCEPTION 'm31_credential_transition_denied' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m31_signer_credentials_guard BEFORE INSERT OR UPDATE ON medicuria_operations.m31_signer_credentials
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_credential_guard();

CREATE TABLE medicuria_operations.m31_signatures(
 signature_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 subject_type varchar(24) NOT NULL CHECK(subject_type IN('M31_DOCUMENT','M14_OPERATIVE_SUMMARY')),
 subject_id uuid NOT NULL,
 subject_version bigint NOT NULL CHECK(subject_version>=1),
 signature_role varchar(12) NOT NULL CHECK(signature_role IN('AUTHOR','COUNTERSIGN')),
 content_digest char(64) NOT NULL CHECK(content_digest ~ '^[0-9a-f]{64}$'),
 signed_payload text NOT NULL CHECK(octet_length(signed_payload) BETWEEN 1 AND 2000),
 signature bytea NOT NULL CHECK(octet_length(signature)=64),
 credential_id uuid NOT NULL,
 signer_id uuid NOT NULL,
 privilege_code varchar(64) NOT NULL,
 signed_at timestamptz NOT NULL,
 command_id uuid NOT NULL,
 UNIQUE(cell_id,facility_id,signature_id),
 UNIQUE(cell_id,facility_id,subject_type,subject_id,subject_version,signer_id),
 FOREIGN KEY(cell_id,facility_id,credential_id) REFERENCES medicuria_operations.m31_signer_credentials(cell_id,facility_id,credential_id)
);
CREATE UNIQUE INDEX m31_one_author_signature ON medicuria_operations.m31_signatures(cell_id,facility_id,subject_type,subject_id,subject_version) WHERE signature_role='AUTHOR';
-- What is signed must exist, unchanged, when the signature is stored. V182 adds the operative summary to this same function.
CREATE FUNCTION medicuria_operations.m31_signature_subject_ok(s medicuria_operations.m31_signatures) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT s.subject_type='M31_DOCUMENT' AND CASE s.signature_role
  WHEN 'AUTHOR' THEN EXISTS(SELECT 1 FROM medicuria_operations.items i JOIN medicuria_operations.document_renditions r ON r.cell_id=i.cell_id
    AND r.facility_id=i.facility_id AND r.item_id=i.id AND r.content_digest=s.content_digest WHERE i.cell_id=s.cell_id AND i.facility_id=s.facility_id
    AND i.id=s.subject_id AND i.module_id='M31' AND i.record_type='DOCUMENT' AND i.status IN('DOCUMENT_DRAFT','DOCUMENT_AMENDED')
    AND i.version+1=s.subject_version AND i.fields->>'contentDigest'=s.content_digest)
  ELSE EXISTS(SELECT 1 FROM medicuria_operations.items i JOIN medicuria_operations.document_versions v ON v.cell_id=i.cell_id AND v.facility_id=i.facility_id
    AND v.item_id=i.id WHERE i.cell_id=s.cell_id AND i.facility_id=s.facility_id AND i.id=s.subject_id AND i.status='DOCUMENT_SIGNED'
    AND v.document_version=s.subject_version AND v.disposition IN('SIGNED','RESIGNED') AND v.content_digest=s.content_digest AND v.actor_id<>s.signer_id
    AND NOT EXISTS(SELECT 1 FROM medicuria_operations.document_versions l WHERE l.cell_id=v.cell_id AND l.facility_id=v.facility_id AND l.item_id=v.item_id
     AND l.document_version>v.document_version)) END
$f$;
CREATE FUNCTION medicuria_operations.m31_signature_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 -- the caller holds the row lock, so a revocation of the key waits for this signature or this signature sees the revocation
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m31_signer_credentials c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id
   AND c.credential_id=NEW.credential_id AND c.signer_id=NEW.signer_id AND c.status='ACTIVE' AND c.valid_until>clock_timestamp()) THEN
  RAISE EXCEPTION 'm31_signature_credential_not_active' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF abs(extract(epoch FROM clock_timestamp()-NEW.signed_at))>60 THEN
  RAISE EXCEPTION 'm31_signature_time_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF position('sha256:'||NEW.content_digest IN NEW.signed_payload)=0 OR position('signer:'||NEW.signer_id::text IN NEW.signed_payload)=0
  OR position('id:'||NEW.subject_id::text IN NEW.signed_payload)=0 THEN
  RAISE EXCEPTION 'm31_signature_payload_mismatch' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NOT COALESCE(medicuria_operations.m31_signature_subject_ok(NEW),false) THEN
  RAISE EXCEPTION 'm31_signature_subject_mismatch' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m31_signatures_guard BEFORE INSERT ON medicuria_operations.m31_signatures FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_signature_guard();

CREATE TABLE medicuria_operations.m31_signature_revocations(
 signature_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 revoked_by uuid NOT NULL,
 reason_code varchar(40) NOT NULL CHECK(reason_code IN('SIGNED_IN_ERROR','WRONG_CONTENT','WRONG_PERSON','SIGNER_NOT_AUTHORISED')),
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,signature_id) REFERENCES medicuria_operations.m31_signatures(cell_id,facility_id,signature_id)
);
CREATE TABLE medicuria_operations.m31_signing_commands(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 result jsonb,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id)
);
CREATE TABLE medicuria_operations.m31_signing_audit_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 subject_id uuid NOT NULL,
 action varchar(64) NOT NULL,
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 detail jsonb NOT NULL CHECK(jsonb_typeof(detail)='object'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,event_id)
);
CREATE TABLE medicuria_operations.m31_signing_outbox(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_type varchar(64) NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.m31_signing_audit_events(cell_id,facility_id,event_id)
);
DO $t$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['m31_signer_credentials','m31_signatures','m31_signature_revocations','m31_signing_commands','m31_signing_audit_events','m31_signing_outbox'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE %s ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation()',rel||'_append_only',
   CASE WHEN rel IN('m31_signatures','m31_signature_revocations','m31_signing_audit_events') THEN 'UPDATE OR DELETE' ELSE 'DELETE' END,rel);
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
GRANT UPDATE(status,decided_by,decided_at,valid_until,revoked_by,revoked_at,revoke_reason) ON medicuria_operations.m31_signer_credentials TO medicuria_operations_runtime;
GRANT UPDATE(result) ON medicuria_operations.m31_signing_commands TO medicuria_operations_runtime;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
