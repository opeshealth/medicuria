-- MEDICURIA V501 - M03 consultation queue: the audit rows that V500 did not write.
-- First delivery "triage -> doctor's queue -> consultation" (docs/engineering/first-delivery-triage-to-consultation.md).
-- V500 closed the extra live tickets of a patient who was live at several consultation points (state REMOVED, reason
-- 'superseded by a newer ticket') and wrote no audit row for it, although every change of a ticket's state has one. This migration
-- writes the missing row for each of those tickets: action 'queue.remove', the same reason, the time the ticket was closed.
-- V500 itself is not edited (it may already be applied). Data only: no table, column, index, policy or grant changes, so there is no
-- runtime-authority overlay for this version.
-- The actor is the fixed identifier below, which stands for "the V500 migration" and is no member of staff:
--   md5('medicuria.system.migration.v500-one-live-ticket')::uuid
-- Safe to run where V500 closed nothing (it then writes nothing) and it never writes a second row for a ticket that has one.
-- Rollback: none needed; consultation_audit is append-only, and the rows state what V500 did.
INSERT INTO consultation_audit (tenant_id, facility_id, audit_id, subject_id, patient_id, action, actor_id, reason, occurred_at)
SELECT e.tenant_id, e.facility_id, gen_random_uuid(), e.entry_id, e.patient_id, 'queue.remove',
       md5('medicuria.system.migration.v500-one-live-ticket')::uuid, 'superseded by a newer ticket', e.ended_at
FROM consultation_queue_entries e
WHERE e.state = 'REMOVED' AND e.end_reason = 'superseded by a newer ticket' AND e.ended_at IS NOT NULL
  AND NOT EXISTS (
   SELECT 1 FROM consultation_audit a
   WHERE a.tenant_id = e.tenant_id AND a.facility_id = e.facility_id AND a.subject_id = e.entry_id AND a.action = 'queue.remove');
