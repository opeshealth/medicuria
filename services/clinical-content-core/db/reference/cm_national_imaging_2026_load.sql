-- Loads medicuria_content.national_imaging_reference from the staged Cameroon imaging snapshot (256 source records,
-- schema medicuria_cm_ref_20261206.imaging_reference). One row per examination name + modality; repeated source rows
-- are merged with their record ids kept. Aliases and bare modality mentions are left out. Insert-only.
BEGIN;
INSERT INTO medicuria_content.national_imaging_reference(ref_code,release_label,exam_en,exam_fr,modality,entry_kind,needs_clarification,
  source_count,source_record_ids,source_urls,review_note)
SELECT 'IMG-'||substr(md5(lower(btrim(exam_en))||'|'||lower(modality)),1,16),'CM-2026-12-06',left(min(exam_en),500),left(min(exam_fr),500),
  left(min(modality),120),left(min(entry_kind),60),bool_or(source_record_kind='requires_clarification'),count(*),
  array_agg(record_id ORDER BY record_id),array_remove(array_agg(DISTINCT source_url),NULL),left(string_agg(DISTINCT review_note,' | '),1000)
FROM medicuria_cm_ref_20261206.imaging_reference
WHERE active_for_clinical_use='false' AND source_record_kind NOT IN ('alias_or_repeat','modality_only') AND nullif(btrim(exam_en),'') IS NOT NULL
GROUP BY lower(btrim(exam_en)),lower(modality)
ON CONFLICT (ref_code) DO NOTHING;
COMMIT;
