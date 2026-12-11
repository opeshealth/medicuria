-- Read-only inspection views within the fixture schema. These do not replace application projections.
CREATE OR REPLACE VIEW patient_journey AS
SELECT p.mrn, p.name, p.sex, p.date_of_birth, p.blood_group, p.allergy_status, p.cohort,
       e.id AS encounter_id, e.type, e.status, e.priority, d.name AS department,
       e.opened_at, e.closed_at, e.previous_encounter_id
FROM patients p LEFT JOIN encounters e ON e.patient_id=p.id
LEFT JOIN departments d ON d.id=e.department_id;

CREATE OR REPLACE VIEW queue_board AS
SELECT p.mrn, p.name, d.name AS department, q.ticket_number, q.status, q.priority,
       q.issued_at, e.id AS encounter_id, e.status AS encounter_status
FROM queue_tickets q JOIN encounters e ON e.id=q.encounter_id
JOIN patients p ON p.id=e.patient_id JOIN departments d ON d.id=q.department_id
WHERE e.is_current AND q.status IN ('waiting','called','in_service')
ORDER BY CASE q.priority WHEN 'critical' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END,q.issued_at;

CREATE OR REPLACE VIEW laboratory_worklist AS
SELECT p.mrn,p.name,o.id AS order_id,o.test_name,o.status,o.priority,o.ordered_at,
       r.analyte,r.value_numeric,r.value_text,r.unit,r.abnormal_flag,r.status AS result_status,
       r.released_at,a.status AS critical_alert_status
FROM lab_orders o JOIN encounters e ON e.id=o.encounter_id JOIN patients p ON p.id=e.patient_id
LEFT JOIN lab_results r ON r.lab_order_id=o.id AND NOT EXISTS
  (SELECT 1 FROM lab_results newer WHERE newer.previous_result_id=r.id)
LEFT JOIN critical_alerts a ON a.lab_result_id=r.id;

CREATE OR REPLACE VIEW pharmacy_worklist AS
SELECT p.mrn,p.name,rx.id AS prescription_id,rx.status,m.name AS medication,
       pi.quantity AS prescribed_quantity,COALESCE(SUM(CASE WHEN disp.status='dispensed' THEN disp.quantity ELSE -disp.quantity END),0) AS dispensed_quantity,
       pi.quantity-COALESCE(SUM(CASE WHEN disp.status='dispensed' THEN disp.quantity ELSE -disp.quantity END),0) AS remaining_quantity
FROM prescriptions rx JOIN encounters e ON e.id=rx.encounter_id JOIN patients p ON p.id=e.patient_id
JOIN prescription_items pi ON pi.prescription_id=rx.id JOIN medications m ON m.id=pi.medication_id
LEFT JOIN dispensations disp ON disp.prescription_item_id=pi.id
GROUP BY p.mrn,p.name,rx.id,rx.status,m.name,pi.id,pi.quantity;

CREATE OR REPLACE VIEW ward_board AS
SELECT d.name AS ward,r.label AS room,b.label AS bed,
       CASE WHEN ba.id IS NOT NULL THEN 'occupied' WHEN b.operational_status='active' THEN 'available' ELSE b.operational_status END AS bed_status,
       p.mrn,p.name,a.status AS admission_status,e.id AS encounter_id,ba.started_at
FROM beds b JOIN rooms r ON r.id=b.room_id JOIN departments d ON d.id=r.department_id
LEFT JOIN bed_assignments ba ON ba.bed_id=b.id AND ba.ended_at IS NULL
LEFT JOIN admissions a ON a.id=ba.admission_id LEFT JOIN encounters e ON e.id=a.encounter_id LEFT JOIN patients p ON p.id=e.patient_id;

CREATE OR REPLACE VIEW billing_balances AS
SELECT p.mrn,p.name,i.invoice_number,i.status,i.currency,i.total_fcfa,
       COALESCE(pay.received,0) AS posted_payments_fcfa,COALESCE(ref.refunded,0) AS paid_refunds_fcfa,i.balance_fcfa
FROM invoices i JOIN encounters e ON e.id=i.encounter_id JOIN patients p ON p.id=e.patient_id
LEFT JOIN (SELECT invoice_id,SUM(amount_fcfa) FILTER(WHERE status='posted') AS received FROM payments GROUP BY invoice_id) pay ON pay.invoice_id=i.id
LEFT JOIN (SELECT p.invoice_id,SUM(r.amount_fcfa) FILTER(WHERE r.status='paid') AS refunded FROM refunds r JOIN payments p ON p.id=r.payment_id GROUP BY p.invoice_id) ref ON ref.invoice_id=i.id;

