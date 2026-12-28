-- M24 V1568 (additive): a department may have a French name of its own. NULL: none given; pages then use the name they know for it, else the name itself.
-- Apply before the HR service of the same release; the earlier service ignores the column. Undo: U1568.
BEGIN;
SET LOCAL lock_timeout='15s';
ALTER TABLE medicuria_hr.departments ADD COLUMN name_fr varchar(120) CHECK(name_fr IS NULL OR length(btrim(name_fr))>0);
COMMIT;
