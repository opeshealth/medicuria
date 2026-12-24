-- MEDICURIA V1416 (governance, additive): two people are never acting director on the same day.
-- A new delegation whose days touch those of one that was not ended is refused. The service checks it first and says so in words; this check
-- also holds when two requests arrive together. Rows already stored are left as they are.
-- Undo: services/operations-core/db/undo/U1416.
BEGIN;
CREATE FUNCTION medicuria_operations.gov_delegation_one_at_a_time() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('gov_delegation|'||NEW.facility_id::text,0));
 IF EXISTS(SELECT 1 FROM medicuria_operations.gov_delegations d WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.state='ACTIVE'
   AND d.starts_on<=NEW.ends_on AND d.ends_on>=NEW.starts_on) THEN
  RAISE EXCEPTION 'gov_delegation_overlaps' USING ERRCODE='23P01';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.gov_delegation_one_at_a_time() FROM PUBLIC;
CREATE TRIGGER gov_delegation_one_at_a_time BEFORE INSERT ON medicuria_operations.gov_delegations FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_delegation_one_at_a_time();
COMMIT;