CREATE OR REPLACE VIEW dashboard_counts AS
SELECT 'patients' AS metric,COUNT(*)::bigint AS value FROM patients
UNION ALL SELECT 'practitioners',COUNT(*) FROM practitioners
UNION ALL SELECT 'support_employees',COUNT(*) FROM employees WHERE employment_group='support'
UNION ALL SELECT 'waiting_or_in_service',COUNT(*) FROM queue_board
UNION ALL SELECT 'critical_results_awaiting_action',COUNT(*) FROM critical_alerts WHERE status IN ('open','escalated')
UNION ALL SELECT 'occupied_beds',COUNT(*) FROM bed_assignments WHERE ended_at IS NULL
UNION ALL SELECT 'available_beds',COUNT(*) FROM ward_board WHERE bed_status='available'
UNION ALL SELECT 'prescriptions_awaiting_dispensing',COUNT(*) FROM prescriptions WHERE status IN ('signed','partially_dispensed')
UNION ALL SELECT 'outstanding_balance_fcfa',SUM(balance_fcfa)::bigint FROM invoices;

CREATE OR REPLACE VIEW registration_worklist AS
SELECT p.mrn,p.name,e.id AS encounter_id,e.priority,c.status,c.assessed_at,
       i.invoice_number,i.balance_fcfa,c.reason
FROM registration_clearances c JOIN encounters e ON e.id=c.encounter_id
JOIN patients p ON p.id=e.patient_id LEFT JOIN invoices i ON i.id=c.invoice_id
WHERE e.is_current;

CREATE OR REPLACE VIEW imaging_worklist AS
SELECT p.mrn,p.name,o.id AS order_id,d.name AS department,o.modality,o.status,
       r.id AS report_id,r.status AS report_status,r.findings,r.conclusion,r.reported_at
FROM imaging_orders o JOIN encounters e ON e.id=o.encounter_id
JOIN patients p ON p.id=e.patient_id JOIN departments d ON d.id=o.department_id
LEFT JOIN imaging_reports r ON r.imaging_order_id=o.id AND NOT EXISTS
  (SELECT 1 FROM imaging_reports newer WHERE newer.previous_report_id=r.id);

CREATE OR REPLACE VIEW department_activity AS
SELECT d.name,d.division,c.coverage_kind,
       (SELECT count(*) FROM encounters e WHERE e.department_id=d.id) AS encounters,
       (SELECT count(*) FROM service_tasks t WHERE t.department_id=d.id) AS support_tasks
FROM departments d JOIN department_coverage c ON c.department_id=d.id;

CREATE OR REPLACE VIEW specialty_case_details AS
SELECT p.mrn,p.name,d.name AS department,a.status,a.complaint,a.assessment,a.reviewed_at,
       jsonb_object_agg(o.field_code,jsonb_build_object('number',o.value_numeric,'text',o.value_text,'unit',o.unit)) AS observations
FROM specialty_assessments a JOIN specialty_observations o ON o.assessment_id=a.id
JOIN encounters e ON e.id=a.encounter_id JOIN patients p ON p.id=e.patient_id JOIN departments d ON d.id=a.department_id
GROUP BY p.mrn,p.name,d.name,a.id;

CREATE OR REPLACE VIEW prescription_schedule AS
SELECT p.mrn,p.name,rx.id AS prescription_id,rx.status,m.name AS medication,m.strength_value,m.strength_unit,
       pi.dose_quantity,pi.dose_unit,pi.route,pi.frequency_per_day,pi.duration_days,pi.as_needed,
       pi.starts_at,pi.ends_at,pi.quantity,pi.instructions
FROM prescriptions rx JOIN encounters e ON e.id=rx.encounter_id JOIN patients p ON p.id=e.patient_id
JOIN prescription_items pi ON pi.prescription_id=rx.id JOIN medications m ON m.id=pi.medication_id;

CREATE OR REPLACE VIEW procurement_worklist AS
SELECT po.id AS purchase_order_id,s.name AS supplier,si.name AS item,po.status,po.quantity AS ordered_quantity,
       COALESCE(r.accepted,0) AS accepted_quantity,COALESCE(r.rejected,0) AS rejected_quantity,
       po.quantity-COALESCE(r.accepted,0) AS outstanding_quantity,inv.invoice_number,inv.status AS invoice_status,
       inv.total_fcfa,inv.balance_fcfa
FROM purchase_orders po JOIN suppliers s ON s.id=po.supplier_id JOIN stock_items si ON si.id=po.stock_item_id
LEFT JOIN (SELECT purchase_order_id,SUM(quantity_accepted) AS accepted,SUM(quantity_rejected) AS rejected FROM goods_receipts GROUP BY purchase_order_id) r ON r.purchase_order_id=po.id
LEFT JOIN supplier_invoices inv ON inv.purchase_order_id=po.id;

CREATE OR REPLACE VIEW payroll_register AS
SELECT e.employee_number,e.name,e.profession,p.period,p.status,p.gross_fcfa,p.deduction_fcfa,p.net_fcfa,
       pp.status AS payment_status,pp.amount_fcfa AS payment_amount_fcfa,
       (SELECT jsonb_object_agg(component_code,jsonb_build_object('kind',kind,'amount_fcfa',amount_fcfa)) FROM payroll_components c WHERE c.payroll_id=p.id) AS components
FROM payroll p JOIN employees e ON e.id=p.employee_id LEFT JOIN payroll_payments pp ON pp.payroll_id=p.id;
