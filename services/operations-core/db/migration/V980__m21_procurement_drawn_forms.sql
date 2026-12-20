-- Drawn procurement forms of the stock office (docs/drawings/7-stock-office.html) that no earlier M21 command records:
-- supplier registration and approval, supplier detail changes and their confirmation, supplier statement totals,
-- supplier category edits, contract extension and ending, the three-way match decision, quotation terms and the chosen
-- quotation, purchase order approval, rejection and cancellation.
--
-- One register, one row per submitted form (same shape as the M22 register, V900). The subject (supplier, category, contract,
-- order or requisition) is subject_id; the drawn fields are kept as entered and never edited; only the sign columns of a
-- PENDING row change, once. The hospital's second-person setting is stamped on the row: the database refuses the recorder as
-- signer, and a counterpart (the person whose work is being approved or matched) as recorder, unless the stamp allows it.
-- Money values are never edited: a new figure is a new row. Nothing is ever deleted. FORCE row-level security per cell and facility.
BEGIN;

CREATE TABLE medicuria_operations.procurement_office_forms(
 form_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 form_kind varchar(32) NOT NULL CHECK(form_kind IN(
  'SUPPLIER_REGISTRATION','SUPPLIER_EDIT','STATEMENT_TOTAL','CATEGORY_EDIT','CONTRACT_EXTEND','CONTRACT_END',
  'INVOICE_MATCH','QUOTATION_TERMS','QUOTATION_CHOICE','ORDER_APPROVAL','ORDER_REJECTION','ORDER_CANCEL')),
 subject_id uuid NOT NULL,
 counterpart_id uuid,
 fields jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(fields)='object' AND octet_length(fields::text)<=16384),
 amount_minor bigint CHECK(amount_minor IS NULL OR amount_minor BETWEEN 0 AND 1000000000000),
 currency char(3) CHECK(currency IS NULL OR currency ~ '^[A-Z]{3}$'),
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
 CHECK(counterpart_id IS NULL OR counterpart_id<>recorded_by OR single_person_allowed),
 CHECK(form_kind<>'STATEMENT_TOTAL' OR (amount_minor IS NOT NULL AND currency IS NOT NULL))
);
-- subject_id names a supplier, requisition or order (items), a contract (procurement_supplier_contracts) or a supplier category
-- (procurement_supplier_categories); the service checks it exists in this facility before recording.
CREATE INDEX procurement_office_forms_subject ON medicuria_operations.procurement_office_forms(cell_id,facility_id,subject_id,form_kind,recorded_at DESC);
CREATE INDEX procurement_office_forms_kind ON medicuria_operations.procurement_office_forms(cell_id,facility_id,form_kind,state,recorded_at DESC);
-- One approval or rejection per order; one cancellation per order; one registration per supplier; one end per contract.
CREATE UNIQUE INDEX procurement_office_forms_order_decision ON medicuria_operations.procurement_office_forms(cell_id,facility_id,subject_id)
 WHERE form_kind IN('ORDER_APPROVAL','ORDER_REJECTION');
CREATE UNIQUE INDEX procurement_office_forms_once ON medicuria_operations.procurement_office_forms(cell_id,facility_id,subject_id,form_kind)
 WHERE form_kind IN('SUPPLIER_REGISTRATION','CONTRACT_END','ORDER_CANCEL');
-- A three-way match is decided once: a difference may be looked at again, a match stays.
CREATE UNIQUE INDEX procurement_office_forms_matched ON medicuria_operations.procurement_office_forms(cell_id,facility_id,subject_id)
 WHERE form_kind='INVOICE_MATCH' AND fields->>'outcome'='MATCHED';

-- What was entered is kept: only a PENDING row may move once to SIGNED or REFUSED, and only its sign columns change. No DELETE.
CREATE FUNCTION medicuria_operations.procurement_office_forms_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'procurement_form_never_deleted' USING ERRCODE='42501'; END IF;
 IF OLD.state<>'PENDING' OR NEW.state NOT IN('SIGNED','REFUSED')
    OR (NEW.form_id,NEW.cell_id,NEW.facility_id,NEW.form_kind,NEW.subject_id,NEW.counterpart_id,NEW.fields,NEW.amount_minor,NEW.currency,
        NEW.needs_sign,NEW.single_person_allowed,NEW.recorded_by,NEW.command_id,NEW.recorded_at)
       IS DISTINCT FROM
       (OLD.form_id,OLD.cell_id,OLD.facility_id,OLD.form_kind,OLD.subject_id,OLD.counterpart_id,OLD.fields,OLD.amount_minor,OLD.currency,
        OLD.needs_sign,OLD.single_person_allowed,OLD.recorded_by,OLD.command_id,OLD.recorded_at) THEN
  RAISE EXCEPTION 'procurement_form_append_only' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER procurement_office_forms_guard BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_office_forms
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.procurement_office_forms_guard();
REVOKE ALL ON FUNCTION medicuria_operations.procurement_office_forms_guard() FROM PUBLIC;

ALTER TABLE medicuria_operations.procurement_office_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.procurement_office_forms FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.procurement_office_forms FROM PUBLIC;
CREATE POLICY operations_scoped_m21 ON medicuria_operations.procurement_office_forms FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.procurement_office_forms TO medicuria_operations_runtime;
GRANT UPDATE(state,signed_by,signed_at,sign_note,sign_command_id) ON medicuria_operations.procurement_office_forms TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
