-- MEDICURIA V1141: the per-facility settings (V200) also accept module M31. V1140 stamps the document store limits from the M31 settings
-- document_store_max_bytes and document_store_media_types (FacilitySettings M31), but the module check of facility_settings and
-- facility_setting_history never listed M31, so an administrator could not change them. Widened from the current list, as V538 and V621 do.
BEGIN;
DO $$ DECLARE tbl text; con text; def text; mods text[]; BEGIN
 FOREACH tbl IN ARRAY ARRAY['facility_settings','facility_setting_history'] LOOP
  con:=tbl||'_module_id_check';
  SELECT pg_get_constraintdef(c.oid) INTO def FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid JOIN pg_namespace n ON n.oid=r.relnamespace
   WHERE n.nspname='medicuria_operations' AND r.relname=tbl AND c.conname=con;
  SELECT array_agg(DISTINCT m[1] ORDER BY m[1]) INTO mods FROM regexp_matches(COALESCE(def,''),'(M[0-9]{2})','g') AS m;
  IF mods IS NULL OR NOT ('M31'=ANY(mods)) THEN
   mods:=array(SELECT DISTINCT x FROM unnest(COALESCE(mods,ARRAY[]::text[])||ARRAY['M31']) x ORDER BY x);
   EXECUTE format('ALTER TABLE medicuria_operations.%I DROP CONSTRAINT IF EXISTS %I',tbl,con);
   EXECUTE format('ALTER TABLE medicuria_operations.%I ADD CONSTRAINT %I CHECK(module_id = ANY(%L::text[]))',tbl,con,mods);
  END IF;
 END LOOP;
END $$;
COMMIT;
