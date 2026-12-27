-- MEDICURIA V1611 - a backup of this version can be restored (found by the rehearsal of 27 December 2026).
-- V1590 uses these functions in the rules of tables. A restore checks those rules with an empty search path: a function that calls a second one by its short name then does not
-- find it, and the rows of the table are not restored. With its own search path each function finds the other at all times. What the functions answer does not change.
BEGIN;
SET LOCAL lock_timeout = '10s';
ALTER FUNCTION clinical_workflow_rule_protected(text) SET search_path = public, pg_temp;
ALTER FUNCTION clinical_second_person_flag(text) SET search_path = public, pg_temp;
ALTER FUNCTION clinical_second_person_flags() SET search_path = public, pg_temp;
COMMIT;
