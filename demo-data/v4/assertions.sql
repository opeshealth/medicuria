-- Executed in the same transaction as the import: a failed invariant rolls everything back.
DO $checks$
DECLARE expected record; actual_count bigint;
BEGIN
 FOR expected IN SELECT key,value::bigint AS n FROM dataset_manifest,jsonb_each_text(metadata->'counts') LOOP
   EXECUTE format('SELECT count(*) FROM medicuria_demo_v4.%I',expected.key) INTO actual_count;
   IF actual_count <> expected.n THEN RAISE EXCEPTION 'Exact table count mismatch: %',expected.key; END IF;
 END LOOP;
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
 IF EXISTS(SELECT 1 FROM departments d WHERE d.division <> 'Operations' AND d.name <> 'Sterile Processing'
   AND NOT EXISTS(SELECT 1 FROM encounters e WHERE e.department_id=d.id)) THEN
   RAISE EXCEPTION 'Patient-facing department lacks a patient journey'; END IF;
 IF (SELECT COUNT(*) FROM registration_clearances) <> (SELECT COUNT(*) FROM encounters) OR EXISTS(
   SELECT 1 FROM registration_clearances c JOIN encounters e ON e.id=c.encounter_id LEFT JOIN invoices i ON i.id=c.invoice_id
   WHERE (c.status='emergency_bypass' AND (e.priority<>'critical' OR c.invoice_id IS NOT NULL))
      OR (c.status<>'emergency_bypass' AND (i.encounter_id<>e.id OR ((c.status='cleared')<>(i.status='paid'))))
      OR EXISTS(SELECT 1 FROM vitals v WHERE v.encounter_id=e.id AND (c.status='awaiting_payment' OR v.measured_at<c.assessed_at))
      OR (c.status='cleared' AND i.total_fcfa<>(SELECT COALESCE(SUM(p.amount_fcfa),0) FROM payments p
            WHERE p.invoice_id=i.id AND p.status='posted' AND p.paid_at<=c.assessed_at))) THEN
   RAISE EXCEPTION 'Invalid registration payment clearance'; END IF;
 IF EXISTS(SELECT 1 FROM lab_results r JOIN specimens s ON s.id=r.specimen_id JOIN lab_orders o ON o.id=r.lab_order_id
   WHERE s.lab_order_id<>o.id OR s.status='rejected' OR r.resulted_at<s.received_at
     OR r.released_at<r.resulted_at OR ((r.status='preliminary')<>(r.verifier_id IS NULL))
     OR ((r.status='corrected')<>(r.previous_result_id IS NOT NULL))) THEN
   RAISE EXCEPTION 'Invalid laboratory result lifecycle'; END IF;
 IF EXISTS(SELECT 1 FROM lab_results r JOIN lab_results old ON old.id=r.previous_result_id
   WHERE r.lab_order_id<>old.lab_order_id OR r.specimen_id<>old.specimen_id OR r.analyte<>old.analyte
      OR old.released_at>=r.resulted_at) THEN RAISE EXCEPTION 'Invalid laboratory correction chain'; END IF;
 IF EXISTS(SELECT 1 FROM lab_orders o WHERE (o.status='released') <> EXISTS(
   SELECT 1 FROM lab_results r WHERE r.lab_order_id=o.id AND r.status IN ('released','corrected'))) THEN
   RAISE EXCEPTION 'Laboratory order/result release mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM critical_alerts a WHERE ((a.status IN ('acknowledged','resolved'))<>(a.acknowledged_at IS NOT NULL))
   OR a.acknowledged_at<a.raised_at) THEN RAISE EXCEPTION 'Invalid alert acknowledgement'; END IF;
 IF EXISTS(SELECT 1 FROM maternity_episodes m JOIN encounters e ON e.id=m.encounter_id
   JOIN patients baby ON baby.id=m.newborn_patient_id WHERE m.delivery_at<e.opened_at
      OR (m.delivery_at AT TIME ZONE 'Africa/Douala')::date<>baby.date_of_birth) THEN
   RAISE EXCEPTION 'Invalid maternal/newborn chronology'; END IF;
 IF EXISTS(SELECT 1 FROM transfers t WHERE (t.status='completed')<>(t.completed_at IS NOT NULL)
    OR (t.status='completed' AND (NOT EXISTS(SELECT 1 FROM bed_assignments a JOIN beds b ON b.id=a.bed_id
       JOIN rooms r ON r.id=b.room_id WHERE a.admission_id=t.admission_id AND a.ended_at=t.completed_at AND r.department_id=t.from_department_id)
    OR NOT EXISTS(SELECT 1 FROM bed_assignments a JOIN beds b ON b.id=a.bed_id JOIN rooms r ON r.id=b.room_id
       WHERE a.admission_id=t.admission_id AND a.started_at=t.completed_at AND r.department_id=t.to_department_id)))) THEN
   RAISE EXCEPTION 'Completed transfer lacks bed movement'; END IF;
 IF (SELECT COUNT(*) FROM dispensation_stock_moves)<>(SELECT COUNT(*) FROM dispensations) OR EXISTS(
   SELECT 1 FROM dispensation_stock_moves x JOIN dispensations d ON d.id=x.dispensation_id
   JOIN stock_movements m ON m.id=x.stock_movement_id JOIN stock_batches b ON b.id=m.stock_batch_id
   JOIN prescription_items pi ON pi.id=d.prescription_item_id JOIN medication_inventory mi ON mi.medication_id=pi.medication_id
   WHERE m.quantity_delta<>d.quantity*CASE WHEN d.status='returned' THEN 1 ELSE -1 END
      OR b.stock_item_id<>mi.stock_item_id OR b.status<>'available' OR m.recorded_at<>d.dispensed_at
      OR b.expires_on<(d.dispensed_at AT TIME ZONE 'Africa/Douala')::date) THEN
   RAISE EXCEPTION 'Pharmacy inventory is not reconciled to dispensing'; END IF;

 IF EXISTS(SELECT 1 FROM departments d WHERE d.division<>'Operations' AND d.name<>'Sterile Processing'
   AND (SELECT count(*) FROM encounters e WHERE e.department_id=d.id)<4) THEN
   RAISE EXCEPTION 'Insufficient departmental journey depth'; END IF;
 IF EXISTS(SELECT 1 FROM encounters e JOIN appointments a ON a.id=e.appointment_id
   WHERE e.status='left_without_seen' AND a.status<>'left_without_seen') THEN RAISE EXCEPTION 'Unseen visit marked complete'; END IF;
 IF EXISTS(SELECT 1 FROM admissions a JOIN encounters e ON e.id=a.encounter_id JOIN invoices i ON i.encounter_id=e.id
    JOIN invoice_lines l ON l.invoice_id=i.id CROSS JOIN dataset_manifest m
    WHERE a.admitted_at IS NOT NULL AND l.description LIKE 'Bed days%'
    AND l.quantity<>GREATEST(1,ceil(extract(epoch FROM (COALESCE(a.discharge_at,m.snapshot_at)-a.admitted_at))/86400))) THEN
    RAISE EXCEPTION 'Bed-day billing mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM prescription_items i JOIN medications m ON m.id=i.medication_id
   WHERE i.route<>m.route OR i.ends_at-i.starts_at<>make_interval(days=>i.duration_days)) THEN
   RAISE EXCEPTION 'Prescription schedule mismatch'; END IF;
 IF (SELECT count(*) FROM specialty_assessments)<>(SELECT count(*) FROM specialty_episodes)
   OR EXISTS(SELECT 1 FROM specialty_assessments a JOIN specialty_episodes e ON e.id=a.episode_id
     WHERE a.encounter_id<>e.encounter_id OR a.department_id<>e.department_id
        OR (SELECT count(*) FROM specialty_observations o WHERE o.assessment_id=a.id)<>3) THEN
   RAISE EXCEPTION 'Incomplete specialty assessment'; END IF;
 IF EXISTS(SELECT 1 FROM purchase_orders po LEFT JOIN (SELECT purchase_order_id,sum(quantity_accepted) AS qty FROM goods_receipts GROUP BY purchase_order_id) r ON r.purchase_order_id=po.id
   WHERE ((po.status='received')<>(COALESCE(r.qty,0)=po.quantity)) OR COALESCE(r.qty,0)>po.quantity
     OR (po.status='partially_received' AND NOT (r.qty>0 AND r.qty<po.quantity))) THEN
   RAISE EXCEPTION 'Purchase receiving mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM goods_receipts r JOIN stock_movements m ON m.id=r.stock_movement_id JOIN stock_batches b ON b.id=r.stock_batch_id
   JOIN purchase_orders po ON po.id=r.purchase_order_id WHERE m.stock_batch_id<>b.id OR m.quantity_delta<>r.quantity_accepted
      OR b.stock_item_id<>po.stock_item_id OR b.supplier_id<>po.supplier_id OR r.received_at<po.ordered_at) THEN
   RAISE EXCEPTION 'Receipt stock mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM supplier_invoices i WHERE i.total_fcfa<>(SELECT sum(amount_fcfa) FROM supplier_invoice_lines l WHERE l.supplier_invoice_id=i.id)
   OR i.balance_fcfa<>i.total_fcfa-(SELECT COALESCE(sum(amount_fcfa),0) FROM supplier_payments p WHERE p.supplier_invoice_id=i.id AND p.status='posted')) THEN
   RAISE EXCEPTION 'Supplier invoice/payment mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM supplier_invoice_lines l JOIN supplier_invoices i ON i.id=l.supplier_invoice_id
   JOIN goods_receipts r ON r.id=l.goods_receipt_id JOIN purchase_orders po ON po.id=i.purchase_order_id
   WHERE r.purchase_order_id<>po.id OR l.quantity<>r.quantity_accepted OR l.unit_price_fcfa*po.quantity<>po.amount_fcfa) THEN
   RAISE EXCEPTION 'Procurement three-way match failed'; END IF;
 IF EXISTS(SELECT supplier_invoice_id FROM procurement_ledger GROUP BY supplier_invoice_id HAVING SUM(debit_fcfa)<>SUM(credit_fcfa)) THEN
   RAISE EXCEPTION 'Unbalanced procurement ledger'; END IF;
 IF EXISTS(SELECT 1 FROM payroll p WHERE p.gross_fcfa<>(SELECT sum(amount_fcfa) FROM payroll_components c WHERE c.payroll_id=p.id AND c.kind='earning')
   OR p.deduction_fcfa<>(SELECT sum(amount_fcfa) FROM payroll_components c WHERE c.payroll_id=p.id AND c.kind='deduction')
   OR ((p.status='paid')<>(p.net_fcfa=(SELECT COALESCE(sum(amount_fcfa),0) FROM payroll_payments x WHERE x.payroll_id=p.id AND x.status='posted')))) THEN
   RAISE EXCEPTION 'Payroll component/payment mismatch'; END IF;
 IF EXISTS(SELECT payroll_id FROM payroll_ledger GROUP BY payroll_id HAVING SUM(debit_fcfa)<>SUM(credit_fcfa)) THEN
   RAISE EXCEPTION 'Unbalanced payroll ledger'; END IF;
END $checks$;
