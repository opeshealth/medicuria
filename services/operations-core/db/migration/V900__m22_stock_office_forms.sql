-- Drawn stock office forms (docs/drawings/7-stock-office.html) that no earlier M22 command records: count plans and count entries,
-- adjustments and their approval, urgent issues and their regularisation, returns, controlled balance checks, quarantine, batch recall,
-- return to supplier, failed inspection, credit notes, reconciliation preparation and reasons, destruction with its witness, store
-- reference entries (categories, stores, bins, keeper), kit lines and item edits.
--
-- One register, one row per submitted form. The picked reference (count, batch, disposal, store...) is the subject; the drawn fields
-- are kept as they were entered and never edited (only the sign columns change, once). A form that the workflow signs or witnesses
-- carries the single-person setting stamped at recording time, and the database refuses a signer or witness who is the recorder
-- unless that stamp allows it. Nothing here is ever deleted. FORCE row-level security per hospital cell and facility.
BEGIN;

CREATE TABLE medicuria_operations.stock_office_forms(
 form_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 form_kind varchar(32) NOT NULL CHECK(form_kind IN(
  'COUNT_PLAN','COUNT_ENTRY','ADJUSTMENT','ADJUSTMENT_ENQUIRY_CLOSE','URGENT_ISSUE','RETURN','BALANCE_CHECK','QUARANTINE','BATCH_RECALL',
  'SUPPLIER_RETURN','INSPECTION_FAILED','CREDIT_NOTE','RECONCILIATION_PREPARE','RECONCILIATION_REASON','RECONCILIATION_ENTRY','DESTRUCTION',
  'CATEGORY','SUBCATEGORY','STORE','BIN','BIN_MOVE','STORE_KEEPER','KIT_LINE','ITEM_EDIT')),
 page_code varchar(40) NOT NULL CHECK(page_code ~ '^[a-z0-9-]{1,40}$'),
 subject_ref varchar(160) CHECK(subject_ref IS NULL OR btrim(subject_ref)<>''),
 subject_id uuid,
 witness_id uuid,
 fields jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(fields)='object' AND octet_length(fields::text)<=16384),
 needs_sign boolean NOT NULL,
 single_person_allowed boolean NOT NULL,
 state varchar(12) NOT NULL CHECK(state IN('RECORDED','PENDING','SIGNED','REFUSED')),
 recorded_by uuid NOT NULL,
 command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 signed_by uuid, signed_at timestamptz, sign_note varchar(2000), sign_command_id uuid,
 UNIQUE(cell_id,facility_id,recorded_by,command_id),
 CHECK(needs_sign = (state<>'RECORDED')),
 CHECK((state IN('SIGNED','REFUSED')) = (signed_by IS NOT NULL AND signed_at IS NOT NULL AND sign_command_id IS NOT NULL)),
 CHECK(signed_by IS NULL OR signed_by<>recorded_by OR single_person_allowed),
 CHECK(witness_id IS NULL OR witness_id<>recorded_by OR single_person_allowed),
 CHECK(form_kind NOT IN('BALANCE_CHECK','DESTRUCTION') OR witness_id IS NOT NULL)
);
CREATE INDEX stock_office_forms_kind ON medicuria_operations.stock_office_forms(cell_id,facility_id,form_kind,recorded_at DESC);
CREATE INDEX stock_office_forms_subject ON medicuria_operations.stock_office_forms(cell_id,facility_id,subject_ref);

-- What was entered is kept: only a PENDING row may move once to SIGNED or REFUSED, and only its sign columns change. No DELETE.
CREATE FUNCTION medicuria_operations.stock_office_forms_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'stock_office_form_never_deleted' USING ERRCODE='42501'; END IF;
 IF OLD.state<>'PENDING' OR NEW.state NOT IN('SIGNED','REFUSED')
    OR (NEW.form_id,NEW.cell_id,NEW.facility_id,NEW.form_kind,NEW.page_code,NEW.subject_ref,NEW.subject_id,NEW.witness_id,NEW.fields,
        NEW.needs_sign,NEW.single_person_allowed,NEW.recorded_by,NEW.command_id,NEW.recorded_at)
       IS DISTINCT FROM
       (OLD.form_id,OLD.cell_id,OLD.facility_id,OLD.form_kind,OLD.page_code,OLD.subject_ref,OLD.subject_id,OLD.witness_id,OLD.fields,
        OLD.needs_sign,OLD.single_person_allowed,OLD.recorded_by,OLD.command_id,OLD.recorded_at) THEN
  RAISE EXCEPTION 'stock_office_form_append_only' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER stock_office_forms_guard BEFORE UPDATE OR DELETE ON medicuria_operations.stock_office_forms
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_office_forms_guard();

ALTER TABLE medicuria_operations.stock_office_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_office_forms FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.stock_office_forms FROM PUBLIC;
CREATE POLICY operations_scoped_m22 ON medicuria_operations.stock_office_forms FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.stock_office_forms TO medicuria_operations_runtime;

-- The reason drawn on "Approve count" is kept with the count sign-off (V011 stock_counts).
ALTER TABLE medicuria_operations.stock_counts ADD COLUMN IF NOT EXISTS sign_reason_code varchar(40)
 CHECK(sign_reason_code IS NULL OR sign_reason_code ~ '^[A-Z0-9_]{1,40}$');
ALTER TABLE medicuria_operations.stock_counts ADD COLUMN IF NOT EXISTS sign_reason varchar(2000);
-- The reason is written with the signature and never changed afterwards.
CREATE FUNCTION medicuria_operations.stock_count_sign_reason_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.sign_reason_code IS NOT NULL OR OLD.sign_reason IS NOT NULL OR OLD.signed_by IS NOT NULL)
    AND (OLD.sign_reason_code,OLD.sign_reason) IS DISTINCT FROM (NEW.sign_reason_code,NEW.sign_reason) THEN
  RAISE EXCEPTION 'count_sign_reason_immutable' USING ERRCODE='42501';
 END IF;
 IF (NEW.sign_reason_code IS NOT NULL OR NEW.sign_reason IS NOT NULL) AND NEW.signed_by IS NULL THEN
  RAISE EXCEPTION 'count_sign_reason_without_signature' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER stock_count_sign_reason_guard BEFORE UPDATE ON medicuria_operations.stock_counts
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_count_sign_reason_guard();

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
