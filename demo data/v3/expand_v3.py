"""Add native module fixtures (v3) to the verified v2 snapshot.

Deterministic: fixed seed, fixed clock, no network. Run after generate.py and expand.py:
    python3 -I -X utf8 expand_v3.py
Everything here is fictional and labelled SYNTHETIC-DEMO. Catalogue, dose and rule values are
placeholders marked "SYNTHETIC-DEMO, not for clinical use" and are never approved content.
Field names follow the module tables in services/*/db/migration where those exist.
"""
import hashlib
import json
import random
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LABEL = "SYNTHETIC-DEMO"
NOTICE = "SYNTHETIC-DEMO, not for clinical use"
LEGAL = "SYNTHETIC-DEMO, not approved clinical or legal content"
N = 100
SEED = 20261110
rng = random.Random(SEED)

v2 = json.loads((ROOT / "medicuria-demo-v2.json").read_text(encoding="utf-8"))
base = v2["baseline"]["records"]
ANCHOR = datetime.fromisoformat(v2["baseline"]["manifest"]["snapshot_at"])
VOCAB = json.loads((ROOT / "permission-vocabulary.json").read_text(encoding="utf-8"))["permissions"]

patients = base["patients"]
doctors = base["doctors"]
nurses = base["staff"]
departments = {row["name"]: row["id"] for row in base["departments"]}
dept_ids = [row["id"] for row in base["departments"]]
encounters = base["encounters"]
consultations = base["consultations"]
enc_by_id = {row["id"]: row for row in encounters}
consult_enc = {row["id"]: row["encounter_id"] for row in consultations}
people = [row["id"] for row in doctors] + [row["id"] for row in nurses] + [row["id"] for row in v2["scenario_accounts"]]
facility = base["facilities"][0]["id"]
CELL = "DEMO-M39-CELLS-0001"

MODULES = defaultdict(dict)

def when(days=0, minutes=0):
    return (ANCHOR + timedelta(days=days, minutes=minutes)).isoformat()

def table(module, name, rows):
    out = []
    for n, row in enumerate(rows, 1):
        out.append(dict(id=f"DEMO-{module}-{name.upper()}-{n:04}", synthetic_label=LABEL,
                        facility_id=row.pop("facility_id", facility), **row))
    MODULES[module][name] = out
    return [row["id"] for row in out]

def pick(seq, i, step=1):
    return seq[(i * step) % len(seq)]

# M08: top up the baseline prescriptions to 100, one per consultation without one.
prescribed = {row["consultation_id"] for row in base["prescriptions"]}
start = len(base["prescriptions"])
for consult in consultations:
    if len(base["prescriptions"]) >= N:
        break
    if consult["id"] in prescribed:
        continue
    k = len(base["prescriptions"]) + 1
    enc = enc_by_id[consult["encounter_id"]]
    base["prescriptions"].append(dict(
        id=f"DEMO-PRESCRIPTIONS-{k:04}", consultation_id=consult["id"],
        ordered_at=(datetime.fromisoformat(enc["opened_at"]) + timedelta(minutes=32)).isoformat(),
        item=f"Synthetic oral item {chr(66 + k % 6)}", route="oral", status="signed",
        dose_text=f"1 unit, {NOTICE}", synthetic_label=LABEL))
v2["baseline"]["manifest"]["counts"]["prescriptions"] = len(base["prescriptions"])
rx = base["prescriptions"]

# M07 allergies (allergy_intolerance_versions)
substances = [("Latex", "environment"), ("Synthetic penicillin-class item", "medication"), ("Peanut", "food"),
              ("Shellfish", "food"), ("Bee venom", "environment"), ("Synthetic sulfonamide-class item", "medication"),
              ("Egg", "food"), ("Dust mite", "environment")]
allergy_rows = []
for i in range(N):
    sub, cat = substances[i % len(substances)]
    allergy_rows.append(dict(
        allergy_key=f"SYN-ALLERGY-{i+1:04}", version=1, patient_id=patients[i]["id"],
        intolerance_type="allergy" if i % 4 else "intolerance", category=cat,
        criticality=["low", "high", "unable-to-assess"][i % 3],
        clinical_status="active" if i % 7 else "resolved",
        verification_status=["confirmed", "unconfirmed", "refuted"][i % 3],
        substance_system="urn:medicuria:demo:substance", substance_code=f"SYN-SUB-{i % 8 + 1:03}",
        substance_display=sub, reactions=[["Rash", "Hives", "Itching", "Swelling"][i % 4]],
        source_type=["patient", "clinician", "record"][i % 3], recorded_by=pick(doctors, i)["id"],
        recorded_at=when(-60 + i % 50)))
table("M07", "allergy_intolerance_versions", allergy_rows)
patient_allergens = defaultdict(list)
for row in allergy_rows:
    if row["clinical_status"] == "active" and row["category"] == "food":
        patient_allergens[row["patient_id"]].append(row["substance_display"])

