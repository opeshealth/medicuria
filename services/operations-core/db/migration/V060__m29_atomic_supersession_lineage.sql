-- MEDICURIA V060 (M29 only, additive, no new table; FORCE RLS inherited from V004):
-- atomic supersession lineage. A new publication names the publication it replaced so
-- "which publication is in force at time T" is answerable across supersession and rollback.
BEGIN;
ALTER TABLE medicuria_operations.facility_publications
 ADD COLUMN superseded_by uuid;
ALTER TABLE medicuria_operations.facility_publications
 ADD CONSTRAINT facility_publication_successor FOREIGN KEY(superseded_by)
  REFERENCES medicuria_operations.facility_publications(publication_id) DEFERRABLE INITIALLY DEFERRED,
 ADD CONSTRAINT facility_publication_successor_dated CHECK(superseded_by IS NULL OR (superseded_at IS NOT NULL AND superseded_by<>publication_id));
CREATE INDEX facility_publication_in_force
 ON medicuria_operations.facility_publications(cell_id,facility_id,effective_at DESC,published_at DESC);

-- Same one-shot rule as V030: only superseded_at (and now its successor pointer) may be set, once.
CREATE OR REPLACE FUNCTION medicuria_operations.facility_publication_immutable() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'facility_publication_immutable' USING ERRCODE='23000';
 END IF;
 IF OLD.superseded_at IS NOT NULL
  OR NEW.superseded_at IS NULL
  OR (to_jsonb(NEW)-'superseded_at'-'superseded_by') IS DISTINCT FROM (to_jsonb(OLD)-'superseded_at'-'superseded_by') THEN
  RAISE EXCEPTION 'facility_publication_immutable' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $f$;
COMMIT;
