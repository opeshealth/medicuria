-- Drawn steps on surveillance cases (classify, mcase, caselist) and on UHC records (renew: contribution requests; check: stored eligibility
-- answers), in the same programme_signoffs table as V100. The case, the request and the stored answer are never changed by these steps. Each screen
-- has its own drawn start state and transitions, checked here; caselist "Correct" is an append-only correction (programme_corrections).
BEGIN;
ALTER TABLE medicuria_programmes.programme_signoffs DROP CONSTRAINT programme_signoffs_screen_check;
ALTER TABLE medicuria_programmes.programme_signoffs ADD CONSTRAINT programme_signoffs_screen_check
 CHECK(screen IN('pregnancy','vaccine','delivery','plan','severe','mtest','labreview','classify','mcase','caselist','renew','check'));
ALTER TABLE medicuria_programmes.programme_signoffs DROP CONSTRAINT programme_signoffs_status_check;
ALTER TABLE medicuria_programmes.programme_signoffs ADD CONSTRAINT programme_signoffs_status_check
 CHECK(status IN('NEW','PENDING','OK','DONE','REJECTED','CLOSED'));
ALTER TABLE medicuria_programmes.programme_corrections DROP CONSTRAINT programme_corrections_screen_check;
ALTER TABLE medicuria_programmes.programme_corrections ADD CONSTRAINT programme_corrections_screen_check
 CHECK(screen IN('fever','events','plan','outcome','outcomes','pregnancy','vaccine','caselist'));

-- The drawn start state of each screen (the state before the first step) and the drawn transitions, the only ones allowed.
CREATE OR REPLACE FUNCTION medicuria_programmes.programme_signoff_transition() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE from_status text := CASE WHEN TG_OP='INSERT' THEN (CASE WHEN NEW.screen IN('mcase','caselist') THEN 'OPEN' ELSE 'NEW' END) ELSE OLD.status END;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.screen<>OLD.screen OR NEW.record_id<>OLD.record_id) THEN
  RAISE EXCEPTION 'programmes_immutable_record: programme_signoffs' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NOT ((NEW.screen||':'||from_status||'>'||NEW.status) = ANY(ARRAY[
   'pregnancy:NEW>DONE','vaccine:NEW>DONE','plan:NEW>DONE','severe:NEW>DONE',
   'delivery:NEW>PENDING','delivery:PENDING>DONE','mtest:NEW>PENDING','mtest:PENDING>DONE',
   'labreview:NEW>DONE','labreview:NEW>REJECTED',
   'classify:NEW>PENDING','classify:PENDING>OK','classify:PENDING>NEW',
   'mcase:OPEN>CLOSED','caselist:OPEN>CLOSED',
   'renew:NEW>DONE','renew:ALERT>DONE','check:NEW>DONE'])) THEN
  RAISE EXCEPTION 'programmes_invalid_transition: % % to %',NEW.screen,from_status,NEW.status USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
COMMIT;
