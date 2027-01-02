-- Undo of V1970. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when a deposit was taken off a bill or an entry stands on an earlier day than it was written: the earlier service would read both wrongly.
-- A hospital in that case keeps V1970. The list of kinds of entries keeps its added word, which the earlier service never writes.
-- The migrator's list (medicuria_migrator.applied) still names V1970 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
LOCK TABLE medicuria_operations.m19_deposit_application_releases, medicuria_operations.m19_journals, medicuria_operations.m19_invoices, medicuria_operations.m19_folio_deposits IN ACCESS EXCLUSIVE MODE;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_deposit_application_releases) THEN RAISE EXCEPTION 'deposits were taken off bills: keep V1970'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_journals WHERE recorded_at IS NOT NULL AND posted_at<>recorded_at) THEN RAISE EXCEPTION 'entries stand on an earlier day: keep V1970'; END IF;
END $u$;
CREATE OR REPLACE FUNCTION medicuria_operations.m19_line_same_txn() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_journals j WHERE j.cell_id=NEW.cell_id AND j.facility_id=NEW.facility_id
   AND j.journal_id=NEW.journal_id AND j.posted_at=now()) THEN
  RAISE EXCEPTION 'm19_journal_closed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.m19_journals DROP COLUMN recorded_at;
DROP TRIGGER m19_cancelled_bill_holds_no_deposit ON medicuria_operations.m19_invoices;
DROP FUNCTION medicuria_operations.m19_cancelled_bill_holds_no_deposit();
CREATE OR REPLACE FUNCTION medicuria_operations.m19_deposit_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_deposit_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-'applied_minor'-'refunded_minor')<>(to_jsonb(OLD)-'applied_minor'-'refunded_minor')
    OR NEW.applied_minor<OLD.applied_minor OR NEW.refunded_minor<OLD.refunded_minor THEN
  RAISE EXCEPTION 'm19_deposit_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
DROP TABLE medicuria_operations.m19_deposit_application_releases;
DROP FUNCTION medicuria_operations.m19_deposit_release_guard();
COMMIT;
