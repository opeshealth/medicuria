-- Drawn steps on programme pages whose rows are computed or read from an owner module (KeyedSteps): mover, commodity, receivables, sdash
-- (weekly threshold alerts), reserve (M20 preauthorisations), access (use and access report), remit, costs and outbox. The first step stores the
-- row as seen in programme_keyed_records (screen, key, snapshot; append only). The drawn state stays in programme_signoffs. start_status records the
-- state a row was in before its first step (a commodity or weekly count in Alert, an outbox message that failed, an IDSR report due and missing);
-- the trigger accepts only the drawn start states of each screen, and an IDSR Alert start only when the report is really past due with no
-- submitted revision. The access report "Send" is held in PENDING_OWNER_APPROVAL: nothing is transmitted.
BEGIN;
CREATE TABLE medicuria_programmes.programme_keyed_records(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 screen varchar(12) NOT NULL CHECK(screen IN('mover','commodity','receivables','sdash','reserve','access','remit','costs','outbox')),
 record_key varchar(200) NOT NULL CHECK(length(record_key)>=1), snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,screen,record_key));
CREATE TRIGGER programme_keyed_records_immutable BEFORE UPDATE OR DELETE ON medicuria_programmes.programme_keyed_records FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_mutation();
CREATE TRIGGER programme_keyed_records_no_truncate BEFORE TRUNCATE ON medicuria_programmes.programme_keyed_records FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation();
ALTER TABLE medicuria_programmes.programme_keyed_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_programmes.programme_keyed_records FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_programmes.programme_keyed_records FROM PUBLIC;
CREATE POLICY programmes_scoped_access ON medicuria_programmes.programme_keyed_records FOR ALL TO medicuria_programmes_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_programmes.programme_keyed_records TO medicuria_programmes_runtime;

ALTER TABLE medicuria_programmes.programme_signoffs ADD COLUMN start_status varchar(24);
ALTER TABLE medicuria_programmes.programme_signoffs DROP CONSTRAINT programme_signoffs_screen_check;
ALTER TABLE medicuria_programmes.programme_signoffs ADD CONSTRAINT programme_signoffs_screen_check
 CHECK(screen IN('pregnancy','vaccine','delivery','plan','severe','mtest','labreview','classify','mcase','caselist','renew','check',
  'lookup','enrol','support','recon','decisions','idsr','mreport','notify','expend',
  'mover','commodity','receivables','sdash','reserve','access','remit','costs','outbox'));
ALTER TABLE medicuria_programmes.programme_signoffs DROP CONSTRAINT programme_signoffs_status_check;
ALTER TABLE medicuria_programmes.programme_signoffs ADD CONSTRAINT programme_signoffs_status_check
 CHECK(status IN('NEW','PENDING','OK','DONE','REJECTED','CLOSED','OPEN','SENT','PROGRESS','ACTIVE','PENDING_OWNER_APPROVAL'));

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
   'idsr:NEW>PENDING','idsr:PENDING>PENDING_OWNER_APPROVAL','idsr:SENT>DONE','idsr:SENT>NEW','idsr:ALERT>PENDING',
   'mreport:NEW>PENDING','mreport:PENDING>PENDING_OWNER_APPROVAL','mreport:SENT>DONE','mreport:SENT>NEW',
   'notify:NEW>PENDING','notify:PENDING>PENDING_OWNER_APPROVAL','notify:SENT>DONE','notify:SENT>NEW',
   'expend:NEW>PENDING','expend:PENDING>PENDING_OWNER_APPROVAL','expend:SENT>DONE','expend:SENT>NEW',
   'mover:OPEN>CLOSED','commodity:OK>SENT','commodity:ALERT>SENT','commodity:SENT>OK',
   'receivables:OPEN>OPEN','receivables:OPEN>DONE','receivables:OPEN>PENDING','receivables:PENDING>CLOSED',
   'sdash:ALERT>PROGRESS','sdash:PROGRESS>OK',
   'reserve:NEW>SENT','reserve:SENT>OK','reserve:SENT>REJECTED','reserve:OK>CLOSED',
   'access:NEW>PENDING','access:PENDING>PENDING_OWNER_APPROVAL','access:SENT>DONE','access:SENT>NEW',
   'remit:NEW>PENDING','remit:PENDING>DONE','costs:ACTIVE>ACTIVE','outbox:ALERT>SENT','outbox:SENT>DONE'])) THEN
  RAISE EXCEPTION 'programmes_invalid_transition: % % to %',NEW.screen,from_status,NEW.status USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
