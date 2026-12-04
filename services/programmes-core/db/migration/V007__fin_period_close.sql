-- MEDICURIA integrated health programmes: FIN-F-P12 monthly financial close of the programme finance records (cost snapshots and remittance matching).
-- No owner module keeps a monthly close; M19 keeps the cash sessions and its own ledger. One person proposes the close of an ended month with the
-- reports it includes, a second person closes it, and a closed month is locked: its cost snapshots, remittances and remittance lines can no longer be
-- written, and the close itself cannot change. A later correction is a new record in an open month, never an edit of a locked one.
BEGIN;
CREATE TABLE medicuria_programmes.financial_closes(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 period_month date NOT NULL CHECK(date_trunc('month',period_month)::date=period_month),
 report_refs text[] NOT NULL CHECK(cardinality(report_refs) BETWEEN 1 AND 200),
 status varchar(8) NOT NULL CHECK(status IN('PROPOSED','CLOSED','REJECTED')),
 proposed_by uuid NOT NULL, closed_by uuid, reason varchar(300) NOT NULL, decision_reason varchar(300),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz, version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK(closed_by IS NULL OR closed_by<>proposed_by),
 CHECK((status='PROPOSED')=(closed_by IS NULL AND decided_at IS NULL)));
CREATE UNIQUE INDEX financial_closes_one_open ON medicuria_programmes.financial_closes(cell_id,facility_id,period_month) WHERE status='PROPOSED';
CREATE UNIQUE INDEX financial_closes_one_closed ON medicuria_programmes.financial_closes(cell_id,facility_id,period_month) WHERE status='CLOSED';

CREATE FUNCTION medicuria_programmes.forbid_closed_change() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF OLD.status='CLOSED' THEN RAISE EXCEPTION 'programmes_period_locked: %',OLD.period_month USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
-- True when a month in [first, last] is closed for the facility of the row.
CREATE FUNCTION medicuria_programmes.period_locked(p_cell uuid,p_facility uuid,p_first date,p_last date) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_programmes.financial_closes c WHERE c.cell_id=p_cell AND c.facility_id=p_facility AND c.status='CLOSED'
  AND c.period_month BETWEEN date_trunc('month',p_first)::date AND date_trunc('month',p_last)::date)
$f$;
CREATE FUNCTION medicuria_programmes.refuse_locked_period() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE first_day date; last_day date;
BEGIN
 IF TG_TABLE_NAME='cost_snapshots' THEN first_day:=NEW.period_start; last_day:=NEW.period_end-1;
 ELSIF TG_TABLE_NAME='remittances' THEN first_day:=NEW.value_date; last_day:=NEW.value_date;
 ELSE SELECT r.value_date,r.value_date INTO first_day,last_day FROM medicuria_programmes.remittances r WHERE r.id=NEW.remittance_id;
 END IF;
 IF medicuria_programmes.period_locked(NEW.cell_id,NEW.facility_id,first_day,last_day) THEN
  RAISE EXCEPTION 'programmes_period_locked: % %',TG_TABLE_NAME,first_day USING ERRCODE='integrity_constraint_violation';
 END IF;
 -- A cost snapshot cannot move out of a locked month either. OLD is read only for that table, which has the period columns.
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='cost_snapshots' THEN
  IF medicuria_programmes.period_locked(OLD.cell_id,OLD.facility_id,OLD.period_start,OLD.period_end-1) THEN
   RAISE EXCEPTION 'programmes_period_locked: % %',TG_TABLE_NAME,OLD.period_start USING ERRCODE='integrity_constraint_violation';
  END IF;
 END IF;
 RETURN NEW;
END $t$;

CREATE TRIGGER financial_closes_row BEFORE UPDATE OR DELETE ON medicuria_programmes.financial_closes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','closed_by','decision_reason','decided_at','version');
CREATE TRIGGER financial_closes_status BEFORE UPDATE ON medicuria_programmes.financial_closes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('PROPOSED>CLOSED','PROPOSED>REJECTED');
CREATE TRIGGER financial_closes_locked BEFORE UPDATE ON medicuria_programmes.financial_closes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_closed_change();
CREATE TRIGGER financial_closes_no_truncate BEFORE TRUNCATE ON medicuria_programmes.financial_closes FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation();
CREATE TRIGGER cost_snapshots_period_lock BEFORE INSERT OR UPDATE ON medicuria_programmes.cost_snapshots FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.refuse_locked_period();
CREATE TRIGGER remittances_period_lock BEFORE INSERT OR UPDATE ON medicuria_programmes.remittances FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.refuse_locked_period();
CREATE TRIGGER remittance_lines_period_lock BEFORE INSERT OR UPDATE ON medicuria_programmes.remittance_lines FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.refuse_locked_period();

ALTER TABLE medicuria_programmes.financial_closes ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_programmes.financial_closes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_programmes.financial_closes FROM PUBLIC;
CREATE POLICY programmes_scoped_access ON medicuria_programmes.financial_closes FOR ALL TO medicuria_programmes_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.financial_closes TO medicuria_programmes_runtime;
REVOKE ALL ON FUNCTION medicuria_programmes.forbid_closed_change(),medicuria_programmes.refuse_locked_period() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_programmes.period_locked(uuid,uuid,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_programmes.period_locked(uuid,uuid,date,date) TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
