-- MEDICURIA integrated health programmes: indicator definitions (MAL-F-P01, UHC-F-P12, FIN-F-P13) and the M19 expenditure feed (FIN-F-P13).
-- A definition says what is counted or summed over records that already exist (the surveillance case kernel and reports, coverage requests,
-- remittance lines, the M19 ledger feed). It is data, a draft until a second person activates it with the hospital's approval reference, and the
-- table ships EMPTY: Medicuria proposes no indicator, threshold or target (gate G2). M28 computes values for ACTIVE definitions only (analytics V010).
-- The expenditure feed keeps what the M19 trial balance read returned for the EXPENSE accounts at one moment, mapped through the approved
-- SHA_CROSSWALK list. Money stays in M19; these rows are an immutable copy of a read with its time.
BEGIN;
CREATE TABLE medicuria_programmes.indicator_definitions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 page_id varchar(10) NOT NULL CHECK(page_id IN('MAL-F-P01','UHC-F-P12','FIN-F-P13')),
 indicator_key varchar(64) NOT NULL CHECK(indicator_key ~ '^[a-z][a-z0-9_.]{1,63}$'), revision int NOT NULL CHECK(revision>=1),
 name_en varchar(160) NOT NULL CHECK(length(btrim(name_en))>=3), name_fr varchar(160) NOT NULL CHECK(length(btrim(name_fr))>=3),
 unit varchar(8) NOT NULL CHECK(unit IN('COUNT','PERCENT','AMOUNT')),
 numerator_basis varchar(32) NOT NULL CHECK(numerator_basis ~ '^[A-Z][A-Z_]{2,31}$'), numerator_filter varchar(80),
 denominator_basis varchar(32) CHECK(denominator_basis ~ '^[A-Z][A-Z_]{2,31}$'), denominator_filter varchar(80),
 min_cell int NOT NULL CHECK(min_cell BETWEEN 1 AND 1000),
 definition_hash char(64) NOT NULL CHECK(definition_hash ~ '^[0-9a-f]{64}$'),
 approval_ref varchar(120) NOT NULL, reason varchar(300) NOT NULL,
 status varchar(8) NOT NULL CHECK(status IN('DRAFT','ACTIVE','REJECTED','RETIRED')),
 created_by uuid NOT NULL, approved_by uuid, decided_at timestamptz, decision_reason varchar(300),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,page_id,indicator_key,revision),
 CHECK((unit='PERCENT')=(denominator_basis IS NOT NULL)), CHECK(denominator_basis IS NOT NULL OR denominator_filter IS NULL),
 CHECK(approved_by IS NULL OR approved_by<>created_by), CHECK(status IN('DRAFT','REJECTED') OR approved_by IS NOT NULL));
CREATE UNIQUE INDEX indicator_definitions_one_active ON medicuria_programmes.indicator_definitions(cell_id,facility_id,page_id,indicator_key) WHERE status='ACTIVE';
CREATE UNIQUE INDEX indicator_definitions_one_draft ON medicuria_programmes.indicator_definitions(cell_id,facility_id,page_id,indicator_key) WHERE status='DRAFT';

CREATE TABLE medicuria_programmes.expenditure_feeds(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 as_of timestamptz NOT NULL, currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), source_read varchar(80) NOT NULL CHECK(source_read='M19 GET /ledger/trial-balance'),
 code_list_id uuid NOT NULL REFERENCES medicuria_programmes.code_lists(id),
 mapped_minor bigint NOT NULL, unmapped_minor bigint NOT NULL, unmapped_accounts text[] NOT NULL DEFAULT '{}' CHECK(cardinality(unmapped_accounts)<=500),
 line_count int NOT NULL CHECK(line_count BETWEEN 0 AND 5000), created_by uuid NOT NULL, reason varchar(300) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(unmapped_minor=0 OR cardinality(unmapped_accounts)>0));
CREATE INDEX expenditure_feeds_time ON medicuria_programmes.expenditure_feeds(cell_id,facility_id,as_of DESC);
CREATE TABLE medicuria_programmes.expenditure_lines(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, feed_id uuid NOT NULL REFERENCES medicuria_programmes.expenditure_feeds(id),
 account_code varchar(40) NOT NULL CHECK(account_code ~ '^[A-Za-z0-9_.:-]{1,40}$'), sha_function varchar(80),
 debit_minor bigint NOT NULL CHECK(debit_minor>=0), credit_minor bigint NOT NULL CHECK(credit_minor>=0), net_minor bigint NOT NULL CHECK(net_minor=debit_minor-credit_minor),
 UNIQUE(cell_id,facility_id,feed_id,account_code));

CREATE TRIGGER indicator_definitions_row BEFORE UPDATE OR DELETE ON medicuria_programmes.indicator_definitions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','approved_by','decided_at','decision_reason','version');
CREATE TRIGGER indicator_definitions_status BEFORE UPDATE ON medicuria_programmes.indicator_definitions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DRAFT>ACTIVE','DRAFT>REJECTED','ACTIVE>RETIRED');
CREATE TRIGGER expenditure_feeds_immutable BEFORE UPDATE OR DELETE ON medicuria_programmes.expenditure_feeds FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_mutation();
CREATE TRIGGER expenditure_lines_immutable BEFORE UPDATE OR DELETE ON medicuria_programmes.expenditure_lines FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_mutation();

DO $protect$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['indicator_definitions','expenditure_feeds','expenditure_lines'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_programmes.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_programmes.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY programmes_scoped_access ON medicuria_programmes.%I FOR ALL TO medicuria_programmes_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $protect$;
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.indicator_definitions TO medicuria_programmes_runtime;
GRANT SELECT,INSERT ON medicuria_programmes.expenditure_feeds,medicuria_programmes.expenditure_lines TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
