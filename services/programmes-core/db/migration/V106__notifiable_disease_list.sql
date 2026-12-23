-- The notifiable diseases a hospital starts from, offered as drafts, and the ICD-10 codes of each one so a recorded diagnosis can be recognised.
-- Source: WHO Regional Office for Africa, Technical Guidelines for Integrated Disease Surveillance and Response, 3rd edition, 2019 (immediate
-- notification: within 24 hours). ICD-10 codes: WHO ICD-10, 2019 version. Nothing is in force until a hospital approves the draft; each hospital
-- retires or adds conditions to follow the list its ministry publishes.
BEGIN;
ALTER TABLE medicuria_programmes.sur_conditions ADD COLUMN icd_prefixes text[] NOT NULL DEFAULT '{}'
 CHECK(cardinality(icd_prefixes)<=20 AND array_position(icd_prefixes,NULL) IS NULL);
CREATE TABLE medicuria_programmes.sur_condition_catalogue(
 code varchar(80) PRIMARY KEY, label_en varchar(160) NOT NULL, label_fr varchar(160) NOT NULL, icd_prefixes text[] NOT NULL,
 notify_within_hours int NOT NULL CHECK(notify_within_hours BETWEEN 1 AND 720), source varchar(120) NOT NULL);
INSERT INTO medicuria_programmes.sur_condition_catalogue(code,label_en,label_fr,icd_prefixes,notify_within_hours,source)
SELECT v.code,v.en,v.fr,v.icd,24,'WHO-AFRO-IDSR-3-2019' FROM (VALUES
 ('IDSR-CHOLERA','Cholera','Choléra',ARRAY['A00']),
 ('IDSR-MEASLES','Measles','Rougeole',ARRAY['B05']),
 ('IDSR-MENINGITIS','Meningococcal meningitis','Méningite à méningocoque',ARRAY['A39']),
 ('IDSR-YELLOW-FEVER','Yellow fever','Fièvre jaune',ARRAY['A95']),
 ('IDSR-POLIO','Acute poliomyelitis','Poliomyélite aiguë',ARRAY['A80']),
 ('IDSR-NEONATAL-TETANUS','Neonatal tetanus','Tétanos néonatal',ARRAY['A33']),
 ('IDSR-PLAGUE','Plague','Peste',ARRAY['A20']),
 ('IDSR-ANTHRAX','Anthrax','Charbon',ARRAY['A22']),
 ('IDSR-RABIES','Rabies','Rage humaine',ARRAY['A82']),
 ('IDSR-DENGUE','Dengue','Dengue',ARRAY['A90','A91','A97']),
 ('IDSR-VHF','Viral haemorrhagic fever (Ebola, Marburg, Lassa, Crimean-Congo)','Fièvre hémorragique virale (Ebola, Marburg, Lassa, Crimée-Congo)',ARRAY['A96','A98','A99']),
 ('IDSR-MPOX','Mpox','Mpox (variole du singe)',ARRAY['B04']),
 ('IDSR-SMALLPOX','Smallpox','Variole',ARRAY['B03'])
) v(code,en,fr,icd);
-- The same list for every hospital: the service may read it, nobody but the owner of the database changes it. FORCE row-level security as on every table.
ALTER TABLE medicuria_programmes.sur_condition_catalogue ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_programmes.sur_condition_catalogue FORCE ROW LEVEL SECURITY;
CREATE POLICY sur_condition_catalogue_read ON medicuria_programmes.sur_condition_catalogue FOR SELECT TO medicuria_programmes_runtime USING (true);
REVOKE ALL ON medicuria_programmes.sur_condition_catalogue FROM PUBLIC;
GRANT SELECT ON medicuria_programmes.sur_condition_catalogue TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
