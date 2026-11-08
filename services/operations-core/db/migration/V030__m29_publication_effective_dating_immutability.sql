-- M29: effective-dating, change-impact snapshot, rollback lineage and DB-enforced immutability
-- of facility_publications. Additive; no new table (FORCE RLS inherited from V004).
BEGIN;
ALTER TABLE synqoria_operations.facility_publications
 ADD COLUMN effective_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ADD COLUMN change_impact varchar(1000),
 ADD COLUMN rollback_of uuid REFERENCES synqoria_operations.facility_publications(publication_id),
 ADD COLUMN publication_kind varchar(12) NOT NULL DEFAULT 'PUBLISH'
  CHECK(publication_kind IN('PUBLISH','ROLLBACK'));
UPDATE synqoria_operations.facility_publications SET effective_at=published_at;
ALTER TABLE synqoria_operations.facility_publications
 ADD CONSTRAINT rollback_lineage CHECK((publication_kind='ROLLBACK')=(rollback_of IS NOT NULL));
CREATE INDEX facility_publication_key_history
 ON synqoria_operations.facility_publications(cell_id,facility_id,config_key,effective_at DESC);

CREATE FUNCTION synqoria_operations.facility_publication_immutable() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'facility_publication_immutable' USING ERRCODE='23000';
 END IF;
 IF OLD.superseded_at IS NOT NULL
  OR NEW.superseded_at IS NULL
  OR (to_jsonb(NEW)-'superseded_at') IS DISTINCT FROM (to_jsonb(OLD)-'superseded_at') THEN
  RAISE EXCEPTION 'facility_publication_immutable' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER facility_publication_immutable
 BEFORE UPDATE OR DELETE ON synqoria_operations.facility_publications
 FOR EACH ROW EXECUTE FUNCTION synqoria_operations.facility_publication_immutable();
COMMIT;
