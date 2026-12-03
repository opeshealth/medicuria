-- M29: effective-dating, change-impact snapshot, rollback lineage and DB-enforced immutability
-- of facility_publications. Additive; no new table (FORCE RLS inherited from V004).
-- Renumbered from V030 (operations-core had two V030 files). The statements are unchanged, but
-- databases built while it was V030 already contain them, and re-running them would fail or, for the
-- effective_at backfill, rewrite history. So: already-applied is a no-op, partly-applied refuses.
BEGIN;
DO $v031$
BEGIN
 IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='medicuria_operations'
   AND table_name='facility_publications' AND column_name='effective_at') THEN
  IF NOT EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='medicuria_operations' AND c.relname='facility_publications'
       AND t.tgname='facility_publication_immutable' AND NOT t.tgisinternal)
   OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='rollback_lineage'
     AND conrelid='medicuria_operations.facility_publications'::regclass)
   OR to_regclass('medicuria_operations.facility_publication_key_history') IS NULL THEN
   RAISE EXCEPTION 'V031 found a partial M29 effective-dating schema; inspect before continuing';
  END IF;
  RAISE NOTICE 'V031 already applied under its former V030 number; nothing to do';
  RETURN;
 END IF;
ALTER TABLE medicuria_operations.facility_publications
 ADD COLUMN effective_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ADD COLUMN change_impact varchar(1000),
 ADD COLUMN rollback_of uuid REFERENCES medicuria_operations.facility_publications(publication_id),
 ADD COLUMN publication_kind varchar(12) NOT NULL DEFAULT 'PUBLISH'
  CHECK(publication_kind IN('PUBLISH','ROLLBACK'));
UPDATE medicuria_operations.facility_publications SET effective_at=published_at;
ALTER TABLE medicuria_operations.facility_publications
 ADD CONSTRAINT rollback_lineage CHECK((publication_kind='ROLLBACK')=(rollback_of IS NOT NULL));
CREATE INDEX facility_publication_key_history
 ON medicuria_operations.facility_publications(cell_id,facility_id,config_key,effective_at DESC);

CREATE FUNCTION medicuria_operations.facility_publication_immutable() RETURNS trigger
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
 BEFORE UPDATE OR DELETE ON medicuria_operations.facility_publications
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.facility_publication_immutable();
END $v031$;
COMMIT;