# M09 medication administrations (medication_dose_records), one per prescription
dose_rows = []
for i, order in enumerate(rx[:N]):
    enc = enc_by_id[consult_enc[order["consultation_id"]]]
    dose_rows.append(dict(
        patient_id=enc["patient_id"], encounter_id=enc["id"], prescription_id=order["id"], order_version=1,
        outcome=["GIVEN", "GIVEN", "GIVEN", "HELD", "REFUSED"][i % 5], entry_mode="REALTIME",
        medication_display=order["item"], dose_value=f"1 unit ({NOTICE})", dose_unit_code="unit",
        route_code=order["route"], occurred_at=(datetime.fromisoformat(order["ordered_at"]) + timedelta(minutes=60 + i)).isoformat(),
        actor_id=pick(nurses, i)["id"], notice=NOTICE))
table("M09", "medication_dose_records", dose_rows)

# M10 nursing care plans, tasks and handovers
clinical_encs = [consult_enc[c["id"]] for c in consultations]
plan_ids = table("M10", "nursing_care_plans", [dict(
    patient_id=enc_by_id[pick(clinical_encs, i)]["patient_id"], encounter_id=pick(clinical_encs, i),
    status=["ACTIVE", "ACTIVE", "CLOSED", "DRAFT"][i % 4], latest_revision=1 + i % 3,
    goal=["Mobility support", "Wound care", "Hydration monitoring", "Pain reassessment", "Falls prevention"][i % 5],
    created_by=pick(nurses, i)["id"], created_at=when(-20 + i % 15)) for i in range(N)])
plans = MODULES["M10"]["nursing_care_plans"]
task_ids = table("M10", "nursing_tasks", [dict(
    patient_id=plans[i]["patient_id"], encounter_id=plans[i]["encounter_id"], care_plan_id=plan_ids[i],
    category_code=["OBS", "WOUND", "MOBILITY", "HYGIENE"][i % 4], description=f"Synthetic nursing task {i+1}",
    priority=["ROUTINE", "URGENT"][i % 2 and i % 3 == 0], status=["DUE", "DONE", "OVERDUE", "CANCELLED"][i % 4],
    due_at=when(-1, i * 15), assigned_to=pick(nurses, i + 1)["id"]) for i in range(N)])
table("M10", "nursing_handovers", [dict(
    patient_id=plans[i]["patient_id"], encounter_id=plans[i]["encounter_id"],
    sender_id=pick(nurses, i)["id"], receiver_id=pick(nurses, i + 1)["id"],
    situation="Synthetic SBAR situation", background="Synthetic background", assessment="Stable in demo scenario",
    recommendation="Continue care plan", outstanding_task_ids=[task_ids[i]],
    status=["SUBMITTED", "ACCEPTED", "REJECTED"][i % 3], submitted_at=when(-1, 60 * (i % 24))) for i in range(N)])

# M12 imaging requests (orders), bookings (schedules) and report versions
legacy = base["imaging_orders"]
modalities = [("XR", "X-ray", "X-ray"), ("US", "Ultrasound", "Ultrasound"), ("CT", "CT", "CT"), ("MR", "MRI", "MRI")]
req_rows = []
for i in range(N):
    if i < len(legacy):
        order = legacy[i]
        enc_id = consult_enc[order["consultation_id"]]
        mod = modalities[0]
    else:
        enc_id, order, mod = pick(clinical_encs, i, 7), None, modalities[i % 4]
    req_rows.append(dict(
        patient_id=enc_by_id[enc_id]["patient_id"], encounter_id=enc_id, imaging_order_id=order["id"] if order else None,
        requester_id=enc_by_id[enc_id]["doctor_id"], accession_number=f"SYN-ACC-{i+1:05}",
        procedure_code=f"SYN-IMG-{i % 20 + 1:03}", modality_code=mod[0], department_id=departments[mod[1]],
        priority=["ROUTINE", "URGENT"][i % 5 == 0], lifecycle_state="REPORTED"))
req_ids = table("M12", "imaging_requests", req_rows)
table("M12", "imaging_bookings", [dict(
    request_id=req_ids[i], department_id=req_rows[i]["department_id"], resource_ref=f"SYN-ROOM-{req_rows[i]['modality_code']}-1",
    starts_at=when(-10 + i % 10, 30 * (i % 16)), ends_at=when(-10 + i % 10, 30 * (i % 16) + 20),
    status="COMPLETED", booked_by=pick(people, i, 3)) for i in range(N)])
table("M12", "imaging_report_versions", [dict(
    request_id=req_ids[i], version_no=1, kind="ORIGINAL", status="VERIFIED",
    findings="Synthetic findings for demonstration.", impression="No reportable finding in this demo scenario.",
    critical_finding=False, author_id=pick(doctors, i)["id"], verified_by=pick(doctors, i + 1)["id"],
    authored_at=when(-10 + i % 10, 30 * (i % 16) + 60), notice=LEGAL) for i in range(N)])

