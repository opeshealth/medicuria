-- MEDICURIA V1941 (M14, M15, M19, M22, M23, M25, M31, M37, additive): nine more decisions follow the jobs the hospital picks (owner order, 2 January 2027).
--  * Settings: M19 price_and_setup_decision_jobs, shift_approval_jobs; M22 stock_request_decision_jobs; M23 maintenance_plan_decision_jobs; M14
--    emergency_exception_decision_jobs; M15 blood_policy_decision_jobs; M31 document_approval_jobs; M29 message_route_decision_jobs (rights of M37); M25
--    transport_exception_decision_jobs. As in V1940: BY_RIGHT ships and keeps today's answer; a change takes two people; nobody gains a decision by their own change.
--  * Where the hospital director is picked, whoever stands in for the director decides too, when that kind of decision was handed over. The identity
--    service copies it into staff_job_holders as JOB_STAND_IN_<decision> (stand_in_holders). Prices and refunds are also told by JOB_HOSPITAL_DIRECTOR beside
--    JOB_STAND_IN_DIRECTOR. An acting director of the earlier way (gov_delegations) counts on the days they are named for.
--  * A written decision is checked against the setting of that moment. Stored rows are not changed.
-- The earlier service keeps working: it stores none of these settings. Needs V1940. Undo: U1941.
BEGIN;
SET LOCAL lock_timeout='10s';
-- One line per decision: its setting, the rights that stand for it, and the kinds of decision of a stand-in (director_stand_in_v1.sql).
CREATE FUNCTION medicuria_operations.decision_job_rules() RETURNS TABLE(setting text,module text,rights text[],kinds text[]) LANGUAGE sql IMMUTABLE AS $f$
 VALUES
  ('money_back_decision_jobs','M19',ARRAY['m19:refund_approve'],ARRAY['PRICES_REFUNDS']),
  ('discount_decision_jobs','M19',ARRAY['m19:discount_approve'],ARRAY['PRICES_REFUNDS']),
  ('credit_decision_jobs','M19',ARRAY['m19:coverage_approve'],ARRAY['PRICES_REFUNDS']),
  ('transfer_check_jobs','M19',ARRAY['m19:payment_verify'],ARRAY['PRICES_REFUNDS']),
  ('purchase_decision_jobs','M21',ARRAY['m21:approve'],ARRAY['PURCHASES']),
  ('price_and_setup_decision_jobs','M19',ARRAY['m19:config_approve','m19:price_approve'],ARRAY['HOSPITAL_RULES','PRICES_REFUNDS']),
  ('shift_approval_jobs','M19',ARRAY['m19:shift_approve'],ARRAY['PRICES_REFUNDS']),
  ('stock_request_decision_jobs','M22',ARRAY['m22:approve'],ARRAY['STOCK']),
  ('maintenance_plan_decision_jobs','M23',ARRAY['m23:pm_approve'],ARRAY['HOSPITAL_RULES']),
  ('emergency_exception_decision_jobs','M14',ARRAY['m14:emergency_approve'],ARRAY['CLINICAL_RULES']),
  ('blood_policy_decision_jobs','M15',ARRAY['m15:policy_approve'],ARRAY['HOSPITAL_RULES']),
  ('document_approval_jobs','M31',ARRAY['m31:approve','m31:settings_approve'],ARRAY['HOSPITAL_RULES']),
  ('message_route_decision_jobs','M29',ARRAY['m37:approve'],ARRAY['HOSPITAL_RULES']),
  ('transport_exception_decision_jobs','M25',ARRAY['m25:resolve'],ARRAY['INCIDENTS'])
$f$;
-- The earlier way: the account carries gov:acting and decides on the days it is named for. The service knows the hospital's own day and already took the
-- decisions away on every other day; here one day more on both sides only bridges the time zones.
CREATE FUNCTION medicuria_operations.acts_for_director(c uuid,f uuid,person uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=c AND g.facility_id=f AND g.actor_id=person AND g.active
  AND 'gov:acting'=ANY(g.permissions) AND NOT 'gov:director'=ANY(g.permissions))
$f$;
-- Does this person count as the director for these kinds of decision?
CREATE FUNCTION medicuria_operations.decides_as_director(c uuid,f uuid,person uuid,kinds text[]) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT (medicuria_operations.m19_holds_job(c,f,person,'JOB_HOSPITAL_DIRECTOR')
   AND (NOT medicuria_operations.m19_holds_job(c,f,person,'JOB_STAND_IN_DIRECTOR') OR 'PRICES_REFUNDS'=ANY(kinds)))
  OR EXISTS(SELECT 1 FROM unnest(kinds) k(kind) WHERE medicuria_operations.m19_holds_job(c,f,person,'JOB_STAND_IN_'||k.kind))
  OR (medicuria_operations.acts_for_director(c,f,person) AND EXISTS(SELECT 1 FROM medicuria_operations.gov_delegations d WHERE d.cell_id=c AND d.facility_id=f AND d.delegate_id=person
   AND d.state='ACTIVE' AND current_date BETWEEN d.starts_on-1 AND d.ends_on+1))
