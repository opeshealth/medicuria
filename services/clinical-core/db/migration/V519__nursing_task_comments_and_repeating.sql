-- V519: drawn task comments and repeating tasks (2-doctor.html task drawer "Comments", new-task
-- "How often / First time / Number of times", "Stop repeating"). Comments are COMMENT events carrying a
-- note on the append-only event log; repeating tasks form a series (series_id = first task) whose next
-- occurrence is created in the same transaction that performs the previous one.
BEGIN;

ALTER TABLE nursing_tasks ADD COLUMN series_id uuid;
ALTER TABLE nursing_tasks ADD COLUMN repeat_interval_code varchar(10)
 CHECK(repeat_interval_code IS NULL OR repeat_interval_code IN('DAILY','WEEKLY'));
ALTER TABLE nursing_tasks ADD COLUMN repeat_total integer
 CHECK(repeat_total IS NULL OR (repeat_total>=1 AND repeat_total<=366));
ALTER TABLE nursing_tasks ADD COLUMN repeat_index integer NOT NULL DEFAULT 1 CHECK(repeat_index>=1);
ALTER TABLE nursing_tasks ADD COLUMN repeat_stopped boolean NOT NULL DEFAULT false;
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_repeat_shape_ck CHECK(
 (repeat_interval_code IS NULL) = (repeat_total IS NULL)
 AND (repeat_interval_code IS NULL OR repeat_index<=repeat_total));
CREATE INDEX nursing_tasks_series_idx ON nursing_tasks(tenant_id,facility_id,series_id,repeat_index) WHERE series_id IS NOT NULL;

ALTER TABLE nursing_task_events ADD COLUMN note varchar(1000);

COMMIT;
