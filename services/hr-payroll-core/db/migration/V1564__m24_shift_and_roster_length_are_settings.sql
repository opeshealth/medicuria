-- M24 V1564: the length of a shift and of a roster are hospital settings (shift_min_minutes 30, shift_max_minutes 960, roster_max_days 63, as before).
-- The service checks the hospital's own limits; the database keeps the widest bounds a setting can reach. No row changes.
-- Apply before the HR service of the same release; the earlier service keeps working. Undo: U1564.
BEGIN;
DO $c$
DECLARE c record; n int := 0;
BEGIN
 -- The two checks of V001 have no name of their own there.
 FOR c IN SELECT conrelid::regclass AS rel,conname FROM pg_constraint WHERE contype='c' AND ((conrelid='medicuria_hr.shift_templates'::regclass AND pg_get_constraintdef(oid) LIKE '%duration_minutes%')
   OR (conrelid='medicuria_hr.rosters'::regclass AND pg_get_constraintdef(oid) LIKE '%period_end - period_start%')) LOOP
  EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',c.rel,c.conname);n:=n+1;
 END LOOP;
 IF n<>2 THEN RAISE EXCEPTION 'expected two checks of V001, found %',n; END IF;
END $c$;
ALTER TABLE medicuria_hr.shift_templates ADD CONSTRAINT shift_template_length CHECK(duration_minutes BETWEEN 15 AND 1440);
ALTER TABLE medicuria_hr.rosters ADD CONSTRAINT roster_length CHECK(period_end>=period_start AND period_end-period_start<=185);
COMMIT;
