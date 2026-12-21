-- M19 V1283: two checks that refused what the service already sends.
-- 1. A setting chosen from a list (SettingSpec.choice: consultation_fee_charge_point, expense_cashier_can_list, stock_requests_menu) is stored as a
--    JSON string, but V503 allowed only a number, a list, or the M29 emergency object, so no such setting could be changed. A string is now allowed;
--    which strings are valid stays the service's check, and the size limit and the M29 rule stay as they were.
-- 2. The deposit slip (DOC-M19-21) also prints for one treasury transfer ("Move money"), not only for a cashier shift.
-- Both checks only accept more than before, so every stored row stays valid. No row, grant or row-level security policy changes.
BEGIN;
ALTER TABLE medicuria_operations.facility_settings
 DROP CONSTRAINT facility_settings_value_check,
 ADD CONSTRAINT facility_settings_value_check CHECK(octet_length(value::text)<=16384 AND (jsonb_typeof(value) IN('number','array','string')
  OR (module_id='M29' AND setting_key='emergency_status' AND jsonb_typeof(value)='object')));

ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_pd_source;
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_pd_source CHECK(
 (doc_code='P10' AND source_type='INVOICE') OR (doc_code='P11' AND source_type='PAYMENT') OR (doc_code='DOC-M19-07' AND source_type='ACCOUNT')
 OR (doc_code='DOC-M19-03' AND source_type='SHIFT') OR (doc_code='DOC-M19-04' AND source_type='CHARGE_SET')
 OR (doc_code='DOC-M19-05' AND source_type='PAYMENT') OR (doc_code IN('DOC-M19-06','DOC-M19-08') AND source_type='REFUND')
 OR (doc_code='DOC-M19-09' AND source_type='FACILITY_PERIOD')
 OR (doc_code='DOC-M19-10' AND source_type='DEPOSIT') OR (doc_code='DOC-M19-11' AND source_type='ACCOUNT_PREVIEW')
 OR (doc_code='DOC-M19-12' AND source_type='CLEARANCE') OR (doc_code='DOC-M19-13' AND source_type='LEDGER_SNAPSHOT')
 OR (doc_code='DOC-M19-14' AND source_type='EXPENSE')
 OR (doc_code='DOC-M19-15' AND source_type='CLEARANCE') OR (doc_code='DOC-M19-16' AND source_type='ACCOUNT_PREVIEW')
 OR (doc_code='DOC-M19-17' AND source_type='COVERAGE') OR (doc_code='DOC-M19-18' AND source_type='COVERAGE')
 OR (doc_code='DOC-M19-19' AND source_type='SHIFT') OR (doc_code='DOC-M19-20' AND source_type='FACILITY_PERIOD')
 OR (doc_code='DOC-M19-21' AND source_type IN('SHIFT','TREASURY_TRANSFER')) OR (doc_code='DOC-M19-22' AND source_type='TREASURY_TRANSFER')
 OR (doc_code='DOC-M19-23' AND source_type='FACILITY_PERIOD') OR (doc_code='DOC-M19-24' AND source_type='RECONCILIATION')
 OR (doc_code='DOC-M19-25' AND source_type='PAYER_BATCH') OR (doc_code IN('DOC-M19-26','DOC-M19-27','DOC-M19-28','DOC-M19-29') AND source_type='LEDGER_SNAPSHOT')
 OR (doc_code='DOC-M19-30' AND source_type='FACILITY_PERIOD')
 OR (doc_code='DOC-M20-01' AND source_type='COVERAGE') OR (doc_code='DOC-M20-02' AND source_type='ALLOCATION')
 OR (doc_code='DOC-M20-03' AND source_type='ALLOCATION') OR (doc_code='DOC-M20-07' AND source_type='PAYER_BATCH'));
COMMIT;
