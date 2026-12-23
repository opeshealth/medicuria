-- MEDICURIA U1397 (operations-core) - takes V1397 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- A refusal says who refused an entry and why. It must not be lost: with one refusal this file stops and changes nothing. The earlier service does not
-- need the undo.
-- The migrator's list (medicuria_migrator.applied) still names V1397 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.gov_account_refusals,medicuria_operations.gov_account_entries,medicuria_operations.gov_account_confirmations IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.gov_account_refusals) THEN RAISE EXCEPTION 'refusals are recorded: keep V1397'; END IF;
END $u$;
CREATE OR REPLACE FUNCTION medicuria_operations.gov_account_confirm_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.gov_account_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id
   AND e.entry_id=NEW.entry_id AND e.second_person_required AND e.recorded_by<>NEW.confirmed_by) THEN
  RAISE EXCEPTION 'gov_account_confirm_refused' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
DROP TRIGGER gov_account_replaced_once ON medicuria_operations.gov_account_entries;
DROP FUNCTION medicuria_operations.gov_account_replaced_once();
ALTER TABLE medicuria_operations.gov_account_entries ADD CONSTRAINT gov_account_entries_cell_id_facility_id_corrects_entry_id_key UNIQUE(cell_id,facility_id,corrects_entry_id);
DROP INDEX medicuria_operations.gov_account_entries_corrects;
DROP TABLE medicuria_operations.gov_account_refusals;
DROP FUNCTION medicuria_operations.gov_account_refuse_guard();
COMMIT;
