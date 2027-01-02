-- MEDICURIA U1697 - takes V1697 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It refuses while the table holds records: they are patient history and may exist nowhere else. Keep them (the earlier service does not see the table).
-- The migrator's list (medicuria_migrator.applied) still names V1697 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DO $keep$ BEGIN
 IF EXISTS (SELECT 1 FROM former_clinical_records) THEN RAISE EXCEPTION 'former_clinical_records holds patient history: it is not removed'; END IF;
END $keep$;
DROP TABLE former_clinical_records;
DROP FUNCTION former_clinical_records_fixed();
COMMIT;
