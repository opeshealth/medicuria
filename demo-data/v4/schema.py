"""Explicit relational schema for the synthetic hospital fixture, never application migrations."""
from collections import OrderedDict

TABLES = OrderedDict()
CHECKS = {}


def table(name, columns, *checks):
    # A trailing ? permits NULL; @target declares an actual PostgreSQL foreign key.
    TABLES[name] = OrderedDict([("id", "uuid"), *columns.items()])
    CHECKS[name] = list(checks)


def states(*values):
    return "text:" + ",".join(values)


table("facilities", dict(name="text", city="text", country="text", timezone="text", currency="text"))
table("departments", dict(facility_id="@facilities", name="text", division="text", legacy_id="text"))
table("employees", dict(employee_number="text", name="text", sex=states("female", "male"), date_of_birth="date",
    employment_group=states("practitioner", "support"), profession="text", department_id="@departments",
    phone="text", email="text", address="text", hired_on="date", status=states("active", "on_leave"), login_enabled="boolean"))
table("practitioners", dict(employee_id="@employees", profession="text", specialty="text", registration_reference="text",
    credential_status=states("synthetic_unverified")), "UNIQUE(employee_id)")
table("department_assignments", dict(employee_id="@employees", department_id="@departments", assignment_role="text"),
    "UNIQUE(employee_id, department_id)")
table("shifts", dict(employee_id="@employees", department_id="@departments", starts_at="timestamptz", ends_at="timestamptz",
    status=states("scheduled", "on_duty", "completed", "absent")), "CHECK(ends_at > starts_at)")
