BEGIN;
-- Commission each owner login separately. The clinician and web roles cannot issue evidence.
CREATE TABLE medicuria_specialty.correlation_issuers (
  principal regrole PRIMARY KEY,
  principal_name name NOT NULL UNIQUE,
  cell_id uuid NOT NULL, facility_id uuid NOT NULL,
  owner_module varchar(3) NOT NULL CHECK (owner_module ~ '^M[0-9]{2}$' AND owner_module <> 'M17'),
  enabled boolean NOT NULL DEFAULT false,
  CHECK (principal_name <> 'medicuria_specialty_runtime')
);
ALTER TABLE medicuria_specialty.correlation_issuers ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.correlation_issuers FORCE ROW LEVEL SECURITY;
CREATE POLICY issuer_self ON medicuria_specialty.correlation_issuers FOR SELECT
  USING (principal_name = session_user AND principal = session_user::regrole);
CREATE POLICY issuer_scope ON medicuria_specialty.correlation_issuers FOR SELECT TO medicuria_specialty_runtime
  USING (cell_id::text=current_setting('medicuria.cell',true)
     AND facility_id::text=current_setting('medicuria.facility',true));
CREATE POLICY commission ON medicuria_specialty.correlation_issuers
  USING (current_user=pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='medicuria_specialty.correlation_issuers'::regclass)))
  WITH CHECK (current_user=pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='medicuria_specialty.correlation_issuers'::regclass)));

CREATE TABLE medicuria_specialty.record_correlations (
  proof_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cell_id uuid NOT NULL, facility_id uuid NOT NULL, patient_ref uuid NOT NULL, episode_id uuid,
  owner_module varchar(3) NOT NULL, link_kind varchar(10) NOT NULL CHECK (link_kind IN ('ORDER','RESULT','REFERRAL')),
  external_ref uuid NOT NULL, source_revision bigint NOT NULL CHECK (source_revision>0),
  issued_by regrole NOT NULL DEFAULT session_user::regrole,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  confirmed boolean NOT NULL DEFAULT true,
  expires_at timestamptz NOT NULL,
  UNIQUE(cell_id,facility_id,owner_module,link_kind,external_ref,source_revision),
  CHECK (expires_at > issued_at AND expires_at <= issued_at + interval '5 minutes'),
  CHECK (episode_id IS NOT NULL OR (link_kind='REFERRAL' AND owner_module='M16'))
);
CREATE INDEX m17_correlation_lookup ON medicuria_specialty.record_correlations
  (cell_id,facility_id,patient_ref,owner_module,external_ref,link_kind,episode_id,issued_at DESC);
ALTER TABLE medicuria_specialty.record_correlations ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.record_correlations FORCE ROW LEVEL SECURITY;
CREATE POLICY record_issue ON medicuria_specialty.record_correlations FOR INSERT WITH CHECK (
  issued_by=session_user::regrole AND EXISTS (SELECT FROM medicuria_specialty.correlation_issuers i
    WHERE i.principal=session_user::regrole AND i.principal_name=session_user AND i.enabled
      AND i.owner_module=record_correlations.owner_module AND i.cell_id=record_correlations.cell_id
      AND i.facility_id=record_correlations.facility_id));
CREATE POLICY record_read ON medicuria_specialty.record_correlations FOR SELECT TO medicuria_specialty_runtime
  USING (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
CREATE TRIGGER m17_correlation_immutable BEFORE UPDATE OR DELETE ON medicuria_specialty.record_correlations
  FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.immutable();
GRANT SELECT ON medicuria_specialty.correlation_issuers,medicuria_specialty.record_correlations TO medicuria_specialty_runtime;

CREATE FUNCTION medicuria_specialty.lock_issued_correlation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('/',NEW.cell_id,NEW.facility_id,NEW.owner_module,NEW.link_kind,NEW.external_ref),17));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION medicuria_specialty.lock_issued_correlation() FROM PUBLIC;
CREATE TRIGGER m17_serialize_owner_issue BEFORE INSERT ON medicuria_specialty.record_correlations
  FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.lock_issued_correlation();

-- Null identifies a historical link whose owner never attested it.
ALTER TABLE medicuria_specialty.order_links ADD COLUMN owner_proof uuid REFERENCES medicuria_specialty.record_correlations(proof_id);
ALTER TABLE medicuria_specialty.episodes ADD COLUMN referral_proof uuid REFERENCES medicuria_specialty.record_correlations(proof_id);
-- A cancelled enrolment (entered in error) releases its referral. Every other status keeps it.
CREATE UNIQUE INDEX m17_enrolment_referral_once ON medicuria_specialty.episodes(cell_id,facility_id,referral_ref)
  WHERE referral_proof IS NOT NULL AND status<>'CANCELLED';
CREATE FUNCTION medicuria_specialty.require_owner_proof() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE patient uuid; episode uuid; owner_code text; kind text; reference uuid; proof uuid;
BEGIN
  IF TG_TABLE_NAME='episodes' THEN
    IF TG_OP='UPDATE' THEN
      IF NEW.referral_proof IS DISTINCT FROM OLD.referral_proof THEN RAISE EXCEPTION 'referral evidence immutable' USING ERRCODE='23514'; END IF;
      RETURN NEW;
    END IF;
    NEW.referral_proof:=NULL;
    IF NEW.referral_ref IS NULL THEN RETURN NEW; END IF;
    patient:=NEW.patient_ref; owner_code:='M16'; kind:='REFERRAL'; reference:=NEW.referral_ref;
  ELSE
    episode:=NEW.episode_id; owner_code:=NEW.owner_module; kind:=NEW.link_kind; reference:=NEW.external_ref;
    SELECT e.patient_ref INTO patient FROM medicuria_specialty.episodes e
      WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.id=episode;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('/',NEW.cell_id,NEW.facility_id,owner_code,kind,reference),17));
  SELECT p.proof_id INTO proof FROM medicuria_specialty.record_correlations p
    JOIN medicuria_specialty.correlation_issuers i ON i.principal=p.issued_by AND i.enabled
      AND i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.owner_module=p.owner_module
    JOIN pg_roles r ON r.oid=i.principal AND r.rolname=i.principal_name AND r.rolcanlogin
    WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.patient_ref=patient
      AND p.episode_id IS NOT DISTINCT FROM episode AND p.link_kind=kind AND p.owner_module=owner_code
      AND p.external_ref=reference AND p.confirmed
      AND NOT EXISTS (SELECT FROM medicuria_specialty.record_correlations newer
        WHERE newer.cell_id=p.cell_id AND newer.facility_id=p.facility_id AND newer.owner_module=p.owner_module
          AND newer.link_kind=p.link_kind AND newer.external_ref=p.external_ref AND newer.source_revision>p.source_revision)
      AND p.issued_at<=clock_timestamp() AND p.expires_at>clock_timestamp()
    ORDER BY p.issued_at DESC,p.proof_id LIMIT 1;
  IF proof IS NULL THEN RAISE EXCEPTION 'record_owner_unverified' USING ERRCODE='P1701'; END IF;
  IF TG_TABLE_NAME='episodes' THEN NEW.referral_proof:=proof; ELSE NEW.owner_proof:=proof; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION medicuria_specialty.require_owner_proof() FROM PUBLIC;
CREATE TRIGGER m17_order_link_owner BEFORE INSERT ON medicuria_specialty.order_links
  FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.require_owner_proof();
CREATE TRIGGER m17_enrolment_referral_owner BEFORE INSERT OR UPDATE OF referral_proof ON medicuria_specialty.episodes
  FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.require_owner_proof();
COMMIT;
