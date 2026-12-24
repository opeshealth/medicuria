-- MEDICURIA M33 additive: approving an access request never takes a person's job away. Apply after workforce_grant_admin_v1.sql and
-- staff_onboarding_v1.sql, as the same owner. Safe to apply again. Undo: undo/U_grant_request_keeps_job_v1.sql.
--
-- decide_grant_request writes the requested rights over the person's one grant, so somebody with a staff account lost the rights of the job and could
-- not sign in any more. Such an approval is refused here; refusing the request stays possible. access_decisions_v1.sql makes the request ADD to the
-- job and marks it (adds_to_job): then this check lets it pass.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_identity.grant_request_keeps_job() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
BEGIN
 IF COALESCE((to_jsonb(NEW)->>'adds_to_job')::boolean,false) THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_identity.staff_account_people p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.subject_id=NEW.actor_id)
  OR EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.actor_id=NEW.actor_id
   AND a.status='ACTIVE' AND a.ends_at>clock_timestamp())
 THEN RAISE EXCEPTION 'PERSON_HAS_A_JOB' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.grant_request_keeps_job() FROM PUBLIC;
DROP TRIGGER IF EXISTS grant_request_keeps_job ON medicuria_identity.grant_requests;
CREATE TRIGGER grant_request_keeps_job BEFORE UPDATE OF status ON medicuria_identity.grant_requests
 FOR EACH ROW WHEN (NEW.status='APPROVED' AND OLD.status='PENDING') EXECUTE FUNCTION medicuria_identity.grant_request_keeps_job();
COMMIT;
