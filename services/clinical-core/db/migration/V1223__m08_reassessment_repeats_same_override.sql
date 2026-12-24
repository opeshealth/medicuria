-- MEDICURIA V1223 - M08: a reassessment that repeats the prescriber's own reason, for the same findings on the same facts, clears the order.
-- Why: every new prescription raises the patient's safety revision, and the other orders are then assessed again. An order signed with a reason gave
-- "review required" each time, so the pharmacy could not release it. V1217 (medication_unknown_inputs_guard) checks that the reason, the findings and
-- their facts are the ones of the latest signing; here the order guard accepts that outcome as well as PASS. Nothing else in the guard changes.
-- The live definition is changed in place, so what V1219 put in it is kept. It stops if the expected text is not there exactly once.
-- Runtime grants are kept by CREATE OR REPLACE. Rollback: the same replacement the other way round; rows already written stay.
BEGIN;
DO $d$
DECLARE
 def text := pg_get_functiondef('medication_order_guard()'::regprocedure);
 old_text constant text := $t$a.kind = 'REASSESS' AND a.outcome = 'PASS'$t$;
 new_text constant text := $t$a.kind = 'REASSESS' AND a.outcome IN ('PASS','OVERRIDDEN')$t$;
BEGIN
 IF (length(def) - length(replace(def, old_text, ''))) <> length(old_text) THEN RAISE EXCEPTION 'medication_order_guard is not the expected definition'; END IF;
 EXECUTE replace(def, old_text, new_text);
END
$d$;
COMMIT;
