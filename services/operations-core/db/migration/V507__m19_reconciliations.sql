-- M19 V507: manual journal entries (adjustments, "OD") and bank / mobile-money / cash reconciliations.
-- A manual journal is written through the same balanced ledger writer as every other journal (kind MANUAL_JOURNAL); this migration only adds
-- its human header (gap-free entry number, reference, label, value date, line labels). A reconciliation compares the ledger balance of one
-- treasury account at a period end with the bank statement; once CLOSED it can never change and no reconciliation is ever deleted.
-- The kind lists are extended by appending to whatever the current CHECK allows, so values added by other migrations are kept.
BEGIN;
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_journals'::regclass AND conname='m19_journals_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m) UNION SELECT 'MANUAL_JOURNAL') s;
 ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);

 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_counters'::regclass AND conname='m19_counters_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m) UNION SELECT 'MANUAL_JOURNAL') s;
 ALTER TABLE medicuria_operations.m19_counters DROP CONSTRAINT m19_counters_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_counters ADD CONSTRAINT m19_counters_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);
END $k$;

CREATE TABLE medicuria_operations.m19_manual_journals(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 journal_id uuid NOT NULL,
 entry_number bigint NOT NULL CHECK(entry_number>=1),
 journal_code varchar(8) NOT NULL CHECK(journal_code ~ '^[A-Z]{1,8}$'),
 reference varchar(60) NOT NULL CHECK(length(btrim(reference))>0),
 label varchar(240) NOT NULL CHECK(length(btrim(label))>0),
 value_date date NOT NULL,
 line_labels jsonb NOT NULL CHECK(jsonb_typeof(line_labels)='array'),
 posted_by uuid NOT NULL,
 posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,journal_id),
 UNIQUE(cell_id,facility_id,entry_number),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id)
);
CREATE TRIGGER m19_manual_journals_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_manual_journals
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_manual_journals_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_manual_journals
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

CREATE TABLE medicuria_operations.m19_reconciliations(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 reconciliation_id uuid NOT NULL,
 account_code varchar(40) NOT NULL,
 period_label varchar(10) NOT NULL CHECK(period_label ~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$'),
 period_end date NOT NULL,
 currency char(3) NOT NULL,
 book_balance_minor bigint NOT NULL,
 statement_ending_minor bigint NOT NULL CHECK(statement_ending_minor>=0),
 difference_minor bigint NOT NULL,
 cleared_entry_ids uuid[] NOT NULL DEFAULT '{}',
 status varchar(8) NOT NULL DEFAULT 'OPEN' CHECK(status IN('OPEN','CLOSED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 closed_by uuid,closed_at timestamptz,close_note varchar(500),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,reconciliation_id),
 FOREIGN KEY(cell_id,facility_id,account_code) REFERENCES medicuria_operations.m19_ledger_accounts(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,currency) REFERENCES medicuria_operations.m19_currencies(cell_id,facility_id,code),
 CONSTRAINT m19_rec_difference CHECK(difference_minor=statement_ending_minor-book_balance_minor),
 CONSTRAINT m19_rec_closed_shape CHECK((status='CLOSED')=(closed_by IS NOT NULL AND closed_at IS NOT NULL)),
 CONSTRAINT m19_rec_difference_explained CHECK(status<>'CLOSED' OR difference_minor=0 OR length(btrim(coalesce(close_note,'')))>0)
);
CREATE INDEX m19_rec_account ON medicuria_operations.m19_reconciliations(cell_id,facility_id,account_code);
CREATE INDEX m19_rec_currency ON medicuria_operations.m19_reconciliations(cell_id,facility_id,currency);
-- one OPEN reconciliation per account and period end
CREATE UNIQUE INDEX m19_rec_one_open ON medicuria_operations.m19_reconciliations(cell_id,facility_id,account_code,period_end) WHERE status='OPEN';

-- OPEN -> CLOSED is the only change; a CLOSED reconciliation is immutable; nothing is ever deleted.
CREATE FUNCTION medicuria_operations.m19_reconciliation_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_reconciliation_append_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='CLOSED' OR NEW.status<>'CLOSED'
  OR (to_jsonb(NEW)-'status'-'closed_by'-'closed_at'-'close_note'-'version')<>(to_jsonb(OLD)-'status'-'closed_by'-'closed_at'-'close_note'-'version')
  OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_reconciliation_closed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_reconciliation_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_reconciliations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_reconciliation_guard();
CREATE TRIGGER m19_reconciliation_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_reconciliations
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_manual_journals','m19_reconciliations'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
 END LOOP;
 GRANT SELECT,INSERT ON medicuria_operations.m19_manual_journals TO medicuria_operations_runtime;
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_reconciliations TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
