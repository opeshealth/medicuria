-- MEDICURIA V1940 (M19, M21, additive): the hospital picks the jobs that decide about money given back, discounts, credit, transfers and purchases
-- (owner order, 28 December 2026 and 2 January 2027: who decides is a pick of jobs in the control panel).
--  * Five settings, each a list of words: M19 money_back_decision_jobs, discount_decision_jobs, credit_decision_jobs, transfer_check_jobs; M21 purchase_decision_jobs.
--    BY_RIGHT (shipped, and when nothing is stored) = whoever holds the right by Roles and permissions, as before. Otherwise only the picked jobs.
--  * The service applies the pick where a person is admitted (api.DecisionJobs). The checks below read the same setting when a decision is written.
--  * The service changes such a pick only after another person approved exactly that change, unless M29 switch_off_needs_second_person is 0 (as V1666).
--  * Never a setting: nobody puts in force a pick that gives themselves a decision they do not have now.
-- No stored row changes and no table gets a column. The earlier service keeps working: it stores none of these settings, so every check lets it through.
-- Needs V1325 (m19_holds_job), V1326 (hospital_setting), V1330 (kind), V1410 (refused_by), V1666, V1730. Undo: U1940.
BEGIN;
SET LOCAL lock_timeout='10s';

CREATE FUNCTION medicuria_operations.decision_job_words(v jsonb) RETURNS text[] LANGUAGE sql IMMUTABLE AS $f$
 SELECT CASE WHEN jsonb_typeof(v)='string' AND (v #>> '{}') ~ '^(BY_RIGHT|JOB_[A-Z_]{2,44})(,(BY_RIGHT|JOB_[A-Z_]{2,44}))*$' THEN string_to_array(v #>> '{}',',') ELSE ARRAY['BY_RIGHT'] END
$f$;
-- The pick in force. A stored text that lost its form counts as the shipped one.
CREATE FUNCTION medicuria_operations.decision_jobs(c uuid,f uuid,module text,setting text) RETURNS text[] LANGUAGE sql STABLE AS $f$
 SELECT medicuria_operations.decision_job_words((SELECT s.value FROM medicuria_operations.facility_settings s WHERE s.cell_id=c AND s.facility_id=f AND s.module_id=module AND s.setting_key=setting))
$f$;
CREATE FUNCTION medicuria_operations.holds_one_of(c uuid,f uuid,person uuid,jobs text[]) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT 1 FROM unnest(jobs) j(job) WHERE j.job<>'BY_RIGHT' AND medicuria_operations.m19_holds_job(c,f,person,j.job))
$f$;
CREATE FUNCTION medicuria_operations.holds_decision_job(c uuid,f uuid,person uuid,module text,setting text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT medicuria_operations.holds_one_of(c,f,person,medicuria_operations.decision_jobs(c,f,module,setting))
$f$;
-- With BY_RIGHT the right itself is asked by the service, as before.
CREATE FUNCTION medicuria_operations.may_take_decision(c uuid,f uuid,person uuid,module text,setting text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT 'BY_RIGHT'=ANY(medicuria_operations.decision_jobs(c,f,module,setting)) OR medicuria_operations.holds_decision_job(c,f,person,module,setting)
$f$;

-- M19: the person written on a decision. TG_ARGV: the setting, and the column that names the person.
CREATE FUNCTION medicuria_operations.m19_decision_job_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE setting text:=TG_ARGV[0]; who uuid:=(to_jsonb(NEW)->>TG_ARGV[1])::uuid; service constant uuid:='00000000-0000-0000-0000-00000000019c';
BEGIN
 IF who IS NULL OR who=service THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND who IS NOT DISTINCT FROM (to_jsonb(OLD)->>TG_ARGV[1])::uuid THEN RETURN NEW; END IF;
 -- "This transfer never arrived" is written as a refund, and is decided by whoever checks transfers.
 IF TG_TABLE_NAME IN('m19_refunds','m19_deposit_refunds') AND to_jsonb(NEW)->>'kind'='NOT_RECEIVED' THEN setting:='transfer_check_jobs'; END IF;
 IF NOT medicuria_operations.may_take_decision(NEW.cell_id,NEW.facility_id,who,'M19',setting) THEN
  RAISE EXCEPTION 'decision_job_not_picked' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_decision_job BEFORE UPDATE ON medicuria_operations.m19_refunds FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('money_back_decision_jobs','decided_by');
CREATE TRIGGER m19_decision_job BEFORE UPDATE ON medicuria_operations.m19_deposit_refunds FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('money_back_decision_jobs','decided_by');
CREATE TRIGGER m19_decision_job BEFORE UPDATE ON medicuria_operations.m19_cancellation_requests FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('money_back_decision_jobs','decided_by');
CREATE TRIGGER m19_decision_job BEFORE UPDATE ON medicuria_operations.m19_correction_requests FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('money_back_decision_jobs','decided_by');
CREATE TRIGGER m19_decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_expenses FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('money_back_decision_jobs','approved_by');
CREATE TRIGGER m19_decision_job_refused BEFORE UPDATE ON medicuria_operations.m19_expenses FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('money_back_decision_jobs','refused_by');
CREATE TRIGGER m19_decision_job BEFORE INSERT ON medicuria_operations.m19_expense_signatures FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('money_back_decision_jobs','signer');
CREATE TRIGGER m19_decision_job BEFORE UPDATE OF discount_decided_by ON medicuria_operations.m19_charges FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('discount_decision_jobs','discount_decided_by');
CREATE TRIGGER m19_decision_job_decided BEFORE UPDATE OF decided_by ON medicuria_operations.m19_coverages FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('credit_decision_jobs','decided_by');
CREATE TRIGGER m19_decision_job BEFORE INSERT ON medicuria_operations.m19_payment_verifications FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('transfer_check_jobs','verified_by');
CREATE TRIGGER m19_decision_job BEFORE INSERT ON medicuria_operations.m19_deposit_verifications FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_decision_job_check('transfer_check_jobs','verified_by');

-- M21: a purchase request approved or refused, and the first of two signatures. Who holds only the second signature (m21:second_signature) still gives it.
CREATE FUNCTION medicuria_operations.m21_decision_job_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE who uuid;
BEGIN
 IF TG_TABLE_NAME='m21_requisition_signatures' THEN who:=(to_jsonb(NEW)->>'signer')::uuid;
 ELSE
  who:=(to_jsonb(NEW)->>'last_actor')::uuid;
  IF EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=NEW.cell_id AND g.facility_id=NEW.facility_id AND g.actor_id=who AND g.active
    AND 'm21:second_signature'=ANY(g.permissions)) THEN RETURN NEW; END IF;
 END IF;
 IF NOT medicuria_operations.may_take_decision(NEW.cell_id,NEW.facility_id,who,'M21','purchase_decision_jobs') THEN
  RAISE EXCEPTION 'decision_job_not_picked' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_decision_job BEFORE UPDATE ON medicuria_operations.items FOR EACH ROW
 WHEN (NEW.module_id='M21' AND NEW.record_type='REQUISITION' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN('APPROVED','REJECTED'))
 EXECUTE FUNCTION medicuria_operations.m21_decision_job_check();
CREATE TRIGGER m21_decision_job BEFORE INSERT ON medicuria_operations.m21_requisition_signatures FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_decision_job_check();

-- Would this person have the decision with the new pick, and not with the one in force? The service asks it too, to refuse with plain words.
CREATE FUNCTION medicuria_operations.decision_job_own_gain(c uuid,f uuid,person uuid,setting text,now_in_force jsonb,wanted jsonb) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT (('BY_RIGHT'=ANY(x.new_jobs) AND x.by_right) OR medicuria_operations.holds_one_of(c,f,person,x.new_jobs))
  AND NOT (('BY_RIGHT'=ANY(x.old_jobs) AND x.by_right) OR medicuria_operations.holds_one_of(c,f,person,x.old_jobs))
 FROM (SELECT medicuria_operations.decision_job_words(wanted) AS new_jobs,medicuria_operations.decision_job_words(now_in_force) AS old_jobs,
  EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=c AND g.facility_id=f AND g.actor_id=person AND g.active AND
   CASE setting WHEN 'money_back_decision_jobs' THEN 'm19:refund_approve' WHEN 'discount_decision_jobs' THEN 'm19:discount_approve' WHEN 'credit_decision_jobs' THEN 'm19:coverage_approve'
    WHEN 'transfer_check_jobs' THEN 'm19:payment_verify' WHEN 'purchase_decision_jobs' THEN 'm21:approve' END=ANY(g.permissions)) AS by_right) x
