-- MEDICURIA V011 (M26): a tray the nurse confirmed can be recorded as back in the kitchen.
-- Until now the confirmation (who, when) was only allowed while the tray was ACKNOWLEDGED, so its return was refused. The confirmation stays on
-- the returned tray, and trays_protect (V001) still refuses any change of it. A tray in any other state carries no confirmation, as before.
-- To take it back by hand: put the V001 check back as NOT VALID (rows returned after a confirmation would not meet it), after the earlier service runs.
-- No stored row changes. The earlier service keeps working: it never writes the new combination.
BEGIN;
ALTER TABLE medicuria_nutrition.trays
 DROP CONSTRAINT ack_has_evidence,
 ADD CONSTRAINT ack_has_evidence CHECK(CASE WHEN status='RETURNED' THEN (acknowledged_by IS NULL)=(acknowledged_at IS NULL)
  ELSE (status='ACKNOWLEDGED')=(acknowledged_by IS NOT NULL AND acknowledged_at IS NOT NULL) END);
COMMIT;
