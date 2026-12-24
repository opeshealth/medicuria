-- MEDICURIA V1450 - an undelivered hand-off that somebody passed on by telephone or in person can leave the list.
-- Sending again is not always right: the kitchen or the ward already knows. Until now such a line stayed for good, and the daily message with it.
-- clinical_outbox_told_another_way: who told it, when, how, for which event and which failure. Append-only. The event itself is not touched: it stays given up.
-- Additive: no existing row changes.
-- Apply R1450 straight after this file
BEGIN;
CREATE TABLE clinical_outbox_told_another_way (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 command_id uuid NOT NULL,
 event_id uuid NOT NULL,
 dead_lettered_at timestamptz NOT NULL,
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 300),
 told_by uuid NOT NULL,
 told_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, event_id, dead_lettered_at),
 FOREIGN KEY (tenant_id, facility_id, event_id) REFERENCES clinical_outbox (tenant_id, facility_id, event_id)
);
ALTER TABLE clinical_outbox_told_another_way ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_outbox_told_another_way FORCE ROW LEVEL SECURITY;
REVOKE ALL ON clinical_outbox_told_another_way FROM PUBLIC;

CREATE FUNCTION clinical_outbox_told_append_only() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'a note that something was told another way is never changed or deleted' USING ERRCODE = '23514';
END
$guard$;
REVOKE ALL ON FUNCTION clinical_outbox_told_append_only() FROM PUBLIC;
CREATE TRIGGER clinical_outbox_told_append_only BEFORE UPDATE OR DELETE ON clinical_outbox_told_another_way
 FOR EACH ROW EXECUTE FUNCTION clinical_outbox_told_append_only();
CREATE TRIGGER y_command_audit_added AFTER INSERT ON clinical_outbox_told_another_way FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('PLATFORM','handoff.told_another_way','told_by','','command_id','');
-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1244.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
