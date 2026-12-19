-- V600: nursing task rounds (drawn 3-nurse "New task" How often: every 2 / 4 / 8 hours, twice a day; task panel
-- "Skip this round" and "Every round"). Extends the V519 repeating series:
--  * repeat_interval_code gains EVERY_2H / EVERY_4H / EVERY_8H / TWICE_DAILY (12-hour gap) next to DAILY / WEEKLY;
--  * a round can be skipped with a reason: the occurrence ends NOT_DONE with the reason, the ledger keeps a
--    ROUND_SKIPPED event with the note, and the next round is created in the same transaction;
--  * the ledger CHECK also accepts COMMENT and REPEAT_STOPPED, which V519 writes but never added to the CHECK.
BEGIN;

ALTER TABLE nursing_tasks ALTER COLUMN repeat_interval_code TYPE varchar(16);
DO $drop$
DECLARE c text;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='nursing_tasks'::regclass AND contype='c'
   AND pg_get_constraintdef(oid) LIKE '%repeat_interval_code%' AND pg_get_constraintdef(oid) LIKE '%DAILY%' AND pg_get_constraintdef(oid) NOT LIKE '%repeat_index%' LOOP
  EXECUTE format('ALTER TABLE nursing_tasks DROP CONSTRAINT %I', c);
 END LOOP;
END
$drop$;
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_repeat_interval_ck
 CHECK (repeat_interval_code IS NULL OR repeat_interval_code IN ('EVERY_2H','EVERY_4H','EVERY_8H','TWICE_DAILY','DAILY','WEEKLY'));

ALTER TABLE nursing_task_events DROP CONSTRAINT IF EXISTS nursing_task_events_type_check;
ALTER TABLE nursing_task_events ADD CONSTRAINT nursing_task_events_type_check
 CHECK (event_type IN ('CREATED','ASSIGNED','REASSIGNED','ACCEPTED','PERFORMED','NOT_DONE','VERIFIED','CANCELLED','ESCALATED','HANDED_OVER',
                       'COMMENT','REPEAT_STOPPED','ROUND_SKIPPED'));
-- a skipped round always carries its reason code
ALTER TABLE nursing_task_events ADD CONSTRAINT nursing_task_events_skip_reason_ck
 CHECK (event_type <> 'ROUND_SKIPPED' OR reason_code IS NOT NULL);

CREATE INDEX IF NOT EXISTS nursing_task_events_skipped_idx ON nursing_task_events(task_id) WHERE event_type='ROUND_SKIPPED';

COMMIT;
