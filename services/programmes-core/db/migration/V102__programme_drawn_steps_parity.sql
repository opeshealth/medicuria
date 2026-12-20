-- Drawn steps on more programme pages (parity 2026-12-19), in the same programme_signoffs table as V100/V101. The source record is never changed.
-- lookup: Health ID requests; enrol, support: UHC applications; recon: reconciliation runs; decisions: messages received; idsr, mreport, notify,
-- expend: reports to an outside body. Their "Send" is held in PENDING_OWNER_APPROVAL: nothing is transmitted by this service.
BEGIN;
ALTER TABLE medicuria_programmes.programme_signoffs ALTER COLUMN status TYPE varchar(24);
ALTER TABLE medicuria_programmes.programme_register_steps ALTER COLUMN from_status TYPE varchar(24), ALTER COLUMN to_status TYPE varchar(24);
ALTER TABLE medicuria_programmes.programme_signoffs DROP CONSTRAINT programme_signoffs_screen_check;
ALTER TABLE medicuria_programmes.programme_signoffs ADD CONSTRAINT programme_signoffs_screen_check
 CHECK(screen IN('pregnancy','vaccine','delivery','plan','severe','mtest','labreview','classify','mcase','caselist','renew','check',
  'lookup','enrol','support','recon','decisions','idsr','mreport','notify','expend'));
ALTER TABLE medicuria_programmes.programme_signoffs DROP CONSTRAINT programme_signoffs_status_check;
ALTER TABLE medicuria_programmes.programme_signoffs ADD CONSTRAINT programme_signoffs_status_check
 CHECK(status IN('NEW','PENDING','OK','DONE','REJECTED','CLOSED','OPEN','SENT','PROGRESS','PENDING_OWNER_APPROVAL'));

CREATE OR REPLACE FUNCTION medicuria_programmes.programme_signoff_transition() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE from_status text := CASE WHEN TG_OP='INSERT' THEN (CASE WHEN NEW.screen IN('mcase','caselist','recon') THEN 'OPEN'
  WHEN NEW.screen='support' THEN 'PENDING' ELSE 'NEW' END) ELSE OLD.status END;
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
   'renew:NEW>DONE','renew:ALERT>DONE','check:NEW>DONE',
   'lookup:NEW>DONE','lookup:NEW>REJECTED',
   'enrol:NEW>SENT','enrol:SENT>OK','enrol:SENT>REJECTED',
   'support:PENDING>OK','support:PENDING>REJECTED',
   'recon:OPEN>OPEN','recon:OPEN>CLOSED',
   'decisions:NEW>PROGRESS','decisions:PROGRESS>DONE',
   'idsr:NEW>PENDING','idsr:PENDING>PENDING_OWNER_APPROVAL','idsr:SENT>DONE','idsr:SENT>NEW','idsr:ALERT>PENDING',
   'mreport:NEW>PENDING','mreport:PENDING>PENDING_OWNER_APPROVAL','mreport:SENT>DONE','mreport:SENT>NEW',
   'notify:NEW>PENDING','notify:PENDING>PENDING_OWNER_APPROVAL','notify:SENT>DONE','notify:SENT>NEW',
   'expend:NEW>PENDING','expend:PENDING>PENDING_OWNER_APPROVAL','expend:SENT>DONE','expend:SENT>NEW'])) THEN
  RAISE EXCEPTION 'programmes_invalid_transition: % % to %',NEW.screen,from_status,NEW.status USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
COMMIT;
