-- MEDICURIA M20 V1289 (additive): when billing does not answer while a claim is sent, the insurer's part waits here and is tried again, so
-- the patient is not asked for the insurer's money until the claim is settled. One row for a claim; the amount is frozen and no row is deleted.
BEGIN;
CREATE TABLE medicuria_insurance.claim_shares(
 claim_id uuid NOT NULL,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 state varchar(8) NOT NULL DEFAULT 'WAITING' CHECK(state IN('WAITING','BILLED','ENDED')),
 attempts integer NOT NULL DEFAULT 1 CHECK(attempts>=1),last_error varchar(120),
 next_attempt_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),finished_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,claim_id),
 FOREIGN KEY(cell_id,facility_id,claim_id) REFERENCES medicuria_insurance.claims(cell_id,facility_id,id),
 CHECK((state='WAITING')=(finished_at IS NULL))
);
CREATE INDEX m20_claim_shares_due ON medicuria_insurance.claim_shares(cell_id,facility_id,next_attempt_at) WHERE state='WAITING';
CREATE FUNCTION medicuria_insurance.claim_share_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.state<>'WAITING' OR NEW.attempts<OLD.attempts OR ROW(NEW.claim_id,NEW.cell_id,NEW.facility_id,NEW.amount_minor,NEW.currency,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.claim_id,OLD.cell_id,OLD.facility_id,OLD.amount_minor,OLD.currency,OLD.created_at)
 THEN RAISE EXCEPTION 'm20_claim_share_finished_once' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_claim_share_guard BEFORE UPDATE ON medicuria_insurance.claim_shares FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.claim_share_guard();
CREATE TRIGGER m20_no_delete BEFORE DELETE ON medicuria_insurance.claim_shares FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.no_delete();
ALTER TABLE medicuria_insurance.claim_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_insurance.claim_shares FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON medicuria_insurance.claim_shares TO medicuria_insurance_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_insurance.claim_shares TO medicuria_insurance_runtime;
-- M39 cell write fence on the new table (an already fenced table is skipped).
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_insurance_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_insurance_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
