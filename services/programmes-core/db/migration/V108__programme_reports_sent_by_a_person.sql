-- Two truths on the programme pages.
-- 1. Nothing leaves the hospital from these pages. A verified report is READY (kept as PENDING_OWNER_APPROVAL in programme_signoffs, as before) and
--    becomes SENT only when a person writes who sent it, on which day and by which way. Rows that were SENT before keep their state: the check does
--    not judge them again until their next step, and the page shows them as ready to send while nobody has written it.
-- 2. A malaria test, treatment plan or severe case keeps the reference of the hospital's own laboratory order, prescription or stay (owner_ref).
BEGIN;
ALTER TABLE medicuria_programmes.prog_reg_mreport ADD COLUMN sent_by varchar(160), ADD COLUMN sent_on date, ADD COLUMN sent_way varchar(12) CHECK(sent_way IN('PAPER','PHONE','MESSAGE','EMAIL','ONLINE'));
ALTER TABLE medicuria_programmes.prog_reg_mreport DROP CONSTRAINT prog_reg_mreport_status_check, ADD CONSTRAINT prog_reg_mreport_status_check CHECK(status IN('DONE','NEW','PENDING','READY','SENT'));
ALTER TABLE medicuria_programmes.prog_reg_mreport ADD CONSTRAINT prog_reg_mreport_sent_check CHECK(status<>'SENT' OR (sent_by IS NOT NULL AND sent_on IS NOT NULL AND sent_way IS NOT NULL)) NOT VALID;
DROP TRIGGER prog_reg_mreport_row ON medicuria_programmes.prog_reg_mreport;
CREATE TRIGGER prog_reg_mreport_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_mreport FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version','sent_by','sent_on','sent_way');
DROP TRIGGER prog_reg_mreport_status ON medicuria_programmes.prog_reg_mreport;
CREATE TRIGGER prog_reg_mreport_status BEFORE UPDATE ON medicuria_programmes.prog_reg_mreport FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>READY','READY>SENT','SENT>DONE','SENT>NEW');
ALTER TABLE medicuria_programmes.prog_reg_notify ADD COLUMN sent_by varchar(160), ADD COLUMN sent_on date, ADD COLUMN sent_way varchar(12) CHECK(sent_way IN('PAPER','PHONE','MESSAGE','EMAIL','ONLINE'));
ALTER TABLE medicuria_programmes.prog_reg_notify DROP CONSTRAINT prog_reg_notify_status_check, ADD CONSTRAINT prog_reg_notify_status_check CHECK(status IN('DONE','NEW','PENDING','READY','SENT'));
ALTER TABLE medicuria_programmes.prog_reg_notify ADD CONSTRAINT prog_reg_notify_sent_check CHECK(status<>'SENT' OR (sent_by IS NOT NULL AND sent_on IS NOT NULL AND sent_way IS NOT NULL)) NOT VALID;
DROP TRIGGER prog_reg_notify_row ON medicuria_programmes.prog_reg_notify;
CREATE TRIGGER prog_reg_notify_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_notify FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version','sent_by','sent_on','sent_way');
DROP TRIGGER prog_reg_notify_status ON medicuria_programmes.prog_reg_notify;
CREATE TRIGGER prog_reg_notify_status BEFORE UPDATE ON medicuria_programmes.prog_reg_notify FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>READY','READY>SENT','SENT>DONE','SENT>NEW');
ALTER TABLE medicuria_programmes.prog_reg_idsr ADD COLUMN sent_by varchar(160), ADD COLUMN sent_on date, ADD COLUMN sent_way varchar(12) CHECK(sent_way IN('PAPER','PHONE','MESSAGE','EMAIL','ONLINE'));
ALTER TABLE medicuria_programmes.prog_reg_idsr DROP CONSTRAINT prog_reg_idsr_status_check, ADD CONSTRAINT prog_reg_idsr_status_check CHECK(status IN('ALERT','DONE','NEW','PENDING','READY','SENT'));
ALTER TABLE medicuria_programmes.prog_reg_idsr ADD CONSTRAINT prog_reg_idsr_sent_check CHECK(status<>'SENT' OR (sent_by IS NOT NULL AND sent_on IS NOT NULL AND sent_way IS NOT NULL)) NOT VALID;
DROP TRIGGER prog_reg_idsr_row ON medicuria_programmes.prog_reg_idsr;
CREATE TRIGGER prog_reg_idsr_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_idsr FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version','sent_by','sent_on','sent_way');
DROP TRIGGER prog_reg_idsr_status ON medicuria_programmes.prog_reg_idsr;
CREATE TRIGGER prog_reg_idsr_status BEFORE UPDATE ON medicuria_programmes.prog_reg_idsr FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('ALERT>PENDING','NEW>PENDING','PENDING>READY','READY>SENT','SENT>DONE','SENT>NEW');
ALTER TABLE medicuria_programmes.prog_reg_access ADD COLUMN sent_by varchar(160), ADD COLUMN sent_on date, ADD COLUMN sent_way varchar(12) CHECK(sent_way IN('PAPER','PHONE','MESSAGE','EMAIL','ONLINE'));
ALTER TABLE medicuria_programmes.prog_reg_access DROP CONSTRAINT prog_reg_access_status_check, ADD CONSTRAINT prog_reg_access_status_check CHECK(status IN('DONE','NEW','PENDING','READY','SENT'));
ALTER TABLE medicuria_programmes.prog_reg_access ADD CONSTRAINT prog_reg_access_sent_check CHECK(status<>'SENT' OR (sent_by IS NOT NULL AND sent_on IS NOT NULL AND sent_way IS NOT NULL)) NOT VALID;
DROP TRIGGER prog_reg_access_row ON medicuria_programmes.prog_reg_access;
CREATE TRIGGER prog_reg_access_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_access FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version','sent_by','sent_on','sent_way');
DROP TRIGGER prog_reg_access_status ON medicuria_programmes.prog_reg_access;
CREATE TRIGGER prog_reg_access_status BEFORE UPDATE ON medicuria_programmes.prog_reg_access FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>READY','READY>SENT','SENT>DONE','SENT>NEW');
ALTER TABLE medicuria_programmes.prog_reg_expend ADD COLUMN sent_by varchar(160), ADD COLUMN sent_on date, ADD COLUMN sent_way varchar(12) CHECK(sent_way IN('PAPER','PHONE','MESSAGE','EMAIL','ONLINE'));
ALTER TABLE medicuria_programmes.prog_reg_expend DROP CONSTRAINT prog_reg_expend_status_check, ADD CONSTRAINT prog_reg_expend_status_check CHECK(status IN('DONE','NEW','PENDING','READY','SENT'));
ALTER TABLE medicuria_programmes.prog_reg_expend ADD CONSTRAINT prog_reg_expend_sent_check CHECK(status<>'SENT' OR (sent_by IS NOT NULL AND sent_on IS NOT NULL AND sent_way IS NOT NULL)) NOT VALID;
DROP TRIGGER prog_reg_expend_row ON medicuria_programmes.prog_reg_expend;
CREATE TRIGGER prog_reg_expend_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_expend FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version','sent_by','sent_on','sent_way');
DROP TRIGGER prog_reg_expend_status ON medicuria_programmes.prog_reg_expend;
CREATE TRIGGER prog_reg_expend_status BEFORE UPDATE ON medicuria_programmes.prog_reg_expend FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('NEW>PENDING','PENDING>READY','READY>SENT','SENT>DONE','SENT>NEW');

