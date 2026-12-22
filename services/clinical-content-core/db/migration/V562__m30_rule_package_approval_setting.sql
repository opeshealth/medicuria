-- V562 - M30: who may write and approve the prescribing rule package is a hospital setting (owner decision, 22 December 2026). Additive. Apply after V004,
-- and before the service build that uses it. Nothing here approves anything, and the guards of V001 stay exactly as they are: the author, the clinical
-- reviewer and the policy reviewer are three different people in both modes.
--   THREE_JOBS (default)  a pharmacist writes and validates, the head pharmacist does the policy review, the medical director does the clinical review.
--   MEDICAL_DIRECTORS     only people who hold the full rights (the medical director's job) write and review.
BEGIN;
ALTER TABLE medicuria_content.governance_settings
 ADD COLUMN rule_package_approval varchar(20) NOT NULL DEFAULT 'THREE_JOBS'
  CONSTRAINT governance_settings_rule_package_approval CHECK(rule_package_approval IN('THREE_JOBS','MEDICAL_DIRECTORS'));

-- The right each step was taken with is stamped on its row, so the database checks the mode as well as the service. FULL is also what an earlier build
-- of the service writes, and it accepts the full rights only.
ALTER TABLE medicuria_content.rule_packages   ADD COLUMN right_used varchar(6) NOT NULL DEFAULT 'FULL' CONSTRAINT rule_packages_right_used   CHECK(right_used IN('FULL','SHARED'));
ALTER TABLE medicuria_content.validation_runs ADD COLUMN right_used varchar(6) NOT NULL DEFAULT 'FULL' CONSTRAINT validation_runs_right_used CHECK(right_used IN('FULL','SHARED'));
ALTER TABLE medicuria_content.approvals       ADD COLUMN right_used varchar(6) NOT NULL DEFAULT 'FULL'
 CONSTRAINT approvals_right_used CHECK(right_used='FULL' OR (right_used='SHARED' AND role='POLICY')); -- the clinical review is never shared

CREATE FUNCTION medicuria_content.rule_package_right_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE mode text;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.right_used IS DISTINCT FROM OLD.right_used THEN
   RAISE EXCEPTION 'm30_immutable_record: the right used is kept as recorded' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.right_used='SHARED' THEN
  SELECT s.rule_package_approval INTO mode FROM medicuria_content.governance_settings s
   WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id ORDER BY s.revision DESC LIMIT 1;
  IF coalesce(mode,'THREE_JOBS')<>'THREE_JOBS' THEN
   RAISE EXCEPTION 'm30_shared_right_off: this hospital keeps the rule package with the medical directors' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION medicuria_content.rule_package_right_guard() FROM PUBLIC;
CREATE TRIGGER rule_packages_right_guard BEFORE INSERT OR UPDATE ON medicuria_content.rule_packages FOR EACH ROW EXECUTE FUNCTION medicuria_content.rule_package_right_guard();
CREATE TRIGGER validation_runs_right_guard BEFORE INSERT OR UPDATE ON medicuria_content.validation_runs FOR EACH ROW EXECUTE FUNCTION medicuria_content.rule_package_right_guard();
CREATE TRIGGER approvals_right_guard BEFORE INSERT OR UPDATE ON medicuria_content.approvals FOR EACH ROW EXECUTE FUNCTION medicuria_content.rule_package_right_guard();
COMMIT;
