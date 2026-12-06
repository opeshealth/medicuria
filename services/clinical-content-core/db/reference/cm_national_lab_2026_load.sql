-- Loads medicuria_content.national_lab_reference from the staged Cameroon 2026 laboratory sources
-- (schema medicuria_cm_ref_20261206): MINSANTE 2022 standards and minimum packages, LNME 2022 lab annex,
-- CPC Yaoundé 2024 test menu. Rows flagged in lab_source_exceptions are left out; source cross-references,
-- families and specimen variants of the CPC menu are left out. One row per discipline/section/test.
-- Insert-only and idempotent: institutional data is never deleted by a load. Nothing is active for clinical use.
BEGIN;
WITH src AS (
 SELECT s.discipline_fr d, nullif(btrim(s.section_fr),'') sec, btrim(s.test_fr) t, NULL::text spec,
        string_to_array(nullif(s.lab_levels_marked,''),'|') lv, 'MINSANTE-2022'::text k, NULL::text ref,
        s.record_status <> 'reference' clar, s.record_id rid, s.source_url url, nullif(s.review_note,'') note
   FROM medicuria_cm_ref_20261206.national_lab_standards s
  WHERE NOT EXISTS (SELECT 1 FROM medicuria_cm_ref_20261206.lab_source_exceptions x WHERE x.snapshot_row_id=s.snapshot_row_id)
 UNION ALL
 SELECT p.discipline_fr, NULL, btrim(p.test_or_capability_fr), NULL, ARRAY[p.explicit_level], 'MINSANTE-2022-PACKAGE', NULL,
        false, p.record_id, p.source_url, nullif(p.review_note,'')
   FROM medicuria_cm_ref_20261206.national_minimum_packages p
 UNION ALL
 SELECT c.discipline_fr, NULL, btrim(c.test_fr), nullif(c.specimen_examples_fr,''), '{}', 'CPC-2024',
        CASE WHEN nullif(c.referral_evidence,'') IS NOT NULL THEN 'CPC menu: performed by referral (Cerba)' END,
        false, c.record_id, c.source_url, nullif(c.review_note,'')
   FROM medicuria_cm_ref_20261206.cpc_lab_menu c
  WHERE c.record_type='catalogue_test'
    AND NOT EXISTS (SELECT 1 FROM medicuria_cm_ref_20261206.lab_source_exceptions x WHERE x.snapshot_row_id=c.snapshot_row_id)
 UNION ALL
 SELECT l.source_section, NULL, btrim(l.source_label_fr), NULL, '{}', 'LNME-2022', NULL, false, l.record_id, l.source_url, NULL
   FROM medicuria_cm_ref_20261206.lnme_lab_annex l
  WHERE NOT EXISTS (SELECT 1 FROM medicuria_cm_ref_20261206.lab_source_exceptions x WHERE x.snapshot_row_id=l.snapshot_row_id)
), keyed AS (
 SELECT lower(coalesce(d,''))||'|'||lower(coalesce(sec,''))||'|'||lower(t) key, src.* FROM src WHERE length(t)>0
)
INSERT INTO medicuria_content.national_lab_reference(ref_code,release_label,test_fr,test_en,discipline_fr,section_fr,specimen_fr,
  lab_levels,source_kinds,referral_note,needs_clarification,source_count,source_record_ids,source_urls,review_note)
SELECT 'LAB-'||substr(md5(key),1,16),'CM-2026-12-06',left(min(t),500),
  (SELECT a.search_alias_en FROM medicuria_cm_ref_20261206.english_search_aliases a
    WHERE a.domain='laboratory' AND lower(a.source_label_fr)=lower(min(t)) LIMIT 1),
  left(min(d),200),left(min(sec),300),left(string_agg(DISTINCT spec,' | '),500),
  coalesce((SELECT array_agg(DISTINCT x ORDER BY x) FROM keyed k2, unnest(k2.lv) x WHERE k2.key=keyed.key),'{}'),
  array_agg(DISTINCT k ORDER BY k),min(ref),bool_or(clar),count(*),array_agg(rid ORDER BY rid),
  coalesce(array_agg(DISTINCT url) FILTER (WHERE url IS NOT NULL),'{}'),left(string_agg(DISTINCT note,'; '),1000)
FROM keyed GROUP BY key
ON CONFLICT (ref_code) DO NOTHING;
COMMIT;
