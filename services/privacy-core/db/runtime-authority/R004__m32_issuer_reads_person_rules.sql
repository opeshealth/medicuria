-- MEDICURIA M32 R004 (runtime-authority overlay, NOT a schema migration) - the evidence issuer login may read the hospital's second-person rules (V013).
-- Apply AFTER the V-migrations and the earlier R overlays, as the migration owner. Without it the issuer cannot decide a request or a rule and fails closed.
-- It reads only, and only the rules of the hospital named in its transaction. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_privacy_evidence_issuer') THEN
  RAISE EXCEPTION 'provision medicuria_privacy_evidence_issuer before applying R004';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m32_issuer_reads_rules ON medicuria_privacy.person_rule_changes;
CREATE POLICY m32_issuer_reads_rules ON medicuria_privacy.person_rule_changes FOR SELECT TO medicuria_privacy_evidence_issuer
 USING (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT ON medicuria_privacy.person_rule_changes TO medicuria_privacy_evidence_issuer;
GRANT EXECUTE ON FUNCTION medicuria_privacy.person_rule_off(uuid,uuid,text) TO medicuria_privacy_evidence_issuer;
COMMIT;
