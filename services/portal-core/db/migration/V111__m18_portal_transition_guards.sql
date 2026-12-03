BEGIN;
CREATE FUNCTION medicuria_portal.immutable_audit() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'portal_audit_immutable' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m18_audit_no_rewrite BEFORE UPDATE OR DELETE ON medicuria_portal.audit_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.immutable_audit();
CREATE TRIGGER m18_audit_no_truncate BEFORE TRUNCATE ON medicuria_portal.audit_events
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_portal.immutable_audit();

CREATE FUNCTION medicuria_portal.config_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_config_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.kind,NEW.code,NEW.created_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.kind,OLD.code,OLD.created_by,OLD.created_at)
  OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'portal_config_rebinding_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_config_guard BEFORE UPDATE OR DELETE ON medicuria_portal.config_values
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.config_guard();

CREATE FUNCTION medicuria_portal.account_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_account_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.inviter_id,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.inviter_id,OLD.created_at)
  OR NEW.version<>OLD.version+1
  OR NOT ((OLD.status='INVITED' AND NEW.status IN ('VERIFIED','CLOSED'))
   OR (OLD.status='VERIFIED' AND NEW.status IN ('ACTIVE','CLOSED'))
   OR (OLD.status='ACTIVE' AND NEW.status IN ('SUSPENDED','CLOSED'))
   OR (OLD.status='SUSPENDED' AND NEW.status IN ('ACTIVE','CLOSED')))
  OR (OLD.verified_by IS NOT NULL AND (NEW.verified_by IS DISTINCT FROM OLD.verified_by
      OR NEW.identity_evidence_ref IS DISTINCT FROM OLD.identity_evidence_ref))
  OR (OLD.activated_by IS NOT NULL AND NEW.activated_by IS DISTINCT FROM OLD.activated_by) THEN
  RAISE EXCEPTION 'portal_account_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_account_guard BEFORE UPDATE OR DELETE ON medicuria_portal.accounts
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.account_guard();

CREATE FUNCTION medicuria_portal.grant_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_grant_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.proxy_account_id,NEW.relationship_code,
   NEW.scopes,NEW.evidence_ref,NEW.effective_at,NEW.expires_at,NEW.creator_id,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.proxy_account_id,
   OLD.relationship_code,OLD.scopes,OLD.evidence_ref,OLD.effective_at,OLD.expires_at,OLD.creator_id,OLD.created_at)
  OR NEW.version<>OLD.version+1
  OR NOT ((OLD.status='DRAFT' AND NEW.status IN ('VERIFIED','REVOKED'))
   OR (OLD.status='VERIFIED' AND NEW.status IN ('ACTIVE','REVOKED'))
   OR (OLD.status='ACTIVE' AND NEW.status='REVOKED'))
  OR (OLD.verified_by IS NOT NULL AND (NEW.verified_by IS DISTINCT FROM OLD.verified_by
      OR NEW.verification_ref IS DISTINCT FROM OLD.verification_ref))
  OR (OLD.activated_by IS NOT NULL AND NEW.activated_by IS DISTINCT FROM OLD.activated_by) THEN
  RAISE EXCEPTION 'portal_grant_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_grant_guard BEFORE UPDATE OR DELETE ON medicuria_portal.proxy_grants
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.grant_guard();

CREATE FUNCTION medicuria_portal.release_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_release_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.resource_ref,NEW.requested_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.resource_ref,OLD.requested_by,OLD.created_at)
  OR NEW.version<>OLD.version+1
  OR NOT ((OLD.status='PENDING' AND NEW.status IN ('RELEASED','WITHDRAWN'))
   OR (OLD.status='RELEASED' AND NEW.status='WITHDRAWN'))
  OR (OLD.released_by IS NOT NULL AND NEW.released_by IS DISTINCT FROM OLD.released_by) THEN
  RAISE EXCEPTION 'portal_release_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_release_guard BEFORE UPDATE OR DELETE ON medicuria_portal.result_releases
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.release_guard();

CREATE FUNCTION medicuria_portal.correction_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_correction_no_delete' USING ERRCODE='23514';END IF;
 IF OLD.status<>'OPEN' OR NEW.status NOT IN ('ACCEPTED','DECLINED') OR NEW.version<>OLD.version+1
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.target_ref,NEW.statement_ref,NEW.opened_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.target_ref,OLD.statement_ref,OLD.opened_by,OLD.created_at)
 THEN RAISE EXCEPTION 'portal_correction_transition_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_correction_guard BEFORE UPDATE OR DELETE ON medicuria_portal.correction_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.correction_guard();
COMMIT;
