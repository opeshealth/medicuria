-- MEDICURIA M19 - V127: admit the remaining printables DOC-M19-03 (shift reconciliation), -04 (service charge request),
-- -05 (advance payment acknowledgment), -06 (refund and credit note), -08 (cash payment authorization), -09 (daily cashier report).
-- Built at the product owner's direction; source for M19 was unknown (Issue #71). Additive: only the closed vocabularies widen.
-- Template TEXT stays EMPTY configuration (maker-checker); nothing legal, tax or numbering is seeded.
BEGIN;
ALTER TABLE medicuria_operations.m19_print_templates DROP CONSTRAINT m19_print_templates_doc_code_check;
ALTER TABLE medicuria_operations.m19_print_templates ADD CONSTRAINT m19_print_templates_doc_code_check
 CHECK(doc_code IN('P10','P11','DOC-M19-03','DOC-M19-04','DOC-M19-05','DOC-M19-06','DOC-M19-07','DOC-M19-08','DOC-M19-09'));

ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_print_documents_doc_code_check;
ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_print_documents_source_type_check;
ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_pd_source;
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_print_documents_doc_code_check
 CHECK(doc_code IN('P10','P11','DOC-M19-03','DOC-M19-04','DOC-M19-05','DOC-M19-06','DOC-M19-07','DOC-M19-08','DOC-M19-09'));
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_print_documents_source_type_check
 CHECK(source_type IN('INVOICE','PAYMENT','ACCOUNT','SHIFT','CHARGE_SET','REFUND','FACILITY_PERIOD'));
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_pd_source CHECK(
 (doc_code='P10' AND source_type='INVOICE') OR (doc_code='P11' AND source_type='PAYMENT') OR (doc_code='DOC-M19-07' AND source_type='ACCOUNT')
 OR (doc_code='DOC-M19-03' AND source_type='SHIFT') OR (doc_code='DOC-M19-04' AND source_type='CHARGE_SET')
 OR (doc_code='DOC-M19-05' AND source_type='PAYMENT') OR (doc_code IN('DOC-M19-06','DOC-M19-08') AND source_type='REFUND')
 OR (doc_code='DOC-M19-09' AND source_type='FACILITY_PERIOD'));
COMMIT;
