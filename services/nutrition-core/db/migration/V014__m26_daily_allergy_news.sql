-- MEDICURIA V014 (M26, additive): when the ward last said that a patient's allergy list is unchanged. The setting accept_daily_allergy_news decides
-- whether that counts as recent. The previous version keeps running: it neither reads nor writes the column.
BEGIN;
ALTER TABLE medicuria_nutrition.allergy_snapshots ADD COLUMN ward_news_at timestamptz;
COMMIT;
