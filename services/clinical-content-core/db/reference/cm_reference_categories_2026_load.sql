-- Fills browse categories from the staged master catalogue (schema medicuria_cm_ref_20261206) after V008.
-- Only fills empty categories (idempotent); never deletes. Run as the migration role.
BEGIN;
-- essential-list lines: the most frequent published category for the same French designation
UPDATE medicuria_content.national_drug_reference r SET category_key=c.k,category_en=left(c.en,200),category_fr=left(c.fr,200),category_basis='LNME'
FROM (SELECT DISTINCT ON (lower(btrim(designation_fr))) lower(btrim(designation_fr)) d,category_key k,category_en en,category_fr fr
        FROM medicuria_cm_ref_20261206.lnme_classification WHERE category_key IS NOT NULL
       GROUP BY 1,2,3,4 ORDER BY 1,count(*) DESC,2) c
WHERE r.source_kind='LNME' AND r.category_key IS NULL AND lower(btrim(r.inn_fr))=c.d;
-- authorised products: only a single essential-list candidate, flagged as a candidate
UPDATE medicuria_content.national_drug_reference r SET category_key=a.candidate_category_keys,category_en=left(a.candidate_categories_en,200),
  category_fr=left(a.candidate_categories_fr,200),category_basis='INGREDIENT_CANDIDATE'
FROM medicuria_cm_ref_20261206.amm_classification_review a
WHERE r.source_kind='AMM' AND r.category_key IS NULL AND a.review_status='one_LNME_category_candidate'
  AND r.ref_code='AMM-'||a.source_snapshot_row_id;
-- laboratory tests: the most frequent classification over the test's source records
UPDATE medicuria_content.national_lab_reference r SET category_key=c.category_key,category_en=c.category_en,category_fr=c.category_fr,
  subcategory_key=c.subcategory_key,subcategory_en=c.subcategory_en,subcategory_fr=c.subcategory_fr
FROM (SELECT DISTINCT ON (x.ref_code) x.ref_code,l.category_key,l.category_en,l.category_fr,l.subcategory_key,l.subcategory_en,l.subcategory_fr
        FROM medicuria_content.national_lab_reference x
        JOIN medicuria_cm_ref_20261206.lab_classification l ON l.source_record_id = ANY(x.source_record_ids)
       GROUP BY 1,2,3,4,5,6,7 ORDER BY x.ref_code,count(*) DESC,2,5) c
WHERE r.ref_code=c.ref_code AND r.category_key IS NULL;
COMMIT;
