-- M31 general print releases (V960) also record the language and the paper of a print, so the reception print log can show
-- "visit receipt, French, 80 mm thermal". Both are optional: releases recorded before this migration, and callers that do not
-- send them, keep NULL. Adding nullable columns rewrites no row, so the append-only trigger of V960 is not involved.
-- 'both' is a bilingual sheet (French first, then English: "FR + EN"), recorded as such rather than as its first language.
-- The paper list matches PrintReleaseStore.PAPERS.
ALTER TABLE medicuria_operations.m31_print_releases
 ADD COLUMN language varchar(4) CHECK(language IS NULL OR language IN('en','fr','both')),
 ADD COLUMN paper varchar(16) CHECK(paper IS NULL OR paper IN('A4','A5','A6','LETTER','THERMAL_80','THERMAL_58','LABEL'));
