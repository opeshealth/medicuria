"""Generate the MEDICURIA synthetic demo snapshot with Python 3."""
from collections import defaultdict
from datetime import datetime, timedelta, date
from pathlib import Path
import json
import sys

BASE = datetime.fromisoformat("2026-11-09T16:00:00+01:00")
DATA = defaultdict(list)
INDEX = {}

def add(table, **fields):
    row = dict(id=f"DEMO-{table.upper()}-{len(DATA[table])+1:04}", **fields)
    DATA[table].append(row)
    INDEX[row["id"]] = (table, row)
    return row["id"]

def stamp(moment, minutes=0):
    return (moment + timedelta(minutes=minutes)).isoformat()

hospital = add("facilities", name="MEDICURIA Demonstration Hospital", city="Douala",
               timezone="Africa/Douala", currency="XAF", synthetic=True)
groups = {
    "Clinical": "General Medicine|Emergency|Pediatrics|Cardiology|Endocrinology|Pulmonology|Neurology|Dermatology|Gastroenterology|Nephrology|Rheumatology|Infectious Diseases|Geriatrics|Oncology|Hematology|Psychiatry|Allergy Clinic|Pain Clinic|Occupational Medicine|Family Medicine",
    "Surgical": "General Surgery|Orthopedics|Urology|Ophthalmology|ENT|Neurosurgery|Plastic Surgery|Cardiothoracic Surgery|Vascular Surgery|Pediatric Surgery|Maxillofacial Surgery|Anesthesia|Preoperative Assessment|Day Surgery|Operating Theatre|Recovery Unit|Endoscopy|Dental Surgery|Trauma Surgery|Sterile Processing",
    "Inpatient and maternal": "Medical Ward|Surgical Ward|Pediatric Ward|Maternity Ward|Intensive Care|High Dependency Unit|Isolation Ward|Neonatal Unit|Labor and Delivery|Antenatal Clinic|Postnatal Clinic|Gynecology|Family Planning|Fertility Clinic|Breastfeeding Support|Observation Unit|Stroke Unit|Burn Unit|Palliative Care|Discharge Lounge",
    "Diagnostics and therapy": "Phlebotomy|Clinical Chemistry|Microbiology|Hematology Laboratory|Histopathology|Blood Bank|Molecular Diagnostics|Specimen Reception|X-ray|Ultrasound|CT|MRI|Mammography|Radiology Reporting|Physiotherapy|Occupational Therapy|Speech Therapy|Nutrition and Dietetics|Dialysis|Audiology",
    "Operations": "Registration|Appointments|Triage|Outpatient Pharmacy|Inpatient Pharmacy|Pharmacy Stores|Billing|Cashier|Insurance Claims|Medical Records|Patient Relations|Social Services|Ambulance Dispatch|Mortuary|Biomedical Engineering|Infection Prevention|Quality and Safety|IT and Interoperability|Procurement|Hospital Administration",
}
departments = {
    name: add("departments", facility_id=hospital, name=name, group=group)
    for group, names in groups.items() for name in names.split("|")
}
given = "Aline Mireille Nadège Clarisse Stéphanie Solange Prisca Esther Diane Carine Alain Cédric Lionel Serge Hervé Fabrice Boris Junior Yann Samuel".split()
surnames = "Tchoumi Ngassa Fotsing Nguimfack Mvondo Essomba Ngoe Ewane Nfor Tanyi".split()
doctor_departments = list(departments)[:20]
doctors = [
    add("doctors", name=f"Dr {name} {surnames[(i+4)%10]}",
        department_id=departments[doctor_departments[i]], facility_id=hospital)
    for i, name in enumerate(given)
]
nurses = [
    add("staff", name=f"{name} {surname}", role="nurse", facility_id=hospital)
    for name, surname in zip("Brigitte Chantal Rosine Gisèle Pascal Daniel".split(), surnames)
]
bed_ids = []
for ward in ("Medical Ward", "Surgical Ward", "Observation Unit"):
    for room_no in range(1, 5):
        room = add("rooms", department_id=departments[ward], label=f"{ward} {room_no:02}")
        for bed_no in range(1, 5):
            bed_ids.append(add("beds", room_id=room, label=f"Bed {bed_no}", operational_status="active"))
