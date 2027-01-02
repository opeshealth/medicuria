-- M24 U1591 - takes V1591 back. Run by a person, never by the migrator, after the earlier HR service runs again. The names of who sent a
-- settlement back are lost from the row; the audit trail keeps them (aggregate SETTLEMENT, action SEND_BACK).
-- The migrator's list still names V1591 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='15s';
DROP TRIGGER settlement_names_who_sent_back ON medicuria_hr.final_settlements;
DROP FUNCTION medicuria_hr.settlement_sent_back();
ALTER TABLE medicuria_hr.final_settlements DROP COLUMN sent_back_by, DROP COLUMN sent_back_at;
COMMIT;
