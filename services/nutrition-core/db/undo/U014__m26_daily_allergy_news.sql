-- MEDICURIA U014 (M26) - takes V014 back. Run by a person, never by the migrator, after the earlier service runs again. The audit records of the news stay.
BEGIN;
ALTER TABLE medicuria_nutrition.allergy_snapshots DROP COLUMN ward_news_at;
COMMIT;