for index in range(100):
    number = index + 1
    name = f"{given[index%20]} {surnames[index//20]}"
    city, locality = [("Douala","Bonamoussadi"),("Yaoundé","Bastos"),("Bamenda","Nkwen"),
                      ("Buea","Molyko"),("Bafoussam","Tamja")][index%5]
    patient = add("patients", name=name, mrn=f"SYN-DEMO-{number:05}", facility_id=hospital,
                  date_of_birth=date(1952+(index*7)%72, index%12+1, index%27+1).isoformat(),
                  sex="female" if index%20<10 else "male", city=city, locality=locality,
                  language="fr" if index%3 else "en", email=f"patient{number}@medicuria.example",
                  phone=None, registered_at="2026-08-01T08:00:00+01:00")
    add("consents", patient_id=patient, scope="demo-care", status="recorded")
    if index%9 == 0:
        add("allergies", patient_id=patient, substance="Latex", reaction="Rash", status="active")
    for followup in range(2 if index<40 else 1):
        clinician_index = index%20
        ward_case = followup == 0 and 30 <= index < 60
        department = departments[doctor_departments[clinician_index]]
        doctor = doctors[clinician_index]
        active = followup == 0 and index < 8
        pending = followup == 1 and index >= 30
        arrival = BASE - timedelta(days=(0 if active else 3+index%17) + (30 if index<40 and not followup else 0),
                                   minutes=180+index*3)
        if pending:
            arrival = BASE + timedelta(days=1, minutes=index*10)
        state = ("booked" if index%2 else "cancelled") if pending else "arrived"
        appt = add("appointments", patient_id=patient, doctor_id=doctor, department_id=department,
                   scheduled_at=stamp(arrival), status=state)
        if pending:
            continue
        visit = add("encounters", patient_id=patient, appointment_id=appt, doctor_id=doctor,
                    department_id=department, type="inpatient" if ward_case else "outpatient",
                    status="waiting" if active else ("admitted" if ward_case and index>=54 else "completed"),
                    opened_at=stamp(arrival))
        add("check_ins", encounter_id=visit, checked_in_at=stamp(arrival), channel=["desk","kiosk","qr"][index%3])
        add("queue_tickets", encounter_id=visit, number=f"Q-{number:03}-{followup+1}",
            status="waiting" if active else "served", issued_at=stamp(arrival))
        add("triage", encounter_id=visit, nurse_id=nurses[index%6], at=stamp(arrival,8),
            priority="urgent" if ward_case else "routine")
        add("vitals", encounter_id=visit, at=stamp(arrival,8), temperature_c=round(36.5+(index%11)/10,1),
            pulse_bpm=68+index%28, systolic_mmhg=108+index%28, diastolic_mmhg=65+index%16,
            oxygen_saturation_pct=96+index%5)
        if active:
            continue
        reason, assessment, intervention = [
            ("Cough and nasal congestion","Acute respiratory symptoms","Symptom review and follow-up counseling"),
            ("Ankle pain after a fall","Ankle injury under evaluation","Supportive dressing and mobility review"),
            ("Fatigue","Fatigue under evaluation","Rest and follow-up counseling"),
            ("Headache","Headache under evaluation","Observation and symptom review"),
            ("Wound review","Healing superficial wound","Wound cleaning and dressing"),
        ][index%5]
        consult = add("consultations", encounter_id=visit, doctor_id=doctor, at=stamp(arrival,25),
                      chief_complaint=reason, assessment=assessment, status="signed")
        add("diagnoses", consultation_id=consult, display=assessment, status="working")
        add("treatments", encounter_id=visit, consultation_id=consult, display=intervention,
            at=stamp(arrival,40), status="completed")
        if index%3 == 0:
            order = add("lab_orders", consultation_id=consult, test="Complete blood count",
                        ordered_at=stamp(arrival,30), status="resulted")
            sample = add("specimens", lab_order_id=order, collected_at=stamp(arrival,42),
                         type="Whole blood", status="accepted")
            add("lab_results", specimen_id=sample, reported_at=stamp(arrival,110), analyte="Hemoglobin",
                value=round(11.8+(index%22)/10,1), unit="g/dL", status="final")
        if index%5 == 1:
            add("imaging_orders", consultation_id=consult, modality="X-ray", body_site="Ankle",
                ordered_at=stamp(arrival,30), status="reported", reported_at=stamp(arrival,105),
                report="Synthetic report. No acute fracture visible in this demo scenario.")
        if index%2 == 0:
            injectable = index%10 == 0 and ward_case
            rx = add("prescriptions", consultation_id=consult, ordered_at=stamp(arrival,32),
                     item="Synthetic injectable A" if injectable else "Synthetic oral item B",
                     route="intramuscular" if injectable else "oral", status="signed")
            add("dispensations", prescription_id=rx, department_id=departments["Inpatient Pharmacy" if ward_case else "Outpatient Pharmacy"],
                at=stamp(arrival,44), status="dispensed")
            if injectable:
                add("medication_administrations", prescription_id=rx, nurse_id=nurses[index%6],
                    at=stamp(arrival,95), route="intramuscular", status="given",
                    site="left deltoid", lot="DEMO-LOT-001")
        if ward_case:
            discharge_at = stamp(arrival, 24*60+120) if index<54 else None
            admission = add("admissions", encounter_id=visit, admitted_at=stamp(arrival,60),
                            status="discharged" if discharge_at else "admitted")
            bed = bed_ids[index-30]
            add("bed_assignments", admission_id=admission, bed_id=bed,
                started_at=stamp(arrival,65), ended_at=stamp(arrival,180) if index==30 else discharge_at)
            if index==30:
                add("bed_assignments", admission_id=admission, bed_id=bed_ids[32],
                    started_at=stamp(arrival,180), ended_at=discharge_at)
            if discharge_at:
                add("discharges", admission_id=admission, at=discharge_at, destination="home",
                    summary="Observation completed. Follow-up arranged through outpatient clinic.")
        total = 6000 + (15000 if ward_case else 0) + (index%4)*2500
        paid = total if index%4==0 else total//2 if index%4==1 else 0
        invoice = add("invoices", encounter_id=visit, currency="XAF", total=total, balance=total-paid,
                      issued_at=stamp(arrival,120), status="paid" if paid==total else "part_paid" if paid else "open")
        if paid:
            add("payments", invoice_id=invoice, amount=paid, currency="XAF",
                method="cash" if index%4==0 else "mobile_money", at=stamp(arrival,125))
        if index%7==0:
            add("referrals", consultation_id=consult, department_id=departments["Physiotherapy"],
                status="requested", at=stamp(arrival,119))

