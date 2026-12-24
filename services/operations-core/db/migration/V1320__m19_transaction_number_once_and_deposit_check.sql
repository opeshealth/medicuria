-- M19 V1320: a transaction number is recorded once, and a transferred deposit is checked like a transferred payment.
-- 1. The number of a mobile money, card or bank transaction belongs to one receipt per facility and tender, whether that receipt is a payment or a
--    deposit. A payment that failed or was refunded in full, and a deposit given back in full, free the number again. A tender confirmed by a
--    provider is left out: its reference is the payer's phone number, and the provider answers for the transaction.
--    The rule is a trigger on new rows and not a unique index, so rows already recorded are neither checked nor able to stop this migration.
-- 2. m19_deposit_verifications: a second person's check of a deposit received without cash, the same step as m19_payment_verifications (V168).
BEGIN;
-- Two spellings of one number (small letters, spaces) are the same number.
CREATE FUNCTION medicuria_operations.m19_transaction_key(ref text) RETURNS text
LANGUAGE sql IMMUTABLE AS $f$ SELECT upper(regexp_replace(ref,'\s+','','g')) $f$;
CREATE INDEX m19_payments_transaction_key ON medicuria_operations.m19_payments
 (cell_id,facility_id,tender_code,(upper(regexp_replace(external_ref,'\s+','','g')))) WHERE external_ref IS NOT NULL;
CREATE INDEX m19_deposits_transaction_key ON medicuria_operations.m19_folio_deposits
 (cell_id,facility_id,tender_code,(upper(regexp_replace(external_ref,'\s+','','g')))) WHERE external_ref IS NOT NULL;

-- True when the number is already on a receipt of this tender. The lock, held to the end of the transaction, makes two cashiers typing the same
-- number take turns; the reads after it see what the first one saved.
CREATE FUNCTION medicuria_operations.m19_transaction_number_used(p_cell uuid,p_facility uuid,p_tender text,p_ref text) RETURNS boolean
LANGUAGE plpgsql VOLATILE AS $f$
DECLARE k text;
BEGIN
 IF p_ref IS NULL OR NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t WHERE t.cell_id=p_cell AND t.facility_id=p_facility AND t.code=p_tender
   AND t.kind IN('MOBILE_MONEY','CARD','BANK_TRANSFER') AND NOT t.requires_gateway) THEN RETURN false; END IF;
 k:=medicuria_operations.m19_transaction_key(p_ref);
 PERFORM pg_advisory_xact_lock(hashtextextended('m19.transaction|'||p_cell||'|'||p_facility||'|'||p_tender||'|'||k,0));
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_payments p WHERE p.cell_id=p_cell AND p.facility_id=p_facility AND p.tender_code=p_tender
   AND p.external_ref IS NOT NULL AND upper(regexp_replace(p.external_ref,'\s+','','g'))=k AND p.status<>'FAILED'
   AND p.amount_minor>COALESCE((SELECT sum(r.amount_minor) FROM medicuria_operations.m19_refunds r
    WHERE r.cell_id=p.cell_id AND r.facility_id=p.facility_id AND r.payment_id=p.payment_id AND r.status='SETTLED'),0)) THEN RETURN true; END IF;
 RETURN EXISTS(SELECT 1 FROM medicuria_operations.m19_folio_deposits d WHERE d.cell_id=p_cell AND d.facility_id=p_facility AND d.tender_code=p_tender
   AND d.external_ref IS NOT NULL AND upper(regexp_replace(d.external_ref,'\s+','','g'))=k AND d.refunded_minor<d.amount_minor);
END $f$;
CREATE FUNCTION medicuria_operations.m19_transaction_number_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF medicuria_operations.m19_transaction_number_used(NEW.cell_id,NEW.facility_id,NEW.tender_code,NEW.external_ref) THEN
  RAISE EXCEPTION 'm19_external_ref_reused' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_payment_transaction_number BEFORE INSERT ON medicuria_operations.m19_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_transaction_number_guard();
CREATE TRIGGER m19_deposit_transaction_number BEFORE INSERT ON medicuria_operations.m19_folio_deposits
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_transaction_number_guard();
GRANT EXECUTE ON FUNCTION medicuria_operations.m19_transaction_key(text),
 medicuria_operations.m19_transaction_number_used(uuid,uuid,text,text) TO medicuria_operations_runtime;

-- Independent check of a deposit that did not come in cash (statement or provider evidence). Append-only.
CREATE TABLE medicuria_operations.m19_deposit_verifications(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 deposit_id uuid NOT NULL,
 evidence_ref varchar(160) NOT NULL CHECK(length(btrim(evidence_ref))>0),
 verified_by uuid NOT NULL,verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,deposit_id),
 FOREIGN KEY(cell_id,facility_id,deposit_id) REFERENCES medicuria_operations.m19_folio_deposits(cell_id,facility_id,deposit_id)
);
CREATE FUNCTION medicuria_operations.m19_deposit_verification_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE d medicuria_operations.m19_folio_deposits%ROWTYPE;
BEGIN
 SELECT * INTO d FROM medicuria_operations.m19_folio_deposits WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND deposit_id=NEW.deposit_id;
 -- Whoever received the deposit never checks it. This is not a setting.
 IF NOT FOUND OR d.received_by=NEW.verified_by OR EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t
   WHERE t.cell_id=d.cell_id AND t.facility_id=d.facility_id AND t.code=d.tender_code AND (t.kind='CASH' OR t.requires_gateway)) THEN
  RAISE EXCEPTION 'm19_verification_not_allowed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_deposit_verification_guard BEFORE INSERT ON medicuria_operations.m19_deposit_verifications
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_deposit_verification_guard();
CREATE TRIGGER m19_deposit_verifications_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_deposit_verifications
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_deposit_verifications_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_deposit_verifications
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_deposit_verifications ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_deposit_verifications FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_deposit_verifications FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_deposit_verifications FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT ON medicuria_operations.m19_deposit_verifications TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
