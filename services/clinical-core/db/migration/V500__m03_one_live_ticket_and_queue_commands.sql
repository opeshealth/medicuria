-- MEDICURIA V500 - M03 consultation queue: one live ticket per patient, who started a consultation, and replayable queue actions.
-- First delivery "triage -> doctor's queue -> consultation" (docs/engineering/first-delivery-triage-to-consultation.md).
--  1. A patient could be live at two consultation points at once (the live index was per patient AND point). A patient is seen at one
--     place: the newest live ticket is kept (a ticket already IN_CONSULTATION wins) and any other live ticket of the same patient is
--     closed as REMOVED with the reason recorded. Nothing is deleted. A new unique index then keeps it so.
--  2. started_by records which member of staff started the consultation, so the chart can find "my patient in consultation" after a
--     reload without anything kept in the browser.
--  3. consultation_queue_commands stores the answer to a queue action under the caller's command id. A retry after a lost reply returns
--     the first answer; the same id with a different request is refused. References, state names and a digest only: no clinical content.
-- Tenant and facility come from the server-bound settings (R500). Rows of consultation_queue_commands are never updated or deleted.
-- Rollback: DROP TABLE consultation_queue_commands; DROP FUNCTION consultation_queue_commands_guard();
--           DROP INDEX consultation_queue_one_live_per_patient; ALTER TABLE consultation_queue_entries DROP COLUMN started_by;
--           (tickets closed by step 1 stay closed; their reason text identifies them).
WITH ranked AS (
 SELECT tenant_id, facility_id, entry_id,
        row_number() OVER (PARTITION BY tenant_id, facility_id, patient_id
                           ORDER BY (state = 'IN_CONSULTATION') DESC, queued_at DESC, entry_id DESC) AS position
 FROM consultation_queue_entries
 WHERE state IN ('WAITING','CALLED','IN_CONSULTATION')
)
UPDATE consultation_queue_entries e
SET state = 'REMOVED', ended_at = now(), end_reason = 'superseded by a newer ticket', revision = e.revision + 1, updated_at = now()
FROM ranked r
WHERE r.position > 1 AND e.tenant_id = r.tenant_id AND e.facility_id = r.facility_id AND e.entry_id = r.entry_id;

CREATE UNIQUE INDEX consultation_queue_one_live_per_patient ON consultation_queue_entries (tenant_id, facility_id, patient_id)
 WHERE state IN ('WAITING','CALLED','IN_CONSULTATION');

ALTER TABLE consultation_queue_entries ADD COLUMN started_by uuid;
CREATE INDEX consultation_queue_started_by ON consultation_queue_entries (tenant_id, facility_id, started_by) WHERE state = 'IN_CONSULTATION';

CREATE TABLE consultation_queue_commands (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 command_id uuid NOT NULL,
 entry_id uuid NOT NULL,
 action text NOT NULL CHECK (action IN ('CALL','NO_ANSWER','START','COMPLETE','REMOVE')),
 request_digest text NOT NULL CHECK (request_digest ~ '^[0-9a-f]{64}$'),
 result_state text NOT NULL CHECK (result_state IN ('WAITING','CALLED','IN_CONSULTATION','COMPLETED','REMOVED')),
 result_revision integer NOT NULL CHECK (result_revision >= 1),
 result_encounter_id uuid,
 actor_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, entry_id) REFERENCES consultation_queue_entries(tenant_id, facility_id, entry_id)
);
CREATE INDEX consultation_queue_commands_entry ON consultation_queue_commands (tenant_id, facility_id, entry_id);
CREATE FUNCTION consultation_queue_commands_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'consultation queue command receipts are append-only' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER consultation_queue_commands_guard BEFORE UPDATE OR DELETE ON consultation_queue_commands FOR EACH ROW EXECUTE FUNCTION consultation_queue_commands_guard();
ALTER TABLE consultation_queue_commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_queue_commands FORCE ROW LEVEL SECURITY;
REVOKE ALL ON consultation_queue_commands FROM PUBLIC;
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
