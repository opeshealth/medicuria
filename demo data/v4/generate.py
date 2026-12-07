#!/usr/bin/env python3
"""Deterministic, linked, fictional hospital data. Python standard library only.

Reuses the existing v3 100-department directory. Does not execute old generators,
modify application migrations, provision credentials, or invent clinical authority.
"""
import argparse
from collections import Counter
import csv
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
import math
from clinical_content import MEDICATIONS, PROFILES
from pathlib import Path
import random
import uuid

from schema import TABLES, CHECKS

ROOT = Path(__file__).resolve().parent
NAMESPACE = uuid.UUID("1934cc30-ad35-5292-a5d3-525341ff64f0")
LABEL = "SYNTHETIC-DEMO-NOT-FOR-CLINICAL-USE"
COHORTS = [
    ("registered_waiting", 35), ("vitals_only", 30), ("waiting_consultation", 35),
    ("consultation_in_progress", 30), ("consultation_only_completed", 30),
    ("prescription_waiting", 30), ("partially_dispensed", 20), ("dispensed_completed", 35),
    ("lab_pending", 30), ("lab_results_ready", 20), ("critical_result_pending", 10),
    ("imaging_pending", 15), ("imaging_report_ready", 10), ("admission_requested", 15),
    ("admitted", 40), ("discharge_ready", 10), ("discharged", 20), ("referred_out", 10),
    ("left_without_seen", 10), ("appointment_no_show", 5), ("appointment_cancelled", 5),
    ("future_appointment", 15), ("returning_followup", 40),
]
PROFESSIONS = [("doctor", 30), ("nurse", 38), ("midwife", 8), ("pharmacist", 5),
               ("laboratory_scientist", 6), ("radiographer", 4), ("physiotherapist", 3),
               ("dentist", 2), ("dietitian", 2), ("psychologist", 2)]
SUPPORT = ["security_guard"] * 3 + ["cleaner"] * 3 + ["driver"] * 2 + ["receptionist"] * 2 + ["cashier"] * 2 + [
    "accountant", "storekeeper", "biomedical_technician", "it_officer", "hr_officer", "cook", "porter", "mortuary_attendant"]
FEMALE = "Aline Mireille Nadège Clarisse Stéphanie Solange Prisca Esther Diane Carine Brigitte Chantal Rosine Gisèle Yvette Alice Marie Amélie Patricia Danielle Fatou Aïssatou Grace Ruth Sarah Linda Florence Beatrice Judith Naomi".split()
MALE = "Alain Cédric Lionel Serge Hervé Fabrice Boris Samuel Yann Pascal Daniel Jean Paul Emmanuel Simon Joseph David Jonathan Peter Henry Eric Ibrahim Moussa Hamadou Jean-Paul André Maurice Francis Michel Victor".split()
SURNAMES = "Tchoumi Ngassa Fotsing Nguimfack Mvondo Essomba Ngoe Ewane Nfor Tanyi Njoya Abanda Ekambi Fomena Simo Nlend Mbarga Ndongo Aboubakar Nguele Tientcheu Tchinda Njoh Fotso Kouam Wamba Atangana Fokou Nchinda Mballa".split()
LOCALITIES = [("Douala", "Bonamoussadi"), ("Douala", "Bonabéri"), ("Douala", "Deido"), ("Yaoundé", "Bastos"),
              ("Yaoundé", "Mendong"), ("Bamenda", "Nkwen"), ("Buea", "Molyko"), ("Bafoussam", "Tamja"),
              ("Garoua", "Roumdé Adjia"), ("Maroua", "Domayo"), ("Bertoua", "Nkolbikon"), ("Kribi", "Dombe")]


