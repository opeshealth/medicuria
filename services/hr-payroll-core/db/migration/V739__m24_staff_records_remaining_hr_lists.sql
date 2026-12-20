-- M24 V739 (additive): the staff records register (V510) also keeps the remaining drawn HR lists of 9-hr.html that showed
-- "Not connected" (recruitment, training and performance, conduct, statutory declarations, benefits, exit and HR-office registers).
-- Fields and steps are the drawing's, checked per kind by StaffRecordService; the V510 trigger keeps maker-checker, immutability
-- and no deletion for all of them. The kind list is widened, never narrowed. Stock requests stay with the stock office (M22).
BEGIN;
DO $m$
DECLARE c record; kinds text[] := ARRAY['vacancies','applications','training','appraisals','discipline','grievances','establishment','workforce-plan','job-descriptions','adverts','interviews','preemployment','offers','externals','cnps-registration','payment-issues','journals','cnps-declarations','tax-declarations','annual-returns','claims','medical-cover','attachments','bonuses','housing','transport','meals','training-plan','mandatory','bonds','improvement-plans','protected-reports','delegate-meetings','revocations','keys','assets','deaths','reminders','hr-rules','audit-reviews','imports'];
        lit text;
BEGIN
 FOR c IN SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
          WHERE conrelid='medicuria_hr.staff_records'::regclass AND contype='c'
            AND pg_get_constraintdef(oid) ~ '\(kind\)::text = ANY|kind IN|kind\)::text = ANY'
            AND pg_get_constraintdef(oid) !~ 'staff_id'
 LOOP
  FOR lit IN SELECT (regexp_matches(c.def, '''([a-z-]+)''', 'g'))[1] LOOP
   IF NOT lit = ANY(kinds) THEN kinds := kinds || lit; END IF;
  END LOOP;
  EXECUTE format('ALTER TABLE medicuria_hr.staff_records DROP CONSTRAINT %I', c.conname);
 END LOOP;
 EXECUTE format('ALTER TABLE medicuria_hr.staff_records ADD CONSTRAINT staff_records_kind_check CHECK (kind IN (%s))',
   (SELECT string_agg(quote_literal(k), ',' ORDER BY k) FROM unnest(kinds) k));
 -- the offline entry log is not about one person: it joins the kinds that may have no staff member
 kinds := ARRAY['vacancies','applications','establishment','workforce-plan','job-descriptions','adverts','interviews','preemployment','offers','externals','journals','cnps-declarations','tax-declarations','annual-returns','bonuses','training-plan','delegate-meetings','hr-rules','audit-reviews','imports'];
 FOR c IN SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
          WHERE conrelid='medicuria_hr.staff_records'::regclass AND contype='c'
            AND pg_get_constraintdef(oid) ~ 'staff_id IS NOT NULL'
 LOOP
  FOR lit IN SELECT (regexp_matches(c.def, '''([a-z-]+)''', 'g'))[1] LOOP
   IF NOT lit = ANY(kinds) THEN kinds := kinds || lit; END IF;
  END LOOP;
  EXECUTE format('ALTER TABLE medicuria_hr.staff_records DROP CONSTRAINT %I', c.conname);
 END LOOP;
 EXECUTE format('ALTER TABLE medicuria_hr.staff_records ADD CONSTRAINT staff_records_staff_required CHECK (kind IN (%s) OR staff_id IS NOT NULL)',
   (SELECT string_agg(quote_literal(k), ',' ORDER BY k) FROM unnest(kinds) k));
END $m$;
COMMIT;
