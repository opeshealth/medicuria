-- M19 V515: the drawn print catalogue (billing faults 9 and 10: print templates, document numbers, verification codes and QR).
-- The Reports drawing lists twenty papers the platform did not print ("To build"): exit pass, proforma, instalment plan,
-- exemption certificate, billetage (denomination count), cash book, deposit slip, petty cash voucher, aged balance, bank
-- reconciliation statement, insurer batch statement, accounting journal, general ledger, balance sheet, income statement,
-- price list, and the M20 claim form, prior-authorization request, eligibility slip and insurer remittance (DOC-M20-01/02/03/07,
-- whose catalog pages were blank). Stored copies carry the same document number (the copy id), verification code (first 16
-- digest characters) and QR payload as every other M19 print. Template TEXT stays EMPTY configuration (maker-checker), exactly
-- as V127/V509: nothing legal or numbering is seeded and nothing is approved by this migration. DOC-M19-10..14 stay as they were.
BEGIN;
ALTER TABLE medicuria_operations.m19_print_templates DROP CONSTRAINT m19_print_templates_doc_code_check;
ALTER TABLE medicuria_operations.m19_print_templates ADD CONSTRAINT m19_print_templates_doc_code_check
 CHECK(doc_code IN('P10','P11','DOC-M19-03','DOC-M19-04','DOC-M19-05','DOC-M19-06','DOC-M19-07','DOC-M19-08','DOC-M19-09',
  'DOC-M19-10','DOC-M19-11','DOC-M19-12','DOC-M19-13','DOC-M19-14','DOC-M19-15','DOC-M19-16','DOC-M19-17','DOC-M19-18',
  'DOC-M19-19','DOC-M19-20','DOC-M19-21','DOC-M19-22','DOC-M19-23','DOC-M19-24','DOC-M19-25','DOC-M19-26','DOC-M19-27',
  'DOC-M19-28','DOC-M19-29','DOC-M19-30','DOC-M20-01','DOC-M20-02','DOC-M20-03','DOC-M20-07'));

ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_print_documents_doc_code_check;
ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_print_documents_source_type_check;
ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_pd_source;
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_print_documents_doc_code_check
 CHECK(doc_code IN('P10','P11','DOC-M19-03','DOC-M19-04','DOC-M19-05','DOC-M19-06','DOC-M19-07','DOC-M19-08','DOC-M19-09',
  'DOC-M19-10','DOC-M19-11','DOC-M19-12','DOC-M19-13','DOC-M19-14','DOC-M19-15','DOC-M19-16','DOC-M19-17','DOC-M19-18',
  'DOC-M19-19','DOC-M19-20','DOC-M19-21','DOC-M19-22','DOC-M19-23','DOC-M19-24','DOC-M19-25','DOC-M19-26','DOC-M19-27',
  'DOC-M19-28','DOC-M19-29','DOC-M19-30','DOC-M20-01','DOC-M20-02','DOC-M20-03','DOC-M20-07'));
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_print_documents_source_type_check
 CHECK(source_type IN('INVOICE','PAYMENT','ACCOUNT','SHIFT','CHARGE_SET','REFUND','FACILITY_PERIOD',
  'DEPOSIT','ACCOUNT_PREVIEW','CLEARANCE','LEDGER_SNAPSHOT','EXPENSE','COVERAGE','RECONCILIATION',
  'PAYER_BATCH','ALLOCATION','TREASURY_TRANSFER'));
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
 OR (doc_code='DOC-M19-21' AND source_type='SHIFT') OR (doc_code='DOC-M19-22' AND source_type='TREASURY_TRANSFER')
 OR (doc_code='DOC-M19-23' AND source_type='FACILITY_PERIOD') OR (doc_code='DOC-M19-24' AND source_type='RECONCILIATION')
 OR (doc_code='DOC-M19-25' AND source_type='PAYER_BATCH') OR (doc_code IN('DOC-M19-26','DOC-M19-27','DOC-M19-28','DOC-M19-29') AND source_type='LEDGER_SNAPSHOT')
 OR (doc_code='DOC-M19-30' AND source_type='FACILITY_PERIOD')
 OR (doc_code='DOC-M20-01' AND source_type='COVERAGE') OR (doc_code='DOC-M20-02' AND source_type='ALLOCATION')
 OR (doc_code='DOC-M20-03' AND source_type='ALLOCATION') OR (doc_code='DOC-M20-07' AND source_type='PAYER_BATCH'));
COMMIT;
