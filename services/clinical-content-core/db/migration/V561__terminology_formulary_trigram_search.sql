-- MEDICURIA V561: trigram indexes for the "contains" searches in TerminologyService.search and FormularyService.list.
-- Both build lower(column) LIKE '%term%'; a b-tree (concepts_search_en) cannot serve a leading wildcard, so every keystroke scanned the
-- whole concept and formulary tables. GIN trigram indexes on the exact expressions let PostgreSQL answer from the index. Results unchanged.
-- pg_trgm is a trusted contrib extension (PostgreSQL 13+). If the migration role may not create it, the block logs a notice and changes
-- nothing, so the migration never fails; the operator can then run CREATE EXTENSION pg_trgm as owner and re-apply the CREATE INDEX lines.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  EXECUTE 'CREATE INDEX IF NOT EXISTS concepts_display_en_trgm ON medicuria_content.concepts USING gin (lower(display_en) gin_trgm_ops)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS concepts_display_fr_trgm ON medicuria_content.concepts USING gin (lower(coalesce(display_fr,'''')) gin_trgm_ops)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS concepts_code_trgm ON medicuria_content.concepts USING gin (lower(code) gin_trgm_ops)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS concept_synonyms_trgm ON medicuria_content.concept_synonyms USING gin (lower(synonym) gin_trgm_ops)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS formulary_entry_key_trgm ON medicuria_content.formulary_entries USING gin (lower(entry_key) gin_trgm_ops)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS formulary_product_code_trgm ON medicuria_content.formulary_entries USING gin (lower(product_code) gin_trgm_ops)';
EXCEPTION WHEN insufficient_privilege OR undefined_file OR undefined_object THEN
  RAISE NOTICE 'pg_trgm unavailable (%); trigram search indexes skipped', SQLERRM;
END $$;
