-- MEDICURIA V1271: an index for each foreign key added since the last foreign key index file whose referencing columns had none (37 indexes on 33 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. Columns are in the order the foreign key declares them.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the file is applied inside one transaction. Each build blocks writes (not reads)
-- to its table until it commits: apply it in a quiet period. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_admin_register_step_outbox_cell_id_facility_id_step_id ON medicuria_operations.admin_register_step_outbox (cell_id, facility_id, step_id);
CREATE INDEX IF NOT EXISTS fkx_blood_donor_outbox_cell_id_facility_id_event_id ON medicuria_operations.blood_donor_outbox (cell_id, facility_id, event_id);
CREATE INDEX IF NOT EXISTS fkx_blood_request_outbox_cell_id_facility_id_event_id ON medicuria_operations.blood_request_outbox (cell_id, facility_id, event_id);
CREATE INDEX IF NOT EXISTS fkx_m14_case_implants_cell_id_facility_id_corrects_implant_id ON medicuria_operations.m14_case_implants (cell_id, facility_id, corrects_implant_id);
CREATE INDEX IF NOT EXISTS fkx_m14_medication_entries_cell_id_facility_id_correct_08285592 ON medicuria_operations.m14_medication_entries (cell_id, facility_id, corrects_entry_id);
CREATE INDEX IF NOT EXISTS fkx_m14_operative_notes_cell_id_facility_id_corrects_note_id ON medicuria_operations.m14_operative_notes (cell_id, facility_id, corrects_note_id);
CREATE INDEX IF NOT EXISTS fkx_m14_preop_assessments_cell_id_facility_id_corrects_ec7614d0 ON medicuria_operations.m14_preop_assessments (cell_id, facility_id, corrects_assessment_id);
CREATE INDEX IF NOT EXISTS fkx_m19_cancellation_requests_cell_id_facility_id_account_id ON medicuria_operations.m19_cancellation_requests (cell_id, facility_id, account_id);
CREATE INDEX IF NOT EXISTS fkx_m19_credit_notes_cell_id_facility_id_account_id ON medicuria_operations.m19_credit_notes (cell_id, facility_id, account_id);
CREATE INDEX IF NOT EXISTS fkx_m19_credit_notes_cell_id_facility_id_journal_id ON medicuria_operations.m19_credit_notes (cell_id, facility_id, journal_id);
CREATE INDEX IF NOT EXISTS fkx_m19_settlement_clearings_cell_id_facility_id_journal_id ON medicuria_operations.m19_settlement_clearings (cell_id, facility_id, journal_id);
CREATE INDEX IF NOT EXISTS fkx_m19_treasury_transfers_cell_id_facility_id_from_ac_e92432f6 ON medicuria_operations.m19_treasury_transfers (cell_id, facility_id, from_account_code);
CREATE INDEX IF NOT EXISTS fkx_m19_treasury_transfers_cell_id_facility_id_to_account_code ON medicuria_operations.m19_treasury_transfers (cell_id, facility_id, to_account_code);
CREATE INDEX IF NOT EXISTS fkx_m19_treasury_transfers_cell_id_facility_id_journal_id ON medicuria_operations.m19_treasury_transfers (cell_id, facility_id, journal_id);
CREATE INDEX IF NOT EXISTS fkx_m31_print_release_outbox_cell_id_facility_id_release_id ON medicuria_operations.m31_print_release_outbox (cell_id, facility_id, release_id);
CREATE INDEX IF NOT EXISTS fkx_mortuary_register_outbox_cell_id_facility_id_event_id ON medicuria_operations.mortuary_register_outbox (cell_id, facility_id, event_id);
CREATE INDEX IF NOT EXISTS fkx_mortuary_register_records_cell_id_facility_id_rele_f78b4199 ON medicuria_operations.mortuary_register_records (cell_id, facility_id, release_record_id);
CREATE INDEX IF NOT EXISTS fkx_mortuary_register_records_cell_id_facility_id_inta_81587f5b ON medicuria_operations.mortuary_register_records (cell_id, facility_id, intake_record_id);
CREATE INDEX IF NOT EXISTS fkx_procurement_budget_releases_cell_id_facility_id_co_beeda638 ON medicuria_operations.procurement_budget_releases (cell_id, facility_id, cost_centre, currency);
CREATE INDEX IF NOT EXISTS fkx_procurement_lines_cell_id_facility_id_stock_item_id ON medicuria_operations.procurement_lines (cell_id, facility_id, stock_item_id);
CREATE INDEX IF NOT EXISTS fkx_procurement_receipt_lines_cell_id_facility_id_stock_item_id ON medicuria_operations.procurement_receipt_lines (cell_id, facility_id, stock_item_id);
CREATE INDEX IF NOT EXISTS fkx_procurement_supplier_payments_reverses_payment_id ON medicuria_operations.procurement_supplier_payments (reverses_payment_id);
CREATE INDEX IF NOT EXISTS fkx_stock_disposals_cell_id_facility_id_item_id_lot_co_56f83fc9 ON medicuria_operations.stock_disposals (cell_id, facility_id, item_id, lot_code, bin_code);
CREATE INDEX IF NOT EXISTS fkx_stock_donations_cell_id_facility_id_item_id ON medicuria_operations.stock_donations (cell_id, facility_id, item_id);
CREATE INDEX IF NOT EXISTS fkx_stock_intake_holds_cell_id_facility_id_stock_item__f5f6f51c ON medicuria_operations.stock_intake_holds (cell_id, facility_id, stock_item_id, lot_code, bin_code);
CREATE INDEX IF NOT EXISTS fkx_stock_journal_postings_outbox_event_id ON medicuria_operations.stock_journal_postings (outbox_event_id);
CREATE INDEX IF NOT EXISTS fkx_stock_kit_lines_cell_id_facility_id_item_id ON medicuria_operations.stock_kit_lines (cell_id, facility_id, item_id);
CREATE INDEX IF NOT EXISTS fkx_stock_loans_cell_id_facility_id_item_id ON medicuria_operations.stock_loans (cell_id, facility_id, item_id);
CREATE INDEX IF NOT EXISTS fkx_stock_par_levels_cell_id_facility_id_item_id ON medicuria_operations.stock_par_levels (cell_id, facility_id, item_id);
CREATE INDEX IF NOT EXISTS fkx_stock_quality_complaints_cell_id_facility_id_item_id ON medicuria_operations.stock_quality_complaints (cell_id, facility_id, item_id);
CREATE INDEX IF NOT EXISTS fkx_stock_recall_holds_cell_id_facility_id_item_id_lot_ab878043 ON medicuria_operations.stock_recall_holds (cell_id, facility_id, item_id, lot_code, bin_code);
CREATE INDEX IF NOT EXISTS fkx_stock_request_events_request_id ON medicuria_operations.stock_request_events (request_id);
CREATE INDEX IF NOT EXISTS fkx_stock_request_lines_cell_id_facility_id_stock_item_id ON medicuria_operations.stock_request_lines (cell_id, facility_id, stock_item_id);
CREATE INDEX IF NOT EXISTS fkx_stock_request_picks_cell_id_facility_id_request_id_line_no ON medicuria_operations.stock_request_picks (cell_id, facility_id, request_id, line_no);
CREATE INDEX IF NOT EXISTS fkx_stored_documents_cell_id_facility_id_retracts_document_id ON medicuria_operations.stored_documents (cell_id, facility_id, retracts_document_id);
CREATE INDEX IF NOT EXISTS fkx_transport_register_cases_screen ON medicuria_operations.transport_register_cases (screen);
CREATE INDEX IF NOT EXISTS fkx_transport_vehicle_checks_cell_id_facility_id_vehicle_id ON medicuria_operations.transport_vehicle_checks (cell_id, facility_id, vehicle_id);
COMMIT;
