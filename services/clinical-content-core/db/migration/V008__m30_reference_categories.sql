-- MEDICURIA M30 browse categories on the national references (Cameroon master catalogue 2026-12-06).
-- Navigation only: a category is never a clinical classification (no ATC) and never activates anything.
-- category_basis: LNME = published essential-list category; INGREDIENT_CANDIDATE = the single essential-list
-- category found for the product's ingredient, shown as "possible" until a pharmacist confirms it.
BEGIN;
ALTER TABLE medicuria_content.national_drug_reference
 ADD COLUMN category_key varchar(40), ADD COLUMN category_en varchar(200), ADD COLUMN category_fr varchar(200),
 ADD COLUMN category_basis varchar(30) CHECK (category_basis IN ('LNME','INGREDIENT_CANDIDATE'));
ALTER TABLE medicuria_content.national_lab_reference
 ADD COLUMN category_key varchar(60), ADD COLUMN category_en varchar(200), ADD COLUMN category_fr varchar(200),
 ADD COLUMN subcategory_key varchar(80), ADD COLUMN subcategory_en varchar(200), ADD COLUMN subcategory_fr varchar(200);
CREATE INDEX ndr_category_idx ON medicuria_content.national_drug_reference(category_key);
CREATE INDEX nlr_category_idx ON medicuria_content.national_lab_reference(category_key);
COMMIT;
