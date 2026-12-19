-- MEDICURIA V1020 (M21, additive): two signatures above a hospital limit.
-- Setting M21 two_signatures_above_minor (FacilitySettings, registers/facility-settings.d/m21-two-signatures.json, default 0 = off:
-- one approval is enough until a hospital switches it on with an amount in the smallest currency unit). A requisition whose total is above the limit is first signed by one person (m21_requisition_signatures)
-- and then approved by a different person. Every approval writes one m21_approval_stamps row with the amount and the limit in force,
-- so a later settings change cannot rewrite an approval already made. The database enforces the same rule as the Java code
-- (ProcurementGuards.onApprove, ProcurementTwoSignatures):
--   * a first signer is never the requester;
--   * a stamp above its limit needs a first signer who is not the approver and who really signed this requisition;
--   * an M21 requisition can enter APPROVED only with a stamp naming the approving actor (checked at commit).
-- Rows are never edited or deleted. FORCE row-level security per cell and facility.
BEGIN;
CREATE TABLE medicuria_operations.m21_requisition_signatures(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 signer uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 threshold_minor bigint NOT NULL CHECK(threshold_minor>=0),
 command_id uuid NOT NULL,
 signed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id),
 UNIQUE(cell_id,facility_id,command_id));

CREATE TABLE medicuria_operations.m21_approval_stamps(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 approver uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 threshold_minor bigint NOT NULL CHECK(threshold_minor>=0),
 first_signer uuid,
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id),
 CONSTRAINT m21_two_signatures_above CHECK(threshold_minor=0 OR amount_minor<=threshold_minor OR (first_signer IS NOT NULL AND first_signer<>approver)));

CREATE FUNCTION medicuria_operations.m21_signature_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm21_signature_immutable' USING ERRCODE='55000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.items q WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.id=NEW.item_id
     AND q.module_id='M21' AND q.record_type='REQUISITION' AND q.status='SUBMITTED' AND q.created_by<>NEW.signer) THEN
  RAISE EXCEPTION 'm21_first_signature_refused' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_signature_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m21_requisition_signatures
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_signature_guard();

CREATE FUNCTION medicuria_operations.m21_stamp_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm21_stamp_immutable' USING ERRCODE='55000'; END IF;
 IF NEW.first_signer IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m21_requisition_signatures s
     WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.item_id=NEW.item_id AND s.signer=NEW.first_signer) THEN
  RAISE EXCEPTION 'm21_first_signature_missing' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m21_stamp_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m21_approval_stamps
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_stamp_guard();

-- Entering APPROVED needs the stamp of the approving actor. Deferred to commit so the order of the item update and the stamp insert
-- inside the transition transaction does not matter.
CREATE FUNCTION medicuria_operations.m21_approval_needs_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m21_approval_stamps s
     WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.item_id=NEW.id AND s.approver=NEW.last_actor) THEN
  RAISE EXCEPTION 'm21_approval_stamp_missing' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER m21_approval_needs_stamp AFTER UPDATE ON medicuria_operations.items
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
 WHEN (NEW.module_id='M21' AND NEW.record_type='REQUISITION' AND NEW.status='APPROVED' AND OLD.status IS DISTINCT FROM NEW.status)
 EXECUTE FUNCTION medicuria_operations.m21_approval_needs_stamp();

REVOKE ALL ON FUNCTION medicuria_operations.m21_signature_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m21_stamp_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m21_approval_needs_stamp() FROM PUBLIC;

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['m21_requisition_signatures','m21_approval_stamps'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_m21 ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',t);
 END LOOP;
END $$;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
