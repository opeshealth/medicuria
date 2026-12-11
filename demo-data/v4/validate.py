"""Cross-table and timeline validation; raises instead of counting invalid fixtures as delivered."""
from collections import Counter, defaultdict
from datetime import datetime, date
from decimal import Decimal
import json
import sys
import uuid
from schema import TABLES


def validate(package):
    d = package["records"]
    snapshot = datetime.fromisoformat(package["manifest"]["snapshot_at"])
    checks = 0

    def require(ok, message):
        nonlocal checks
        checks += 1
        if not ok:
            raise ValueError(message)

    require(package["manifest"]["synthetic"] is True, "Synthetic marker missing")
    require(set(d) == set(TABLES), "Table inventory differs")
    require(len(d["patients"]) == 500, "Need exactly 500 patients")
    require(len(d["practitioners"]) == 100, "Need exactly 100 practitioners")
    require(len(d["employees"]) == 120, "Need exactly 120 employees")
    require(Counter(x["employment_group"] for x in d["employees"]) == {"practitioner":100, "support":20}, "Staff group counts")
    require(len(d["departments"]) == 100, "Need preserved 100 departments")
    ids = {t: {r["id"]:r for r in rows} for t, rows in d.items()}
    all_ids = set()
    for t, rows in d.items():
        require(len(ids[t]) == len(rows), f"{t}: duplicate ids")
        for r in rows:
            require(set(r) == set(TABLES[t]), f"{t}: field mismatch")
            require(r["id"] not in all_ids, f"{t}: global id collision")
            all_ids.add(r["id"])
            for k, spec in TABLES[t].items():
                v = r[k]
                nullable = spec.endswith("?")
                spec = spec.rstrip("?")
                require(v is not None or nullable, f"{t}.{k}: unexpected NULL")
                if v is None: continue
                if spec.startswith("@"):
                    require(v in ids[spec[1:]], f"{t}.{k}: dangling reference {v}")
                elif spec.startswith("text:"):
                    require(v in spec[5:].split(","), f"{t}.{k}: invalid enum {v}")
                elif spec == "uuid":
                    uuid.UUID(v)
                elif spec in ("integer", "bigint"):
                    require(type(v) is int, f"{t}.{k}: non-integer")
                elif spec == "boolean":
                    require(type(v) is bool, f"{t}.{k}: non-boolean")
                elif spec.startswith("numeric"):
                    require(type(v) in (int, float) and Decimal(str(v)).is_finite(), f"{t}.{k}: nonnumeric")
                elif spec == "date":
                    date.fromisoformat(v)
                elif spec == "timestamptz":
                    require(datetime.fromisoformat(v).tzinfo is not None, f"{t}.{k}: naive datetime")
                else:
                    require(isinstance(v, str) and v.strip(), f"{t}.{k}: empty text")
    for t, col in [("patients", "mrn"), ("employees", "employee_number"), ("patients", "name"), ("employees", "name"),
                   ("queue_tickets", "ticket_number"), ("invoices", "invoice_number"), ("payments", "receipt_number"), ("specimens", "barcode")]:
        require(len({r[col] for r in d[t]}) == len(d[t]), f"Duplicate {t}.{col}")
    for t in ("patients", "employees", "emergency_contacts", "suppliers"):
        for r in d[t]:
            require(not r.get("phone") or r["phone"].startswith("+237-TEST-"), "Potentially dialable phone")
            require(not r.get("email") or r["email"].endswith(".invalid"), "Potentially live email")
    for r in d["patients"]:
        require(date.fromisoformat(r["date_of_birth"]) <= snapshot.date(), "Future birth")
        require(any(c["patient_id"] == r["id"] for c in d["emergency_contacts"]), "Missing emergency contact")
        active = any(a["patient_id"] == r["id"] and a["status"] == "active" for a in d["allergies"])
        require((r["allergy_status"] == "known_allergies") == active, "Allergy flag mismatch")
    for e in d["encounters"]:
        p = ids["patients"][e["patient_id"]]
        opened = datetime.fromisoformat(e["opened_at"])
        require(opened >= datetime.fromisoformat(p["registered_at"]), f"Visit before registration {p['mrn']}")
        require(opened.date() >= date.fromisoformat(p["date_of_birth"]), "Visit before birth")
        require(opened <= snapshot, "Visit after snapshot")
        require(not p["deceased_at"] or opened <= datetime.fromisoformat(p["deceased_at"]), "Visit after death")
        closed = datetime.fromisoformat(e["closed_at"]) if e["closed_at"] else None
        require(not closed or opened <= closed <= snapshot, "Bad encounter close")
        if e["previous_encounter_id"]:
            prior = ids["encounters"][e["previous_encounter_id"]]
            require(prior["patient_id"] == e["patient_id"] and prior["opened_at"] < e["opened_at"], "Wrong prior encounter")
        if e["appointment_id"]:
            require(ids["appointments"][e["appointment_id"]]["patient_id"] == e["patient_id"], "Wrong appointment patient")
        if p["cohort"] == "registered_waiting" and e["is_current"]:
            require(not any(x["encounter_id"] == e["id"] for x in d["triage"]+d["vitals"]+d["consultations"]), "Untouched waiting patient was attended")
        if p["cohort"] in ("vitals_only", "waiting_consultation") and e["is_current"]:
            require(not any(x["encounter_id"] == e["id"] for x in d["consultations"]+d["prescriptions"]), "Pre-consultation patient received consultation")
    # No clinical event is before its visit or after its closure, except explicitly future plans/administrative follow-up.
    for t, fields in {"triage":["recorded_at"], "vitals":["measured_at"], "consultations":["started_at", "signed_at"],
                      "prescriptions":["prescribed_at"], "lab_orders":["ordered_at"], "imaging_orders":["ordered_at"]}.items():
        for r in d[t]:
            enc = ids["encounters"][r["encounter_id"]]
            for f in fields:
                if r[f]:
                    require(enc["opened_at"] <= r[f] <= (enc["closed_at"] or snapshot.isoformat()), f"{t}.{f} outside encounter")
    occupied = defaultdict(list)
    for a in d["bed_assignments"]:
        require(ids["beds"][a["bed_id"]]["operational_status"] == "active", "Unavailable bed assigned")
        adm = ids["admissions"][a["admission_id"]]
        room = ids["rooms"][ids["beds"][a["bed_id"]]["room_id"]]
        transferred = any(t["admission_id"] == adm["id"] and t["status"] == "completed" and
                          t["from_department_id"] == room["department_id"] and t["completed_at"] == a["ended_at"]
                          for t in d["transfers"])
        require(room["department_id"] == adm["department_id"] or transferred, "Bed in wrong admission ward")
        require(adm["admitted_at"] <= a["started_at"], "Bed before admission")
        end = a["ended_at"] or "9999"
        require(end > a["started_at"], "Negative bed interval")
        for lo, hi in occupied[a["bed_id"]]:
            require(not (lo < end and a["started_at"] < hi), "Double-booked bed")
        occupied[a["bed_id"]].append((a["started_at"], end))
    require(sum(not a["ended_at"] for a in d["bed_assignments"]) == 50, "Expected 50 occupied beds")
    for a in d["admissions"]:
        enc = ids["encounters"][a["encounter_id"]]
        require(enc["opened_at"] <= a["requested_at"], "Admission before encounter")
        require((a["status"] == "requested") == (a["admitted_at"] is None), "Admission state/time mismatch")
        if a["admitted_at"]:
            require(a["requested_at"] <= a["admitted_at"], "Admission chronology")
        require((a["status"] == "discharged") == (a["discharge_at"] is not None), "Discharge state/time mismatch")
    for l in d["lab_results"]:
        order, specimen = ids["lab_orders"][l["lab_order_id"]], ids["specimens"][l["specimen_id"]]
        require(specimen["lab_order_id"] == order["id"], "Result wrong specimen")
        require(specimen["status"] != "rejected", "Rejected specimen yielded result")
        require(order["ordered_at"] <= specimen["collected_at"] <= specimen["received_at"] <= l["resulted_at"] <= snapshot.isoformat(), "Lab timeline")
        require((l["status"] in ("released", "corrected")) == (l["released_at"] is not None), "Lab release state mismatch")
        require(not l["released_at"] or l["resulted_at"] <= l["released_at"] <= snapshot.isoformat(), "Lab release timeline")
        require((l["status"] == "preliminary") == (l["verifier_id"] is None), "Lab verifier state mismatch")
        require(l["author_id"] != l["verifier_id"], "Lab self-verification")
        require((l["status"] == "corrected") == (l["previous_result_id"] is not None), "Correction missing original result")
        if l["previous_result_id"]:
            old = ids["lab_results"][l["previous_result_id"]]
            require(old["lab_order_id"] == l["lab_order_id"] and old["specimen_id"] == l["specimen_id"] and
                    old["analyte"] == l["analyte"] and old["released_at"] < l["resulted_at"], "Wrong result correction chain")
    for l in d["lab_orders"]:
        results = [r for r in d["lab_results"] if r["lab_order_id"] == l["id"]]
        released = [r for r in results if r["status"] in ("released", "corrected")]
        require((l["status"] == "released") == bool(released), "Pending order falsely has released result")
        require(l["status"] != "result_ready" or any(r["status"] == "verified" for r in results), "Result ready without verification")
    for alert in d["critical_alerts"]:
        require((alert["status"] in ("acknowledged", "resolved")) == (alert["acknowledged_at"] is not None), "Alert acknowledgement mismatch")
        require(not alert["acknowledged_at"] or alert["raised_at"] <= alert["acknowledged_at"] <= snapshot.isoformat(), "Alert acknowledgement chronology")
        if alert["lab_result_id"]:
            r = ids["lab_results"][alert["lab_result_id"]]
            require(ids["lab_orders"][r["lab_order_id"]]["encounter_id"] == alert["encounter_id"], "Alert for wrong patient encounter")
    for r in d["imaging_reports"]:
        order = ids["imaging_orders"][r["imaging_order_id"]]
        require(order["ordered_at"] <= r["reported_at"] <= snapshot.isoformat(), "Imaging chronology")
        require((r["status"] == "amended") == (r["previous_report_id"] is not None), "Amendment missing original report")
        require(r["status"] == "draft" or order["status"] == "reported", "Final report on unreported order")
        if r["previous_report_id"]:
            old = ids["imaging_reports"][r["previous_report_id"]]
            require(old["imaging_order_id"] == r["imaging_order_id"] and old["reported_at"] < r["reported_at"], "Wrong report amendment chain")
    for pi in d["prescription_items"]:
        qty = sum(x["quantity"]*(1 if x["status"] == "dispensed" else -1) for x in d["dispensations"] if x["prescription_item_id"] == pi["id"])
        require(0 <= qty <= pi["quantity"], "Dispensing quantity mismatch")
        rx = ids["prescriptions"][pi["prescription_id"]]
        require(rx["status"] != "dispensed" or qty == pi["quantity"], "Incomplete full dispensing")
        require(rx["status"] not in ("draft", "cancelled", "held") or qty == 0, "Inactive prescription dispensed")
        balance = 0
        for disp in sorted((x for x in d["dispensations"] if x["prescription_item_id"] == pi["id"]), key=lambda x:x["dispensed_at"]):
            balance += disp["quantity"] * (1 if disp["status"] == "dispensed" else -1)
            require(0 <= balance <= pi["quantity"], "Medicine return before dispense or quantity overrun")
        require(pi['route'] == ids['medications'][pi['medication_id']]['route'], 'Medication route mismatch')
        require(pi['dose_quantity'] > 0 and pi['frequency_per_day'] > 0 and pi['duration_days'] > 0, 'Incomplete dose schedule')
        require((datetime.fromisoformat(pi['ends_at'])-datetime.fromisoformat(pi['starts_at'])).days == pi['duration_days'], 'Prescription duration mismatch')
    for rx in d['prescriptions']:
        items = [p for p in d['prescription_items'] if p['prescription_id']==rx['id']]
        total = sum(p['quantity'] for p in items)
        supplied = sum(x['quantity']*(1 if x['status']=='dispensed' else -1) for x in d['dispensations'] if x['prescription_item_id'] in {p['id'] for p in items})
        require(rx['status'] != 'partially_dispensed' or 0 < supplied < total, 'Invalid partial prescription dispensing')
    for a in d["medication_administrations"]:
        require((a["status"] == "given") == bool(a["administered_at"]), "Administration status mismatch")
        require(a["status"] != "due" or a["scheduled_at"] > snapshot.isoformat(), "Due medication not future")
        require(a["status"] != "overdue" or a["scheduled_at"] < snapshot.isoformat(), "Overdue medication not past")
    for i in d["invoices"]:
        lines = [x for x in d["invoice_lines"] if x["invoice_id"] == i["id"]]
        require(sum(x["amount_fcfa"] for x in lines) == i["subtotal_fcfa"], "Invoice subtotal")
        require(all(x["quantity"]*x["unit_price_fcfa"] == x["amount_fcfa"] for x in lines), "Invoice line multiplication")
        require(i["total_fcfa"] == i["subtotal_fcfa"]-i["discount_fcfa"]+i["tax_fcfa"], "Invoice arithmetic")
        paid = sum(x["amount_fcfa"] for x in d["payments"] if x["invoice_id"] == i["id"] and x["status"] == "posted")
        require(i["balance_fcfa"] == (0 if i["status"] in ("draft", "void", "refunded") else i["total_fcfa"]-paid), "Invoice balance")
        require(i["status"] != "paid" or paid == i["total_fcfa"], "Paid invoice missing payment")
        entries = [x for x in d["ledger_entries"] if x["invoice_id"] == i["id"]]
        require(sum(x["debit_fcfa"]-x["credit_fcfa"] for x in entries) == 0, "Unbalanced ledger")
    for r in d["refunds"]:
        payment = ids["payments"][r["payment_id"]]
        require(payment["status"] == "posted" and 0 < r["amount_fcfa"] <= payment["amount_fcfa"], "Invalid refund")
        require(payment["paid_at"] <= r["requested_at"] <= snapshot.isoformat(), "Refund before payment")
        require(sum(x["amount_fcfa"] for x in d["refunds"] if x["payment_id"] == payment["id"] and x["status"] == "paid") <= payment["amount_fcfa"], "Cumulative over-refund")
    require(len(d["registration_clearances"]) == len(d["encounters"]), "Missing registration payment clearance")
    for clearance in d["registration_clearances"]:
        enc = ids["encounters"][clearance["encounter_id"]]
        require(enc["opened_at"] <= clearance["assessed_at"], "Clearance before check-in")
        if clearance["status"] == "emergency_bypass":
            require(enc["priority"] == "critical" and clearance["invoice_id"] is None, "Non-emergency payment bypass")
        else:
            invoice = ids["invoices"][clearance["invoice_id"]]
            require(invoice["encounter_id"] == enc["id"], "Wrong patient payment clearance")
            require((clearance["status"] == "cleared") == (invoice["status"] == "paid"), "Unpaid registration cleared")
            if clearance["status"] == "cleared":
                require(sum(x["amount_fcfa"] for x in d["payments"] if x["invoice_id"] == invoice["id"] and x["status"] == "posted" and
                            x["paid_at"] <= clearance["assessed_at"]) == invoice["total_fcfa"], "Clearance before registration payment")
        observations = [v for v in d["vitals"] if v["encounter_id"] == enc["id"]]
        if observations:
            require(clearance["status"] != "awaiting_payment" and clearance["assessed_at"] <= min(v["measured_at"] for v in observations), "Routine vitals before clearance")
    for transfer in d["transfers"]:
        require((transfer["status"] == "completed") == (transfer["completed_at"] is not None), "Transfer completion mismatch")
        if transfer["status"] == "completed":
            require(transfer["requested_at"] <= transfer["completed_at"], "Transfer chronology")
            intervals = [b for b in d["bed_assignments"] if b["admission_id"] == transfer["admission_id"]]
            for key, timestamp, department in (("ended_at", transfer["completed_at"], transfer["from_department_id"]),
                                                ("started_at", transfer["completed_at"], transfer["to_department_id"])):
                require(any(b[key] == timestamp and ids["rooms"][ids["beds"][b["bed_id"]]["room_id"]]["department_id"] == department for b in intervals), "Completed transfer missing bed movement")
    for stock in d["stock_batches"]:
        require(stock["quantity_on_hand"] == sum(x["quantity_delta"] for x in d["stock_movements"] if x["stock_batch_id"] == stock["id"]), "Stock balance")
        running = 0
        for movement in sorted((m for m in d["stock_movements"] if m["stock_batch_id"] == stock["id"]), key=lambda m:m["recorded_at"]):
            running += movement["quantity_delta"]
            require(running >= 0, "Negative historical stock balance")
    require(len(d["dispensation_stock_moves"]) == len(d["dispensations"]), "Missing dispensing stock movement")
    for link in d["dispensation_stock_moves"]:
        dispense = ids["dispensations"][link["dispensation_id"]]
        movement = ids["stock_movements"][link["stock_movement_id"]]
        batch = ids["stock_batches"][movement["stock_batch_id"]]
        item = ids["prescription_items"][dispense["prescription_item_id"]]
        medicine = next(m for m in d["medication_inventory"] if m["medication_id"] == item["medication_id"])
        require(batch["stock_item_id"] == medicine["stock_item_id"], "Wrong medicine stock dispensed")
        require(batch["status"] == "available" and batch["expires_on"] >= dispense["dispensed_at"][:10], "Unavailable or expired medicine dispensed")
        require(movement["recorded_at"] == dispense["dispensed_at"] and movement["quantity_delta"] == dispense["quantity"]*(1 if dispense["status"] == "returned" else -1), "Dispensing stock quantity or timestamp mismatch")
    for c in d["department_coverage"]:
        require(c["evidence_table"] in ids and c["evidence_id"] in ids[c["evidence_table"]], "False department coverage")
        require(ids[c["evidence_table"]][c["evidence_id"]]["department_id"] == c["department_id"], "Wrong department coverage")
    require(len({r["department_id"] for r in d["department_coverage"]}) == 100, "Missing departments")
    patient_facing = [dep for dep in d["departments"] if dep["division"] != "Operations" and dep["name"] != "Sterile Processing"]
    require(len(patient_facing) == 79, "Patient-facing department inventory changed")
    for dep in patient_facing:
        encounters = [e for e in d["encounters"] if e["department_id"] == dep["id"]]
        require(len(encounters) >= 4, f"Fewer than four patient journeys in {dep['name']}")
        for e in encounters:
            p = ids["patients"][e["patient_id"]]
            age = (datetime.fromisoformat(e["opened_at"]).date()-date.fromisoformat(p["date_of_birth"])).days/365.25
            if dep["name"] in ("Antenatal Clinic", "Postnatal Clinic", "Gynecology", "Family Planning", "Fertility Clinic", "Breastfeeding Support", "Maternity Ward"):
                require(p["sex"] == "female" and 18 <= age <= 45, "Maternity department demographics inconsistent")
            if dep["name"] in ("Pediatrics", "Pediatric Surgery", "Pediatric Ward"):
                require(age < 18, "Adult assigned to pediatric care")
            if dep["name"] == "Neonatal Unit":
                require(age < .08, "Non-newborn assigned to neonatal care")
    for m in d["maternity_episodes"]:
        mother = ids["patients"][ids["encounters"][m["encounter_id"]]["patient_id"]]
        age = (snapshot.date()-date.fromisoformat(mother["date_of_birth"])).days/365.25
        require(mother["sex"] == "female" and 18 <= age <= 45, "Maternity demographic inconsistency")
        if m["newborn_patient_id"]:
            baby = ids["patients"][m["newborn_patient_id"]]
            require(baby["date_of_birth"] == m["delivery_at"][:10], "Newborn birth mismatch")
            require(ids["encounters"][m["encounter_id"]]["opened_at"] <= m["delivery_at"] <= snapshot.isoformat(), "Delivery outside maternal encounter")
    for m in d["mortuary_cases"]:
        p = ids["patients"][m["patient_id"]]
        require(p["deceased_at"] and p["deceased_at"] <= m["received_at"], "Mortuary case before death")
    # Verify the previously missing business relationships, not just row/enum counts.
    import math
    from clinical_content import PROFILES
    require(len(d['medications']) >= 24, 'Insufficient formulary variety')
    require(len({x['description'] for x in d['diagnoses']}) >= 60, 'Generic diagnosis coverage')
    require(len({x['subjective'] for x in d['consultations']}) >= len(d['consultations'])*.95, 'Repeated generic clinical histories')
    require(any(sum(i['prescription_id']==r['id'] for i in d['prescription_items']) >= 3 for r in d['prescriptions']), 'No multi-item prescriptions')
    require(len({x['quantity'] for x in d['prescription_items']}) >= 8, 'Uniform prescription quantities')
    for e in d['encounters']:
        if e['status']=='left_without_seen':
            require(ids['appointments'][e['appointment_id']]['status']=='left_without_seen', 'Unseen visit marked completed')
    for a in d['admissions']:
        if not a['admitted_at']: continue
        end=datetime.fromisoformat(a['discharge_at']) if a['discharge_at'] else snapshot
        days=max(1,math.ceil((end-datetime.fromisoformat(a['admitted_at'])).total_seconds()/86400))
        if a['status']=='discharged':
            require((end-datetime.fromisoformat(a['admitted_at'])).total_seconds() >= 24*3600, 'Implausibly uniform short inpatient stay')
        invoices={i['id'] for i in d['invoices'] if i['encounter_id']==a['encounter_id']}
        charges=[l for l in d['invoice_lines'] if l['invoice_id'] in invoices and l['description'].startswith('Bed days')]
        require(len(charges)==1 and charges[0]['quantity']==days, 'Bed charge does not match occupied duration')
    require(len(d['specialty_assessments'])==len(d['specialty_episodes']), 'Missing specialty assessments')
    for a in d['specialty_assessments']:
        episode=ids['specialty_episodes'][a['episode_id']]
        enc=ids['encounters'][a['encounter_id']]
        require(episode['encounter_id']==enc['id'] and episode['department_id']==a['department_id'], 'Specialty assessment patient/department mismatch')
        require(enc['opened_at']<=a['reviewed_at']<=(enc['closed_at'] or snapshot.isoformat()), 'Specialty assessment chronology')
        name=ids['departments'][a['department_id']]['name']
        definitions={x.split('|')[0]:x.split('|') for x in PROFILES[name][2].split(';')}
        observations=[o for o in d['specialty_observations'] if o['assessment_id']==a['id']]
        require({o['field_code'] for o in observations}==set(definitions), 'Incomplete specialty-specific fields')
        for o in observations:
            require(o['unit']==(definitions[o['field_code']][1] or None), 'Specialty observation unit mismatch')
            require((o['value_numeric'] is None)!=(o['value_text'] is None), 'Specialty observation value mismatch')
    for po in d['purchase_orders']:
        receipts=[r for r in d['goods_receipts'] if r['purchase_order_id']==po['id']]
        qty=sum(r['quantity_accepted'] for r in receipts)
        require(qty<=po['quantity'], 'Purchase over-receipt')
        require((po['status']=='received')==(qty==po['quantity']), 'Received purchase lacks full delivery')
        require(po['status']!='partially_received' or 0<qty<po['quantity'], 'Invalid partial purchase delivery')
        require(po['status'] in ('partially_received','received') or not receipts, 'Unapproved purchase received')
        for r in receipts:
            batch=ids['stock_batches'][r['stock_batch_id']]
            movement=ids['stock_movements'][r['stock_movement_id']]
            require(batch['stock_item_id']==po['stock_item_id'] and batch['supplier_id']==po['supplier_id'], 'Receipt for wrong supplier/item')
            require(movement['stock_batch_id']==batch['id'] and movement['quantity_delta']==r['quantity_accepted'], 'Goods receipt stock mismatch')
            require(po['ordered_at']<=r['received_at']<=snapshot.isoformat() and r['received_at']==movement['recorded_at'], 'Goods receipt chronology')
    for inv in d['supplier_invoices']:
        po=ids['purchase_orders'][inv['purchase_order_id']]
        lines=[l for l in d['supplier_invoice_lines'] if l['supplier_invoice_id']==inv['id']]
        require(sum(l['amount_fcfa'] for l in lines)==inv['total_fcfa'], 'Supplier invoice total mismatch')
        require(inv['supplier_id']==po['supplier_id'], 'Supplier invoice owner mismatch')
        for line in lines:
            receipt=ids['goods_receipts'][line['goods_receipt_id']]
            require(receipt['purchase_order_id']==po['id'] and receipt['quantity_accepted']==line['quantity'], 'Three-way match quantity mismatch')
            require(line['unit_price_fcfa']*po['quantity']==po['amount_fcfa'], 'Three-way match price mismatch')
            require(receipt['received_at']<=inv['issued_at'], 'Invoice before accepted receipt')
        payments=[p for p in d['supplier_payments'] if p['supplier_invoice_id']==inv['id']]
        posted=sum(p['amount_fcfa'] for p in payments if p['status']=='posted')
        require(inv['total_fcfa']-posted==inv['balance_fcfa'], 'Supplier payment balance mismatch')
        require((inv['status']=='paid')==(posted==inv['total_fcfa']), 'Supplier paid state mismatch')
        require(all(inv['issued_at']<=p['paid_at']<=snapshot.isoformat() for p in payments), 'Supplier payment chronology')
        ledger=[l for l in d['procurement_ledger'] if l['supplier_invoice_id']==inv['id']]
        require(sum(l['debit_fcfa']-l['credit_fcfa'] for l in ledger)==0, 'Unbalanced procurement journal')
    for pay in d['payroll']:
        components=[c for c in d['payroll_components'] if c['payroll_id']==pay['id']]
        require(sum(c['amount_fcfa'] for c in components if c['kind']=='earning')==pay['gross_fcfa'], 'Payroll earning components mismatch')
        require(sum(c['amount_fcfa'] for c in components if c['kind']=='deduction')==pay['deduction_fcfa'], 'Payroll deduction components mismatch')
        require(pay['gross_fcfa']-pay['deduction_fcfa']==pay['net_fcfa'], 'Payroll net mismatch')
        payments=[p for p in d['payroll_payments'] if p['payroll_id']==pay['id']]
        posted=sum(p['amount_fcfa'] for p in payments if p['status']=='posted')
        require((pay['status']=='paid')==(posted==pay['net_fcfa']), 'Salary paid without matching payment')
        require(not payments or pay['status']!='draft', 'Draft payroll paid')
        ledger=[l for l in d['payroll_ledger'] if l['payroll_id']==pay['id']]
        require(sum(l['debit_fcfa']-l['credit_fcfa'] for l in ledger)==0, 'Unbalanced payroll journal')
        require(bool(ledger)==(pay['status']!='draft'), 'Payroll journal approval mismatch')
    for rows in d.values():
        for r in rows:
            require(not r.get("login_enabled") and not r.get("outbound_enabled"), "Enabled external side effect")
    return {"result": "PASS", "assertions": checks, "patients":500, "practitioners":100, "support_employees":20,
            "departments":100, "tables":len(d), "rows":sum(map(len,d.values())), "encounters":len(d["encounters"]),
            "native_application_import_verified":False, "snapshot_at":snapshot.isoformat()}


if __name__ == "__main__":
    print(json.dumps(validate(json.load(open(sys.argv[1], encoding="utf-8"))), indent=2))