$f$;
CREATE FUNCTION medicuria_operations.holds_picked_job(c uuid,f uuid,person uuid,p_setting text,jobs text[]) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT 1 FROM unnest(jobs) j(job) WHERE j.job<>'BY_RIGHT' AND CASE WHEN j.job='JOB_HOSPITAL_DIRECTOR'
  THEN medicuria_operations.decides_as_director(c,f,person,(SELECT r.kinds FROM medicuria_operations.decision_job_rules() r WHERE r.setting=p_setting))
  ELSE medicuria_operations.m19_holds_job(c,f,person,j.job) END)
$f$;
CREATE OR REPLACE FUNCTION medicuria_operations.holds_decision_job(c uuid,f uuid,person uuid,module text,setting text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT medicuria_operations.holds_picked_job(c,f,person,setting,medicuria_operations.decision_jobs(c,f,module,setting))
$f$;
CREATE OR REPLACE FUNCTION medicuria_operations.decision_job_own_gain(c uuid,f uuid,person uuid,setting text,now_in_force jsonb,wanted jsonb) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT (('BY_RIGHT'=ANY(x.new_jobs) AND x.by_right) OR medicuria_operations.holds_picked_job(c,f,person,$4,x.new_jobs))
  AND NOT (('BY_RIGHT'=ANY(x.old_jobs) AND x.by_right) OR medicuria_operations.holds_picked_job(c,f,person,$4,x.old_jobs))
 FROM (SELECT medicuria_operations.decision_job_words(wanted) AS new_jobs,medicuria_operations.decision_job_words(now_in_force) AS old_jobs,
  EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g JOIN medicuria_operations.decision_job_rules() r ON r.setting=$4
   WHERE g.cell_id=c AND g.facility_id=f AND g.actor_id=person AND g.active AND g.permissions && r.rights) AS by_right) x
$f$;
-- The person written on a decision. TG_ARGV: the setting, the column that names the person, a right that decides beside the pick (or none), STEP = the
-- column names whoever took this step, so it is asked although the same person took the step before.
CREATE FUNCTION medicuria_operations.decision_job_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE who uuid:=(to_jsonb(NEW)->>TG_ARGV[1])::uuid; beside text:=NULLIF(TG_ARGV[2],''); in_module text;
BEGIN
 IF who IS NULL OR who='00000000-0000-0000-0000-00000000019c'::uuid THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND COALESCE(TG_ARGV[3],'')<>'STEP' AND who IS NOT DISTINCT FROM (to_jsonb(OLD)->>TG_ARGV[1])::uuid THEN RETURN NEW; END IF;
 IF beside IS NOT NULL AND EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=NEW.cell_id AND g.facility_id=NEW.facility_id AND g.actor_id=who
   AND g.active AND beside=ANY(g.permissions)) THEN RETURN NEW; END IF;
 SELECT r.module INTO STRICT in_module FROM medicuria_operations.decision_job_rules() r WHERE r.setting=TG_ARGV[0];
 IF NOT medicuria_operations.may_take_decision(NEW.cell_id,NEW.facility_id,who,in_module,TG_ARGV[0]) THEN
  RAISE EXCEPTION 'decision_job_not_picked' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_currencies FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_ledger_accounts FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_system_accounts FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_tax_rates FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_charge_codes FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_tariff_prices FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_clearance_policies FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_tender_types FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_service_tariffs FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_print_templates FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m19_relay_consumers FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','approved_by');