def ident(table, key):
    return str(uuid.uuid5(NAMESPACE, f"MEDICURIA-V4:{table}:{key}"))


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def generate(as_of="2026-12-05", seed=20261205):
    rng = random.Random(seed)
    clock = datetime.combine(date.fromisoformat(as_of), datetime.min.time(), timezone(timedelta(hours=1))).replace(hour=16)
    data = {name: [] for name in TABLES}
    index = {}

    def add(table, **row):
        row = {"id": ident(table, len(data[table]) + 1), **row}
        if set(row) != set(TABLES[table]):
            raise ValueError(f"{table}: missing {set(TABLES[table])-set(row)}, extra {set(row)-set(TABLES[table])}")
        data[table].append(row)
        index[row["id"]] = (table, row)
        return row["id"]

    def at(minutes=0, days=0):
        return (clock + timedelta(days=days, minutes=minutes)).isoformat()

    def shift(ts, minutes=0, days=0):
        return (datetime.fromisoformat(ts) + timedelta(days=days, minutes=minutes)).isoformat()

    def phone(number):
        # Deliberately non-dialable, not a random live Cameroonian subscriber number.
        return f"+237-TEST-{number:06d}"

    names = [(given, surname) for given in FEMALE + MALE for surname in SURNAMES]
    rng.shuffle(names)
    used_names = set()

    def name(sex):
        choices = FEMALE if sex == "female" else MALE
        while True:
            result = f"{rng.choice(choices)} {rng.choice(SURNAMES)} {rng.choice(SURNAMES)}"
            if result not in used_names:
                used_names.add(result)
                return result

    facility = add("facilities", name="MEDICURIA Fictional Demonstration Hospital", city="Douala", country="Cameroon",
                   timezone="Africa/Douala", currency="XAF")
    depts = {}
    for d in json.loads((ROOT / "departments.json").read_text()):
        depts[d["name"]] = add("departments", facility_id=facility, name=d["name"], division=d["group"], legacy_id=d["id"])
    dept_names = {v: k for k, v in depts.items()}
    clinical_names = list(depts)[:35]
    practitioners = {}
    by_role = {}
    employee_by_role = {}
    all_staff = [role for role, count in PROFESSIONS for _ in range(count)] + SUPPORT
    role_dept = dict(nurse="Medical Ward", midwife="Maternity Ward", pharmacist="Outpatient Pharmacy",
        laboratory_scientist="Clinical Chemistry", radiographer="Radiology Reporting", physiotherapist="Physiotherapy",
        dentist="Dental Surgery", dietitian="Nutrition and Dietetics", psychologist="Psychiatry", security_guard="Hospital Administration",
        cleaner="Infection Prevention", driver="Ambulance Dispatch", receptionist="Registration", cashier="Cashier", accountant="Billing",
        storekeeper="Pharmacy Stores", biomedical_technician="Biomedical Engineering", it_officer="IT and Interoperability",
        hr_officer="Hospital Administration", cook="Nutrition and Dietetics", porter="Medical Ward", mortuary_attendant="Mortuary")
    for i, role in enumerate(all_staff):
        sex = rng.choice(["female", "male"])
        dept = depts[clinical_names[i % 30] if role == "doctor" else role_dept[role]]
        employee = add("employees", employee_number=f"DEMO-EMP-{i+1:03}", name=name(sex), sex=sex,
            date_of_birth=date(clock.year - (25 + i % 35), i % 12 + 1, i % 27 + 1).isoformat(),
            employment_group="practitioner" if i < 100 else "support", profession=role, department_id=dept,
            phone=phone(10000 + i), email=f"staff{i+1:03}@hospital-demo.invalid", address=f"Fictional Staff Residence {i+1}, Douala",
            hired_on=(clock.date()-timedelta(days=500+i*3)).isoformat(), status="on_leave" if i in (29, 67, 108) else "active", login_enabled=False)
        employee_by_role.setdefault(role, []).append(employee)
        add("department_assignments", employee_id=employee, department_id=dept, assignment_role=role)
        if i < 100:
            p = add("practitioners", employee_id=employee, profession=role, specialty=dept_names[dept],
                    registration_reference=f"SYNTHETIC-NOT-A-LICENCE-{i+1:03}", credential_status="synthetic_unverified")
            practitioners[p] = employee
            by_role.setdefault(role, []).append(p)
        for day in (-1, 0, 1):
            add("shifts", employee_id=employee, department_id=dept, starts_at=at(-480, day), ends_at=at(240, day),
                status="absent" if i in (29, 67, 108) and day == 0 else "completed" if day < 0 else "on_duty" if day == 0 else "scheduled")
        add("attendance", employee_id=employee, work_date=clock.date().isoformat(), status="on_leave" if i in (29, 67, 108) else "late" if i % 19 == 0 else "present",
            clock_in=None if i in (29, 67, 108) else at(-470 if i % 19 == 0 else -480), clock_out=None)
        gross = 100000 + (i % 12) * 25000 + (250000 if role == "doctor" else 0)
        add("payroll", employee_id=employee, period=(clock.date().replace(day=1)-timedelta(days=1)).strftime("%Y-%m"),
            gross_fcfa=gross, deduction_fcfa=10000, net_fcfa=gross-10000, status=["draft", "reviewed", "paid"][i % 3])
        if i % 6 == 0:
            add("leave_requests", employee_id=employee, starts_on=(clock.date()+timedelta(days=3)).isoformat(),
                ends_on=(clock.date()+timedelta(days=7)).isoformat(), status=["requested", "approved", "rejected", "cancelled"][i // 6 % 4], reason="Fictional leave request")
    # Every directory department has an explicit staffing assignment, including support specialties.
    for i, dept in enumerate(depts.values()):
        if not any(a["department_id"] == dept for a in data["department_assignments"]):
            group = index[dept][1]["division"]
            role = "doctor" if group in ("Clinical", "Surgical") else "nurse" if group == "Inpatient and maternal" else "laboratory_scientist" if i < 68 else "radiographer" if i < 74 else "receptionist"
            emp = employee_by_role[role][i % len(employee_by_role[role])]
            add("department_assignments", employee_id=emp, department_id=dept, assignment_role="cross_cover_fixture")

    def practitioner(role, i=0):
        candidates = [p for p in by_role[role] if index[practitioners[p]][1]["status"] == "active"]
        return candidates[i % len(candidates)]

    wards = ["Medical Ward", "Surgical Ward", "Pediatric Ward", "Maternity Ward", "Intensive Care", "High Dependency Unit",
             "Isolation Ward", "Neonatal Unit", "Observation Unit", "Stroke Unit", "Burn Unit", "Palliative Care"]
    beds_by_ward = {}
    for ward in wards:
        beds_by_ward[ward] = []
        for rn in range(6 if ward == "Pediatric Ward" else 3):
            room = add("rooms", department_id=depts[ward], label=f"{ward} room {rn+1}", type="single" if rn == 2 else "shared")
            for bn in range(4):
                status = "maintenance" if rn == 2 and bn == 3 else "cleaning" if rn == 2 and bn == 2 else "active"
                bed = add("beds", room_id=room, label=f"{ward} {rn+1}-{bn+1}", operational_status=status)
                if status == "active":
                    beds_by_ward[ward].append(bed)
    drugs = []
    for med, form, unit, route, strength, strength_unit, price in MEDICATIONS:
        drugs.append(add("medications", name=med+" — synthetic demo", formulation=form, unit=unit, route=route,
            strength_value=strength, strength_unit=strength_unit, unit_price_fcfa=price, clinical_validation="synthetic_not_validated"))
    payers = [add("payers", name=n, type=t) for n, t in [("Self-pay", "self_pay"), ("Fictional Mutual Health", "private_insurance"),
        ("Fictional Employer Plan", "employer"), ("Fictional Social Assistance", "social_fund")]]
    patient_rows = []
    policies = {}
    for cohort, count in COHORTS:
        for j in range(count):
            i = len(patient_rows)
            sex = "female" if rng.random() < .53 else "male"
            age = rng.choice(list(range(1, 85)))
            if i % 7 == 0:
                age = rng.randint(1, 14)
            if cohort == "admitted" and j < 8:
                sex, age = "female", 25 + j
            birth = date(clock.year-age, rng.randint(1, 12), rng.randint(1, 27))
            if birth > clock.date():
                birth = birth.replace(year=birth.year-1)
            if cohort == "admitted" and 8 <= j < 12:
                birth = clock.date()-timedelta(days=5+j-8)
                age = 0
            if i == 34:
                sex = "unknown"
            if i == 64:
                sex = "other"
            city, locality = LOCALITIES[i % len(LOCALITIES)]
            allergy = "not_assessed" if cohort == "registered_waiting" or i % 29 == 0 else "known_allergies" if i % 5 == 0 else "no_known_allergies"
            p = add("patients", mrn=f"MC-DEMO-{i+1:06}", name=name(sex), sex=sex, date_of_birth=birth.isoformat(), city=city, locality=locality,
                address=f"Fictional Rue Démonstration {i+1}, Lot TEST-{i+1:04}, {locality}, {city}",
                phone=None if i % 37 == 0 else phone(i+1), email=None if i % 4 else f"patient{i+1:03}@hospital-demo.invalid", language="fr" if i % 3 else "en",
                occupation="child" if age < 16 else ["teacher", "trader", "farmer", "driver", "student", "retired", "tailor", "engineer"][i % 8],
                marital_status="not_applicable" if age < 16 else ["single", "married", "widowed", "unknown"][i % 4],
                blood_group=["O+", "A+", "B+", "AB+", "O-", "A-", "B-", "AB-", "unknown"][i % 9],
                allergy_status=allergy, registered_at=(datetime.combine(birth, datetime.min.time(), clock.tzinfo)+timedelta(hours=8)).isoformat()
                    if birth > clock.date()-timedelta(days=120) else at(-180, -120), cohort=cohort, deceased_at=None)
            patient_rows.append((p, cohort, j))
            for priority in range(1, 3 if i % 5 == 0 else 2):
                add("emergency_contacts", patient_id=p, name=name(rng.choice(["female", "male"])), relationship="guardian" if age < 16 else ["sibling", "spouse", "parent", "friend"][i % 4],
                    phone=phone(20000+i*2+priority), address=f"Fictional Contact Residence {i+1}, {city}", priority=priority)
            add("consents", patient_id=p, purpose="synthetic_demo_care_only", status="pending" if cohort == "registered_waiting" else "recorded",
                recorded_at=index[p][1]["registered_at"], evidence_reference=f"DEMO-ONLY-NOT-LEGAL-CONSENT-{i+1:04}")
            if allergy == "known_allergies":
                substance, reaction = [("Penicillin", "Hives"), ("Latex", "Contact rash"), ("Peanut", "Breathing difficulty"), ("Iodinated contrast", "Rash")][i // 5 % 4]
                add("allergies", patient_id=p, substance=substance, reaction=reaction, severity="severe" if substance == "Peanut" else "moderate",
                    status="active", recorded_at=index[p][1]["registered_at"])
            if age >= 30 and i % 4 == 0:
                add("conditions", patient_id=p, description=["Hypertension follow-up", "Type 2 diabetes follow-up", "Asthma follow-up"][i % 3],
                    status="active", onset_date=(clock.date()-timedelta(days=365)).isoformat(), clinical_validation="synthetic_not_validated")
            if i % 3 == 0:
                status = ["active", "active", "active", "expired", "pending_verification"][i // 3 % 5]
                policies[p] = add("insurance_policies", patient_id=p, payer_id=payers[1+(i // 3) % 3], policy_number=f"DEMO-POL-{i+1:04}", status=status,
                    starts_on=(clock.date()-timedelta(days=365)).isoformat(), ends_on=(clock.date()+timedelta(days=-1 if status == "expired" else 180)).isoformat(), fixture_cover_percent=80)
            if i % 4 == 0:
                add("portal_accounts", patient_id=p, email=f"portal{i+1:03}@hospital-demo.invalid", status=["invited", "active_fixture", "suspended"][i // 4 % 3], login_enabled=False)
            if i % 20 == 0:
                add("privacy_requests", patient_id=p, request_type=["record_copy", "correction_review", "consent_review"][i % 3],
                    status=["received", "in_review", "fulfilled_fixture", "declined"][i // 20 % 4], requested_at=at(-70))

    occupied = set()
    historical_beds = set()
    prior_for = {}
    encounter_for = {}
    def make_encounter(p, dept, doctor, state, opened, cohort, current=True, previous=None):
        complete = state in ("completed", "discharged", "referred", "left_without_seen")
        a = add("appointments", patient_id=p, practitioner_id=doctor, department_id=dept, scheduled_at=opened,
                status="left_without_seen" if state == "left_without_seen" else "completed" if complete else "arrived", reason=f"Fictional {cohort.replace('_', ' ')}")
        priority = "critical" if cohort == "critical_result_pending" else "urgent" if cohort in ("admitted", "admission_requested") else "routine"
        e = add("encounters", patient_id=p, appointment_id=a, practitioner_id=None if cohort in ("registered_waiting", "left_without_seen") else doctor,
            department_id=dept, type="follow_up" if previous else "inpatient" if cohort in ("admitted", "discharge_ready", "discharged") else "emergency" if priority == "critical" else "outpatient",
            status=state, priority=priority, opened_at=opened, closed_at=shift(opened, 180) if complete else None,
            reason=f"SYNTHETIC: {cohort.replace('_', ' ')}", previous_encounter_id=previous, is_current=current)
        add("check_ins", encounter_id=e, checked_in_at=opened, channel="ambulance" if priority == "critical" else "desk" if len(data["encounters"]) % 2 else "walk_in")
        qstate = "left" if state == "left_without_seen" else "waiting" if state in ("waiting", "vitals_taken", "waiting_consultation") else "in_service" if state == "in_consultation" else "served"
        add("queue_tickets", encounter_id=e, department_id=dept, ticket_number=f"Q-{len(data['encounters']):04}", status=qstate, priority=priority,
            issued_at=opened, called_at=shift(opened, 20) if qstate in ("in_service", "served") else None,
            completed_at=shift(opened, 60) if qstate == "served" else shift(opened, 45) if qstate == "left" else None)
        return e

    def vital(e, i, opened, critical=False):
        p = index[index[e][1]["patient_id"]][1]
        age = (clock.date()-date.fromisoformat(p["date_of_birth"])).days / 365.25
        neonatal = age < .08
        weight = round(rng.uniform(2.8, 4.2) if neonatal else 4+age*2.3 if age < 16 else rng.uniform(48, 103), 1)
        height = round(rng.uniform(47, 54) if neonatal else min(165, 72+age*5.5) if age < 16 else rng.uniform(151, 188), 1)
        add("triage", encounter_id=e, practitioner_id=practitioner("nurse", i), priority=index[e][1]["priority"], status="reassessment_due" if critical else "completed",
            chief_complaint=index[e][1]["reason"], recorded_at=shift(opened, 8))
        add("vitals", encounter_id=e, practitioner_id=practitioner("nurse", i), measured_at=shift(opened, 8),
            temperature_c=round(rng.uniform(36.3, 37.4), 1), pulse_bpm=145 if neonatal else 122 if critical else rng.randint(75, 100) if age < 12 else rng.randint(65, 94),
            systolic_mmhg=None if neonatal else 85 if critical else 95 if age < 10 else rng.randint(108, 135),
            diastolic_mmhg=None if neonatal else 52 if critical else 60 if age < 10 else rng.randint(65, 85),
            respiration_per_min=42 if neonatal else 28 if critical else 22 if age < 10 else rng.randint(14, 19),
            oxygen_saturation_pct=88 if critical else rng.randint(96, 100), weight_kg=weight, height_cm=height,
            pain_score=7 if critical else i % 5, status="recheck_due" if critical else "recorded")

    def consultation(e, i, opened, draft=False):
        doctor = index[e][1]["practitioner_id"] or practitioner("doctor", i)
        add("consultations", encounter_id=e, practitioner_id=doctor, status="draft" if draft else "signed", started_at=shift(opened, 30),
            signed_at=None if draft else shift(opened, 50), subjective="Fictional patient history for workflow demonstration.",
            assessment="SYNTHETIC assessment under evaluation; not medical advice.",
            plan="Fictional review, investigations and follow-up according to this test journey. Not a treatment protocol.")
        add("diagnoses", encounter_id=e, description=["Symptom review", "Fatigue under evaluation", "Minor injury review", "Routine follow-up"][i % 4],
            certainty="provisional", code_system=None, code=None)

    def prescription(e, i, opened, state):
        rx = add("prescriptions", encounter_id=e, practitioner_id=index[e][1]["practitioner_id"], prescribed_at=shift(opened, 55), status=state)
        person = index[index[e][1]["patient_id"]][1]
        age = (datetime.fromisoformat(opened).date()-date.fromisoformat(person["date_of_birth"])).days/365.25
        items = []
        for number in range(1+i%3):
            # High-risk injection catalogue entries remain stock examples, not arbitrary patient orders.
            choices = [0,1,3,4,5,6,7,10,11,12,13,14,15,20,21,22,23]
            department_name = dept_names[index[e][1]['department_id']]
            choices = {'Cardiology':[9], 'Endocrinology':[8], 'Pulmonology':[15],
                       'Dermatology':[6,12,13,21], 'Ophthalmology':[14],
                       'Maternity Ward':[10,11], 'Neonatal Unit':[3],
                       'Gastroenterology':[7,1], 'Allergy Clinic':[6]}.get(department_name,choices)
            drug_index = choices[(i+number*5)%len(choices)]
            if age < .08:
                drug_index = 3
            elif age < 18:
                drug_index = [1,3,14][number % 3]
            if drug_index in (4,17) and any(a["patient_id"] == person["id"] and a["substance"] == "Penicillin" and a["status"] == "active" for a in data["allergies"]):
                drug_index = 0
            med = index[drugs[drug_index]][1]
            frequency = 1+(i+number)%3
            days = [3,5,7,14,28][(i+number)%5]
            discrete = med["unit"] in ("tablet", "capsule", "sachet", "pack", "bag", "vial", "ampoule")
            quantity = max(5, frequency*days) if discrete else 1+(i+number)%3
            if state == "partially_dispensed": quantity = max(2,quantity)
            dose_unit = med["unit"] if discrete else "application" if med["route"] == "topical" else "drop" if med["route"] == "ophthalmic" else "actuation"
            item = add("prescription_items", prescription_id=rx, medication_id=med["id"], quantity=quantity, route=med["route"],
                dose_quantity=1, dose_unit=dose_unit, frequency_per_day=frequency, duration_days=days, as_needed=(i+number)%7 == 0,
                starts_at=shift(opened,55), ends_at=shift(opened,55,days),
                instructions="SYNTHETIC SOFTWARE TEST ORDER: numeric schedule is illustrative and is NOT a clinician-approved regimen; do not use for treatment.",
                status="held" if state == "held" else "cancelled" if state == "cancelled" else "ordered")
            items.append(item)
            if state in ("dispensed", "partially_dispensed"):
                # A one-pack item can remain pending while another item is partially supplied.
                qty = quantity if state == "dispensed" else max(1,quantity//2) if quantity>1 else 0
                if qty:
                    add("dispensations", prescription_item_id=item, practitioner_id=practitioner("pharmacist", i), quantity=qty,
                        status="dispensed", dispensed_at=shift(opened,75))
        return items[0]

    def laboratory(e, i, opened, result=False, critical=False, pending_index=0):
        tests = [("Full blood count", "Haemoglobin", "g/dL", 13.2), ("Electrolytes", "Potassium", "mmol/L", 4.1),
                 ("Blood glucose", "Glucose", "mmol/L", 5.2), ("Malaria microscopy", "Malaria smear", "qualitative", None)]
        test, analyte, unit, value = tests[i % 4]
        state = "released" if result else ["ordered", "collected", "received", "in_progress", "recollection_required", "cancelled"][pending_index % 6]
        if critical:
            test, analyte, unit, value, state = "Electrolytes", "Potassium", "mmol/L", 6.4, "released"
        order = add("lab_orders", encounter_id=e, practitioner_id=index[e][1]["practitioner_id"], department_id=depts["Microbiology" if i % 4 == 3 else "Clinical Chemistry"],
            test_name=test, ordered_at=shift(opened, 55), status=state, priority="critical" if critical else "routine")
        if state in ("ordered", "cancelled"):
            return order
        specimen = add("specimens", lab_order_id=order, specimen_type="blood", barcode=f"DEMO-LAB-{len(data['lab_orders']):05}", collected_at=shift(opened, 65),
            received_at=None if state == "collected" else shift(opened, 75), status="rejected" if state == "recollection_required" else "collected" if state == "collected" else "received",
            rejection_reason="Synthetic haemolysed specimen" if state == "recollection_required" else None)
        if result or critical:
            lab = add("lab_results", lab_order_id=order, specimen_id=specimen, author_id=practitioner("laboratory_scientist", i), verifier_id=practitioner("laboratory_scientist", i+1),
                analyte=analyte, value_numeric=value, value_text="Not detected (synthetic)" if value is None else None, unit=unit,
                reference_text="Demo fixture only; use laboratory-approved reference intervals in real care.", abnormal_flag="critical" if critical else "normal",
                status="released", resulted_at=shift(opened, 100), released_at=shift(opened, 110), previous_result_id=None)
            if critical:
                add("critical_alerts", encounter_id=e, lab_result_id=lab, severity="critical", status="open" if i % 2 else "escalated",
                    message="Synthetic critical laboratory result awaiting acknowledgement", raised_at=shift(opened, 111), acknowledged_at=None)
        return order

    def bill(e, i, opened):
        enc = index[e][1]
        p = enc["patient_id"]
        services = [(enc["department_id"], "Consultation (demo tariff)", 1, 5000)]
        if any(x["encounter_id"] == e for x in data["lab_orders"]):
            services.append((depts["Clinical Chemistry"], "Laboratory panel (demo tariff)", 1, 7500))
        if any(x["encounter_id"] == e for x in data["imaging_orders"]):
            services.append((depts["X-ray"], "Imaging study (demo tariff)", 1, 12000))
        for rx in (x for x in data["prescriptions"] if x["encounter_id"] == e and x["status"] not in ("draft", "held", "cancelled")):
            for item in (x for x in data["prescription_items"] if x["prescription_id"] == rx["id"]):
                med = index[item["medication_id"]][1]
                services.append((depts["Outpatient Pharmacy"], med["name"]+" (demo tariff)", item["quantity"], med["unit_price_fcfa"]))
        admission = next((x for x in data["admissions"] if x["encounter_id"] == e and x["admitted_at"]), None)
        if admission:
            end = datetime.fromisoformat(admission["discharge_at"]) if admission["discharge_at"] else clock
            bed_days = max(1,math.ceil((end-datetime.fromisoformat(admission["admitted_at"])).total_seconds()/86400))
            services.append((enc["department_id"], "Bed days (demo: each commenced 24 hours)", bed_days, 10000))
            opened = (end-timedelta(minutes=180)).isoformat()
        subtotal = sum(q*price for _, _, q, price in services)
        discount = 500 if i % 11 == 0 else 0
        total = subtotal-discount
        state = "refunded" if i % 97 == 0 else "void" if i % 89 == 0 else ["unpaid", "partially_paid", "paid", "paid", "draft", "unpaid", "partially_paid", "paid", "paid", "paid"][i % 10]
        amount = total if state in ("paid", "refunded") else total//2 if state == "partially_paid" else 0
        balance = total-amount if state not in ("draft", "void", "refunded") else 0
        policy = index[policies[p]][1] if p in policies else None
        inv = add("invoices", encounter_id=e, invoice_number=f"DEMO-INV-{len(data['invoices'])+1:05}", payer_id=policy["payer_id"] if policy and policy["status"] == "active" else payers[0], issued_at=shift(opened, 60), currency="XAF", status=state,
            subtotal_fcfa=subtotal, discount_fcfa=discount, tax_fcfa=0, total_fcfa=total, balance_fcfa=balance)
        for dept, description, qty, price in services:
            add("invoice_lines", invoice_id=inv, department_id=dept, description=description, quantity=qty, unit_price_fcfa=price, amount_fcfa=qty*price)
        if amount:
            pay = add("payments", invoice_id=inv, received_by=employee_by_role["cashier"][i % 2], receipt_number=f"DEMO-RCPT-{len(data['payments'])+1:05}",
                method=["cash", "mobile_money_test", "bank_transfer_test"][i % 3], amount_fcfa=amount, status="posted", paid_at=shift(opened, 90))
            if state == "refunded":
                add("refunds", payment_id=pay, amount_fcfa=amount, status="paid", reason="Full reversal of fictional duplicate charge", requested_at=shift(opened, 120))
        elif state == "unpaid":
            add("payments", invoice_id=inv, received_by=employee_by_role["cashier"][i % 2], receipt_number=f"DEMO-RCPT-{len(data['payments'])+1:05}",
                method="mobile_money_test", amount_fcfa=total, status="pending" if i % 2 else "failed", paid_at=shift(opened, 90))
        if state not in ("draft", "void"):
            # Demonstration accounts; no claim that this is an approved statutory chart.
            add("ledger_entries", invoice_id=inv, account="DEMO_RECEIVABLE", debit_fcfa=total, credit_fcfa=0, posted_at=shift(opened, 60))
            add("ledger_entries", invoice_id=inv, account="DEMO_SERVICE_REVENUE", debit_fcfa=0, credit_fcfa=total, posted_at=shift(opened, 60))
            if amount:
                add("ledger_entries", invoice_id=inv, account="DEMO_CASH", debit_fcfa=amount, credit_fcfa=0, posted_at=shift(opened, 90))
                add("ledger_entries", invoice_id=inv, account="DEMO_RECEIVABLE", debit_fcfa=0, credit_fcfa=amount, posted_at=shift(opened, 90))
            if state == "refunded":
                add("ledger_entries", invoice_id=inv, account="DEMO_SERVICE_REVENUE", debit_fcfa=total, credit_fcfa=0, posted_at=shift(opened, 120))
                add("ledger_entries", invoice_id=inv, account="DEMO_CASH", debit_fcfa=0, credit_fcfa=total, posted_at=shift(opened, 120))
        if p in policies and index[policies[p]][1]["status"] == "active" and state not in ("draft", "void", "refunded"):
            claimstate = ["draft", "submitted", "pending_information", "approved", "rejected", "settled"][len(data["insurance_claims"]) % 6]
            if claimstate == "settled" and state != "paid":
                claimstate = "approved"
            if claimstate == "settled":
                claim_amount = total*80//100
                index[pay][1]["amount_fcfa"] -= claim_amount
                add("payments", invoice_id=inv, received_by=employee_by_role["cashier"][i % 2], receipt_number=f"DEMO-RCPT-{len(data['payments'])+1:05}",
                    method="payer_remittance_test", amount_fcfa=claim_amount, status="posted", paid_at=shift(opened, 140))
            add("insurance_claims", invoice_id=inv, policy_id=policies[p], amount_fcfa=total*80//100, status=claimstate,
                submitted_at=None if claimstate == "draft" else shift(opened, 130), reason="Synthetic missing attachment" if claimstate in ("pending_information", "rejected") else None)
        return inv

    # 120 returning patients: 40 dedicated follow-ups and 80 other cohorts have an earlier visit.
    for i, (p, cohort, j) in enumerate(patient_rows):
        if cohort == "returning_followup" or i < 80:
            old = make_encounter(p, depts["Family Medicine"], practitioner("doctor", i), "completed", at(-240, -30-i%40), "historical_visit", False)
            vital(old, i, index[old][1]["opened_at"])
            consultation(old, i, index[old][1]["opened_at"])
            bill(old, i, index[old][1]["opened_at"])
            prior_for[p] = old

    state_map = dict(registered_waiting="waiting", vitals_only="vitals_taken", waiting_consultation="waiting_consultation",
        consultation_in_progress="in_consultation", consultation_only_completed="completed", prescription_waiting="awaiting_pharmacy",
        partially_dispensed="awaiting_pharmacy", dispensed_completed="completed", lab_pending="awaiting_results", lab_results_ready="awaiting_results",
        critical_result_pending="awaiting_results", imaging_pending="awaiting_results", imaging_report_ready="awaiting_results",
        admission_requested="admission_requested", admitted="admitted", discharge_ready="discharge_ready", discharged="discharged",
        referred_out="referred", left_without_seen="left_without_seen", returning_followup="completed")
    rx_cohorts = {"prescription_waiting", "partially_dispensed", "dispensed_completed", "admitted", "discharge_ready", "discharged"}
    for i, (p, cohort, j) in enumerate(patient_rows):
        person = index[p][1]
        age_days = (clock.date()-date.fromisoformat(person["date_of_birth"])).days
        doctor = practitioner("doctor", i)
        deptname = clinical_names[i % len(clinical_names)]
        if age_days < 16*365:
            deptname = "Pediatrics"
        elif deptname == "Geriatrics" and age_days < 60*365.25:
            deptname = "General Medicine"
        elif deptname in ("Pediatrics", "Pediatric Surgery"):
            deptname = "General Medicine" if deptname == "Pediatrics" else "General Surgery"
        if cohort == "critical_result_pending":
            deptname = "Emergency"
        if cohort.startswith("appointment_") or cohort == "future_appointment":
            add("appointments", patient_id=p, practitioner_id=doctor, department_id=depts[deptname], scheduled_at=at(60*(j+1), 1) if cohort == "future_appointment" else at(-240),
                status="booked" if cohort == "future_appointment" else "no_show" if cohort == "appointment_no_show" else "cancelled", reason="Fictional planned visit")
            continue
        if cohort == "admitted" and j < 8:
            ward = "Maternity Ward"
        elif cohort == "admitted" and 8 <= j < 12:
            ward = "Neonatal Unit"
        else:
            ward = "Pediatric Ward" if age_days < 16*365 else [w for w in wards if w not in ("Pediatric Ward", "Maternity Ward", "Neonatal Unit")][j % 9]
        if cohort in ("admitted", "discharge_ready", "discharged", "admission_requested"):
            deptname = ward
        dept = depts[deptname]
        opened = at(-240-j*2, -16 if cohort == "discharged" else -3 if cohort in ("admitted", "discharge_ready") else 0)
        if cohort == "admitted" and j < 4:
            newborn = next(x for x, c, k in patient_rows if c == "admitted" and k == 8+j)
            delivery = datetime.combine(date.fromisoformat(index[newborn][1]["date_of_birth"]), datetime.min.time(), clock.tzinfo)
            opened = (delivery-timedelta(hours=3)).isoformat()
        discharge_minutes = (2+j%9)*1440
        e = make_encounter(p, dept, doctor, state_map[cohort], opened, cohort, previous=prior_for.get(p))
        if cohort == "discharged":
            index[e][1]["closed_at"] = shift(opened,discharge_minutes)
        encounter_for[p] = e
        if cohort not in ("registered_waiting", "left_without_seen"):
            vital(e, i, opened, cohort == "critical_result_pending")
        if cohort not in ("registered_waiting", "left_without_seen", "vitals_only", "waiting_consultation"):
            consultation(e, i, opened, cohort == "consultation_in_progress")
        if cohort in rx_cohorts:
            rxstate = "signed" if cohort == "prescription_waiting" else "partially_dispensed" if cohort == "partially_dispensed" else "dispensed"
            item = prescription(e, i, opened, rxstate)
            if cohort in ("admitted", "discharge_ready", "discharged"):
                for k, status in enumerate(("given", "given" if cohort == "discharged" else ["due", "overdue", "held", "refused", "omitted"][j % 5])):
                    due = shift(opened, 90+k*60) if status == "given" else at(60 if status == "due" else -90)
                    add("medication_administrations", prescription_item_id=item, practitioner_id=practitioner("nurse", i), scheduled_at=due,
                        administered_at=shift(due, 5) if status == "given" else None, status=status,
                        reason="SYNTHETIC exception for task workflow" if status in ("held", "refused", "omitted") else None)
        if cohort in ("lab_pending", "lab_results_ready", "critical_result_pending") or cohort in ("admitted", "discharged") and j % 2 == 0:
            order = laboratory(e, i, opened, result=cohort != "lab_pending", critical=cohort == "critical_result_pending", pending_index=j)
            if index[order][1]["status"] in ("cancelled", "recollection_required"):
                laboratory(e, i, opened, pending_index=0)
        if cohort in ("imaging_pending", "imaging_report_ready") or cohort == "admitted" and j % 5 == 0:
            state = "reported" if cohort == "imaging_report_ready" else ["requested", "scheduled", "in_progress", "awaiting_report", "cancelled"][j % 5]
            im = add("imaging_orders", encounter_id=e, practitioner_id=doctor, department_id=depts[["X-ray", "Ultrasound", "CT", "MRI"][j % 4]],
                modality=["X-ray", "Ultrasound", "CT", "MRI"][j % 4], body_site="Test study; no radiation performed", ordered_at=shift(opened, 55), status=state)
            if state == "reported":
                add("imaging_reports", imaging_order_id=im, practitioner_id=doctor, status="final", findings="Synthetic imaging report; no real scan exists.",
                    conclusion="Demo report ready for clinician review.", reported_at=shift(opened, 120), previous_report_id=None)
            elif state == "cancelled":
                replacement = dict(index[im][1]); replacement.pop("id")
                replacement["status"] = "requested"
                replacement["ordered_at"] = shift(opened, 65)
                add("imaging_orders", **replacement)
        if cohort in ("admission_requested", "admitted", "discharge_ready", "discharged"):
            admitted = cohort != "admission_requested"
            adm = add("admissions", encounter_id=e, department_id=dept, requested_at=shift(opened, 55), admitted_at=shift(opened, 70) if admitted else None,
                status="requested" if not admitted else cohort, discharge_at=shift(opened, discharge_minutes) if cohort == "discharged" else None)
            if admitted:
                used = historical_beds if cohort == "discharged" else occupied
                bed = next(b for b in beds_by_ward[ward] if b not in used)
                used.add(bed)
                if cohort != "discharged":
                    occupied.add(bed)
                add("bed_assignments", admission_id=adm, bed_id=bed, started_at=shift(opened, 70), ended_at=shift(opened, discharge_minutes) if cohort == "discharged" else None)
                care = add("nursing_care_plans", admission_id=adm, practitioner_id=practitioner("nurse", i), status="completed" if cohort == "discharged" else "active",
                    goals="Synthetic monitoring, comfort, mobility and handover tasks", created_at=shift(opened, 80))
                for k in range(3):
                    status = "completed" if cohort == "discharged" else ["pending", "in_progress", "completed", "overdue", "cancelled"][(j+k) % 5]
                    due = shift(opened, 90+k*10) if cohort == "discharged" else at(-60 if status in ("completed", "overdue") else 60+k*30)
                    add("nursing_tasks", care_plan_id=care, practitioner_id=practitioner("nurse", i), description=["Record repeat observations", "Mobility assistance", "Review intake and output"][k],
                        due_at=due, status=status, completed_at=shift(due, 5) if status == "completed" else None)
                add("handovers", admission_id=adm, from_practitioner_id=practitioner("nurse", i), to_practitioner_id=practitioner("nurse", i+1),
                    status="acknowledged" if cohort == "discharged" else ["draft", "sent", "acknowledged"][j % 3], summary="SYNTHETIC ward handover", recorded_at=shift(opened, 100))
                add("nutrition_orders", admission_id=adm, practitioner_id=practitioner("dietitian", i), diet="neonatal feeding review (synthetic)" if ward == "Neonatal Unit" else "Standard demo diet; allergy review required",
                    status="delivered" if cohort == "discharged" else ["ordered", "prepared", "delivered", "refused", "cancelled"][j % 5], due_at=shift(opened, 120) if cohort == "discharged" else at(30))
                if j % 4 == 0 and cohort != "discharged":
                    add("transfers", admission_id=adm, from_department_id=dept, to_department_id=depts["Observation Unit"] if ward != "Observation Unit" else depts["Medical Ward"],
                        status="requested" if j % 8 else "accepted", requested_at=at(-60), completed_at=None)
            if cohort in ("discharge_ready", "discharged"):
                deceased = cohort == "discharged" and j >= 17
                if deceased:
                    person["deceased_at"] = shift(opened, discharge_minutes-20)
                add("discharges", admission_id=adm, practitioner_id=doctor, status="planned" if cohort == "discharge_ready" else "completed", planned_at=shift(opened, discharge_minutes-50 if cohort == "discharged" else 130),
                    completed_at=shift(opened, discharge_minutes) if cohort == "discharged" else None, instructions="Synthetic deceased-patient administrative pathway" if deceased else "Synthetic home review and follow-up instructions",
                    followup_at=None if deceased else at(0, 7), outcome="deceased" if deceased else "home")
                if deceased:
                    add("mortuary_cases", patient_id=p, encounter_id=e, received_at=shift(opened, discharge_minutes+5), status=["received", "release_pending", "released"][j-17],
                        released_at=shift(opened, discharge_minutes+70) if j == 19 else None)
        if cohort == "referred_out":
            add("referrals", encounter_id=e, destination="Fictional Regional Referral Centre", status=["sent", "accepted", "completed", "declined"][j % 4],
                reason="Synthetic specialty referral", requested_at=shift(opened, 70))
        if cohort not in ("registered_waiting", "left_without_seen", "vitals_only", "waiting_consultation"):
            add("specialty_episodes", encounter_id=e, department_id=dept, specialty=deptname, status="completed" if state_map[cohort] in ("completed", "discharged", "referred") else "active",
                summary="Synthetic specialty pathway; no clinical protocol approval implied", started_at=shift(opened, 30))
            bill(e, i, opened)
        if cohort == "admitted" and j < 8:
            newborn = next((x for x, c, k in patient_rows if c == "admitted" and k == 8+j), None) if j < 4 else None
            delivered = newborn is not None
            add("maternity_episodes", encounter_id=e, gestational_weeks=39 if delivered else 32+j%6, status="postnatal" if delivered else "antenatal" if j % 2 else "in_labor",
                delivery_at=datetime.combine(date.fromisoformat(index[newborn][1]["date_of_birth"]), datetime.min.time(), clock.tzinfo).isoformat() if delivered else None,
                newborn_patient_id=newborn)
            if newborn:
                add("patient_relationships", patient_id=newborn, related_patient_id=p, relationship="mother")
        if cohort == "returning_followup" and age_days < 16*365:
            status = ["scheduled", "given", "deferred", "declined"][j % 4]
            add("immunizations", patient_id=p, encounter_id=e, vaccine="Synthetic vaccine product — not a schedule recommendation", status=status,
                scheduled_at=at(0, 14) if status == "scheduled" else shift(opened, 80), administered_at=shift(opened, 80) if status == "given" else None, practitioner_id=practitioner("nurse", i))
        if cohort == "admitted" and j % 3 == 0:
            status = ["planned", "in_progress", "completed", "cancelled"][j // 3 % 4]
            add("procedures", encounter_id=e, department_id=depts[["Operating Theatre", "Dialysis", "Physiotherapy", "Endoscopy"][j // 3 % 4]], practitioner_id=doctor,
                name="Synthetic procedure workflow", status=status, scheduled_at=at(30) if status == "planned" else at(-90), completed_at=at(-30) if status == "completed" else None)

    # Complete patient-facing department coverage with genuine linked earlier visits.
    # Support departments remain operational: a storeroom is not an outpatient clinic.
    patient_facing = [n for n in list(depts)[:80] if n != "Sterile Processing"]
    maternity_clinics = {"Antenatal Clinic", "Postnatal Clinic", "Gynecology", "Family Planning", "Fertility Clinic", "Breastfeeding Support", "Labor and Delivery"}
    lab_departments = set(list(depts)[60:68])
    imaging_departments = set(list(depts)[68:74])
    for coverage_round in range(4):
        for department_number, deptname in enumerate(patient_facing):
            dept = depts[deptname]
            if sum(e["department_id"] == dept for e in data["encounters"]) >= 4:
                continue
            candidates = [p for p in data["patients"] if not p["deceased_at"] and
                (clock.date()-date.fromisoformat(p["date_of_birth"])).days > 365*18 and
                (deptname not in maternity_clinics or p["sex"] == "female" and
                 (clock.date()-date.fromisoformat(p["date_of_birth"])).days < 365*45)]
            if deptname == "Geriatrics":
                candidates = [p for p in candidates if (clock.date()-date.fromisoformat(p["date_of_birth"])).days >= 61*365.25]
            if deptname in ("Pediatrics", "Pediatric Surgery", "Pediatric Ward"):
                candidates = [p for p in data["patients"] if 365 < (clock.date()-date.fromisoformat(p["date_of_birth"])).days < 365*16]
            if not candidates:
                raise ValueError(f"No demographically appropriate patient for {deptname}")
            p = candidates[(department_number+coverage_round*11) % len(candidates)]["id"]
            doctor = practitioner("doctor", department_number)
            opened = at(-360, -75 + coverage_round*4 + department_number%3)
            e = make_encounter(p, dept, doctor, "completed", opened, f"{deptname} review", False)
            vital(e, department_number, opened)
            consultation(e, department_number, opened)
            add("specialty_episodes", encounter_id=e, department_id=dept, specialty=deptname, status="completed",
                summary=f"SYNTHETIC linked {deptname} visit; no protocol approval implied", started_at=shift(opened, 30))
            if deptname in lab_departments:
                order = laboratory(e, department_number, opened, result=True)
                index[order][1]["department_id"] = dept
                index[order][1]["test_name"] = f"Synthetic {deptname} investigation"
                if deptname == "Histopathology":
                    next(s for s in data["specimens"] if s["lab_order_id"] == order)["specimen_type"] = "tissue"
            elif deptname in imaging_departments:
                order = add("imaging_orders", encounter_id=e, practitioner_id=doctor, department_id=dept, modality=deptname,
                    body_site="Synthetic study; no radiation performed", ordered_at=shift(opened, 55), status="reported")
                add("imaging_reports", imaging_order_id=order, practitioner_id=doctor, status="final", findings=f"Fictional {deptname} report; no real image exists",
                    conclusion="Synthetic report for completed departmental journey", reported_at=shift(opened, 110), previous_report_id=None)
            elif index[dept][1]["division"] == "Surgical" or deptname in ("Physiotherapy", "Occupational Therapy", "Speech Therapy", "Dialysis", "Audiology"):
                add("procedures", encounter_id=e, department_id=dept, practitioner_id=doctor, name=f"Synthetic {deptname} care activity",
                    status="completed", scheduled_at=shift(opened, 70), completed_at=shift(opened, 120))
            bill(e, 500+department_number, opened)
            # Link the new historical visit to the patient's current visit when it is the most recent earlier encounter.
            current_encounter = next((r for r in data["encounters"] if r["patient_id"] == p and r["is_current"]), None)
            if current_encounter:
                previous = current_encounter["previous_encounter_id"]
                if previous is None or index[previous][1]["opened_at"] < opened:
                    current_encounter["previous_encounter_id"] = e

    # Add missing lifecycle examples without changing the 500 latest patient cohorts.
    for number, state in enumerate(("declined", "withdrawn")):
        add("consents", patient_id=patient_rows[number][0], purpose="optional_synthetic_research",
            status=state, recorded_at=at(-120), evidence_reference=f"DEMO-OPTIONAL-CONSENT-{number}")
    past_allergy = next(a for a in data["allergies"] if a["severity"] != "severe")
    add("allergies", patient_id=past_allergy["patient_id"], substance="Historical test adhesive sensitivity",
        reaction="Fictional past skin irritation", severity="mild", status="resolved", recorded_at=at(0, -90))
    for number, state in enumerate(("resolved", "under_evaluation")):
        base_condition = data["conditions"][number]
        add("conditions", patient_id=base_condition["patient_id"], description="Synthetic historical symptom review",
            status=state, onset_date=(clock.date()-timedelta(days=90)).isoformat(), clinical_validation="synthetic_not_validated")
    called = [q for q in data["queue_tickets"] if index[q["encounter_id"]][1]["is_current"] and
              index[index[q["encounter_id"]][1]["patient_id"]][1]["cohort"] == "waiting_consultation"][:5]
    for q in called:
        q.update(status="called", called_at=at(-5))
    original_vital = next(v for v in data["vitals"] if index[v["encounter_id"]][1]["status"] == "in_consultation")
    corrected_vital = {k: v for k, v in original_vital.items() if k != "id"}
    corrected_vital.update(status="corrected", measured_at=shift(original_vital["measured_at"], 2), pain_score=2)
    add("vitals", **corrected_vital)
    # Keep the draft note and add a distinct signed amendment on an already signed historical note.
    original_note = next(n for n in data["consultations"] if n["status"] == "signed")
    amendment = {k: v for k, v in original_note.items() if k != "id"}
    amendment.update(status="amended", started_at=shift(original_note["signed_at"], 5), signed_at=shift(original_note["signed_at"], 10),
        plan=f"SYNTHETIC addendum to note {original_note['id']}; original retained. Clarified follow-up text.")
    add("consultations", **amendment)
    draft_encounters = [e for e in data["encounters"] if e["status"] == "in_consultation"]
    for number, state in enumerate(("draft", "held", "cancelled")):
        e = draft_encounters[number]
        prescription(e["id"], number, e["opened_at"], state)
    # A real positive dispense followed by a smaller return; remaining quantity is net of returns.
    inpatient_rx = next(r for r in data["prescriptions"] if index[r["encounter_id"]][1]["status"] == "admitted")
    inpatient_item = next(r for r in data["prescription_items"] if r["prescription_id"] == inpatient_rx["id"])
    inpatient_rx["status"] = "partially_dispensed"
    add("dispensations", prescription_item_id=inpatient_item["id"], practitioner_id=practitioner("pharmacist"),
        quantity=1, status="returned", dispensed_at=shift(inpatient_rx["prescribed_at"], 30))

    for number, state in enumerate(("preliminary", "verified")):
        order = next(o for o in data["lab_orders"] if o["status"] == "in_progress" and
                     not any(r["lab_order_id"] == o["id"] for r in data["lab_results"]))
        specimen = next(s for s in data["specimens"] if s["lab_order_id"] == order["id"])
        order["status"] = "result_ready" if state == "verified" else "in_progress"
        add("lab_results", lab_order_id=order["id"], specimen_id=specimen["id"], author_id=practitioner("laboratory_scientist", number),
            verifier_id=None if state == "preliminary" else practitioner("laboratory_scientist", number+1),
            analyte="Synthetic analyte review", value_numeric=None, value_text="Fictional finding pending release", unit="qualitative",
            reference_text="Synthetic result; not released for clinical use", abnormal_flag="normal", status=state,
            resulted_at=shift(order["ordered_at"], 45), released_at=None, previous_result_id=None)
    original_result = next(r for r in data["lab_results"] if r["abnormal_flag"] == "normal" and r["value_numeric"] is not None)
    correction = {k: v for k, v in original_result.items() if k != "id"}
    correction.update(status="corrected", value_numeric=round(original_result["value_numeric"]+.1, 1),
        resulted_at=shift(original_result["resulted_at"], 20), released_at=shift(original_result["released_at"], 20),
        previous_result_id=original_result["id"], reference_text="SYNTHETIC correction of transcription error; original result retained")
    add("lab_results", **correction)
    # Extra historical critical journeys leave the existing ten open alerts untouched.
    for number, status in enumerate(("acknowledged", "resolved")):
        e = next(e for e in data["encounters"] if e["is_current"] and e["status"] == "discharged" and
                 index[e["patient_id"]][1]["deceased_at"] is None and
                 not any(a["encounter_id"] == e["id"] for a in data["critical_alerts"]))
        laboratory(e["id"], number, e["opened_at"], result=True, critical=True)
        alert = data["critical_alerts"][-1]
        alert.update(status=status, acknowledged_at=shift(alert["raised_at"], 10),
            message="Synthetic critical result acknowledged with documented fictional review")
    waiting_image = next(o for o in data["imaging_orders"] if o["status"] == "awaiting_report")
    add("imaging_reports", imaging_order_id=waiting_image["id"], practitioner_id=waiting_image["practitioner_id"], status="draft",
        findings="Synthetic draft awaiting review", conclusion="Not finalized", reported_at=shift(waiting_image["ordered_at"], 50), previous_report_id=None)
    original_report = next(r for r in data["imaging_reports"] if r["status"] == "final")
    add("imaging_reports", imaging_order_id=original_report["imaging_order_id"], practitioner_id=original_report["practitioner_id"], status="amended",
        findings="SYNTHETIC corrected transcription; original report retained", conclusion="Amended fictional report ready for review",
        reported_at=shift(original_report["reported_at"], 10), previous_report_id=original_report["id"])
    # A completed inter-ward transfer has two non-overlapping bed intervals.
    target_admission = next(a for a in data["admissions"] if a["status"] == "admitted" and a["department_id"] == depts["Medical Ward"])
    current_bed = next(b for b in data["bed_assignments"] if b["admission_id"] == target_admission["id"])
    source_bed = next(b for b in beds_by_ward["Observation Unit"] if b not in occupied)
    transfer_time = shift(current_bed["started_at"], 30)
    add("bed_assignments", admission_id=target_admission["id"], bed_id=source_bed, started_at=current_bed["started_at"], ended_at=transfer_time)
    current_bed["started_at"] = transfer_time
    add("transfers", admission_id=target_admission["id"], from_department_id=depts["Observation Unit"], to_department_id=target_admission["department_id"],
        status="completed", requested_at=shift(transfer_time, -10), completed_at=transfer_time)
    add("transfers", admission_id=target_admission["id"], from_department_id=target_admission["department_id"], to_department_id=depts["Surgical Ward"],
        status="cancelled", requested_at=at(-60), completed_at=None)
    requested_admission = next(a for a in data["admissions"] if a["status"] == "requested")
    add("nursing_care_plans", admission_id=requested_admission["id"], practitioner_id=practitioner("nurse"), status="draft",
        goals="Synthetic draft plan awaiting admission", created_at=shift(requested_admission["requested_at"], 10))
    add("referrals", encounter_id=draft_encounters[0]["id"], destination="Fictional Specialist Clinic", status="draft",
        reason="Synthetic draft referral awaiting decision", requested_at=shift(draft_encounters[0]["opened_at"], 70))
    next(s for s in data["specialty_episodes"] if s["encounter_id"] == requested_admission["encounter_id"])["status"] = "planned"

    # Every routine attended encounter has a separately itemized registration receipt before vitals.
    # This fixture represents the payment gate; it does not call or bypass the application's gate.
    for number, e in enumerate(data["encounters"]):
        if e["priority"] == "critical":
            add("registration_clearances", encounter_id=e["id"], invoice_id=None, status="emergency_bypass",
                assessed_at=shift(e["opened_at"], 1), reason="Synthetic emergency financial bypass; urgent care is not delayed for payment")
            continue
        paid = e["status"] not in ("waiting", "left_without_seen")
        inv = add("invoices", encounter_id=e["id"], invoice_number=f"DEMO-INV-{len(data['invoices'])+1:05}", payer_id=payers[0],
            issued_at=shift(e["opened_at"], 1), currency="XAF", status="paid" if paid else "unpaid", subtotal_fcfa=500,
            discount_fcfa=0, tax_fcfa=0, total_fcfa=500, balance_fcfa=0 if paid else 500)
        add("invoice_lines", invoice_id=inv, department_id=depts["Registration"], description="Registration (invented demo tariff)",
            quantity=1, unit_price_fcfa=500, amount_fcfa=500)
        for account, debit, credit in (("DEMO_RECEIVABLE", 500, 0), ("DEMO_REGISTRATION_REVENUE", 0, 500)):
            add("ledger_entries", invoice_id=inv, account=account, debit_fcfa=debit, credit_fcfa=credit, posted_at=shift(e["opened_at"], 1))
        if paid:
            add("payments", invoice_id=inv, received_by=employee_by_role["cashier"][number % 2], receipt_number=f"DEMO-RCPT-{len(data['payments'])+1:05}",
                method="cash", amount_fcfa=500, status="posted", paid_at=shift(e["opened_at"], 3))
            for account, debit, credit in (("DEMO_CASH", 500, 0), ("DEMO_RECEIVABLE", 0, 500)):
                add("ledger_entries", invoice_id=inv, account=account, debit_fcfa=debit, credit_fcfa=credit, posted_at=shift(e["opened_at"], 3))
        add("registration_clearances", encounter_id=e["id"], invoice_id=inv, status="cleared" if paid else "awaiting_payment",
            assessed_at=shift(e["opened_at"], 4), reason="Synthetic registration payment received" if paid else "Synthetic registration payment outstanding")
    paid_invoices = [inv for inv in data["invoices"] if inv["status"] == "paid"]
    for number, status in enumerate(("requested", "approved")):
        inv = paid_invoices[number]
        payment = next(p for p in data["payments"] if p["invoice_id"] == inv["id"] and p["status"] == "posted")
        add("refunds", payment_id=payment["id"], amount_fcfa=500, status=status,
            reason="Synthetic refund request not paid; balance remains unchanged", requested_at=shift(payment["paid_at"], 20))
    retry = next(p for p in data["payments"] if p["status"] == "posted")
    add("payments", invoice_id=retry["invoice_id"], received_by=retry["received_by"], receipt_number=f"DEMO-RCPT-{len(data['payments'])+1:05}",
        method="mobile_money_test", amount_fcfa=retry["amount_fcfa"], status="reversed", paid_at=shift(retry["paid_at"], -1))
    absent_employee = employee_by_role["it_officer"][0]
    next(a for a in data["attendance"] if a["employee_id"] == absent_employee).update(status="absent", clock_in=None)
    next(s for s in data["shifts"] if s["employee_id"] == absent_employee and s["status"] == "on_duty")["status"] = "absent"

    # Blood bank stock + linked requests, never an actual donor credential or transfusion authorization.
    for i in range(24):
        status = ["quarantined", "available", "reserved", "issued", "expired"][i % 5]
        unit = add("blood_units", blood_group=["O+", "A+", "B+", "AB+", "O-", "A-", "B-", "AB-"][i % 8], component="Packed red cells (synthetic)",
            collected_at=at(0, -50 if status == "expired" else -7), expires_at=at(0, -2 if status == "expired" else 28), status=status)
        if status in ("reserved", "issued"):
            critical_cases = [e for e in data["encounters"] if e["is_current"] and e["priority"] == "critical"]
            e = critical_cases[i % len(critical_cases)]["id"]
            add("transfusion_requests", encounter_id=e, blood_unit_id=unit, status="crossmatch_pending" if status == "reserved" else "issued", requested_at=at(-60),
                note="Synthetic request; compatibility is not asserted and no transfusion is authorized")

    for number, state in enumerate(("requested", "compatible", "completed", "cancelled")):
        e = draft_encounters[number] if state in ("requested", "cancelled") else next(
            e for e in data["encounters"] if e["status"] == "admitted" and
            index[e["patient_id"]][1]["blood_group"] != "unknown")
        unit = None
        if state in ("compatible", "completed"):
            unit = add("blood_units", blood_group=index[e["patient_id"]][1]["blood_group"], component="Packed red cells (synthetic)",
                collected_at=at(0, -7), expires_at=at(0, 28), status="reserved" if state == "compatible" else "issued")
        add("transfusion_requests", encounter_id=e["id"], blood_unit_id=unit, status=state, requested_at=at(-60),
            note="SYNTHETIC workflow state only: no actual crossmatch, compatibility assessment or transfusion occurred")

    suppliers = [add("suppliers", name=f"Fictional Hospital Supplier {i+1}", phone=phone(50000+i), email=f"supplier{i+1}@hospital-demo.invalid", address=f"Fictional Trade Zone {i+1}, Douala") for i in range(8)]
    for i in range(40):
        item = add("stock_items", name=["Exam gloves", "Syringes", "Dressings", "Linen sheets", "Cleaning concentrate", "Lab tubes", "Office forms", "Demo medicine packs"][i % 8]+f" demo lot family {i+1}",
            department_id=depts[["Pharmacy Stores", "Sterile Processing", "Specimen Reception", "Procurement"][i % 4]], unit="pack", reorder_level=20)
        status = ["available", "available", "quarantined", "expired", "recalled"][i % 5]
        qty = 0 if i % 10 == 0 else 8 if i % 10 == 1 else 100+i
        batch = add("stock_batches", stock_item_id=item, supplier_id=suppliers[i % 8], lot=f"DEMO-LOT-{i+1:04}", expires_on=(clock.date()+timedelta(days=-10 if status == "expired" else 180)).isoformat(), quantity_on_hand=qty, status=status)
        add("stock_movements", stock_batch_id=batch, quantity_delta=qty+20, reason="synthetic opening receipt", recorded_at=at(0, -14))
        add("stock_movements", stock_batch_id=batch, quantity_delta=-20, reason="synthetic departmental issue", recorded_at=at(0, -1))
        add("purchase_orders", supplier_id=suppliers[i % 8], stock_item_id=item, quantity=100, amount_fcfa=50000+i*1000,
            status=["draft", "approved", "ordered", "partially_received", "received", "cancelled"][i % 6], ordered_at=at(0, -7))
    # Tie every dispense/return to the same medicine's actual fixture stock ledger.
    for number, medication in enumerate(data["medications"]):
        stock = add("stock_items", name=medication["name"], department_id=depts["Outpatient Pharmacy"], unit=medication["unit"], reorder_level=50)
        add("medication_inventory", medication_id=medication["id"], stock_item_id=stock)
        batch = add("stock_batches", stock_item_id=stock, supplier_id=suppliers[number % len(suppliers)], lot=f"DEMO-RX-LOT-{number+1}",
            expires_on=(clock.date()+timedelta(days=365)).isoformat(), quantity_on_hand=10000, status="available")
        add("stock_movements", stock_batch_id=batch, quantity_delta=10000, reason="Synthetic pharmacy opening receipt", recorded_at=at(0, -120))
        for dispense in data["dispensations"]:
            item = index[dispense["prescription_item_id"]][1]
            if item["medication_id"] != medication["id"]:
                continue
            delta = dispense["quantity"] * (-1 if dispense["status"] == "dispensed" else 1)
            move = add("stock_movements", stock_batch_id=batch, quantity_delta=delta,
                reason="Synthetic patient dispensing" if delta < 0 else "Synthetic unopened usable return to stock",
                recorded_at=dispense["dispensed_at"])
            add("dispensation_stock_moves", dispensation_id=dispense["id"], stock_movement_id=move)
            index[batch][1]["quantity_on_hand"] += delta
    for i, dept in enumerate(depts.values()):
        asset = add("assets", department_id=dept, name=["Workstation", "Observation monitor", "Trolley", "Air conditioner"][i % 4]+f" demo {i+1}",
            serial_number=f"DEMO-ASSET-{i+1:04}", status=["in_service", "in_service", "maintenance_due", "out_of_service", "retired"][i % 5])
        if i % 5 in (2, 3):
            state = ["reported", "assigned", "in_progress", "completed"][i // 5 % 4]
            add("maintenance_jobs", asset_id=asset, assigned_employee_id=employee_by_role["biomedical_technician"][0], status=state,
                description="Synthetic equipment inspection", scheduled_at=at(-120), completed_at=at(-30) if state == "completed" else None)
        # A concrete operation in every directory department, including those with no patients today.
        worker = (employee_by_role["cleaner"]+employee_by_role["security_guard"]+employee_by_role["porter"])[i % 7]
        state = ["requested", "queued", "in_progress", "completed", "cancelled"][i % 5]
        task = add("service_tasks", department_id=dept, employee_id=worker, encounter_id=None, category="cleaning" if index[worker][1]["profession"] == "cleaner" else "access_round" if index[worker][1]["profession"] == "security_guard" else "portering",
            status=state, description=f"Synthetic {dept_names[dept]} department support task", due_at=at(-60 if state == "completed" else 60), completed_at=at(-40) if state == "completed" else None)
        care = next((e for e in data["encounters"] if e["department_id"] == dept), None)
        add("department_coverage", department_id=dept, evidence_table="encounters" if care else "service_tasks", evidence_id=care["id"] if care else task, coverage_kind="care" if care else "operational")
    current = [e for e in data["encounters"] if e["is_current"] and e["closed_at"] is None]
    for i, e in enumerate(current):
        p = e["patient_id"]
        add("notifications", patient_id=p, employee_id=None, encounter_id=e["id"], channel=["in_app", "sms_test", "email_test"][i % 3],
            status=["queued", "delivered_fixture", "read_fixture", "failed_fixture", "cancelled"][i % 5], subject="Synthetic care workflow notification", created_at=at(-10), outbound_enabled=False)
        if i % 7 == 0:
            add("integration_jobs", encounter_id=e["id"], destination="https://partner.hospital-demo.invalid", status=["queued", "processing", "acknowledged_fixture", "failed", "retry_pending"][i // 7 % 5], attempts=i % 3, created_at=at(-20), outbound_enabled=False)
            add("offline_sync_jobs", employee_id=practitioners[practitioner("nurse", i)], encounter_id=e["id"], status=["pending", "synced_fixture", "conflict", "rejected"][i // 7 % 4], created_at=at(-30))
        if e["status"] == "admitted":
            asset = next(a for a in data["assets"] if a["status"] == "in_service" and "Observation monitor" in a["name"])
            add("device_readings", encounter_id=e["id"], asset_id=asset["id"], kind="oxygen_saturation", value=98, unit="%", status=["pending_review", "accepted", "rejected"][i % 3], observed_at=at(-15))
        if i % 13 == 0:
            add("quality_incidents", department_id=e["department_id"], encounter_id=e["id"], category="Synthetic process delay", status=["reported", "investigating", "action_pending", "closed"][i // 13 % 4], reported_at=at(-20))
    referred = [e for e in data["encounters"] if e["status"] == "referred"]
    for i, e in enumerate(referred):
        add("ambulance_trips", encounter_id=e["id"], employee_id=employee_by_role["driver"][i % 2], vehicle=f"DEMO-AMB-{i%2+1}",
            origin="Fictional Demonstration Hospital", destination="Fictional Referral Centre", status=["requested", "assigned", "en_route", "arrived", "completed"][i % 5], requested_at=shift(e["opened_at"], 80))
    for i in range(8):
        add("backup_jobs", status=["queued", "running", "completed_fixture", "failed"][i % 4], scheduled_at=at(-60*i), restore_tested=False)
    from enrich import enrich
    enrich(data, index, add, clock, at, shift, practitioner, depts)
    for table in ("patients", "encounters", "prescriptions", "lab_results", "invoices", "payments", "admissions", "service_tasks"):
        for row in data[table]:
            timestamp = next((row[k] for k in ("registered_at", "opened_at", "prescribed_at", "resulted_at", "issued_at", "paid_at", "requested_at", "due_at") if row.get(k)), at())
            add("audit_events", entity_table=table, entity_id=row["id"], action="fixture_created", occurred_at=min(timestamp, at()), detail=LABEL+"; fixture provenance, not application audit evidence")
    return {
        "manifest": {"dataset": "MEDICURIA hospital demo v4", "synthetic": True, "label": LABEL, "seed": seed,
            "snapshot_at": clock.isoformat(), "timezone": "Africa/Douala", "currency": "XAF", "currency_decimal_places": 0,
            "schema": "medicuria_demo_v4", "source_directory": "v3 100-department directory preserved", "native_application_import": "separate guarded adapter; see IMPORT-COVERAGE.json",
            "outbound_communications_enabled": False, "clinical_validation": "not_validated", "counts": {t: len(rows) for t, rows in data.items()}},
        "records": data,
    }


def sql_literal(value):
    if value is None: return "NULL"
    if value is True: return "TRUE"
    if value is False: return "FALSE"
    if isinstance(value, (int, float)): return str(value)
    return "'"+str(value).replace("'", "''")+"'"


def sql_column(name, spec):
    nullable = spec.endswith("?")
    spec = spec.rstrip("?")
    constraint = ""
    if spec.startswith("@"):
        kind, constraint = "uuid", f" REFERENCES {spec[1:]}(id) DEFERRABLE INITIALLY DEFERRED"
    elif spec.startswith("text:"):
        kind = "text"
        constraint = f" CHECK({name} IN ({','.join(sql_literal(x) for x in spec[5:].split(','))}))"
    else:
        kind = spec
    return f"{name} {kind}"+(" PRIMARY KEY" if name == "id" else "" if nullable else " NOT NULL")+constraint


def write_outputs(package, out):
    out.mkdir(parents=True, exist_ok=True)
    raw = (json.dumps(package, ensure_ascii=False, indent=2)+"\n").encode()
    digest = hashlib.sha256(raw).hexdigest()
    (out / "medicuria-demo-v4.json").write_bytes(raw)
    data = package["records"]
    sql = ["-- SYNTHETIC DATA ONLY. Creates an isolated fixture schema, NOT application clinical aggregates.",
        "-- Use a disposable database with demo, test or synthetic in its name. No production tables are altered.",
        "BEGIN;", "SET LOCAL standard_conforming_strings = on;", "SET LOCAL lock_timeout = '10s';",
        "DO $$ BEGIN IF current_database() !~* '(^|_)(demo|test|synthetic)(_|$)' THEN RAISE EXCEPTION 'Use a demo/test/synthetic database'; END IF; END $$;",
        "CREATE SCHEMA IF NOT EXISTS medicuria_demo_v4;", "REVOKE ALL ON SCHEMA medicuria_demo_v4 FROM PUBLIC;",
        "SET LOCAL search_path = medicuria_demo_v4, pg_catalog;",
        "CREATE TABLE IF NOT EXISTS dataset_manifest (singleton boolean PRIMARY KEY CHECK(singleton), sha256 text NOT NULL, snapshot_at timestamptz NOT NULL, metadata jsonb NOT NULL);",
        f"DO $$ BEGIN IF EXISTS(SELECT 1 FROM dataset_manifest WHERE sha256 <> '{digest}') THEN RAISE EXCEPTION 'Different dataset already imported. Use a NEW disposable database; existing data is preserved.'; END IF; END $$;"]
    for table, columns in TABLES.items():
        sql.append(f"CREATE TABLE IF NOT EXISTS {table} (\n  "+",\n  ".join([sql_column(n, s) for n, s in columns.items()]+CHECKS[table])+"\n);")
    sql += ["""CREATE OR REPLACE FUNCTION preserve_fixture_replay() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE existing jsonb;
BEGIN
 EXECUTE format('SELECT to_jsonb(r) FROM %I.%I r WHERE id=$1',TG_TABLE_SCHEMA,TG_TABLE_NAME) INTO existing USING NEW.id;
 IF existing IS NOT NULL AND existing IS DISTINCT FROM to_jsonb(NEW) THEN
  RAISE EXCEPTION 'Existing fixture row changed in %. Use a new disposable database; no overwrite performed.',TG_TABLE_NAME;
 END IF;
 RETURN NEW;
END $guard$;""", "REVOKE ALL ON FUNCTION preserve_fixture_replay() FROM PUBLIC;"]
    for table in TABLES:
        sql.append(f"CREATE OR REPLACE TRIGGER preserve_fixture_replay BEFORE INSERT ON {table} FOR EACH ROW EXECUTE FUNCTION preserve_fixture_replay();")
    sql += ["CREATE UNIQUE INDEX IF NOT EXISTS one_open_assignment_per_bed ON bed_assignments(bed_id) WHERE ended_at IS NULL;",
            "CREATE UNIQUE INDEX IF NOT EXISTS one_open_bed_per_admission ON bed_assignments(admission_id) WHERE ended_at IS NULL;"]
    for table, rows in data.items():
        for field, spec in TABLES[table].items():
            if spec.startswith("@"):
                sql.append(f"CREATE INDEX IF NOT EXISTS {table}_{field}_idx ON {table}({field});")
        columns = list(TABLES[table])
        for start in range(0, len(rows), 100):
            values = ["("+",".join(sql_literal(row[c]) for c in columns)+")" for row in rows[start:start+100]]
            sql.append(f"INSERT INTO {table} ({','.join(columns)}) VALUES\n"+",\n".join(values)+"\nON CONFLICT(id) DO NOTHING;")
    sql.append("INSERT INTO dataset_manifest VALUES (TRUE,"+sql_literal(digest)+","+sql_literal(package["manifest"]["snapshot_at"])+","+sql_literal(canonical(package["manifest"]))+"::jsonb) ON CONFLICT DO NOTHING;")
    sql += (ROOT / "views.sql").read_text().splitlines()
    sql += (ROOT / "assertions.sql").read_text().splitlines()
    sql += ["COMMIT;", "SELECT 'SYNTHETIC dataset imported; native application import is separate' AS result;"]
    (out / "MEDICURIA_500_PATIENTS.sql").write_text("\n".join(sql)+"\n", encoding="utf-8")
    csvdir = out / "csv"
    csvdir.mkdir(exist_ok=True)
    for table, rows in data.items():
        with (csvdir / f"{table}.csv").open("w", newline="", encoding="utf-8-sig") as f:
            writer = csv.DictWriter(f, fieldnames=TABLES[table])
            writer.writeheader()
            writer.writerows(rows)
    coverage = {"snapshot_at": package["manifest"]["snapshot_at"], "cohorts": dict(COHORTS), "counts": package["manifest"]["counts"],
        "profession_counts": dict(Counter(r["profession"] for r in data["employees"])),
        "status_counts": {t: dict(sorted(Counter(r["status"] for r in rows).items())) for t, rows in data.items() if rows and "status" in rows[0]},
        "department_coverage": {kind: sum(r["coverage_kind"] == kind for r in data["department_coverage"]) for kind in ("care", "operational")},
        "lifecycle_coverage": {t: {"declared": sorted(columns["status"][5:].split(",")),
            "present": sorted({r["status"] for r in data[t]}),
            "missing": sorted(set(columns["status"][5:].split(","))-{r["status"] for r in data[t]})}
            for t, columns in TABLES.items() if columns.get("status", "").startswith("text:")},
        "patient_journeys": [{"mrn": p["mrn"], "name": p["name"], "cohort": p["cohort"], "encounter_ids": [e["id"] for e in data["encounters"] if e["patient_id"] == p["id"]]} for p in data["patients"]]}
    (out / "COVERAGE.json").write_text(json.dumps(coverage, ensure_ascii=False, indent=2)+"\n")
    (out / "manifest.json").write_text(json.dumps(package["manifest"], indent=2)+"\n")
    return digest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--as-of", default="2026-12-05", help="Snapshot date in Africa/Douala, at 16:00")
    parser.add_argument("--seed", type=int, default=20261205)
    parser.add_argument("--out", type=Path, default=ROOT / "generated")
    args = parser.parse_args()
    package = generate(args.as_of, args.seed)
    from validate import validate
    report = validate(package)
    digest = write_outputs(package, args.out)
    (args.out / "validation.json").write_text(json.dumps(report, indent=2)+"\n")
    print(json.dumps({"sha256": digest, **report}))


if __name__ == "__main__":
    main()
