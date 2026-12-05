-- Executed in the same transaction as the import: a failed invariant rolls everything back.
DO $checks$
BEGIN
 IF (SELECT COUNT(*) FROM patients) <> 500 OR (SELECT COUNT(*) FROM practitioners) <> 100
    OR (SELECT COUNT(*) FROM employees WHERE employment_group='support') <> 20
    OR (SELECT COUNT(*) FROM employees) <> 120 OR (SELECT COUNT(*) FROM departments) <> 100 THEN
   RAISE EXCEPTION 'Dataset cardinality mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM invoices i WHERE subtotal_fcfa <> (SELECT COALESCE(SUM(amount_fcfa),0) FROM invoice_lines WHERE invoice_id=i.id)) THEN
   RAISE EXCEPTION 'Invoice subtotal mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM billing_balances WHERE balance_fcfa <> CASE WHEN status IN ('draft','void','refunded') THEN 0 ELSE total_fcfa-posted_payments_fcfa END) THEN
   RAISE EXCEPTION 'Invoice balance mismatch'; END IF;
 IF EXISTS(SELECT invoice_id FROM ledger_entries GROUP BY invoice_id HAVING SUM(debit_fcfa) <> SUM(credit_fcfa)) THEN
   RAISE EXCEPTION 'Unbalanced ledger'; END IF;
 IF EXISTS(SELECT 1 FROM pharmacy_worklist WHERE remaining_quantity < 0) THEN RAISE EXCEPTION 'Over-dispensing'; END IF;
 IF EXISTS(SELECT 1 FROM stock_batches b WHERE quantity_on_hand <> (SELECT COALESCE(SUM(quantity_delta),0) FROM stock_movements WHERE stock_batch_id=b.id)) THEN
   RAISE EXCEPTION 'Stock movement mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM bed_assignments a JOIN bed_assignments b ON a.bed_id=b.bed_id AND a.id<b.id
    AND tstzrange(a.started_at,a.ended_at,'[)') && tstzrange(b.started_at,b.ended_at,'[)')) THEN
   RAISE EXCEPTION 'Overlapping bed assignments'; END IF;
 IF EXISTS(SELECT 1 FROM encounters e JOIN patients p ON p.id=e.patient_id WHERE e.opened_at::date<p.date_of_birth
    OR e.opened_at<p.registered_at OR (p.deceased_at IS NOT NULL AND e.opened_at>p.deceased_at)) THEN
   RAISE EXCEPTION 'Patient encounter chronology mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM patients p WHERE (p.allergy_status='known_allergies') <> EXISTS(SELECT 1 FROM allergies a WHERE a.patient_id=p.id AND a.status='active')) THEN
   RAISE EXCEPTION 'Allergy summary mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM employees WHERE login_enabled) OR EXISTS(SELECT 1 FROM portal_accounts WHERE login_enabled)
    OR EXISTS(SELECT 1 FROM notifications WHERE outbound_enabled) OR EXISTS(SELECT 1 FROM integration_jobs WHERE outbound_enabled) THEN
   RAISE EXCEPTION 'Fixture must not enable login or outbound delivery'; END IF;
 IF (SELECT COUNT(*) FROM department_coverage) <> 100 THEN RAISE EXCEPTION 'Department coverage incomplete'; END IF;
END $checks$;
