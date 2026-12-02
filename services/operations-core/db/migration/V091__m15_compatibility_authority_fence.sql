-- M15 V091: order compatibility-authority changes against issue and administration. Apply after V090 as migration owner.
-- The runtime re-reads the reserved grouping, crossmatch and policy rows when it issues a unit and when it starts a
-- transfusion. It holds only SELECT on those authority tables, so it cannot lock the rows it relied on. As in V006 (M27),
-- both sides take one transaction-scoped advisory lock per authority row instead: the runtime shared, a change exclusive.
-- A change already in progress is therefore resolved before the runtime decides, and a later one waits for that decision.
-- No clinical rule, validity period, grant or row value is added or changed here.
BEGIN;
CREATE FUNCTION synqoria_operations.blood_compat_authority_fence()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fence$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(to_jsonb(OLD)->>TG_ARGV[0],15));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $fence$;
REVOKE ALL ON FUNCTION synqoria_operations.blood_compat_authority_fence() FROM PUBLIC;
CREATE TRIGGER blood_patient_evidence_fence BEFORE UPDATE OR DELETE ON synqoria_operations.blood_patient_evidence
 FOR EACH ROW EXECUTE FUNCTION synqoria_operations.blood_compat_authority_fence('evidence_id');
CREATE TRIGGER blood_compat_policy_fence BEFORE UPDATE OR DELETE ON synqoria_operations.blood_compat_policy
 FOR EACH ROW EXECUTE FUNCTION synqoria_operations.blood_compat_authority_fence('policy_id');
COMMIT;
