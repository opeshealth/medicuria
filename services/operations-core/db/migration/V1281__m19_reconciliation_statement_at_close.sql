-- M19 V1281: a reconciliation starts with the account only (drawing 1, Bank reconciliation: "Start a reconciliation"), and the statement
-- balance and the lines ticked as cleared are entered when it is compared and closed ("Compare with the statement").
-- V507 needed the statement at the start and froze the ticks there. Now, at the one change OPEN -> CLOSED:
--  * a statement not entered yet is entered once, with the book balance and difference of that moment; one already entered never changes;
--  * ticked entries may be added, never taken away.
-- A CLOSED reconciliation still never changes, always has a statement, and a difference still needs its written explanation.
BEGIN;
ALTER TABLE medicuria_operations.m19_reconciliations ALTER COLUMN statement_ending_minor DROP NOT NULL;
ALTER TABLE medicuria_operations.m19_reconciliations ALTER COLUMN difference_minor DROP NOT NULL;
-- m19_rec_difference (V507) still checks the difference whenever both are there; this one ties their presence together and to the closing.
ALTER TABLE medicuria_operations.m19_reconciliations ADD CONSTRAINT m19_rec_statement_shape CHECK(
 (statement_ending_minor IS NULL)=(difference_minor IS NULL) AND (status<>'CLOSED' OR statement_ending_minor IS NOT NULL));

CREATE OR REPLACE FUNCTION medicuria_operations.m19_reconciliation_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE free text[]:=ARRAY['status','closed_by','closed_at','close_note','version','cleared_entry_ids'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_reconciliation_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.statement_ending_minor IS NULL THEN free:=free||ARRAY['statement_ending_minor','difference_minor','book_balance_minor']; END IF;
 IF OLD.status='CLOSED' OR NEW.status<>'CLOSED' OR (to_jsonb(NEW)-free)<>(to_jsonb(OLD)-free)
  OR NOT(NEW.cleared_entry_ids @> OLD.cleared_entry_ids) OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_reconciliation_closed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
COMMIT;