table("patients", dict(mrn="text", name="text", sex=states("female", "male", "other", "unknown"), date_of_birth="date",
    city="text", locality="text", address="text", phone="text?", email="text?", language=states("en", "fr"),
    occupation="text", marital_status=states("single", "married", "widowed", "not_applicable", "unknown"),
    blood_group=states("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "unknown"),
    allergy_status=states("known_allergies", "no_known_allergies", "not_assessed"), registered_at="timestamptz",
    cohort="text", deceased_at="timestamptz?"), "UNIQUE(mrn)")
table("patient_relationships", dict(patient_id="@patients", related_patient_id="@patients", relationship="text"),
    "CHECK(patient_id <> related_patient_id)")
table("emergency_contacts", dict(patient_id="@patients", name="text", relationship="text", phone="text", address="text", priority="integer"),
    "UNIQUE(patient_id, priority)")
table("consents", dict(patient_id="@patients", purpose="text", status=states("recorded", "declined", "pending", "withdrawn"),
    recorded_at="timestamptz", evidence_reference="text"))
table("allergies", dict(patient_id="@patients", substance="text", reaction="text", severity=states("mild", "moderate", "severe"),
    status=states("active", "resolved"), recorded_at="timestamptz"))
table("conditions", dict(patient_id="@patients", description="text", status=states("active", "resolved", "under_evaluation"),
    onset_date="date", clinical_validation=states("synthetic_not_validated")))
table("rooms", dict(department_id="@departments", label="text", type="text"))
table("beds", dict(room_id="@rooms", label="text", operational_status=states("active", "maintenance", "cleaning")))
table("appointments", dict(patient_id="@patients", practitioner_id="@practitioners", department_id="@departments",
    scheduled_at="timestamptz", status=states("booked", "arrived", "completed", "no_show", "cancelled", "left_without_seen"), reason="text"))
table("encounters", dict(patient_id="@patients", appointment_id="@appointments?", practitioner_id="@practitioners?",
    department_id="@departments", type=states("outpatient", "emergency", "inpatient", "follow_up"),
    status=states("waiting", "vitals_taken", "waiting_consultation", "in_consultation", "awaiting_pharmacy", "awaiting_results",
                  "admission_requested", "admitted", "discharge_ready", "completed", "discharged", "referred", "left_without_seen"),
    priority=states("routine", "urgent", "critical"), opened_at="timestamptz", closed_at="timestamptz?", reason="text",
    previous_encounter_id="@encounters?", is_current="boolean"), "CHECK(closed_at IS NULL OR closed_at >= opened_at)")
table("check_ins", dict(encounter_id="@encounters", checked_in_at="timestamptz", channel=states("desk", "ambulance", "walk_in")),
    "UNIQUE(encounter_id)")
table("queue_tickets", dict(encounter_id="@encounters", department_id="@departments", ticket_number="text",
    status=states("waiting", "called", "in_service", "served", "left"), priority=states("routine", "urgent", "critical"),
    issued_at="timestamptz", called_at="timestamptz?", completed_at="timestamptz?"), "UNIQUE(ticket_number)")
table("triage", dict(encounter_id="@encounters", practitioner_id="@practitioners", priority=states("routine", "urgent", "critical"),
    status=states("completed", "reassessment_due"), chief_complaint="text", recorded_at="timestamptz"))
table("vitals", dict(encounter_id="@encounters", practitioner_id="@practitioners", measured_at="timestamptz",
    temperature_c="numeric(4,1)", pulse_bpm="integer", systolic_mmhg="integer?", diastolic_mmhg="integer?",
    respiration_per_min="integer", oxygen_saturation_pct="integer", weight_kg="numeric(5,1)", height_cm="numeric(5,1)", pain_score="integer",
    status=states("recorded", "recheck_due", "corrected")), "CHECK(oxygen_saturation_pct BETWEEN 0 AND 100)",
    "CHECK(pain_score BETWEEN 0 AND 10)", "CHECK(weight_kg > 0)", "CHECK(height_cm > 0)")
table("consultations", dict(encounter_id="@encounters", practitioner_id="@practitioners", status=states("draft", "signed", "amended"),
    started_at="timestamptz", signed_at="timestamptz?", subjective="text", assessment="text", plan="text"),
    "CHECK((status = 'draft') = (signed_at IS NULL))")
table("diagnoses", dict(encounter_id="@encounters", description="text", certainty=states("provisional", "confirmed_synthetic"),
    code_system="text?", code="text?"))
table("medications", dict(name="text", formulation="text", unit="text", route="text", strength_value="numeric(10,3)", strength_unit="text", unit_price_fcfa="bigint", clinical_validation=states("synthetic_not_validated")))
table("prescriptions", dict(encounter_id="@encounters", practitioner_id="@practitioners", prescribed_at="timestamptz",
    status=states("draft", "signed", "partially_dispensed", "dispensed", "cancelled", "held")))
table("prescription_items", dict(prescription_id="@prescriptions", medication_id="@medications", quantity="integer",
    route="text", instructions="text", dose_quantity="numeric(10,3)", dose_unit="text", frequency_per_day="integer", duration_days="integer", as_needed="boolean", starts_at="timestamptz", ends_at="timestamptz", status=states("ordered", "held", "cancelled")), "CHECK(quantity > 0 AND dose_quantity > 0 AND frequency_per_day > 0 AND duration_days > 0)", "CHECK(ends_at > starts_at)")
table("dispensations", dict(prescription_item_id="@prescription_items", practitioner_id="@practitioners", quantity="integer",
    status=states("dispensed", "returned"), dispensed_at="timestamptz"), "CHECK(quantity > 0)")
table("medication_administrations", dict(prescription_item_id="@prescription_items", practitioner_id="@practitioners",
    scheduled_at="timestamptz", administered_at="timestamptz?", status=states("due", "overdue", "given", "held", "refused", "omitted"), reason="text?"),
    "CHECK((status = 'given') = (administered_at IS NOT NULL))")
table("lab_orders", dict(encounter_id="@encounters", practitioner_id="@practitioners", department_id="@departments", test_name="text",
    ordered_at="timestamptz", status=states("ordered", "collected", "received", "in_progress", "result_ready", "released", "cancelled", "recollection_required"),
    priority=states("routine", "urgent", "critical")))
table("specimens", dict(lab_order_id="@lab_orders", specimen_type="text", barcode="text", collected_at="timestamptz", received_at="timestamptz?",
    status=states("collected", "received", "rejected"), rejection_reason="text?"), "UNIQUE(barcode)",
    "CHECK((status = 'rejected') = (rejection_reason IS NOT NULL))")
table("lab_results", dict(lab_order_id="@lab_orders", specimen_id="@specimens", author_id="@practitioners", verifier_id="@practitioners?",
    analyte="text", value_numeric="numeric(10,2)?", value_text="text?", unit="text", reference_text="text", abnormal_flag=states("normal", "high", "low", "critical"),
    status=states("preliminary", "verified", "released", "corrected"), resulted_at="timestamptz", released_at="timestamptz?", previous_result_id="@lab_results?"),
    "CHECK(author_id IS DISTINCT FROM verifier_id)", "CHECK(num_nonnulls(value_numeric,value_text) = 1)",
    "CHECK((status IN ('released','corrected')) = (released_at IS NOT NULL))")
table("critical_alerts", dict(encounter_id="@encounters", lab_result_id="@lab_results?", severity=states("critical", "urgent"),
    status=states("open", "acknowledged", "escalated", "resolved"), message="text", raised_at="timestamptz", acknowledged_at="timestamptz?"))
table("imaging_orders", dict(encounter_id="@encounters", practitioner_id="@practitioners", department_id="@departments", modality="text",
    body_site="text", ordered_at="timestamptz", status=states("requested", "scheduled", "in_progress", "awaiting_report", "reported", "cancelled")))
table("imaging_reports", dict(imaging_order_id="@imaging_orders", practitioner_id="@practitioners", status=states("draft", "final", "amended"),
    findings="text", conclusion="text", reported_at="timestamptz", previous_report_id="@imaging_reports?"))
table("admissions", dict(encounter_id="@encounters", department_id="@departments", requested_at="timestamptz", admitted_at="timestamptz?",
    status=states("requested", "admitted", "discharge_ready", "discharged"), discharge_at="timestamptz?"), "UNIQUE(encounter_id)")
table("bed_assignments", dict(admission_id="@admissions", bed_id="@beds", started_at="timestamptz", ended_at="timestamptz?"),
    "CHECK(ended_at IS NULL OR ended_at > started_at)")
table("transfers", dict(admission_id="@admissions", from_department_id="@departments", to_department_id="@departments",
    status=states("requested", "accepted", "completed", "cancelled"), requested_at="timestamptz", completed_at="timestamptz?"))
table("nursing_care_plans", dict(admission_id="@admissions", practitioner_id="@practitioners", status=states("draft", "active", "completed"),
    goals="text", created_at="timestamptz"))
table("nursing_tasks", dict(care_plan_id="@nursing_care_plans", practitioner_id="@practitioners", description="text", due_at="timestamptz",
    status=states("pending", "in_progress", "completed", "overdue", "cancelled"), completed_at="timestamptz?"),
    "CHECK((status = 'completed') = (completed_at IS NOT NULL))")
table("handovers", dict(admission_id="@admissions", from_practitioner_id="@practitioners", to_practitioner_id="@practitioners",
    status=states("draft", "sent", "acknowledged"), summary="text", recorded_at="timestamptz"))
table("discharges", dict(admission_id="@admissions", practitioner_id="@practitioners", status=states("planned", "completed"),
    planned_at="timestamptz", completed_at="timestamptz?", instructions="text", followup_at="timestamptz?", outcome=states("home", "deceased", "transfer")), "UNIQUE(admission_id)")
table("referrals", dict(encounter_id="@encounters", destination="text", status=states("draft", "sent", "accepted", "completed", "declined"),
    reason="text", requested_at="timestamptz"))
table("specialty_episodes", dict(encounter_id="@encounters", department_id="@departments", specialty="text", status=states("planned", "active", "completed"),
    summary="text", started_at="timestamptz"))
table("procedures", dict(encounter_id="@encounters", department_id="@departments", practitioner_id="@practitioners", name="text",
    status=states("planned", "in_progress", "completed", "cancelled"), scheduled_at="timestamptz", completed_at="timestamptz?"))
table("maternity_episodes", dict(encounter_id="@encounters", gestational_weeks="integer", status=states("antenatal", "in_labor", "postnatal"),
    delivery_at="timestamptz?", newborn_patient_id="@patients?"), "CHECK(gestational_weeks BETWEEN 1 AND 43)")
table("immunizations", dict(patient_id="@patients", encounter_id="@encounters", vaccine="text", status=states("scheduled", "given", "deferred", "declined"),
    scheduled_at="timestamptz", administered_at="timestamptz?", practitioner_id="@practitioners"))
table("blood_units", dict(blood_group="text", component="text", collected_at="timestamptz", expires_at="timestamptz", status=states("quarantined", "available", "reserved", "issued", "expired")))
table("transfusion_requests", dict(encounter_id="@encounters", blood_unit_id="@blood_units?", status=states("requested", "crossmatch_pending", "compatible", "issued", "completed", "cancelled"),
    requested_at="timestamptz", note="text"))
table("nutrition_orders", dict(admission_id="@admissions", practitioner_id="@practitioners", diet="text", status=states("ordered", "prepared", "delivered", "refused", "cancelled"), due_at="timestamptz"))
table("payers", dict(name="text", type=states("self_pay", "private_insurance", "employer", "social_fund")))
table("insurance_policies", dict(patient_id="@patients", payer_id="@payers", policy_number="text", status=states("active", "expired", "pending_verification"),
    starts_on="date", ends_on="date", fixture_cover_percent="integer"), "UNIQUE(policy_number)", "CHECK(fixture_cover_percent BETWEEN 0 AND 100)")
table("invoices", dict(encounter_id="@encounters", invoice_number="text", payer_id="@payers", issued_at="timestamptz", currency="text",
    status=states("draft", "unpaid", "partially_paid", "paid", "void", "refunded"), subtotal_fcfa="bigint", discount_fcfa="bigint",
    tax_fcfa="bigint", total_fcfa="bigint", balance_fcfa="bigint"), "UNIQUE(invoice_number)", "CHECK(currency='XAF')",
    "CHECK(total_fcfa = subtotal_fcfa - discount_fcfa + tax_fcfa)", "CHECK(subtotal_fcfa >= 0 AND discount_fcfa >= 0 AND tax_fcfa >= 0 AND total_fcfa >= 0 AND balance_fcfa >= 0)")
table("invoice_lines", dict(invoice_id="@invoices", department_id="@departments", description="text", quantity="integer", unit_price_fcfa="bigint", amount_fcfa="bigint"),
    "CHECK(quantity > 0 AND unit_price_fcfa >= 0)", "CHECK(amount_fcfa = quantity * unit_price_fcfa)")
table("payments", dict(invoice_id="@invoices", received_by="@employees", receipt_number="text", method=states("cash", "mobile_money_test", "bank_transfer_test", "payer_remittance_test"),
    amount_fcfa="bigint", status=states("posted", "pending", "failed", "reversed"), paid_at="timestamptz"), "UNIQUE(receipt_number)", "CHECK(amount_fcfa > 0)")
table("refunds", dict(payment_id="@payments", amount_fcfa="bigint", status=states("requested", "approved", "paid"), reason="text", requested_at="timestamptz"), "CHECK(amount_fcfa > 0)")
table("insurance_claims", dict(invoice_id="@invoices", policy_id="@insurance_policies", amount_fcfa="bigint",
    status=states("draft", "submitted", "pending_information", "approved", "rejected", "settled"), submitted_at="timestamptz?", reason="text?"))
table("ledger_entries", dict(invoice_id="@invoices", account="text", debit_fcfa="bigint", credit_fcfa="bigint", posted_at="timestamptz"),
    "CHECK(debit_fcfa >= 0 AND credit_fcfa >= 0)", "CHECK((debit_fcfa = 0) <> (credit_fcfa = 0))")
table("registration_clearances", dict(encounter_id="@encounters", invoice_id="@invoices?",
    status=states("awaiting_payment", "cleared", "emergency_bypass"), assessed_at="timestamptz", reason="text"),
    "UNIQUE(encounter_id)", "CHECK((status = 'emergency_bypass') = (invoice_id IS NULL))")
table("suppliers", dict(name="text", phone="text", email="text", address="text"))
table("stock_items", dict(name="text", department_id="@departments", unit="text", reorder_level="integer"))
table("stock_batches", dict(stock_item_id="@stock_items", supplier_id="@suppliers", lot="text", expires_on="date?", quantity_on_hand="integer",
    status=states("available", "quarantined", "expired", "recalled")), "CHECK(quantity_on_hand >= 0)")
table("stock_movements", dict(stock_batch_id="@stock_batches", quantity_delta="integer", reason="text", recorded_at="timestamptz"))
table("medication_inventory", dict(medication_id="@medications", stock_item_id="@stock_items"),
    "UNIQUE(medication_id)", "UNIQUE(stock_item_id)")
table("dispensation_stock_moves", dict(dispensation_id="@dispensations", stock_movement_id="@stock_movements"),
    "UNIQUE(dispensation_id)", "UNIQUE(stock_movement_id)")
table("purchase_orders", dict(supplier_id="@suppliers", stock_item_id="@stock_items", quantity="integer", amount_fcfa="bigint",
    status=states("draft", "approved", "ordered", "partially_received", "received", "cancelled"), ordered_at="timestamptz"))
table("assets", dict(department_id="@departments", name="text", serial_number="text", status=states("in_service", "maintenance_due", "out_of_service", "retired")))
table("maintenance_jobs", dict(asset_id="@assets", assigned_employee_id="@employees", status=states("reported", "assigned", "in_progress", "completed"),
    description="text", scheduled_at="timestamptz", completed_at="timestamptz?"))
table("service_tasks", dict(department_id="@departments", employee_id="@employees", encounter_id="@encounters?", category="text",
    status=states("requested", "queued", "in_progress", "completed", "cancelled"), description="text", due_at="timestamptz", completed_at="timestamptz?"))
table("ambulance_trips", dict(encounter_id="@encounters", employee_id="@employees", vehicle="text", origin="text", destination="text",
    status=states("requested", "assigned", "en_route", "arrived", "completed"), requested_at="timestamptz"))
table("mortuary_cases", dict(patient_id="@patients", encounter_id="@encounters", received_at="timestamptz", status=states("received", "release_pending", "released"), released_at="timestamptz?"))
table("attendance", dict(employee_id="@employees", work_date="date", status=states("present", "absent", "late", "on_leave"), clock_in="timestamptz?", clock_out="timestamptz?"))
table("leave_requests", dict(employee_id="@employees", starts_on="date", ends_on="date", status=states("requested", "approved", "rejected", "cancelled"), reason="text"))
table("payroll", dict(employee_id="@employees", period="text", gross_fcfa="bigint", deduction_fcfa="bigint", net_fcfa="bigint", status=states("draft", "reviewed", "paid")),
    "CHECK(net_fcfa = gross_fcfa - deduction_fcfa)", "CHECK(gross_fcfa >= 0 AND deduction_fcfa >= 0 AND net_fcfa >= 0)")
table("portal_accounts", dict(patient_id="@patients", email="text", status=states("invited", "active_fixture", "suspended"), login_enabled="boolean"))
table("notifications", dict(patient_id="@patients?", employee_id="@employees?", encounter_id="@encounters?", channel=states("in_app", "sms_test", "email_test"),
    status=states("queued", "delivered_fixture", "read_fixture", "failed_fixture", "cancelled"), subject="text", created_at="timestamptz", outbound_enabled="boolean"))
table("device_readings", dict(encounter_id="@encounters", asset_id="@assets", kind="text", value="numeric(10,2)", unit="text", status=states("pending_review", "accepted", "rejected"), observed_at="timestamptz"))
table("integration_jobs", dict(encounter_id="@encounters?", destination="text", status=states("queued", "processing", "acknowledged_fixture", "failed", "retry_pending"),
    attempts="integer", created_at="timestamptz", outbound_enabled="boolean"))
table("offline_sync_jobs", dict(employee_id="@employees", encounter_id="@encounters", status=states("pending", "synced_fixture", "conflict", "rejected"), created_at="timestamptz"))
table("privacy_requests", dict(patient_id="@patients", request_type="text", status=states("received", "in_review", "fulfilled_fixture", "declined"), requested_at="timestamptz"))
table("quality_incidents", dict(department_id="@departments", encounter_id="@encounters?", category="text", status=states("reported", "investigating", "action_pending", "closed"), reported_at="timestamptz"))
table("backup_jobs", dict(status=states("queued", "running", "completed_fixture", "failed"), scheduled_at="timestamptz", restore_tested="boolean"))
table("audit_events", dict(entity_table="text", entity_id="uuid", action="text", occurred_at="timestamptz", detail="text"))
table("department_coverage", dict(department_id="@departments", evidence_table="text", evidence_id="uuid", coverage_kind=states("care", "operational")), "UNIQUE(department_id)")

# Additional clinical detail and complete procurement/payroll transaction chains.
table("specialty_assessments", dict(episode_id="@specialty_episodes", encounter_id="@encounters", department_id="@departments", practitioner_id="@practitioners", status=states("draft", "final"), complaint="text", assessment="text", reviewed_at="timestamptz", schema_version="text"), "UNIQUE(episode_id)")
table("specialty_observations", dict(assessment_id="@specialty_assessments", field_code="text", value_numeric="numeric(12,3)?", value_text="text?", unit="text?", observed_at="timestamptz"), "UNIQUE(assessment_id,field_code)", "CHECK(num_nonnulls(value_numeric,value_text)=1)")
table("goods_receipts", dict(purchase_order_id="@purchase_orders", stock_batch_id="@stock_batches", stock_movement_id="@stock_movements", receipt_number="text", quantity_accepted="integer", quantity_rejected="integer", received_at="timestamptz", status=states("accepted", "partially_accepted")), "UNIQUE(receipt_number)", "UNIQUE(stock_movement_id)", "CHECK(quantity_accepted>0 AND quantity_rejected>=0)")
table("supplier_invoices", dict(purchase_order_id="@purchase_orders", supplier_id="@suppliers", invoice_number="text", issued_at="timestamptz", total_fcfa="bigint", balance_fcfa="bigint", status=states("unpaid", "partially_paid", "paid", "disputed")), "UNIQUE(invoice_number)", "UNIQUE(purchase_order_id)", "CHECK(total_fcfa>0 AND balance_fcfa BETWEEN 0 AND total_fcfa)")
table("supplier_invoice_lines", dict(supplier_invoice_id="@supplier_invoices", goods_receipt_id="@goods_receipts", quantity="integer", unit_price_fcfa="bigint", amount_fcfa="bigint"), "UNIQUE(goods_receipt_id)", "CHECK(quantity>0 AND unit_price_fcfa>=0 AND amount_fcfa=quantity*unit_price_fcfa)")
table("supplier_payments", dict(supplier_invoice_id="@supplier_invoices", amount_fcfa="bigint", method="text", status=states("posted", "pending", "failed"), paid_at="timestamptz", reference="text"), "UNIQUE(reference)", "CHECK(amount_fcfa>0)")
table("procurement_ledger", dict(purchase_order_id="@purchase_orders", supplier_invoice_id="@supplier_invoices", account="text", debit_fcfa="bigint", credit_fcfa="bigint", posted_at="timestamptz"), "CHECK(debit_fcfa>=0 AND credit_fcfa>=0 AND ((debit_fcfa=0)<>(credit_fcfa=0)))")
table("payroll_components", dict(payroll_id="@payroll", component_code="text", kind=states("earning", "deduction"), amount_fcfa="bigint", calculation_note="text"), "UNIQUE(payroll_id,component_code)", "CHECK(amount_fcfa>0)")
table("payroll_payments", dict(payroll_id="@payroll", amount_fcfa="bigint", status=states("posted", "pending", "failed"), method="text", paid_at="timestamptz", reference="text"), "UNIQUE(payroll_id)", "UNIQUE(reference)", "CHECK(amount_fcfa>0)")
table("payroll_ledger", dict(payroll_id="@payroll", account="text", debit_fcfa="bigint", credit_fcfa="bigint", posted_at="timestamptz"), "CHECK(debit_fcfa>=0 AND credit_fcfa>=0 AND ((debit_fcfa=0)<>(credit_fcfa=0)))")
