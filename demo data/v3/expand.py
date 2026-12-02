"""Build the hospital-wide extension from the verified v1 snapshot."""
import json
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
base = json.loads((ROOT / "medicuria-demo.json").read_text(encoding="utf-8"))
records = base["records"]
departments = {row["name"]: row["id"] for row in records["departments"]}
patients = records["patients"]
accounts_rows = []
cases = []
events = []
accounts = {}
encounters = {row["patient_id"]: row["id"] for row in reversed(records["encounters"])}
matrix = {row["id"]: {"department": row["name"], "scenario_ids": [], "record_types": set(), "roles": set()}
          for row in records["departments"]}
anchor = datetime.fromisoformat(base["manifest"]["snapshot_at"])
names = ["Ariane Ebanda", "Lucien Talla", "Josiane Meka", "Patrick Neba", "Blandine Kotto",
         "Denis Fongang", "Claudine Muna", "Éric Nana", "Pauline Mbarga", "Julien Tabe"]

def actor(role, department):
    key = role, department
    if key not in accounts:
        number = len(accounts_rows) + 1
        account_id = f"DEMO-ACCOUNT-{number:03}"
        accounts[key] = account_id
        accounts_rows.append(dict(id=account_id, role=role, department_id=departments[department],
                          display_name=f"{names[(number-1)%len(names)]} · {role}", username=f"demo.user.{number:03}",
                          email=f"user{number:03}@medicuria.example", login_enabled=False))
    return accounts[key]

def scenario(title, patient_no, spec):
    case_id = f"DEMO-CASE-{len(cases)+1:03}"
    patient_id = patients[patient_no-1]["id"] if patient_no else None
    case = dict(id=case_id, title=title, patient_id=patient_id,
                reference_encounter_id=encounters[patient_id] if patient_id else None,
                context="standalone walkthrough; reference chart is for navigation",
                event_ids=[])
    cases.append(case)
    previous = None
    for sequence, line in enumerate(spec.strip().splitlines(), 1):
        department, role, kind, state, detail = line.strip().split("|")
        event_id = f"DEMO-RECORD-{len(events)+1:04}"
        events.append(dict(id=event_id, scenario_id=case_id, patient_id=patient_id,
                           department_id=departments[department], actor_id=actor(role, department),
                           record_type=kind, status=state, display=detail, predecessor_id=previous,
                           occurred_at=(anchor-timedelta(hours=12, minutes=-sequence*5)).isoformat()))
        previous = event_id
        case["event_ids"].append(event_id)
        coverage = matrix[departments[department]]
        if case_id not in coverage["scenario_ids"]:
            coverage["scenario_ids"].append(case_id)
        coverage["roles"].add(role)
        coverage["record_types"].add(kind)

