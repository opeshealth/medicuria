-- MEDICURIA V1397 (director's account, additive, DIR-E-28): an entry that waits for a second person can be refused, with a reason.
--  * gov_account_refusals: who refused, when and why. Only added to; the entry itself stays as it was written.
--  * As for a confirmation: only an entry that waits, never by the person who recorded it, and never both answers for one entry.
--  * An entry is replaced once. A refused correction replaces nothing, so the entry it wanted to replace may be corrected again: the unique
--    constraint on corrects_entry_id becomes a check that leaves refused corrections out.
-- The service version before this one runs on unchanged; it shows a refused entry as waiting, and the database refuses to confirm it.
-- Undo: services/operations-core/db/undo/U1397.
BEGIN;
CREATE TABLE medicuria_operations.gov_account_refusals(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, entry_id uuid NOT NULL,
 refused_by uuid NOT NULL, refused_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=3),
 PRIMARY KEY(cell_id,facility_id,entry_id),
 FOREIGN KEY(cell_id,facility_id,entry_id) REFERENCES medicuria_operations.gov_account_entries(cell_id,facility_id,entry_id)
);

-- The lock makes two people who answer the same entry at the same moment wait for each other: the second one is refused.
CREATE OR REPLACE FUNCTION medicuria_operations.gov_account_confirm_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('gov_account|'||NEW.entry_id::text,0));
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.gov_account_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id
   AND e.entry_id=NEW.entry_id AND e.second_person_required AND e.recorded_by<>NEW.confirmed_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.gov_account_refusals r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.entry_id=NEW.entry_id) THEN
  RAISE EXCEPTION 'gov_account_confirm_refused' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_operations.gov_account_refuse_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('gov_account|'||NEW.entry_id::text,0));
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.gov_account_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id
   AND e.entry_id=NEW.entry_id AND e.second_person_required AND e.recorded_by<>NEW.refused_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.gov_account_confirmations c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.entry_id=NEW.entry_id) THEN
  RAISE EXCEPTION 'gov_account_refuse_refused' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER gov_account_refuse_guard BEFORE INSERT ON medicuria_operations.gov_account_refusals FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_account_refuse_guard();
CREATE TRIGGER gov_account_refusals_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.gov_account_refusals FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();

CREATE FUNCTION medicuria_operations.gov_account_replaced_once() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('gov_account|'||NEW.corrects_entry_id::text,0));
 IF EXISTS(SELECT 1 FROM medicuria_operations.gov_account_entries n WHERE n.cell_id=NEW.cell_id AND n.facility_id=NEW.facility_id AND n.corrects_entry_id=NEW.corrects_entry_id
   AND NOT EXISTS(SELECT 1 FROM medicuria_operations.gov_account_refusals r WHERE r.cell_id=n.cell_id AND r.facility_id=n.facility_id AND r.entry_id=n.entry_id)) THEN
  RAISE EXCEPTION 'gov_account_already_corrected' USING ERRCODE='23505';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER gov_account_replaced_once BEFORE INSERT ON medicuria_operations.gov_account_entries FOR EACH ROW WHEN (NEW.corrects_entry_id IS NOT NULL)
 EXECUTE FUNCTION medicuria_operations.gov_account_replaced_once();
CREATE INDEX gov_account_entries_corrects ON medicuria_operations.gov_account_entries(cell_id,facility_id,corrects_entry_id) WHERE corrects_entry_id IS NOT NULL;
ALTER TABLE medicuria_operations.gov_account_entries DROP CONSTRAINT gov_account_entries_cell_id_facility_id_corrects_entry_id_key;
REVOKE ALL ON FUNCTION medicuria_operations.gov_account_refuse_guard(),medicuria_operations.gov_account_replaced_once() FROM PUBLIC;

ALTER TABLE medicuria_operations.gov_account_refusals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.gov_account_refusals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.gov_account_refusals FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.gov_account_refusals FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.gov_account_refusals TO medicuria_operations_runtime;
DO $s$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $s$;
COMMIT;