$f$;
-- Changing a pick. The service always names its hospital for the transaction; the deployment does not, and is not held by this rule (as V1666).
CREATE FUNCTION medicuria_operations.decision_jobs_change_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE previous jsonb:=NULL; base bigint:=0;
BEGIN
 IF NULLIF(current_setting('medicuria.cell',true),'') IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.value=NEW.value THEN RETURN NEW; END IF;
  previous:=OLD.value;base:=OLD.version;
 END IF;
 IF medicuria_operations.decision_job_own_gain(NEW.cell_id,NEW.facility_id,NEW.updated_by,NEW.setting_key,previous,NEW.value) THEN
  RAISE EXCEPTION 'own_access_forbidden' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M29','switch_off_needs_second_person',1)=1
   AND NOT EXISTS(SELECT 1 FROM medicuria_operations.facility_setting_proposals p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id
    AND p.module_id=NEW.module_id AND p.setting_key=NEW.setting_key AND p.base_version=base AND p.value=NEW.value AND p.status='APPROVED' AND p.decided_by=NEW.updated_by) THEN
  RAISE EXCEPTION 'switch_off_needs_second_person' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER facility_settings_decision_jobs BEFORE INSERT OR UPDATE ON medicuria_operations.facility_settings FOR EACH ROW
 WHEN ((NEW.module_id='M19' AND NEW.setting_key IN('money_back_decision_jobs','discount_decision_jobs','credit_decision_jobs','transfer_check_jobs')) OR (NEW.module_id='M21' AND NEW.setting_key='purchase_decision_jobs'))
 EXECUTE FUNCTION medicuria_operations.decision_jobs_change_rule();

REVOKE ALL ON FUNCTION medicuria_operations.decision_job_words(jsonb),medicuria_operations.decision_jobs(uuid,uuid,text,text),medicuria_operations.holds_one_of(uuid,uuid,uuid,text[]),
 medicuria_operations.holds_decision_job(uuid,uuid,uuid,text,text),medicuria_operations.may_take_decision(uuid,uuid,uuid,text,text),
 medicuria_operations.decision_job_own_gain(uuid,uuid,uuid,text,jsonb,jsonb),medicuria_operations.m19_decision_job_check(),medicuria_operations.m21_decision_job_check(),medicuria_operations.decision_jobs_change_rule() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.decision_job_words(jsonb),medicuria_operations.decision_jobs(uuid,uuid,text,text),medicuria_operations.holds_one_of(uuid,uuid,uuid,text[]),
 medicuria_operations.holds_decision_job(uuid,uuid,uuid,text,text),medicuria_operations.may_take_decision(uuid,uuid,uuid,text,text),
 medicuria_operations.decision_job_own_gain(uuid,uuid,uuid,text,jsonb,jsonb) TO medicuria_operations_runtime;
COMMIT;
