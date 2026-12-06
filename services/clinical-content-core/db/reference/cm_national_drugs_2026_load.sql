-- Loads medicuria_content.national_drug_reference from the staged Cameroon 2026 reference snapshot
-- (schema medicuria_cm_ref_20261206, loaded from MEDICURIA_Cameroon_Reference.sql: DPML AMM directory + LNME 2022).
-- Run as the migration role after V005. Insert-only and idempotent (ON CONFLICT DO NOTHING): institutional data is
-- never deleted by a load. Nothing here is active for clinical use.
BEGIN;

-- essential-medicine presentation lines, one row per molecule/strength/form across facility tiers
WITH lines AS (
 SELECT e.designation_fr AS inn, nullif(btrim(p.strength_text),'') AS strength, nullif(btrim(p.form_text),'') AS form,
        e.facility_tier, e.therapeutic_class_fr, e.record_id, e.source_pdf_url
   FROM medicuria_cm_ref_20261206.essential_list e
   JOIN medicuria_cm_ref_20261206.essential_presentation_lines p ON p.record_id=e.record_id
  WHERE nullif(btrim(e.designation_fr),'') IS NOT NULL
), grouped AS (
 SELECT lower(btrim(inn)) k1, lower(coalesce(strength,'')) k2, lower(coalesce(form,'')) k3,
        min(inn) inn, min(strength) strength, min(form) form, array_agg(DISTINCT facility_tier ORDER BY facility_tier) tiers,
        min(therapeutic_class_fr) cls, min(record_id) rec, min(source_pdf_url) url
   FROM lines GROUP BY 1,2,3
)
INSERT INTO medicuria_content.national_drug_reference(ref_code,release_label,source_kind,inn_fr,inn_en,strength,form,facility_tiers,
  therapeutic_class,source_record_id,source_url)
SELECT 'LNME-'||substr(md5(k1||'|'||k2||'|'||k3),1,16),'CM-2026-12-06','LNME',left(g.inn,500),
  (SELECT a.search_alias_en FROM medicuria_cm_ref_20261206.english_search_aliases a
    WHERE lower(a.source_label_fr)=g.k1 AND a.domain='essential_medicine' LIMIT 1),
  left(g.strength,300),left(g.form,300),g.tiers,left(g.cls,300),g.rec,left(g.url,500)
FROM grouped g
ON CONFLICT (ref_code) DO NOTHING;

-- authorised products (AMM directory); expired authorisations are kept and flagged by authorization_end
INSERT INTO medicuria_content.national_drug_reference(ref_code,release_label,source_kind,inn_fr,inn_en,brand_presentation,amm_number,holder,
  authorization_end,source_record_id,source_url)
SELECT 'AMM-'||a.snapshot_row_id,'CM-2026-12-06','AMM',left(coalesce(nullif(btrim(a.inn_source),''),a.product_presentation_source),500),
  (SELECT s.search_alias_en FROM medicuria_cm_ref_20261206.english_search_aliases s
    WHERE lower(s.source_label_fr)=lower(btrim(a.inn_source)) LIMIT 1),
  left(a.product_presentation_source,1000),nullif(btrim(a.amm_source),''),left(a.holder_source,300),a.printed_end_date_iso,
  coalesce(a.catalogue_record_id,a.snapshot_row_id),left(a.directory_url,500)
FROM medicuria_cm_ref_20261206.amm_products a
WHERE a.active_for_clinical_use = false AND nullif(btrim(coalesce(a.inn_source,a.product_presentation_source)),'') IS NOT NULL
ON CONFLICT (ref_code) DO NOTHING;
COMMIT;
