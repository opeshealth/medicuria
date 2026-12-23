-- MEDICURIA V1393 (M19, additive): finance sees in the morning who left unpaid under the night rule (owner decision, 23 December 2026).
--  * m19_night_answers: what the patient owed when billing told the ward that it may let them leave. The ward keeps the reference of the answer with
--    its release, so the amount at leaving is the one of that moment and not one worked out later. One row while nothing changes.
--  * m19_night_releases: the ward's night releases, copied from the ward record (clinical-core discharge_payment_checks): who, when, why.
-- Both are only added to. No account, bill or payment is touched: the debt stays owed.
-- New tables only: the service version before this one runs on unchanged. Undo: services/operations-core/db/undo/U1393.
BEGIN;
CREATE TABLE medicuria_operations.m19_night_answers(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 answer_id uuid NOT NULL,
 encounter_ref uuid NOT NULL,
 patient_ref uuid NOT NULL,
 billing_state varchar(40) NOT NULL,
 owed_minor bigint CHECK(owed_minor>=0),          -- empty: the open accounts are in several currencies, and nothing is converted
 currency varchar(3),
 answered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,answer_id)
);
CREATE INDEX m19_night_answers_stay ON medicuria_operations.m19_night_answers(cell_id,facility_id,encounter_ref,answered_at DESC);

CREATE TABLE medicuria_operations.m19_night_releases(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 check_ref uuid NOT NULL,                         -- the ward's own record of the release
 encounter_ref uuid NOT NULL,
 patient_ref uuid NOT NULL,
 released_at timestamptz NOT NULL,
 released_by uuid NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=3),
 billing_state varchar(40) NOT NULL,
 answer_id uuid,                                  -- empty: the ward's record names no answer, so the amount at leaving is not known
 copied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,check_ref)
);
CREATE INDEX m19_night_releases_time ON medicuria_operations.m19_night_releases(cell_id,facility_id,released_at DESC,check_ref);

CREATE FUNCTION medicuria_operations.m19_night_rows_unchangeable() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $g$
BEGIN
 RAISE EXCEPTION 'night releases are only added to' USING ERRCODE='23514';
END $g$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_night_rows_unchangeable() FROM PUBLIC;

DO $s$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_night_answers','m19_night_releases'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_night_rows_unchangeable()',t||'_fixed',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',t);
 END LOOP;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $s$;
COMMIT;
