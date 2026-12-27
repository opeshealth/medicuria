-- M24 U1562 - takes V1562 back. Run by a person, never by the migrator, and only after the earlier HR service runs again.
-- It stops when a pass longer than 24 hours was given: the earlier check refuses such a row. A saved setting stays in facility_settings; the earlier service does not read it.
-- The migrator's list still names V1562 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_hr.visitor_passes IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
-- When it stops: leave V1562 in place, the earlier service works with it and gives passes of at most 24 hours.
DO $u$ DECLARE a bigint; BEGIN
 SELECT count(*) INTO a FROM medicuria_hr.visitor_passes WHERE valid_until>valid_from+interval '24 hours';
 IF a>0 THEN
  RAISE EXCEPTION 'U1562 stopped and changed nothing: % visitor passes longer than 24 hours were given',a
   USING HINT='Leave V1562 in place: the earlier HR service works with it and gives passes of at most 24 hours. Do not delete or shorten these passes.';
 END IF;
END $u$;
DROP TRIGGER a_visitor_pass_hours_stamp ON medicuria_hr.visitor_passes;
DROP FUNCTION medicuria_hr.visitor_pass_hours_stamp();
ALTER TABLE medicuria_hr.visitor_passes DROP CONSTRAINT visitor_pass_window;
ALTER TABLE medicuria_hr.visitor_passes ADD CONSTRAINT visitor_pass_window CHECK(valid_until>valid_from AND valid_until<=valid_from+interval '24 hours');
ALTER TABLE medicuria_hr.visitor_passes DROP COLUMN max_hours;
COMMIT;
