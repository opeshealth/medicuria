-- MEDICURIA V1970 (M19, additive): two faults of the money review.
-- 1. A bill paid from a deposit could be cancelled: the bill was gone and the deposit stayed used. A used deposit is now taken off the bill first. That is an
--    added row with its own balanced entry (Dr PATIENT_RECEIVABLE, Cr PATIENT_DEPOSITS), one for each use; the use itself never changes, and the deposit is
--    free again. The database refuses to cancel a bill that still holds one. Bills cancelled before this stay as they are and are put right the same way.
-- 2. An entry written by hand carries the day the person gave it, but stood in the books on the day it was typed. It may now stand on its own earlier day.
--    recorded_at says when it was really written. Every other kind of entry still stands on the moment it is made.
-- No existing row is changed. Needs V120, V507, V511 and V517. Undo: U1970.
BEGIN;
SET LOCAL lock_timeout='10s';

-- 1. A deposit is taken off a bill ------------------------------------------------------------------------------------------------------------
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_journals'::regclass AND conname='m19_journals_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z_,]*)\}'),','))
  UNION SELECT 'DEPOSIT_APPLICATION_RELEASE') s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('PAYMENT'=ANY(vals) AND 'MANUAL_JOURNAL'=ANY(vals) AND 'DEPOSIT_APPLICATION'=ANY(vals) AND 'CREDIT_NOTE'=ANY(vals)) THEN RAISE EXCEPTION 'm19_journal_kinds_lost'; END IF;
 ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);
END $k$;

CREATE TABLE medicuria_operations.m19_deposit_application_releases(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 application_id uuid NOT NULL,
 deposit_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 reason varchar(240) NOT NULL CHECK(length(btrim(reason))>0),
 journal_id uuid NOT NULL,
 released_by uuid NOT NULL,
 released_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 -- one use is taken off once
 PRIMARY KEY(cell_id,facility_id,application_id),
 FOREIGN KEY(cell_id,facility_id,application_id) REFERENCES medicuria_operations.m19_deposit_applications(cell_id,facility_id,application_id),
 FOREIGN KEY(cell_id,facility_id,deposit_id) REFERENCES medicuria_operations.m19_folio_deposits(cell_id,facility_id,deposit_id),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id)
);
CREATE INDEX m19_deposit_releases_deposit ON medicuria_operations.m19_deposit_application_releases(cell_id,facility_id,deposit_id);
CREATE INDEX m19_deposit_releases_invoice ON medicuria_operations.m19_deposit_application_releases(cell_id,facility_id,invoice_id);
CREATE INDEX m19_deposit_releases_journal ON medicuria_operations.m19_deposit_application_releases(cell_id,facility_id,journal_id);

CREATE FUNCTION medicuria_operations.m19_deposit_release_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm19_deposit_release_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_deposit_applications x WHERE x.cell_id=NEW.cell_id AND x.facility_id=NEW.facility_id AND x.application_id=NEW.application_id
   AND x.deposit_id=NEW.deposit_id AND x.invoice_id=NEW.invoice_id AND x.amount_minor=NEW.amount_minor AND x.currency=NEW.currency) THEN
  RAISE EXCEPTION 'm19_deposit_release_other_use' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_deposit_release_guard() FROM PUBLIC;
CREATE TRIGGER m19_deposit_release_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m19_deposit_application_releases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_deposit_release_guard();

-- The used amount of a deposit may fall only to what its uses, less those taken off again, add up to.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_deposit_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_deposit_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-'applied_minor'-'refunded_minor')<>(to_jsonb(OLD)-'applied_minor'-'refunded_minor') OR NEW.refunded_minor<OLD.refunded_minor THEN
  RAISE EXCEPTION 'm19_deposit_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.applied_minor<OLD.applied_minor AND NEW.applied_minor<>
   (SELECT COALESCE(sum(x.amount_minor),0) FROM medicuria_operations.m19_deposit_applications x WHERE x.cell_id=NEW.cell_id AND x.facility_id=NEW.facility_id AND x.deposit_id=NEW.deposit_id)
  -(SELECT COALESCE(sum(r.amount_minor),0) FROM medicuria_operations.m19_deposit_application_releases r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.deposit_id=NEW.deposit_id) THEN
  RAISE EXCEPTION 'm19_deposit_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;

CREATE FUNCTION medicuria_operations.m19_cancelled_bill_holds_no_deposit() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_deposit_applications x WHERE x.cell_id=NEW.cell_id AND x.facility_id=NEW.facility_id AND x.invoice_id=NEW.invoice_id
   AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_deposit_application_releases r WHERE r.cell_id=x.cell_id AND r.facility_id=x.facility_id AND r.application_id=x.application_id)) THEN
  RAISE EXCEPTION 'm19_invoice_has_used_deposit' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_cancelled_bill_holds_no_deposit() FROM PUBLIC;
CREATE TRIGGER m19_cancelled_bill_holds_no_deposit BEFORE UPDATE ON medicuria_operations.m19_invoices
 FOR EACH ROW WHEN (NEW.status='CANCELLED' AND OLD.status<>'CANCELLED') EXECUTE FUNCTION medicuria_operations.m19_cancelled_bill_holds_no_deposit();

ALTER TABLE medicuria_operations.m19_deposit_application_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m19_deposit_application_releases FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m19_deposit_application_releases FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_deposit_application_releases FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.m19_deposit_application_releases TO medicuria_operations_runtime;

-- 2. The day of an entry written by hand -------------------------------------------------------------------------------------------------------
-- Entries made before this keep an empty recorded_at: they were recorded at posted_at.
ALTER TABLE medicuria_operations.m19_journals ADD COLUMN recorded_at timestamptz;
ALTER TABLE medicuria_operations.m19_journals ALTER COLUMN recorded_at SET DEFAULT now();
ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journal_day CHECK(recorded_at IS NULL OR posted_at=recorded_at OR (kind='MANUAL_JOURNAL' AND posted_at<recorded_at));
COMMENT ON COLUMN medicuria_operations.m19_journals.recorded_at IS 'When the entry was really written; posted_at is the day it stands on in the books. Empty: written at posted_at (before V1970)';
-- Lines still join their entry only in the transaction that made it.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_line_same_txn() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_journals j WHERE j.cell_id=NEW.cell_id AND j.facility_id=NEW.facility_id
   AND j.journal_id=NEW.journal_id AND COALESCE(j.recorded_at,j.posted_at)=now()) THEN
  RAISE EXCEPTION 'm19_journal_closed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;

DO $g$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