ALTER TABLE medicuria_programmes.programme_signoffs ADD COLUMN sent_by varchar(160), ADD COLUMN sent_on date, ADD COLUMN sent_way varchar(12) CHECK(sent_way IN('PAPER','PHONE','MESSAGE','EMAIL','ONLINE'));
ALTER TABLE medicuria_programmes.programme_signoffs ADD CONSTRAINT programme_signoffs_sent_check
 CHECK(status<>'SENT' OR screen NOT IN('idsr','mreport','notify','expend','access') OR (sent_by IS NOT NULL AND sent_on IS NOT NULL AND sent_way IS NOT NULL)) NOT VALID;
DROP TRIGGER programme_signoffs_row ON medicuria_programmes.programme_signoffs;
CREATE TRIGGER programme_signoffs_row BEFORE UPDATE OR DELETE ON medicuria_programmes.programme_signoffs FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version','sent_by','sent_on','sent_way');
CREATE OR REPLACE FUNCTION medicuria_programmes.programme_signoff_transition() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE def_start text := CASE WHEN NEW.screen IN('mcase','caselist','recon','mover','receivables') THEN 'OPEN' WHEN NEW.screen='support' THEN 'PENDING'
  WHEN NEW.screen IN('commodity','sdash') THEN 'OK' WHEN NEW.screen='costs' THEN 'ACTIVE' WHEN NEW.screen='outbox' THEN 'SENT' ELSE 'NEW' END;
 from_status text;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.screen<>OLD.screen OR NEW.record_id<>OLD.record_id OR NEW.start_status IS DISTINCT FROM OLD.start_status) THEN
  RAISE EXCEPTION 'programmes_immutable_record: programme_signoffs' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF TG_OP='INSERT' THEN
  from_status := coalesce(NEW.start_status,def_start);
  -- A start other than the screen's default only where the drawing has one: Alert rows (commodity, sdash, outbox) and a missing IDSR report.
  IF from_status<>def_start AND NOT ((NEW.screen||':'||from_status) = ANY(ARRAY['commodity:ALERT','sdash:ALERT','outbox:ALERT','idsr:ALERT'])) THEN
   RAISE EXCEPTION 'programmes_invalid_transition: % starts %',NEW.screen,from_status USING ERRCODE='integrity_constraint_violation';
  END IF;
  IF NEW.screen='idsr' AND from_status='ALERT' AND NOT EXISTS(SELECT 1 FROM medicuria_programmes.sur_report_roster r WHERE r.id=NEW.record_id AND r.due_at<clock_timestamp()
    AND NOT EXISTS(SELECT 1 FROM medicuria_programmes.sur_report_revisions v WHERE v.roster_id=r.id AND v.status='SUBMITTED')) THEN
   RAISE EXCEPTION 'programmes_invalid_transition: idsr report is not missing' USING ERRCODE='integrity_constraint_violation';
  END IF;
 ELSE from_status := OLD.status;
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
   'idsr:NEW>PENDING','idsr:PENDING>PENDING_OWNER_APPROVAL','idsr:PENDING_OWNER_APPROVAL>SENT','idsr:SENT>DONE','idsr:SENT>NEW','idsr:ALERT>PENDING',
   'mreport:NEW>PENDING','mreport:PENDING>PENDING_OWNER_APPROVAL','mreport:PENDING_OWNER_APPROVAL>SENT','mreport:SENT>DONE','mreport:SENT>NEW',
   'notify:NEW>PENDING','notify:PENDING>PENDING_OWNER_APPROVAL','notify:PENDING_OWNER_APPROVAL>SENT','notify:SENT>DONE','notify:SENT>NEW',
   'expend:NEW>PENDING','expend:PENDING>PENDING_OWNER_APPROVAL','expend:PENDING_OWNER_APPROVAL>SENT','expend:SENT>DONE','expend:SENT>NEW',
   'mover:OPEN>CLOSED','commodity:OK>SENT','commodity:ALERT>SENT','commodity:SENT>OK',
   'receivables:OPEN>OPEN','receivables:OPEN>DONE','receivables:OPEN>PENDING','receivables:PENDING>CLOSED',
   'sdash:ALERT>PROGRESS','sdash:PROGRESS>OK',
   'reserve:NEW>SENT','reserve:SENT>OK','reserve:SENT>REJECTED','reserve:OK>CLOSED',
   'access:NEW>PENDING','access:PENDING>PENDING_OWNER_APPROVAL','access:PENDING_OWNER_APPROVAL>SENT','access:SENT>DONE','access:SENT>NEW',
   'remit:NEW>PENDING','remit:PENDING>DONE','costs:ACTIVE>ACTIVE','outbox:ALERT>SENT','outbox:SENT>DONE'])) THEN
  RAISE EXCEPTION 'programmes_invalid_transition: % % to %',NEW.screen,from_status,NEW.status USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;

ALTER TABLE medicuria_programmes.prog_reg_mtest ADD COLUMN owner_ref uuid;
DROP TRIGGER prog_reg_mtest_row ON medicuria_programmes.prog_reg_mtest;
CREATE TRIGGER prog_reg_mtest_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_mtest FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version','owner_ref');
ALTER TABLE medicuria_programmes.prog_reg_plan ADD COLUMN owner_ref uuid, ADD COLUMN patient_ref uuid;
DROP TRIGGER prog_reg_plan_row ON medicuria_programmes.prog_reg_plan;
CREATE TRIGGER prog_reg_plan_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_plan FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version','owner_ref');
ALTER TABLE medicuria_programmes.prog_reg_severe ADD COLUMN owner_ref uuid, ADD COLUMN patient_ref uuid;
DROP TRIGGER prog_reg_severe_row ON medicuria_programmes.prog_reg_severe;
CREATE TRIGGER prog_reg_severe_row BEFORE UPDATE OR DELETE ON medicuria_programmes.prog_reg_severe FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','verified_by','last_step','last_reason','last_by','last_at','version','owner_ref');
COMMIT;
