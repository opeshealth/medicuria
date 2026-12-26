-- Undo of V563, by a person, after the earlier content service runs again. It stops when the hospital chose another job than the default:
-- that decision must not be lost.
BEGIN;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_content.governance_settings WHERE governance_decider<>'MEDICAL_DIRECTOR')
  OR EXISTS(SELECT 1 FROM medicuria_content.governance_decisions WHERE decided_as<>'MEDICAL_DIRECTOR') THEN
  RAISE EXCEPTION 'the hospital used this setting: keep V563'; END IF;
END $u$;
DROP TRIGGER governance_decisions_decider_guard ON medicuria_content.governance_decisions;
DROP FUNCTION medicuria_content.governance_decider_guard();
ALTER TABLE medicuria_content.governance_decisions DROP COLUMN decided_as;
ALTER TABLE medicuria_content.governance_settings DROP COLUMN governance_decider;
COMMIT;
