-- Undo of V1547. Put the earlier HR service back first: the new one writes a notice with each decision. Only notices are lost, never a decision.
BEGIN;
DROP FUNCTION IF EXISTS medicuria_hr.decision_notices_due(int);
DROP TABLE IF EXISTS medicuria_hr.decision_notices;
COMMIT;
