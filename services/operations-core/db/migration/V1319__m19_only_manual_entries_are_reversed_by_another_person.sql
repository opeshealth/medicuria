-- M19 V1319: which ledger entries a reversing entry may answer.
-- An entry that belongs to another document (payment, refund, deposit, bill, expense, transfer...) is corrected through that document, so the
-- document and the books always say the same thing. Only a manual entry is reversed by a reversing entry, and by a different person than the one
-- who posted it. The rule is not a setting: nobody approves their own entry.
-- It reads new rows only: entries already in the books are neither checked nor changed.
BEGIN;
CREATE FUNCTION medicuria_operations.m19_journal_reversal_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE o medicuria_operations.m19_journals%ROWTYPE;
BEGIN
 IF NEW.reverses_journal_id IS NULL THEN
  IF NEW.kind='JOURNAL_REVERSAL' THEN RAISE EXCEPTION 'm19_journal_reversal_original_missing' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO o FROM medicuria_operations.m19_journals
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND journal_id=NEW.reverses_journal_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'm19_journal_reversal_original_missing' USING ERRCODE='integrity_constraint_violation'; END IF;
 -- A charge is reversed by the charge's own workflow, which changes the charge in the same transaction.
 IF NEW.kind='CHARGE_REVERSAL' AND o.kind='CHARGE_POST' AND NEW.source_type=o.source_type AND NEW.source_id=o.source_id THEN RETURN NEW; END IF;
 IF NEW.kind<>'JOURNAL_REVERSAL' OR o.kind<>'MANUAL_JOURNAL' OR o.reverses_journal_id IS NOT NULL THEN
  RAISE EXCEPTION 'm19_journal_reversal_other_document' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.posted_by=o.posted_by THEN
  RAISE EXCEPTION 'm19_journal_reversal_same_person' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_journal_reversal_guard BEFORE INSERT ON medicuria_operations.m19_journals
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_journal_reversal_guard();
COMMIT;
