-- MEDICURIA V801 - M04 transfer request details (2-doctor.html "Transfer coordination": Reason for transfer *, Condition now and care during
-- the move *, Escort needed). The encounter's request_transfer command keeps the destination ward; this table keeps what travels with the
-- request. Additive, authority-free (R801 holds grants and policies). One row per entry, append-only (the table is its own history: author,
-- time, command id); the latest row of an encounter is current. Each entry writes clinical_outbox 'transfer.details_recorded' (references
-- only) in the same transaction. Idempotent by command_id.
CREATE TABLE ward_transfer_details (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision BETWEEN 1 AND 100000),
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 destination_ward_id uuid,
 reason text NOT NULL CHECK (reason = btrim(reason) AND length(reason) BETWEEN 1 AND 500 AND reason !~ '[[:cntrl:]]'),
 care_during_move text NOT NULL CHECK (care_during_move = btrim(care_during_move) AND length(care_during_move) BETWEEN 1 AND 1000),
 escort_needed boolean NOT NULL,
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, encounter_id, revision),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
ALTER TABLE ward_transfer_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE ward_transfer_details FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ward_transfer_details FROM PUBLIC;

CREATE FUNCTION ward_transfer_details_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'transfer details are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.revision <> COALESCE((SELECT max(d.revision) FROM ward_transfer_details d WHERE d.tenant_id = NEW.tenant_id AND d.facility_id = NEW.facility_id AND d.encounter_id = NEW.encounter_id), 0) + 1 THEN
  RAISE EXCEPTION 'transfer details revision must advance by one' USING ERRCODE = '40001';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER ward_transfer_details_guard BEFORE INSERT OR UPDATE OR DELETE ON ward_transfer_details FOR EACH ROW EXECUTE FUNCTION ward_transfer_details_guard();
REVOKE ALL ON FUNCTION ward_transfer_details_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