CREATE TRIGGER decision_job_decided BEFORE UPDATE ON medicuria_operations.m19_charge_code_changes FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('price_and_setup_decision_jobs','decided_by');
CREATE TRIGGER decision_job_closed BEFORE UPDATE ON medicuria_operations.m19_shifts FOR EACH ROW WHEN (NEW.closed_by IS DISTINCT FROM NEW.cashier_id) EXECUTE FUNCTION medicuria_operations.decision_job_check('shift_approval_jobs','closed_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.stock_requests FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('stock_request_decision_jobs','approved_by');
CREATE TRIGGER decision_job_rejected BEFORE UPDATE ON medicuria_operations.stock_requests FOR EACH ROW WHEN (OLD.status='SUBMITTED') EXECUTE FUNCTION medicuria_operations.decision_job_check('stock_request_decision_jobs','rejected_by');
CREATE TRIGGER decision_job_decided BEFORE UPDATE ON medicuria_operations.stock_request_medicines FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('stock_request_decision_jobs','decided_by');
CREATE TRIGGER decision_job_decided BEFORE UPDATE ON medicuria_operations.pm_plan_versions FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('maintenance_plan_decision_jobs','decided_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.m14_emergency_exceptions FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('emergency_exception_decision_jobs','approved_by');
CREATE TRIGGER decision_job_decided BEFORE UPDATE ON medicuria_operations.blood_policy_proposals FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('blood_policy_decision_jobs','decided_by');
CREATE TRIGGER decision_job_decided BEFORE UPDATE ON medicuria_operations.m31_signer_credentials FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('document_approval_jobs','decided_by');
CREATE TRIGGER decision_job_approved BEFORE UPDATE ON medicuria_operations.notification_role_routes FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('message_route_decision_jobs','approved_by','m37:settings_manage');
CREATE TRIGGER decision_job_resolved BEFORE INSERT ON medicuria_operations.transport_exception_resolutions FOR EACH ROW EXECUTE FUNCTION medicuria_operations.decision_job_check('transport_exception_decision_jobs','resolved_by');
CREATE TRIGGER decision_job_stock BEFORE UPDATE ON medicuria_operations.items FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.module_id='M22' AND OLD.status='STOCK_REQUESTED' AND NEW.status='STOCK_APPROVED') EXECUTE FUNCTION medicuria_operations.decision_job_check('stock_request_decision_jobs','last_actor','','STEP');
CREATE TRIGGER decision_job_document BEFORE UPDATE ON medicuria_operations.items FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.module_id='M31' AND OLD.status='DRAFT' AND NEW.status='APPROVED') EXECUTE FUNCTION medicuria_operations.decision_job_check('document_approval_jobs','last_actor','','STEP');
CREATE TRIGGER decision_job_route BEFORE UPDATE ON medicuria_operations.items FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.module_id='M37' AND NEW.status IN('ROUTE_REVIEWED','ROUTE_SUSPENDED')) EXECUTE FUNCTION medicuria_operations.decision_job_check('message_route_decision_jobs','last_actor','','STEP');
CREATE TRIGGER decision_job_trip BEFORE UPDATE ON medicuria_operations.items FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.module_id='M25' AND OLD.status='ESCALATED' AND NEW.status='DISPATCHED') EXECUTE FUNCTION medicuria_operations.decision_job_check('transport_exception_decision_jobs','last_actor','','STEP');
-- Does anybody whose access still runs hold one of the jobs of this pick now? Asked only when the pick changes.
CREATE FUNCTION medicuria_operations.decision_jobs_have_holder(c uuid,f uuid,p_setting text,wanted jsonb) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT 'BY_RIGHT'=ANY(w.jobs) OR EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=c AND g.facility_id=f AND g.active AND g.valid_until>clock_timestamp()
   AND medicuria_operations.holds_picked_job(c,f,g.actor_id,p_setting,w.jobs))
  FROM (SELECT medicuria_operations.decision_job_words(wanted) AS jobs) w
$f$;
CREATE FUNCTION medicuria_operations.decision_jobs_holder_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NULLIF(current_setting('medicuria.cell',true),'') IS NULL OR (TG_OP='UPDATE' AND OLD.value=NEW.value) THEN RETURN NEW; END IF;
 IF NOT medicuria_operations.decision_jobs_have_holder(NEW.cell_id,NEW.facility_id,NEW.setting_key,NEW.value) THEN
  RAISE EXCEPTION 'picked_jobs_without_holder' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER facility_settings_decision_jobs_holder BEFORE INSERT OR UPDATE ON medicuria_operations.facility_settings FOR EACH ROW
 WHEN (NEW.setting_key IN('money_back_decision_jobs','discount_decision_jobs','credit_decision_jobs','transfer_check_jobs','purchase_decision_jobs','price_and_setup_decision_jobs','shift_approval_jobs','stock_request_decision_jobs','maintenance_plan_decision_jobs','emergency_exception_decision_jobs','blood_policy_decision_jobs','document_approval_jobs','message_route_decision_jobs','transport_exception_decision_jobs')) EXECUTE FUNCTION medicuria_operations.decision_jobs_holder_rule();
-- The rule of V1940 for a change, for the nine settings. Their names are in no other module.
CREATE TRIGGER facility_settings_more_decision_jobs BEFORE INSERT OR UPDATE ON medicuria_operations.facility_settings FOR EACH ROW
 WHEN (NEW.setting_key IN('price_and_setup_decision_jobs','shift_approval_jobs','stock_request_decision_jobs','maintenance_plan_decision_jobs','emergency_exception_decision_jobs','blood_policy_decision_jobs','document_approval_jobs','message_route_decision_jobs','transport_exception_decision_jobs')) EXECUTE FUNCTION medicuria_operations.decision_jobs_change_rule();
REVOKE ALL ON FUNCTION medicuria_operations.decision_job_rules(),medicuria_operations.acts_for_director(uuid,uuid,uuid),medicuria_operations.decides_as_director(uuid,uuid,uuid,text[]),medicuria_operations.holds_picked_job(uuid,uuid,uuid,text,text[]),medicuria_operations.decision_jobs_have_holder(uuid,uuid,text,jsonb),medicuria_operations.decision_jobs_holder_rule(),medicuria_operations.decision_job_check() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.decision_job_rules(),medicuria_operations.acts_for_director(uuid,uuid,uuid),medicuria_operations.decides_as_director(uuid,uuid,uuid,text[]),medicuria_operations.holds_picked_job(uuid,uuid,uuid,text,text[]),medicuria_operations.decision_jobs_have_holder(uuid,uuid,text,jsonb) TO medicuria_operations_runtime;
COMMIT;
