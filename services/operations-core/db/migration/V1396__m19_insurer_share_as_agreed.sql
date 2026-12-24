-- MEDICURIA V1396 (M19, additive, MONEY-14): the insurer's share typed on an invoice is compared with the share agreed with that insurer.
--  * m19_payer_share_checks: one line for each share typed by a person: AGREED, DIFFERENT (with who and why), NO_AGREEMENT (the insurer has no agreed
--    share) or NOT_CHECKED (the insurance service could not be read). Only added to. Finance reads the last three.
--  * The refusal of another share is made by the service, which alone can read the insurance service. The database makes sure that no share passes in
--    silence: while the setting insurer_share_follows_agreement is on, a typed share without its line gets NOT_CHECKED when the transaction ends.
--    So the service version before this one runs on unchanged, and its shares are shown to finance too.
-- Shares sent by the insurance service follow the agreement themselves and get no line. No earlier share is touched. Undo: services/operations-core/db/undo/U1396.
BEGIN;
CREATE TABLE medicuria_operations.m19_payer_share_checks(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 allocation_id uuid NOT NULL,
 outcome varchar(16) NOT NULL CHECK(outcome IN('AGREED','DIFFERENT','NO_AGREEMENT','NOT_CHECKED')),
 agreed_bp integer CHECK(agreed_bp BETWEEN 0 AND 10000),   -- what the insurer pays, in hundredths of a percent
 reason varchar(240),
 checked_by uuid NOT NULL,
 checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,allocation_id),
 FOREIGN KEY(cell_id,facility_id,allocation_id) REFERENCES medicuria_operations.m19_payer_allocations(cell_id,facility_id,allocation_id),
 CONSTRAINT m19_share_check_agreed CHECK((outcome IN('AGREED','DIFFERENT'))=(agreed_bp IS NOT NULL)),
 CONSTRAINT m19_share_check_reason CHECK((outcome='DIFFERENT')=(reason IS NOT NULL) AND (reason IS NULL OR length(btrim(reason))>0))
);
CREATE INDEX m19_payer_share_checks_open ON medicuria_operations.m19_payer_share_checks(cell_id,facility_id,checked_at DESC) WHERE outcome<>'AGREED';

CREATE FUNCTION medicuria_operations.m19_share_check_unchangeable() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $f$
BEGIN
 RAISE EXCEPTION 'share checks are only added to' USING ERRCODE='23514';
END $f$;
CREATE TRIGGER m19_payer_share_checks_fixed BEFORE UPDATE OR DELETE ON medicuria_operations.m19_payer_share_checks
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_share_check_unchangeable();

CREATE FUNCTION medicuria_operations.m19_share_never_silent() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $f$
BEGIN
 -- An allocation made from the invoice screen carries this key; the insurance service sends its own.
 IF NEW.business_key NOT LIKE 'INVOICE-ALLOC|%'
  OR medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','insurer_share_follows_agreement',1)<>1 THEN RETURN NULL; END IF;
 INSERT INTO medicuria_operations.m19_payer_share_checks(cell_id,facility_id,allocation_id,outcome,checked_by)
  VALUES(NEW.cell_id,NEW.facility_id,NEW.allocation_id,'NOT_CHECKED',NEW.allocated_by) ON CONFLICT DO NOTHING;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER m19_payer_share_never_silent AFTER INSERT ON medicuria_operations.m19_payer_allocations DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_share_never_silent();
REVOKE ALL ON FUNCTION medicuria_operations.m19_share_check_unchangeable(),medicuria_operations.m19_share_never_silent() FROM PUBLIC;

ALTER TABLE medicuria_operations.m19_payer_share_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m19_payer_share_checks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m19_payer_share_checks FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_payer_share_checks FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.m19_payer_share_checks TO medicuria_operations_runtime;
DO $s$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $s$;
COMMIT;
