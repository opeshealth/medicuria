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
        require(room["department_id"] == adm["department_id"], "Bed in wrong admission ward")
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
        require(order["ordered_at"] <= specimen["collected_at"] <= specimen["received_at"] <= l["resulted_at"] <= l["released_at"] <= snapshot.isoformat(), "Lab timeline")
        require(l["author_id"] != l["verifier_id"], "Lab self-verification")
    for l in d["lab_orders"]:
        results = [r for r in d["lab_results"] if r["lab_order_id"] == l["id"]]
        require((l["status"] == "released") == bool(results), "Pending order falsely has released result")
    for pi in d["prescription_items"]:
        qty = sum(x["quantity"]*(1 if x["status"] == "dispensed" else -1) for x in d["dispensations"] if x["prescription_item_id"] == pi["id"])
        require(0 <= qty <= pi["quantity"], "Dispensing quantity mismatch")
        rx = ids["prescriptions"][pi["prescription_id"]]
        require(rx["status"] != "dispensed" or qty == pi["quantity"], "Incomplete full dispensing")
        require(rx["status"] != "partially_dispensed" or 0 < qty < pi["quantity"], "Invalid partial dispensing")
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
    for stock in d["stock_batches"]:
        require(stock["quantity_on_hand"] == sum(x["quantity_delta"] for x in d["stock_movements"] if x["stock_batch_id"] == stock["id"]), "Stock balance")
    for c in d["department_coverage"]:
        require(c["evidence_table"] in ids and c["evidence_id"] in ids[c["evidence_table"]], "False department coverage")
        require(ids[c["evidence_table"]][c["evidence_id"]]["department_id"] == c["department_id"], "Wrong department coverage")
    require(len({r["department_id"] for r in d["department_coverage"]}) == 100, "Missing departments")
    for m in d["maternity_episodes"]:
        mother = ids["patients"][ids["encounters"][m["encounter_id"]]["patient_id"]]
        age = (snapshot.date()-date.fromisoformat(mother["date_of_birth"])).days/365.25
        require(mother["sex"] == "female" and 18 <= age <= 45, "Maternity demographic inconsistency")
        if m["newborn_patient_id"]:
            baby = ids["patients"][m["newborn_patient_id"]]
            require(baby["date_of_birth"] == m["delivery_at"][:10], "Newborn birth mismatch")
    for m in d["mortuary_cases"]:
        p = ids["patients"][m["patient_id"]]
        require(p["deceased_at"] and p["deceased_at"] <= m["received_at"], "Mortuary case before death")
    for rows in d.values():
        for r in rows:
            require(not r.get("login_enabled") and not r.get("outbound_enabled"), "Enabled external side effect")
    return {"result": "PASS", "assertions": checks, "patients":500, "practitioners":100, "support_employees":20,
            "departments":100, "tables":len(d), "rows":sum(map(len,d.values())), "encounters":len(d["encounters"]),
            "native_application_import_verified":False, "snapshot_at":snapshot.isoformat()}


if __name__ == "__main__":
    print(json.dumps(validate(json.load(open(sys.argv[1], encoding="utf-8"))), indent=2))
