-- MEDICURIA M19 - V509: admit the billing printables the folio, clearance, ledger and expense screens already call:
-- DOC-M19-10 (folio deposit receipt), -11 (interim bill / preview summary, NOT a final invoice), -12 (discharge receipt of a cleared account),
-- -13 (ledger trial balance report), -14 (expense voucher). The refund receipt reuses DOC-M19-06 and the account statement DOC-M19-07.
-- Built at the product owner's direction; source for M19 was unknown (Issue #71). Additive: only the closed vocabularies widen.
-- Template TEXT stays EMPTY configuration (maker-checker), exactly as V127: nothing legal, tax or numbering is seeded, nothing is approved.
BEGIN;
ALTER TABLE medicuria_operations.m19_print_templates DROP CONSTRAINT m19_print_templates_doc_code_check;
ALTER TABLE medicuria_operations.m19_print_templates ADD CONSTRAINT m19_print_templates_doc_code_check
 CHECK(doc_code IN('P10','P11','DOC-M19-03','DOC-M19-04','DOC-M19-05','DOC-M19-06','DOC-M19-07','DOC-M19-08','DOC-M19-09',
  'DOC-M19-10','DOC-M19-11','DOC-M19-12','DOC-M19-13','DOC-M19-14'));

ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_print_documents_doc_code_check;
ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_print_documents_source_type_check;
ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_pd_source;
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_print_documents_doc_code_check
 CHECK(doc_code IN('P10','P11','DOC-M19-03','DOC-M19-04','DOC-M19-05','DOC-M19-06','DOC-M19-07','DOC-M19-08','DOC-M19-09',
  'DOC-M19-10','DOC-M19-11','DOC-M19-12','DOC-M19-13','DOC-M19-14'));
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_print_documents_source_type_check
 CHECK(source_type IN('INVOICE','PAYMENT','ACCOUNT','SHIFT','CHARGE_SET','REFUND','FACILITY_PERIOD',
  'DEPOSIT','ACCOUNT_PREVIEW','CLEARANCE','LEDGER_SNAPSHOT','EXPENSE'));
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_pd_source CHECK(
 (doc_code='P10' AND source_type='INVOICE') OR (doc_code='P11' AND source_type='PAYMENT') OR (doc_code='DOC-M19-07' AND source_type='ACCOUNT')
 OR (doc_code='DOC-M19-03' AND source_type='SHIFT') OR (doc_code='DOC-M19-04' AND source_type='CHARGE_SET')
 OR (doc_code='DOC-M19-05' AND source_type='PAYMENT') OR (doc_code IN('DOC-M19-06','DOC-M19-08') AND source_type='REFUND')
 OR (doc_code='DOC-M19-09' AND source_type='FACILITY_PERIOD')
 OR (doc_code='DOC-M19-10' AND source_type='DEPOSIT') OR (doc_code='DOC-M19-11' AND source_type='ACCOUNT_PREVIEW')
 OR (doc_code='DOC-M19-12' AND source_type='CLEARANCE') OR (doc_code='DOC-M19-13' AND source_type='LEDGER_SNAPSHOT')
 OR (doc_code='DOC-M19-14' AND source_type='EXPENSE'));
COMMIT;
