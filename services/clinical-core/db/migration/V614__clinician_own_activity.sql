-- MEDICURIA V614 - "Latest activity" / "My day so far" (2-doctor.html home and My workday): a read of the signed-in person's OWN recent actions,
-- built only from command audit records the clinical runtime may already read (R051 safety_command_audit, R084 nursing_audit_chain,
-- R090 lab_command_audit). No new data is written and nothing is copied: a security-invoker view, so the base tables' FORCE row level
-- security (tenant and facility of the connection) still applies, and the view itself keeps only rows whose actor is the connection's actor.
-- consultation_audit is deliberately NOT included: V455 keeps it unreadable to the runtime role.
-- Columns are PHI-free: time, source module, machine operation, the record it touched and, where the audit names one, the patient id
-- (the screen resolves a name through the patient read, which applies the care scope).
CREATE VIEW clinician_own_activity WITH (security_invoker = true, security_barrier = true) AS
 SELECT s.tenant_id, s.facility_id, s.audit_id AS entry_id, s.occurred_at, s.module AS source, s.operation, NULL::text AS aggregate_type, NULL::uuid AS aggregate_id, s.patient_id
   FROM safety_command_audit s
  WHERE s.outcome = 'OK' AND s.actor_id = NULLIF(current_setting('app.actor_id', true), '')::uuid
 UNION ALL
 SELECT n.tenant_id, n.facility_id, n.event_id, n.occurred_at, 'M10', n.operation, n.aggregate_type, n.aggregate_id, t.patient_id
   FROM nursing_audit_chain n
   LEFT JOIN nursing_tasks t ON n.aggregate_type = 'nursing_task' AND t.tenant_id = n.tenant_id AND t.facility_id = n.facility_id AND t.task_id = n.aggregate_id
  WHERE n.actor_id = NULLIF(current_setting('app.actor_id', true), '')::uuid
 UNION ALL
 SELECT l.tenant_id, l.facility_id, l.audit_id, l.occurred_at, 'M11', l.operation, l.aggregate_type, l.aggregate_id, NULL::uuid
   FROM lab_command_audit l
  WHERE l.actor_id = NULLIF(current_setting('app.actor_id', true), '')::uuid;
REVOKE ALL ON clinician_own_activity FROM PUBLIC;
CREATE INDEX IF NOT EXISTS nursing_audit_chain_actor_idx ON nursing_audit_chain(tenant_id, facility_id, actor_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS lab_command_audit_actor_idx ON lab_command_audit(tenant_id, facility_id, actor_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS safety_command_audit_actor_idx ON safety_command_audit(tenant_id, facility_id, actor_id, occurred_at DESC);