scenario("Emergency arrival, trauma surgery and critical care", 31, """
Ambulance Dispatch|Dispatcher|Dispatch ticket|closed|Ambulance dispatched from Bonamoussadi
Emergency|Emergency physician|Emergency assessment|signed|Fall with leg injury
Triage|Triage nurse|Acuity assessment|recorded|High priority trauma queue
Trauma Surgery|Trauma surgeon|Trauma activation|closed|Trauma team attended
CT|CT technologist|CT acquisition|completed|Trauma study DEMO-CT-031
Radiology Reporting|Radiologist|Radiology report|final|Trauma report delivered to surgical team
Orthopedics|Orthopedic surgeon|Fracture assessment|signed|Right leg injury reviewed
Preoperative Assessment|Pre-op nurse|Preoperative checklist|complete|Identity and consent verified
Sterile Processing|Sterile processing technician|Sterilization cycle|released|Instrument set DEMO-SET-01 released
Anesthesia|Anesthesiologist|Anesthesia record|signed|Perioperative monitoring documented
Operating Theatre|Theatre nurse|Surgical safety checklist|complete|Sign-in, time-out and sign-out recorded
General Surgery|Surgeon|Operative note|signed|Trauma wound reviewed in theatre
Recovery Unit|Recovery nurse|Recovery scorecard|complete|Handover signed
Intensive Care|Intensivist|Critical care progress note|signed|Postoperative observation
High Dependency Unit|HDU nurse|Step-down handover|accepted|Handover from critical care
Surgical Ward|Ward nurse|Postoperative nursing note|signed|Dressing reviewed
Physiotherapy|Physiotherapist|Mobility assessment|complete|Walking aid training documented
Discharge Lounge|Discharge coordinator|Discharge readiness checklist|complete|Escort and follow-up confirmed
""")
scenario("Maternal journey and newborn registration", 35, """
Antenatal Clinic|Midwife|Antenatal assessment|signed|Birth plan and review completed
Ultrasound|Sonographer|Obstetric scan|reported|Synthetic obstetric study linked to maternal chart
Labor and Delivery|Delivery midwife|Delivery record|signed|Singleton birth recorded for maternal demo chart
Maternity Ward|Maternity nurse|Postpartum observation|recorded|Mother reviewed on ward
Neonatal Unit|Neonatal nurse|Newborn observation|recorded|Newborn identity pending registration
Registration|Registrar|Mother-newborn linkage request|pending|Create newborn identity during walkthrough
Breastfeeding Support|Lactation counselor|Feeding support note|signed|Feeding support documented
Postnatal Clinic|Postnatal nurse|Postnatal follow-up|booked|Follow-up scheduled
""")
scenario("Specimen rejection, repeat collection and blood bank exception", 55, """
Phlebotomy|Phlebotomist|Specimen collection|collected|Tube DEMO-SAMPLE-A collected
Specimen Reception|Accession clerk|Specimen rejection|rejected|Label mismatch on DEMO-SAMPLE-A
Phlebotomy|Phlebotomist|Repeat collection|collected|Tube DEMO-SAMPLE-B collected
Hematology Laboratory|Lab scientist|Hematology panel|verified|Repeat sample accepted
Clinical Chemistry|Lab scientist|Chemistry result|verified|Result released to requesting team
Microbiology|Microbiologist|Culture result|preliminary|Final review pending
Molecular Diagnostics|Molecular scientist|Molecular assay|invalid|Control failure, repeat queued
Hematology|Hematologist|Transfusion review|signed|Crossmatch review requested
Blood Bank|Blood bank technologist|Compatibility check|failed|Unit DEMO-BLOOD-02 quarantined
Quality and Safety|Quality officer|Patient safety incident|under_review|Specimen mislabeling investigation
""")
scenario("Hospital supply and medication controls", None, """
Procurement|Procurement officer|Purchase order|approved|Medical consumables order DEMO-PO-017
Pharmacy Stores|Storekeeper|Goods receipt|received|Lot DEMO-MED-017 received
Pharmacy Stores|Inventory controller|Stock adjustment|pending_approval|One damaged carton isolated
Inpatient Pharmacy|Clinical pharmacist|Formulary review|approved|Demo item approved for ward stock
Outpatient Pharmacy|Dispensing technician|Dispensing exception|held|Prescription clarification requested
Biomedical Engineering|Biomedical technician|Maintenance work order|open|Infusion pump DEMO-PUMP-03 removed from service
Hospital Administration|Hospital administrator|Cost center approval|approved|Supply costs assigned to pharmacy
""")
scenario("Claims, records access and integration", 32, """
Appointments|Scheduling clerk|Appointment change|rescheduled|Outpatient follow-up moved
Billing|Billing clerk|Charge review|approved|Outpatient imaging charge verified
Cashier|Cashier|Refund request|pending_approval|Duplicate receipt flagged
Insurance Claims|Claims officer|Insurance eligibility|verified|Synthetic coverage response
Insurance Claims|Payer reviewer|Claim adjudication|denied|Missing supporting documentation
Insurance Claims|Claims officer|Claim correction|queued|Supporting report attached for resubmission
Medical Records|Records officer|Chart amendment request|under_review|Patient requests demographic correction
Patient Relations|Patient liaison|Complaint ticket|open|Billing clarification requested
Social Services|Social worker|Financial assistance review|pending|Review for fee support
IT and Interoperability|Interface operator|Outbound exchange|retry_queued|Synthetic endpoint unavailable
IT and Interoperability|Security auditor|Access audit event|denied|Cross-cell record request blocked in scenario
""")
scenario("Isolation, end-of-life and mortuary release review", 76, """
Infectious Diseases|Infectious disease physician|Isolation order|active|Precautions reviewed
Isolation Ward|Isolation nurse|Isolation observation|recorded|Room assignment recorded
Infection Prevention|IPC officer|Exposure investigation|open|Contact investigation started
Palliative Care|Palliative clinician|Goals-of-care note|signed|Care goals discussed with fictional family
Medical Ward|Ward physician|Death record|signed|Synthetic inpatient death event
Mortuary|Mortuary attendant|Mortuary intake|accepted|Identity and custody recorded
Mortuary|Mortuary officer|Custody transfer|recorded|Transfer to storage slot DEMO-M-03
Mortuary|Release approver|Release authorization|held|Family verification pending
""")
# Standalone service scenarios provide a distinct record type for every remaining unit.
catalog = """General Medicine|General practitioner|Chronic care review|signed|Blood pressure follow-up documented
Pediatrics|Pediatrician|Growth assessment|signed|Pediatric growth chart review
Cardiology|Cardiologist|ECG interpretation|signed|Synthetic ECG reviewed
Endocrinology|Endocrinologist|Diabetes review|signed|Glucose diary reviewed
Pulmonology|Pulmonologist|Spirometry study|complete|Synthetic spirometry captured
Neurology|Neurologist|Neurology assessment|signed|Headache review documented
Dermatology|Dermatologist|Skin assessment|signed|Dermatitis follow-up
Gastroenterology|Gastroenterologist|GI consultation|signed|Digestive symptoms reviewed
Nephrology|Nephrologist|Renal review|signed|Renal follow-up requested
Rheumatology|Rheumatologist|Joint examination|signed|Mobility and joint assessment
Geriatrics|Geriatrician|Falls risk assessment|complete|Home support discussed
Oncology|Oncologist|Tumor board decision|signed|Multidisciplinary review recorded
Psychiatry|Psychiatrist|Restricted assessment|signed|Restricted chart section used
Allergy Clinic|Allergist|Allergy reconciliation|signed|Latex sensitivity reviewed
Pain Clinic|Pain specialist|Pain reassessment|signed|Follow-up pain score recorded
Occupational Medicine|Occupational physician|Fitness assessment|signed|Workplace assessment reviewed
Family Medicine|Family physician|Preventive visit|signed|Screening recall planned
Urology|Urologist|Urology procedure request|booked|Follow-up investigation scheduled
Ophthalmology|Ophthalmologist|Visual acuity exam|complete|Vision screen recorded
ENT|ENT specialist|Otoscopy note|signed|Ear assessment recorded
Neurosurgery|Neurosurgeon|Surgical consult|signed|Specialist review completed
Plastic Surgery|Plastic surgeon|Reconstruction plan|draft|Wound reconstruction review
Cardiothoracic Surgery|Cardiothoracic surgeon|Surgical referral review|accepted|Cardiothoracic team accepted referral
Vascular Surgery|Vascular surgeon|Vascular examination|signed|Limb perfusion assessment documented
Pediatric Surgery|Pediatric surgeon|Pediatric procedure consent|pending|Guardian consent needed
Maxillofacial Surgery|Maxillofacial surgeon|Facial trauma review|signed|Specialist follow-up recorded
Day Surgery|Day surgery nurse|Same-day discharge checklist|complete|Escort confirmed
Endoscopy|Endoscopy nurse|Endoscopy booking|cancelled|Preparation incomplete
Dental Surgery|Dentist|Dental chart|signed|Dental assessment recorded
Pediatric Ward|Pediatric nurse|Pediatric handover|accepted|Family contact documented
Gynecology|Gynecologist|Gynecology assessment|signed|Outpatient review recorded
Family Planning|Family planning counselor|Counseling record|complete|Follow-up requested
Fertility Clinic|Fertility specialist|Fertility workup plan|draft|Initial visit reviewed
Observation Unit|Observation nurse|Observation note|active|Repeat assessment pending
Stroke Unit|Stroke nurse|Stroke rehabilitation handover|accepted|Therapy handover documented
Burn Unit|Burn nurse|Wound chart|signed|Dressing review documented
Histopathology|Pathologist|Pathology report|amended|Synthetic report correction recorded
X-ray|Radiographer|Radiograph acquisition|complete|Synthetic ankle acquisition
MRI|MRI technologist|MRI safety screening|held|Implant clearance pending
Mammography|Mammographer|Screening recall|booked|Recall appointment scheduled
Occupational Therapy|Occupational therapist|Daily living assessment|complete|Self-care task assessment
Speech Therapy|Speech therapist|Speech evaluation|signed|Communication review documented
Nutrition and Dietetics|Dietitian|Nutrition care plan|active|Meal preferences and intake recorded
Dialysis|Dialysis nurse|Dialysis session record|complete|Session monitoring captured
Audiology|Audiologist|Audiogram|complete|Hearing test results recorded"""
young_patient = max(range(1,101), key=lambda i: patients[i-1]["date_of_birth"])
for index, line in enumerate(catalog.splitlines()):
    dept = line.split("|", 1)[0]
    patient = young_patient if dept in ("Pediatrics", "Pediatric Ward", "Pediatric Surgery") else 61 + index % 15
    scenario(dept + " service example", patient, line)