# M14 theatre lists and cases
rooms = ["THEATRE-1", "THEATRE-2", "THEATRE-3", "THEATRE-4"]
list_ids = table("M14", "theatre_lists", [dict(
    room_code=rooms[i % 4], department_id=departments["Operating Theatre"], list_date=(ANCHOR + timedelta(days=i // 4 - 12)).date().isoformat(),
    session=["AM", "PM"][i % 2], lead_surgeon_id=pick(doctors, i)["id"], status="PUBLISHED") for i in range(N)])
table("M14", "m14_cases", [dict(
    patient_ref=patients[(i * 3) % N]["id"], encounter_id=pick(clinical_encs, i, 3), theatre_list_id=list_ids[i],
    procedure_code=f"SYN-PROC-{i % 25 + 1:03}", laterality=["LEFT", "RIGHT", "NA"][i % 3],
    surgeon_id=pick(doctors, i)["id"], priority=["ELECTIVE", "URGENT", "EMERGENCY"][i % 3],
    room_code=rooms[i % 4], state=["BOOKED", "READY", "IN_THEATRE", "RECOVERY", "COMPLETED"][i % 5],
    booked_by=pick(people, i, 5)) for i in range(N)])

# M15 donors and blood units
donor_ids = table("M15", "blood_donors", [dict(
    donor_ref=f"SYN-DONOR-{i+1:05}", display_name=f"Synthetic donor {i+1:03}", group_code=["O+", "A+", "B+", "AB+", "O-", "A-"][i % 6],
    eligibility_status=["ELIGIBLE", "DEFERRED"][i % 9 == 0], last_donation_on=(ANCHOR - timedelta(days=30 + i)).date().isoformat()) for i in range(N)])
donors = MODULES["M15"]["blood_donors"]
table("M15", "blood_units", [dict(
    unit_ref=f"SYN-UNIT-{i+1:05}", donor_id=donor_ids[i], product_code=["RBC", "FFP", "PLT"][i % 3],
    group_code=donors[i]["group_code"], collected_at=when(-30 + i % 25), received_at=when(-29 + i % 25),
    expires_at=when(5 + i % 30), state=["AVAILABLE", "RESERVED", "ISSUED", "QUARANTINED"][i % 4],
    storage_code=f"SYN-FRIDGE-{i % 3 + 1}", department_id=departments["Blood Bank"]) for i in range(N)])

# M17 specialty episodes
table("M17", "episodes", [dict(
    patient_ref=patients[i]["id"], encounter_id=pick(clinical_encs, i), department_id=dept_ids[i % 20],
    package_code=f"SYN-PKG-{['CARDIO', 'DIAB', 'ONC', 'RENAL', 'MATERNAL'][i % 5]}", episode_start=when(-90 + i % 60),
    status=["ACTIVE", "ACTIVE", "CLOSED", "TRANSFERRED"][i % 4], enrolled_by=pick(doctors, i)["id"]) for i in range(N)])

# M18 portal accounts, one per patient; login stays disabled
table("M18", "accounts", [dict(
    subject_ref=patients[i]["id"], username=f"portal.demo.{i+1:03}", email=patients[i]["email"],
    status=["ACTIVE", "INVITED", "SUSPENDED", "CLOSED"][i % 4 if i % 4 else 0], login_enabled=False,
    inviter_id=pick(people, i, 7), created_at=when(-40 + i % 30)) for i in range(N)])

# M20 payers, policies and coverages
payer_ids = table("M20", "payers", [dict(
    name=f"Synthetic Payer {i+1:03}", payer_type=["PRIVATE", "EMPLOYER", "MUTUAL", "GOVERNMENT_SCHEME"][i % 4],
    status=["ACTIVE", "SUSPENDED"][i % 10 == 9], created_by=pick(people, i)) for i in range(N)])
policy_ids = table("M20", "policies", [dict(
    payer_id=payer_ids[i], policy_ref=f"SYN-POL-{i+1:05}", plan_name=f"Synthetic plan {i % 5 + 1}",
    coverage_pct=f"{60 + (i % 5) * 10} ({NOTICE})", currency="XAF", valid_from="2026-01-01", valid_to="2026-12-31",
    status="ACTIVE", notice=LEGAL) for i in range(N)])
table("M20", "coverages", [dict(
    patient_ref=patients[i]["id"], policy_id=policy_ids[i], member_ref=f"SYN-MEM-{i+1:05}",
    holder_ref=patients[i]["id"], coverage_from="2026-01-01", status=["ACTIVE", "ACTIVE", "EXPIRED"][i % 3]) for i in range(N)])

# M21 suppliers and catalogue items (operations items, record_type SUPPLIER / CATALOGUE_ITEM)
supplier_ids = table("M21", "suppliers", [dict(
    module_id="M21", record_type="SUPPLIER", status=["ACTIVE", "ACTIVE", "UNDER_REVIEW"][i % 3],
    fields=dict(name=f"Synthetic Supplier {i+1:03} SARL", supplier_code=f"SYN-SUP-{i+1:04}",
                country_code="CM", email=f"supplier{i+1:03}@medicuria.example")) for i in range(N)])
cat_ids = table("M21", "catalogue_items", [dict(
    module_id="M21", record_type="CATALOGUE_ITEM", supplier_id=supplier_ids[i], status="ACTIVE",
    fields=dict(item_code=f"SYN-CAT-{i+1:04}", description=["Gloves, examination", "Gauze swab", "Syringe 5 mL",
                "Cannula 20G", "Bandage roll", "Specimen tube", "Face mask", "Alcohol swab", "Infusion set", "Sharps container"][i % 10],
                unit="box", unit_price_minor=500 + i * 25, currency="XAF")) for i in range(N)])

# M22 stock items and levels
stock_ids = table("M22", "stock_items", [dict(
    module_id="M22", record_type="STOCK_ITEM", catalogue_item_id=cat_ids[i], status="ACTIVE",
    fields=dict(sku=f"SYN-SKU-{i+1:04}", description=MODULES["M21"]["catalogue_items"][i]["fields"]["description"])) for i in range(N)])
stores = [departments[n] for n in ("Pharmacy Stores", "Inpatient Pharmacy", "Outpatient Pharmacy", "Medical Ward", "Operating Theatre")]
table("M22", "stock_balances", [dict(
    item_id=stock_ids[i], department_id=stores[i % 5], lot_code=f"SYN-LOT-{i+1:04}", bin_code=f"BIN-{i % 20 + 1:02}",
    on_hand=rng.randint(0, 400), reserved=rng.randint(0, 20), reorder_point=50, reorder_quantity=200, max_level=500) for i in range(N)])

# M23 asset register
table("M23", "assets", [dict(
    module_id="M23", record_type="ASSET", department_id=dept_ids[(i * 7) % N], supplier_id=supplier_ids[(i * 3) % N],
    status=["IN_SERVICE", "IN_SERVICE", "UNDER_MAINTENANCE", "RETIRED"][i % 4],
    fields=dict(asset_tag=f"SYN-ASSET-{i+1:05}", description=["Infusion pump", "Patient monitor", "Hospital bed",
                "Ultrasound unit", "Defibrillator", "Centrifuge", "Autoclave", "Wheelchair"][i % 8],
                serial_ref=f"SYN-SN-{i+1:06}", commissioned_on=(ANCHOR - timedelta(days=200 + i * 5)).date().isoformat())) for i in range(N)])

# M24 contracts, rosters, leave and attendance
table("M24", "contracts", [dict(
    staff_id=people[i], contract_version=1, employer_code="SYN-DEMO-HOSP", country_code="CM", currency="XAF",
    pay_basis=["MONTHLY", "HOURLY"][i % 2], base_amount=f"{250000 + i * 1000} ({LABEL})", department_id=dept_ids[i % N],
    status=["ACTIVE", "ACTIVE", "DRAFT", "ENDED"][i % 4], notice=LEGAL) for i in range(N)])
roster_ids = table("M24", "rosters", [dict(
    department_id=dept_ids[i], period_start=(ANCHOR + timedelta(days=-7 * (i % 4))).date().isoformat(),
    period_end=(ANCHOR + timedelta(days=-7 * (i % 4) + 6)).date().isoformat(), revision=1,
    status=["PUBLISHED", "DRAFT", "SUBMITTED"][i % 3], created_by=pick(people, i, 11)) for i in range(N)])
table("M24", "leave_requests", [dict(
    staff_id=people[i], leave_type=["ANNUAL", "SICK", "STUDY", "MATERNITY"][i % 4],
    from_date=(ANCHOR + timedelta(days=i % 40)).date().isoformat(), to_date=(ANCHOR + timedelta(days=i % 40 + 2)).date().isoformat(),
    days=3, status=["SUBMITTED", "APPROVED", "REJECTED", "CANCELLED"][i % 4], requested_by=people[i]) for i in range(N)])
table("M24", "attendance_records", [dict(
    staff_id=people[i], roster_id=roster_ids[i], work_date=(ANCHOR - timedelta(days=1 + i % 7)).date().isoformat(),
    clock_in=when(-1 - i % 7, -420), clock_out=when(-1 - i % 7, 60), source=["DEVICE", "IMPORT", "MANUAL"][i % 3],
    status="CAPTURED", captured_by=pick(people, i, 13)) for i in range(N)])

# M25 vehicles and drivers
table("M25", "vehicles", [dict(
    vehicle_ref=f"SYN-VEH-{i+1:03}", plate=f"SYN-{i+1:03}-DM", vehicle_type=["AMBULANCE", "VAN", "CAR"][i % 3],
    department_id=departments["Ambulance Dispatch"], status=["AVAILABLE", "ON_TRIP", "MAINTENANCE"][i % 3]) for i in range(N)])
table("M25", "drivers", [dict(
    staff_id=people[N - 1 - i], licence_ref=f"SYN-LIC-{i+1:05}", licence_class=["B", "C", "D"][i % 3],
    status=["ACTIVE", "ACTIVE", "SUSPENDED"][i % 3], department_id=departments["Ambulance Dispatch"]) for i in range(N)])

# M26 menus and diet orders
diets = ["REGULAR", "DIABETIC", "LOW_SODIUM", "RENAL", "SOFT", "CLEAR_FLUIDS"]
menu_ids = table("M26", "menus", [dict(
    menu_date=(ANCHOR + timedelta(days=i // 4 - 12)).date().isoformat(), meal_type=["BREAKFAST", "LUNCH", "DINNER", "SNACK"][i % 4],
    diet_category=diets[i % 6], items=[f"Synthetic dish {i % 12 + 1}", f"Synthetic side {i % 7 + 1}"],
    department_id=departments["Nutrition and Dietetics"], status="PUBLISHED", notice=NOTICE) for i in range(N)])
diet_rows = []
for i in range(N):
    enc_id = pick(clinical_encs, i)
    pat = enc_by_id[enc_id]["patient_id"]
    diet_rows.append(dict(
        patient_ref=pat, encounter_id=enc_id, menu_id=menu_ids[i], status=["ACTIVE", "ACTIVE", "EXPIRED", "CANCELLED"][i % 4],
        diet_category=diets[i % 6], texture=["NORMAL", "SOFT", "MINCED"][i % 3], excluded_allergens=sorted(set(patient_allergens[pat])),
        meal_timing="STANDARD", effective_from=when(-3), prescriber_id=enc_by_id[enc_id]["doctor_id"], notice=NOTICE))
table("M26", "dietary_orders", diet_rows)

# M27 mortuary cases: fictional decedents only, not linked to the 100 demo patients
table("M27", "mortuary_cases", [dict(
    decedent_ref=f"SYN-DECEDENT-{i+1:04}", originating_unit_ref=dept_ids[(i * 11) % N],
    intake_receiving_staff=pick(people, i, 17), state=["RECEIVED", "STORED", "RELEASE_REVIEW", "RELEASED"][i % 4],
    current_storage=f"SYN-M-{i % 24 + 1:02}", received_at=when(-30 + i % 28), notice=LEGAL) for i in range(N)])

# M28 metric definitions
table("M28", "metric_definitions", [dict(
    metric_key=f"demo.{['ops', 'clin', 'fin'][i % 3]}.metric_{i+1:03}", version_no=1,
    name_en=f"Synthetic metric {i+1:03}", name_fr=f"Indicateur synthétique {i+1:03}",
    domain=["OPERATIONS", "CLINICAL", "FINANCIAL"][i % 3], unit=["count", "percent", "minutes", "XAF"][i % 4],
    min_cell=5, effective_from="2026-01-01", status="DRAFT", created_by=pick(people, i), notice=NOTICE) for i in range(N)])

# M30 drug, lab-test and imaging catalogues and order sets (all DRAFT, never approved)
drug_names = ["Paracetamol", "Amoxicillin", "Metformin", "Amlodipine", "Omeprazole", "Ibuprofen", "Salbutamol",
              "Ceftriaxone", "Artemether-lumefantrine", "Ferrous sulfate"]
drug_ids = table("M30", "formulary_entries", [dict(
    entry_key=f"SYN-DRUG-{i+1:04}", version_no=1, product_code=f"SYN-PRD-{i+1:04}",
    generic_name=drug_names[i % 10], formulation=["TABLET", "CAPSULE", "INJECTION", "SYRUP"][i % 4],
    route=["oral", "oral", "intravenous", "oral"][i % 4], strength_text=f"placeholder strength ({NOTICE})",
    restrictions=NOTICE, status="DRAFT", approver_id=None, approved_at=None, notice=NOTICE) for i in range(N)])
lab_names = ["Complete blood count", "Glucose", "Creatinine", "Sodium", "Potassium", "Malaria smear", "Urinalysis",
             "Liver panel", "Lipid panel", "HbA1c"]
lab_ids = table("M30", "lab_test_catalogue", [dict(
    code=f"SYN-LAB-{i+1:04}", display_en=lab_names[i % 10], display_fr=lab_names[i % 10], specimen_type="Whole blood",
    reference_range_text=NOTICE, department_id=departments["Clinical Chemistry"], status="DRAFT", notice=NOTICE) for i in range(N)])
img_ids = table("M30", "imaging_catalogue", [dict(
    code=f"SYN-IMG-{i % 20 + 1:03}-{i // 20 + 1}", display_en=f"Synthetic {modalities[i % 4][2]} study {i+1}",
    modality_code=modalities[i % 4][0], department_id=departments[modalities[i % 4][1]], status="DRAFT", notice=NOTICE) for i in range(N)])
table("M30", "order_sets", [dict(
    code=f"SYN-OSET-{i+1:04}", title=f"Synthetic order set {i+1:03}", department_id=dept_ids[i % 20],
    drug_entry_ids=[drug_ids[i], drug_ids[(i + 1) % N]], lab_test_ids=[lab_ids[i]], imaging_ids=[img_ids[i]],
    status="DRAFT", approver_id=None, notice=NOTICE) for i in range(N)])

# M31 document templates (template_definitions)
table("M31", "template_definitions", [dict(
    module_id="M31", record_type="TEMPLATE", department_id=dept_ids[i % N], definition_version=1,
    title=f"Synthetic template {i+1:03}", kind=["LETTER", "LABEL", "REPORT", "FORM", "CERTIFICATE_DRAFT"][i % 5],
    language=["fr", "en"][i % 2], status="DRAFT", created_by=pick(people, i), notice=LEGAL) for i in range(N)])

# M33 staff accounts and role-to-permission mappings from the repository vocabulary
role_prefixes = {
    "Doctor": ["m14:read", "m17:", "m18:read", "m30:formulary_read", "clinical.note.read", "encounter.", "lab.order.cancel"],
    "Nurse": ["m14:checklist", "m14:recovery", "m15:bedside_verify", "m15:administer", "m26:order_read", "clinical.note.read", "safety.config.read"],
    "Pharmacist": ["pharmacy.", "medication.", "m30:formulary_read"],
    "Lab scientist": ["lab.", "m15:screen_review", "m15:read"],
    "Radiographer": ["m36:read", "m36:ingest"],
    "Theatre coordinator": ["m14:"],
    "Blood bank technologist": ["m15:"],
    "Portal administrator": ["m18:"],
    "Claims officer": ["m19:read", "m20:"],
    "Procurement officer": ["m21:", "m22:read"],
    "Storekeeper": ["m22:"],
    "Biomedical engineer": ["m23:", "m36:"],
    "HR officer": ["m24:"],
    "Transport dispatcher": ["m25:"],
    "Dietitian": ["m26:"],
    "Mortuary officer": ["m27:"],
    "Analyst": ["m28:read_", "m28:report_read", "m28:report_run"],
    "Content editor": ["m30:formulary_edit", "m30:package_author", "m30:package_read", "m30:terminology_read", "m31:create", "m31:read"],
    "Notification operator": ["m37:"],
    "Offline device manager": ["m38:"],
    "Fleet operator": ["m39:"],
    "Reliability engineer": ["m40:"],
}
role_permissions = []
for role, prefixes in role_prefixes.items():
    perms = sorted(p for p in VOCAB if any(p == x or (x.endswith((":", ".", "_")) and p.startswith(x)) for x in prefixes))
    assert perms, role
    role_permissions.append(dict(role=role, permissions=perms))
table("M33", "role_permissions", role_permissions)
roles = list(role_prefixes)
staff_rows = []
for i in range(N):
    person = people[i]
    role = "Doctor" if person.startswith("DEMO-DOCTORS") else "Nurse" if person.startswith("DEMO-STAFF") else roles[2 + i % (len(roles) - 2)]
    staff_rows.append(dict(person_ref=person, username=f"staff.demo.{i+1:03}", email=f"staff{i+1:03}@medicuria.example",
                           role=role, department_id=dept_ids[i % N], login_enabled=False,
                           status=["ACTIVE", "ACTIVE", "ACTIVE", "SUSPENDED"][i % 4]))
staff_ids = table("M33", "staff_accounts", staff_rows)

# M36 devices and readings
dev_ids = table("M36", "m36_devices", [dict(
    model_ref=["SYN-MON-A", "SYN-PUMP-B", "SYN-OXI-C", "SYN-BP-D"][i % 4], serial_ref=f"SYN-DEV-{i+1:05}",
    location_ref=dept_ids[(i * 3) % N], department_id=dept_ids[(i * 3) % N], firmware_ref="synthetic-1.0",
    state=["ACTIVE", "ACTIVE", "QUARANTINED", "RETIRED"][i % 4], last_seen_at=when(0, -i)) for i in range(N)])
table("M36", "m36_readings", [dict(
    device_id=dev_ids[i], patient_id=patients[i]["id"], observation_code=["HR", "SPO2", "SBP", "TEMP"][i % 4],
    value_num=[72, 97, 118, 36.8][i % 4] + i % 5, unit=["/min", "%", "mmHg", "Cel"][i % 4],
    device_time=when(0, -60 - i), received_at=when(0, -59 - i), status=["ACCEPTED", "ACCEPTED", "QUARANTINED"][i % 3],
    notice=NOTICE) for i in range(N)])

# M37 notifications
table("M37", "notification_jobs", [dict(
    recipient_ref=staff_ids[i], channel=["IN_APP", "SMS", "EMAIL"][i % 3],
    state=["SCHEDULED", "SENT", "DELIVERED", "ACKNOWLEDGED", "DEAD_LETTER"][i % 5],
    subject=f"Synthetic notification {i+1:03}", delivery_attempts=1 + i % 3, created_at=when(0, -30 * i)) for i in range(N)])

# M38 offline devices
table("M38", "devices", [dict(
    device_key=f"syn-tablet-{i+1:04}", label=f"Synthetic ward tablet {i+1:03}", bound_user=staff_ids[i],
    department_id=dept_ids[(i * 9) % N], status=["ACTIVE", "ACTIVE", "REVOKED"][i % 3], queue_limit=500,
    last_seq=i * 3, last_seen_at=when(0, -i * 7)) for i in range(N)])

# M39 tenants, facilities and cells (includes a second facility and cell)
tenant_ids = table("M39", "tenants", [dict(tenant_key="syn-demo-tenant", name="MEDICURIA Demo Tenant", region="cm-central", status="ACTIVE")])
annex = table("M39", "facilities", [
    dict(name="MEDICURIA Demonstration Hospital", baseline_facility_id=facility, city="Douala", tenant_id=tenant_ids[0]),
    dict(name="MEDICURIA Demonstration Annex", city="Yaoundé", tenant_id=tenant_ids[0], timezone="Africa/Douala", currency="XAF")])
fac_ids = [facility, annex[1]]
cell_ids = table("M39", "cells", [dict(
    facility_id=fac_ids[i % 2], tenant_id=tenant_ids[0], cell_key=f"syn-cell-{i+1:03}",
    environment=["PROD", "STAGING", "DR"][0 if i < 2 else i % 3], region="cm-central", tier="DEMO", capacity_units=10,
    state=["ACTIVE", "ACTIVE", "PROVISIONING", "DRAINING"][0 if i < 2 else i % 4]) for i in range(N)])
assert cell_ids[0] == CELL

# M40 backup records
table("M40", "backups", [dict(
    cell_id=cell_ids[i % N], facility_id=fac_ids[i % 2], kind=["FULL", "INCREMENTAL", "WAL_ARCHIVE"][i % 3],
    snapshot_id=f"syn-snap-{i+1:05}", database_ref=f"syn-db-{i % N + 1:03}", started_at=when(-i, -120),
    finished_at=when(-i, -100), wal_start=i * 1000, wal_end=i * 1000 + 999, size_bytes=1_000_000 + i * 4096,
    status=["VERIFIED", "COMPLETED", "FAILED"][i % 3]) for i in range(N)])

# ---------------------------------------------------------------- verification
REQUIRED = {
    "M07": ["allergy_intolerance_versions"], "M09": ["medication_dose_records"],
    "M10": ["nursing_care_plans", "nursing_tasks", "nursing_handovers"],
    "M12": ["imaging_requests", "imaging_bookings", "imaging_report_versions"], "M14": ["theatre_lists", "m14_cases"],
    "M15": ["blood_donors", "blood_units"], "M17": ["episodes"], "M18": ["accounts"],
    "M20": ["payers", "policies", "coverages"], "M21": ["suppliers", "catalogue_items"], "M22": ["stock_items", "stock_balances"],
    "M23": ["assets"], "M24": ["contracts", "rosters", "leave_requests", "attendance_records"], "M25": ["vehicles", "drivers"],
    "M26": ["menus", "dietary_orders"], "M27": ["mortuary_cases"], "M28": ["metric_definitions"],
    "M30": ["formulary_entries", "lab_test_catalogue", "imaging_catalogue", "order_sets"], "M31": ["template_definitions"],
    "M33": ["staff_accounts"], "M36": ["m36_devices", "m36_readings"], "M37": ["notification_jobs"], "M38": ["devices"],
    "M39": ["cells"], "M40": ["backups"],
}
NOTICE_TABLES = {("M09", "medication_dose_records"),("M26", "menus"), ("M26", "dietary_orders"),
                 ("M28", "metric_definitions"), ("M30", "formulary_entries"), ("M30", "lab_test_catalogue"),
                 ("M30", "imaging_catalogue"), ("M30", "order_sets"), ("M36", "m36_readings")}
LEGAL_TABLES = {("M12", "imaging_report_versions"), ("M20", "policies"), ("M24", "contracts"), ("M27", "mortuary_cases"),
                ("M31", "template_definitions")}

def verify():
    checks = []
    index = {}
    for rows in base.values():
        for row in rows:
            index[row["id"]] = row
    for row in v2["scenario_accounts"] + v2["scenarios"] + v2["scenario_records"]:
        index[row["id"]] = row
    for module, tables in MODULES.items():
        for name, rows in tables.items():
            for row in rows:
                assert row["id"] not in index, row["id"]
                assert row["synthetic_label"] == LABEL
                index[row["id"]] = row
    assert len(base["prescriptions"]) == N and len({r["consultation_id"] for r in base["prescriptions"]}) == N
    checks.append("M08 prescriptions = 100, one per consultation")
    for module, names in REQUIRED.items():
        for name in names:
            assert len(MODULES[module][name]) == N, (module, name, len(MODULES[module][name]))
    checks.append("every requested type has exactly 100 records")

    def refs(value):
        if isinstance(value, str) and value.startswith("DEMO-"):
            yield value
        elif isinstance(value, list):
            for item in value:
                yield from refs(item)
    linked = 0
    for module, tables in MODULES.items():
        for name, rows in tables.items():
            for row in rows:
                for key, value in row.items():
                    if key != "id" and (key.endswith(("_id", "_ids", "_ref", "_by", "_to", "_user", "_staff"))):
                        for target in refs(value):
                            assert target in index, (module, name, row["id"], key, target)
                            linked += 1
    checks.append(f"{linked} cross-record references resolve")
    for module, name in NOTICE_TABLES:
        assert all(row.get("notice") == NOTICE for row in MODULES[module][name]), (module, name)
    for module, name in LEGAL_TABLES:
        assert all(row.get("notice") == LEGAL for row in MODULES[module][name]), (module, name)
    checks.append("dose, rule and catalogue rows carry the not-for-clinical-use notice")
    for name in ("formulary_entries", "lab_test_catalogue", "imaging_catalogue", "order_sets"):
        assert all(row["status"] == "DRAFT" for row in MODULES["M30"][name])
    assert all(row["approver_id"] is None for row in MODULES["M30"]["formulary_entries"] + MODULES["M30"]["order_sets"])
    assert all(row["status"] == "DRAFT" for row in MODULES["M31"]["template_definitions"])
    checks.append("no catalogue, order set or template is approved")
    for row in MODULES["M09"]["medication_dose_records"]:
        order = index[row["prescription_id"]]
        assert order["route"] == row["route_code"] and order["ordered_at"] < row["occurred_at"]
    for row in MODULES["M12"]["imaging_report_versions"]:
        booking = MODULES["M12"]["imaging_bookings"][int(row["request_id"][-4:]) - 1]
        assert booking["request_id"] == row["request_id"] and booking["ends_at"] < row["authored_at"]
    for row in MODULES["M24"]["attendance_records"] + MODULES["M40"]["backups"]:
        start, end = (row.get("clock_in"), row.get("clock_out")) if "clock_in" in row else (row["started_at"], row["finished_at"])
        assert start < end
    for row in MODULES["M26"]["dietary_orders"]:
        allergens = {a["substance_display"] for a in MODULES["M07"]["allergy_intolerance_versions"]
                     if a["patient_id"] == row["patient_ref"] and a["clinical_status"] == "active" and a["category"] == "food"}
        assert set(row["excluded_allergens"]) == allergens
    checks.append("temporal order, route matching and allergen exclusions hold")
    vocab = set(VOCAB)
    mapping = {row["role"]: set(row["permissions"]) for row in MODULES["M33"]["role_permissions"]}
    assert all(perms <= vocab for perms in mapping.values())
    assert all(row["role"] in mapping and row["login_enabled"] is False for row in MODULES["M33"]["staff_accounts"])
    checks.append(f"{len(mapping)} roles map only to the {len(vocab)} repository permission strings")
    facilities = {row["facility_id"] for row in MODULES["M39"]["cells"]}
    assert len(facilities) == 2 and all(f in index for f in facilities)
    checks.append("cells span two facilities")
    assert all(row["login_enabled"] is False for row in MODULES["M18"]["accounts"])
    return checks

checks = verify()
module_counts = {m: {t: len(rows) for t, rows in tables.items()} for m, tables in sorted(MODULES.items())}
counts = dict(v2["manifest"]["counts"], module_records=sum(sum(t.values()) for t in module_counts.values()),
              prescriptions=len(base["prescriptions"]))
payload = dict(manifest=dict(dataset="medicuria-demo-v3", synthetic=True, label=LABEL, seed=SEED,
                             snapshot_at=ANCHOR.isoformat(), counts=counts, module_counts=module_counts),
               baseline=v2["baseline"], scenario_accounts=v2["scenario_accounts"], scenarios=v2["scenarios"],
               scenario_records=v2["scenario_records"], department_coverage=v2["department_coverage"],
               modules=dict(sorted(MODULES.items())))
text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"

def write(name, content):
    (ROOT / name).write_text(content, encoding="utf-8", newline="\n")

write("medicuria-demo-v3.json", text)
write("coverage-counts.json", json.dumps(dict(counts, modules=module_counts), indent=2) + "\n")
write("verification.json", json.dumps(dict(dataset="medicuria-demo-v3", passed=True, checks=checks,
                                           baseline_counts=v2["baseline"]["manifest"]["counts"],
                                           sha256=hashlib.sha256(text.encode("utf-8")).hexdigest()), indent=2) + "\n")
lines = ["", "## Native module fixtures (v3)", "", "| Module | Table | Records |", "| --- | --- | --- |"]
lines += [f"| {m} | {t} | {c} |" for m, tables in module_counts.items() for t, c in tables.items()]
lines += ["| M08 | baseline prescriptions | %d |" % len(base["prescriptions"])]
coverage_md = (ROOT / "COVERAGE.md").read_text(encoding="utf-8").split("\n## Native module fixtures (v3)")[0].rstrip("\n")
write("COVERAGE.md", coverage_md + "\n" + "\n".join(lines) + "\n")
print(json.dumps(dict(checks=checks, module_counts=module_counts), indent=1))
