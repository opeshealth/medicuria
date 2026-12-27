-- MEDICURIA V1810 (M14, M15, M25, additive): what the patient registry (M01) tells the operations service about a patient record: a death, a death
-- taken back, a merge into another record, and a merge undone. Received over HTTP from the registry's outbox relay, never read from its tables.
-- Append-only, one row per registry event (event_id); the row with the highest revision of a patient applies. Nothing is cancelled and no stored row of
-- theatre, blood bank or transport is rewritten: their reads ask the functions below. The row is its own audit record (event, relay principal, when).
-- The earlier service does not read this table. Undo: U1810.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE TABLE medicuria_operations.patient_facts(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN('DECEASED','DEATH_CORRECTED','MERGED','UNMERGED')),
 kept_ref uuid,
 revision bigint NOT NULL CHECK(revision>=1),
 received_by uuid NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((kind IN('MERGED','UNMERGED'))=(kept_ref IS NOT NULL)), CHECK(kept_ref IS NULL OR kept_ref<>patient_ref)
);
CREATE INDEX patient_facts_now ON medicuria_operations.patient_facts(cell_id,facility_id,patient_ref,revision DESC);
CREATE INDEX patient_facts_kept ON medicuria_operations.patient_facts(cell_id,facility_id,kept_ref) WHERE kept_ref IS NOT NULL;
CREATE FUNCTION medicuria_operations.patient_fact_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'patient_fact_append_only' USING ERRCODE='23514'; END $f$;
CREATE TRIGGER patient_fact_guard BEFORE UPDATE OR DELETE ON medicuria_operations.patient_facts FOR EACH ROW EXECUTE FUNCTION medicuria_operations.patient_fact_guard();
CREATE TRIGGER patient_fact_no_truncate BEFORE TRUNCATE ON medicuria_operations.patient_facts FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.patient_fact_guard();
ALTER TABLE medicuria_operations.patient_facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.patient_facts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.patient_facts FROM PUBLIC;
CREATE POLICY operations_scoped_patient_facts ON medicuria_operations.patient_facts FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.patient_facts TO medicuria_operations_runtime;
-- The record itself and every record merged into it, also through another merged record. A merge that was undone does not count.
CREATE FUNCTION medicuria_operations.patient_records(c uuid,f uuid,p uuid) RETURNS uuid[] LANGUAGE sql STABLE AS $f$
 WITH RECURSIVE inforce AS (SELECT DISTINCT ON (x.patient_ref) x.patient_ref,x.kind,x.kept_ref FROM medicuria_operations.patient_facts x
   WHERE x.cell_id=c AND x.facility_id=f AND x.kind IN('MERGED','UNMERGED') ORDER BY x.patient_ref,x.revision DESC),
  records(id) AS (SELECT p UNION SELECT i.patient_ref FROM inforce i JOIN records r ON i.kept_ref=r.id WHERE i.kind='MERGED')
 SELECT array_agg(id) FROM records $f$;
-- Every record of the same person, in both directions: those merged into this one, the one it was merged into, and the others merged there. A merge that
-- was undone does not count. The registry's own rule is the same (V1241): a person is dead when one of the records in force together says so.
CREATE FUNCTION medicuria_operations.patient_person(c uuid,f uuid,p uuid) RETURNS uuid[] LANGUAGE sql STABLE AS $f$
 WITH RECURSIVE person(id) AS (SELECT p UNION
  SELECT CASE WHEN x.patient_ref=r.id THEN x.kept_ref ELSE x.patient_ref END FROM person r JOIN medicuria_operations.patient_facts x
   ON x.cell_id=c AND x.facility_id=f AND x.kind='MERGED' AND (x.patient_ref=r.id OR x.kept_ref=r.id)
   AND NOT EXISTS(SELECT 1 FROM medicuria_operations.patient_facts y WHERE y.cell_id=c AND y.facility_id=f AND y.patient_ref=x.patient_ref AND y.kind IN('MERGED','UNMERGED') AND y.revision>x.revision))
 SELECT array_agg(id) FROM person $f$;
-- p is text because a theatre case keeps its patient as text. Runs with the caller's rights, so row-level security applies.
CREATE FUNCTION medicuria_operations.patient_is_deceased(c uuid,f uuid,p text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT 1 FROM (SELECT DISTINCT ON (x.patient_ref) x.kind FROM medicuria_operations.patient_facts x WHERE x.cell_id=c AND x.facility_id=f
  AND x.patient_ref=ANY(medicuria_operations.patient_person(c,f,CASE WHEN p ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN p::uuid END))
  AND x.kind IN('DECEASED','DEATH_CORRECTED') ORDER BY x.patient_ref,x.revision DESC) latest WHERE latest.kind='DECEASED') $f$;
REVOKE ALL ON FUNCTION medicuria_operations.patient_fact_guard(),medicuria_operations.patient_is_deceased(uuid,uuid,text),medicuria_operations.patient_records(uuid,uuid,uuid),medicuria_operations.patient_person(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.patient_is_deceased(uuid,uuid,text),medicuria_operations.patient_records(uuid,uuid,uuid),medicuria_operations.patient_person(uuid,uuid,uuid) TO medicuria_operations_runtime;
-- The write fence of the hospital cell (M39) covers the new table too.
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