scenario("Identity and application permissions", None, """
IT and Interoperability|Identity administrator|Account lifecycle event|suspended|Former staff account disabled
IT and Interoperability|Integration service account|Token exchange event|denied|Expired integration credential
Hospital Administration|Facility manager|Delegated approval|active|Finance approval limited to demo facility
Patient Relations|Patient portal user|Portal access request|accepted|Fictional patient portal enrollment
Patient Relations|Guardian proxy|Proxy access request|pending|Awaiting fictional guardian verification
Quality and Safety|Read-only auditor|Audit export request|approved|Access report scoped to demo facility
""")

scenario("Facilities, workforce and finance operations", None, """
Hospital Administration|HR officer|Staff onboarding|approved|New support worker credential review
Hospital Administration|Roster coordinator|Shift assignment|published|Night ward roster issued
Hospital Administration|Payroll officer|Payroll batch|draft|Demo staff payroll review
Hospital Administration|Accountant|Journal entry|posted|Reconciled demo procurement expense
Hospital Administration|Facilities technician|Utility service ticket|open|Backup power inspection scheduled
Sterile Processing|Environmental services lead|Cleaning checklist|verified|Theatre turnover completed
Medical Ward|Laundry attendant|Linen issue|fulfilled|Ward linen delivery recorded
Nutrition and Dietetics|Kitchen supervisor|Meal production batch|dispatched|Ward meal trays dispatched
Patient Relations|Security officer|Visitor pass|expired|Demo visitor departure recorded
Procurement|Vendor manager|Supplier assessment|approved|Synthetic supplier review completed
Quality and Safety|Reporting analyst|Operational report|published|Demo occupancy and throughput report issued
""")

