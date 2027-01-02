-- MEDICURIA V1699 - M01 registration: the name as the search compares it is kept beside the name (2 January 2027). Additive.
-- The search by name takes the accents, the case and the punctuation off every patient's name, at every search. With 58,000 patients that work is most of
-- the time. name_key is that same form, worked out by PostgreSQL itself whenever legal_name is written, so it can never differ from the name.
-- The name already stands in this table unsealed, under the same row-level security: name_key shows nothing new and has the same readers.
-- No index: a word may stand anywhere in the name, and under row-level security PostgreSQL does not use a text index for that. The key is read row by row.
-- The expression is PatientAttributeService.nameKey; change both together. The table is written again once, for a moment; nobody reads it meanwhile.
-- No grant is needed: SELECT and INSERT are table-wide (R001), and a generated column is never written by anyone. Undo: db/undo/U1699.
BEGIN;
SET LOCAL lock_timeout = '10s';
ALTER TABLE patient_registration_demographics ADD COLUMN name_key text
 GENERATED ALWAYS AS (btrim(regexp_replace(lower(regexp_replace(normalize(legal_name,NFKD),'[\u0300-\u036f]','','g')),'[^[:alnum:]]+',' ','g'))) STORED;
COMMENT ON COLUMN patient_registration_demographics.name_key IS 'legal_name in lower-case words without accents or punctuation, for the search by name; worked out by the database';
COMMIT;