def verify():
    assert [len(DATA[t]) for t in ("patients","doctors","departments")] == [100,20,100]
    assert len(INDEX) == sum(map(len, DATA.values()))
    assert len({p["mrn"] for p in DATA["patients"]}) == 100
    assert len({p["name"] for p in DATA["patients"]}) == 100
    targets = dict(patient="patients", facility="facilities", department="departments", doctor="doctors",
                   nurse="staff", room="rooms", appointment="appointments", encounter="encounters",
                   consultation="consultations", lab_order="lab_orders", specimen="specimens",
                   prescription="prescriptions", bed="beds", admission="admissions", invoice="invoices")
    for _, row in INDEX.values():
        for key, value in row.items():
            if key.endswith("_id"):
                assert INDEX[value][0] == targets[key[:-3]], (key,value)
    reservations = defaultdict(list)
    for row in DATA["bed_assignments"]:
        admission = INDEX[row["admission_id"]][1]
        assert admission["admitted_at"] <= row["started_at"]
        if row["ended_at"] is None:
            assert admission["status"] == "admitted"
        reservations[row["bed_id"]].append((row["started_at"], row["ended_at"]))
    for periods in reservations.values():
        periods.sort()
        for start, end in periods:
            assert end is None or start < end
        for earlier, later in zip(periods, periods[1:]):
            assert earlier[1] and earlier[1] <= later[0]
    for admission in DATA["admissions"]:
        assignments = sorted((row for row in DATA["bed_assignments"]
                              if row["admission_id"] == admission["id"]),
                             key=lambda row: row["started_at"])
        for previous, current in zip(assignments, assignments[1:]):
            assert previous["ended_at"] == current["started_at"]
        discharge = [row for row in DATA["discharges"] if row["admission_id"] == admission["id"]]
        assert len(discharge) == int(admission["status"] == "discharged")
        assert assignments[-1]["ended_at"] == (discharge[0]["at"] if discharge else None)
    payments = defaultdict(int)
    for payment in DATA["payments"]:
        payments[payment["invoice_id"]] += payment["amount"]
    for invoice in DATA["invoices"]:
        assert invoice["total"] - payments[invoice["id"]] == invoice["balance"]
    for result in DATA["lab_results"]:
        specimen = INDEX[result["specimen_id"]][1]
        assert INDEX[specimen["lab_order_id"]][1]["ordered_at"] < specimen["collected_at"] < result["reported_at"]
    for event in DATA["medication_administrations"]:
        prescription = INDEX[event["prescription_id"]][1]
        assert prescription["route"] == event["route"]
        assert prescription["ordered_at"] < event["at"]

if __name__ == "__main__":
    verify()
    manifest = dict(dataset="medicuria-demo-v1", synthetic=True, snapshot_at=BASE.isoformat(),
                    counts={table: len(rows) for table, rows in DATA.items()})
    output = Path(sys.argv[1]) if len(sys.argv)>1 else Path("medicuria-demo.json")
    output.write_text(json.dumps(dict(manifest=manifest, records=DATA), ensure_ascii=False, indent=2)+"\n",
                      encoding="utf-8", newline="\n")
    print(json.dumps(manifest, indent=2))