assert all(unit["scenario_ids"] for unit in matrix.values()), [u["department"] for u in matrix.values() if not u["scenario_ids"]]
actor_ids = {row["id"] for row in accounts_rows}
event_index = {row["id"]: row for row in events}
assert len(event_index) == len(events)
for case in cases:
    previous = None
    for event_id in case["event_ids"]:
        event = event_index[event_id]
        assert event["scenario_id"] == case["id"]
        assert event["actor_id"] in actor_ids
        assert event["predecessor_id"] == previous
        if previous:
            assert event_index[previous]["occurred_at"] < event["occurred_at"]
        previous = event_id
coverage = [{**unit, "department_id": dept, "roles": sorted(unit["roles"]),
             "record_types": sorted(unit["record_types"])} for dept, unit in matrix.items()]
counts = dict(departments=len(coverage), scenario_roles=len({row["role"] for row in accounts_rows}),
              scenario_accounts=len(accounts_rows), scenario_record_types=len({row["record_type"] for row in events}),
              scenarios=len(cases), scenario_records=len(events))
payload = dict(manifest=dict(dataset="medicuria-demo-v2", synthetic=True, counts=counts),
               baseline=base, scenario_accounts=accounts_rows, scenarios=cases, scenario_records=events,
               department_coverage=coverage)
(ROOT/"medicuria-demo-v2.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2)+"\n", encoding="utf-8", newline="\n")
lines = ["# Hospital coverage", "", "| Department | Scenarios | Roles | Record types |",
         "| --- | --- | --- | --- |"]
for unit in coverage:
    lines.append("| " + " | ".join([unit["department"], ", ".join(unit["scenario_ids"]),
                                   ", ".join(unit["roles"]), ", ".join(unit["record_types"])]) + " |")
(ROOT/"COVERAGE.md").write_text("\n".join(lines)+"\n", encoding="utf-8", newline="\n")
print(json.dumps(counts, indent=2))
