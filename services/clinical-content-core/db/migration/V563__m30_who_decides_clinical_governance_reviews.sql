-- V563 - M30: who decides the clinical governance reviews is a hospital setting. Additive; apply after V562 and before the service build that uses it.
--   MEDICAL_DIRECTOR (default), HOSPITAL_DIRECTOR, or EITHER.
-- Unchanged: the author never decides, another person confirms the reviewer's competence, and no decision opens a module.
-- The job a decision was made for is stamped on its row, and the database checks it. MEDICAL_DIRECTOR is also what an earlier build writes.
BEGIN;
ALTER TABLE medicuria_content.governance_settings
 ADD COLUMN governance_decider varchar(20) NOT NULL DEFAULT 'MEDICAL_DIRECTOR'
  CONSTRAINT governance_settings_decider CHECK(governance_decider IN('MEDICAL_DIRECTOR','HOSPITAL_DIRECTOR','EITHER'));
ALTER TABLE medicuria_content.governance_decisions
 ADD COLUMN decided_as varchar(20) NOT NULL DEFAULT 'MEDICAL_DIRECTOR'
  CONSTRAINT governance_decisions_decided_as CHECK(decided_as IN('MEDICAL_DIRECTOR','HOSPITAL_DIRECTOR'));
CREATE FUNCTION medicuria_content.governance_decider_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE chosen text;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.decided_as IS DISTINCT FROM OLD.decided_as THEN
   RAISE EXCEPTION 'm30_immutable_record: the job a decision was made for is kept as recorded' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 SELECT s.governance_decider INTO chosen FROM medicuria_content.governance_settings s
  WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id ORDER BY s.revision DESC LIMIT 1;
 IF coalesce(chosen,'MEDICAL_DIRECTOR') NOT IN(NEW.decided_as,'EITHER') THEN
  RAISE EXCEPTION 'm30_governance_decider: this hospital chose another job for governance decisions' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION medicuria_content.governance_decider_guard() FROM PUBLIC;
CREATE TRIGGER governance_decisions_decider_guard BEFORE INSERT OR UPDATE ON medicuria_content.governance_decisions FOR EACH ROW EXECUTE FUNCTION medicuria_content.governance_decider_guard();
COMMIT;
