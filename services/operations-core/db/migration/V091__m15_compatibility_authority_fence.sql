-- M15 V091: order compatibility-authority changes against issue and administration. Apply after V090 as migration owner.
-- The runtime re-reads the reserved policy and the patient's grouping and crossmatch results when it issues a unit and when
-- it starts a transfusion. It holds only SELECT on those authority tables, so it cannot lock the rows it relied on, and no
-- row lock covers a result that is still being recorded. As in V006 (M27), both sides take a transaction-scoped advisory lock
-- instead, one per patient for laboratory results and one per policy row: the runtime shared, a change exclusive.
-- A change already in progress is therefore resolved before the runtime decides, and a later one waits for that decision.
-- Lock order is unit, then patient or policy. The runtime locks the unit first; a new crossmatch locks it through its foreign
-- key, so the INSERT fence is an AFTER trigger: its name sorts after the RI_ConstraintTrigger that takes the unit lock. A feed
-- that replaces a result in one transaction must insert the new row before it revokes the old one, for the same reason.
-- No clinical rule, validity period, grant or row value is added or changed here.
BEGIN;
CREATE FUNCTION medicuria_operations.blood_compat_authority_fence()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fence$
DECLARE k text;
BEGIN
 -- OLD is null on INSERT and NEW is null on DELETE
 FOR k IN SELECT DISTINCT v COLLATE "C" FROM unnest(ARRAY[to_jsonb(OLD)->>TG_ARGV[0],to_jsonb(NEW)->>TG_ARGV[0]]) t(v) WHERE v IS NOT NULL ORDER BY 1 LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(k,15));
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $fence$;
REVOKE ALL ON FUNCTION medicuria_operations.blood_compat_authority_fence() FROM PUBLIC;
CREATE TRIGGER blood_patient_evidence_fence BEFORE UPDATE OR DELETE ON medicuria_operations.blood_patient_evidence
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_compat_authority_fence('patient_ref');
CREATE TRIGGER blood_patient_evidence_fence_new AFTER INSERT ON medicuria_operations.blood_patient_evidence
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_compat_authority_fence('patient_ref');
CREATE TRIGGER blood_compat_policy_fence BEFORE UPDATE OR DELETE ON medicuria_operations.blood_compat_policy
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_compat_authority_fence('policy_id');
COMMIT;
