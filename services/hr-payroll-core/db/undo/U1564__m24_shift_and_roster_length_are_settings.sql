-- M24 U1564 - takes V1564 back. Run by a person, never by the migrator, and only after the earlier HR service runs again.
-- It stops, before anything changes, when a shift outside 30 to 960 minutes or a roster longer than 63 days exists. Then leave V1564 in place: the earlier
-- service works with it and applies its own limits to what is new. Shifts and rosters are never deleted or shortened for an undo.
-- Saved settings stay; the earlier service does not read them, and they count again when the migration is applied again: set them back first if that is not wanted.
-- Order of the undo files: U1567, U1566, U1565, U1564, U1563, U1562.
-- The migrator's list still names V1564 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_hr.shift_templates, medicuria_hr.rosters IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ DECLARE a bigint; b bigint; BEGIN
 SELECT count(*) INTO a FROM medicuria_hr.shift_templates WHERE duration_minutes NOT BETWEEN 30 AND 960;
 SELECT count(*) INTO b FROM medicuria_hr.rosters WHERE period_end-period_start>62;
 IF a+b>0 THEN
  RAISE EXCEPTION 'U1564 stopped and changed nothing: % shifts outside 30 to 960 minutes and % rosters longer than 63 days exist',a,b
   USING HINT='Leave V1564 in place: the earlier HR service works with it and keeps its own limits for new ones. Do not delete or shorten these rows.';
 END IF;
END $u$;
ALTER TABLE medicuria_hr.shift_templates DROP CONSTRAINT shift_template_length;
ALTER TABLE medicuria_hr.shift_templates ADD CONSTRAINT shift_templates_duration_minutes_check CHECK(duration_minutes BETWEEN 30 AND 960);
ALTER TABLE medicuria_hr.rosters DROP CONSTRAINT roster_length;
ALTER TABLE medicuria_hr.rosters ADD CONSTRAINT rosters_check CHECK(period_end>=period_start AND period_end-period_start<=62);
COMMIT;
