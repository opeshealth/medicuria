-- MEDICURIA M13 V1573 (additive) - the prescriber is told when the pharmacy refuses a prescription (HND-02).
-- told_attempt: the attempt (feed_deliveries.attempts) whose refusal the prescriber was told about. "Send again" makes a new attempt, so a second
-- refusal is told again and the same one never twice. Refusals from before this change count as told: nobody gets old messages in one go.
-- No new grant: R002's grants and scope policy cover the whole table. Undo: U1573; an older service does not read the column.
BEGIN;
ALTER TABLE medicuria_pharmacy.feed_deliveries ADD COLUMN told_attempt integer CHECK (told_attempt IS NULL OR told_attempt >= 0);
UPDATE medicuria_pharmacy.feed_deliveries SET told_attempt = attempts WHERE status = 'BLOCKED';
CREATE INDEX feed_deliveries_untold_idx ON medicuria_pharmacy.feed_deliveries(cell_id, facility_id, occurred_at) WHERE kind = 'ORDER' AND status = 'BLOCKED' AND told_attempt IS DISTINCT FROM attempts;
COMMIT;
