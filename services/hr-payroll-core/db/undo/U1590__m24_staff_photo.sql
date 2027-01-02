-- M24 U1590 - takes V1590 back. Run by a person, never by the migrator, after the earlier HR service runs again.
-- It stops while a photo is kept: dropping the table would lose the pictures of the staff. Save or remove them first.
-- The migrator's list still names V1590 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='15s';
DO $c$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.staff_photos WHERE content IS NOT NULL) THEN RAISE EXCEPTION 'U1590: staff photos exist; save or remove them first'; END IF;
END $c$;
DROP TABLE medicuria_hr.staff_photos;
DROP FUNCTION medicuria_hr.staff_photo_guard();
DROP FUNCTION medicuria_hr.staff_photo_setting(text,text);
COMMIT;
