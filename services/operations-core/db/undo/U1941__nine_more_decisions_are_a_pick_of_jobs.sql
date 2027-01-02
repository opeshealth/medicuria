-- Undo of V1941. Run by a person, never by the migrator, and only after the earlier operations-core runs again. Undo V1941 before V1940.
-- Who decides is then told by Roles and permissions alone, as before. A stored pick stays in facility_settings with its history; nothing reads it.
-- The migrator's list (medicuria_migrator.applied) still names V1941 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER facility_settings_more_decision_jobs ON medicuria_operations.facility_settings;
DROP TRIGGER facility_settings_decision_jobs_holder ON medicuria_operations.facility_settings;
DROP FUNCTION medicuria_operations.decision_jobs_holder_rule();
DROP FUNCTION medicuria_operations.decision_jobs_have_holder(uuid,uuid,text,jsonb);
DROP TRIGGER decision_job_trip ON medicuria_operations.items;
DROP TRIGGER decision_job_route ON medicuria_operations.items;
DROP TRIGGER decision_job_document ON medicuria_operations.items;
DROP TRIGGER decision_job_stock ON medicuria_operations.items;
DROP TRIGGER decision_job_resolved ON medicuria_operations.transport_exception_resolutions;
DROP TRIGGER decision_job_approved ON medicuria_operations.notification_role_routes;
DROP TRIGGER decision_job_decided ON medicuria_operations.m31_signer_credentials;
DROP TRIGGER decision_job_decided ON medicuria_operations.blood_policy_proposals;
DROP TRIGGER decision_job_approved ON medicuria_operations.m14_emergency_exceptions;
DROP TRIGGER decision_job_decided ON medicuria_operations.pm_plan_versions;
DROP TRIGGER decision_job_decided ON medicuria_operations.stock_request_medicines;
DROP TRIGGER decision_job_rejected ON medicuria_operations.stock_requests;
DROP TRIGGER decision_job_approved ON medicuria_operations.stock_requests;
DROP TRIGGER decision_job_closed ON medicuria_operations.m19_shifts;
DROP TRIGGER decision_job_decided ON medicuria_operations.m19_charge_code_changes;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_relay_consumers;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_print_templates;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_service_tariffs;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_tender_types;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_clearance_policies;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_tariff_prices;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_charge_codes;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_tax_rates;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_system_accounts;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_ledger_accounts;
DROP TRIGGER decision_job_approved ON medicuria_operations.m19_currencies;
DROP FUNCTION medicuria_operations.decision_job_check();
-- The two functions of V1940, as they were.
CREATE OR REPLACE FUNCTION medicuria_operations.holds_decision_job(c uuid,f uuid,person uuid,module text,setting text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT medicuria_operations.holds_one_of(c,f,person,medicuria_operations.decision_jobs(c,f,module,setting))
$f$;
CREATE OR REPLACE FUNCTION medicuria_operations.decision_job_own_gain(c uuid,f uuid,person uuid,setting text,now_in_force jsonb,wanted jsonb) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT (('BY_RIGHT'=ANY(x.new_jobs) AND x.by_right) OR medicuria_operations.holds_one_of(c,f,person,x.new_jobs))
  AND NOT (('BY_RIGHT'=ANY(x.old_jobs) AND x.by_right) OR medicuria_operations.holds_one_of(c,f,person,x.old_jobs))
 FROM (SELECT medicuria_operations.decision_job_words(wanted) AS new_jobs,medicuria_operations.decision_job_words(now_in_force) AS old_jobs,
  EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=c AND g.facility_id=f AND g.actor_id=person AND g.active AND
   CASE setting WHEN 'money_back_decision_jobs' THEN 'm19:refund_approve' WHEN 'discount_decision_jobs' THEN 'm19:discount_approve' WHEN 'credit_decision_jobs' THEN 'm19:coverage_approve'
    WHEN 'transfer_check_jobs' THEN 'm19:payment_verify' WHEN 'purchase_decision_jobs' THEN 'm21:approve' END=ANY(g.permissions)) AS by_right) x
$f$;
DROP FUNCTION medicuria_operations.holds_picked_job(uuid,uuid,uuid,text,text[]);
DROP FUNCTION medicuria_operations.decides_as_director(uuid,uuid,uuid,text[]);
DROP FUNCTION medicuria_operations.acts_for_director(uuid,uuid,uuid);
DROP FUNCTION medicuria_operations.decision_job_rules();
COMMIT;
