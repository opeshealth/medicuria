-- Undo of V1940. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Who decides is then told by Roles and permissions alone, as before. A stored pick stays in facility_settings with its history; nothing reads it.
-- The migrator's list (medicuria_migrator.applied) still names V1940 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER facility_settings_decision_jobs ON medicuria_operations.facility_settings;
DROP TRIGGER m21_decision_job ON medicuria_operations.m21_requisition_signatures;
DROP TRIGGER m21_decision_job ON medicuria_operations.items;
DROP TRIGGER m19_decision_job ON medicuria_operations.m19_deposit_verifications;
DROP TRIGGER m19_decision_job ON medicuria_operations.m19_payment_verifications;
DROP TRIGGER m19_decision_job_decided ON medicuria_operations.m19_coverages;
DROP TRIGGER m19_decision_job ON medicuria_operations.m19_charges;
DROP TRIGGER m19_decision_job ON medicuria_operations.m19_expense_signatures;
DROP TRIGGER m19_decision_job_refused ON medicuria_operations.m19_expenses;
DROP TRIGGER m19_decision_job_approved ON medicuria_operations.m19_expenses;
DROP TRIGGER m19_decision_job ON medicuria_operations.m19_correction_requests;
DROP TRIGGER m19_decision_job ON medicuria_operations.m19_cancellation_requests;
DROP TRIGGER m19_decision_job ON medicuria_operations.m19_deposit_refunds;
DROP TRIGGER m19_decision_job ON medicuria_operations.m19_refunds;
DROP FUNCTION medicuria_operations.decision_jobs_change_rule();
DROP FUNCTION medicuria_operations.decision_job_own_gain(uuid,uuid,uuid,text,jsonb,jsonb);
DROP FUNCTION medicuria_operations.m21_decision_job_check();
DROP FUNCTION medicuria_operations.m19_decision_job_check();
DROP FUNCTION medicuria_operations.may_take_decision(uuid,uuid,uuid,text,text);
DROP FUNCTION medicuria_operations.holds_decision_job(uuid,uuid,uuid,text,text);
DROP FUNCTION medicuria_operations.holds_one_of(uuid,uuid,uuid,text[]);
DROP FUNCTION medicuria_operations.decision_jobs(uuid,uuid,text,text);
DROP FUNCTION medicuria_operations.decision_job_words(jsonb);
COMMIT;
