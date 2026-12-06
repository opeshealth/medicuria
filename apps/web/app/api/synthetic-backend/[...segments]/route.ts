import { NextRequest, NextResponse } from "next/server";
import { demoLoginEnabled } from "../../../../lib/demo-login.mjs";

const now = () => new Date();
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const minsFromNow = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
const today = () => new Date().toISOString().slice(0, 10);

const PATIENTS = [
  { id: "11111111-1111-4111-8111-111111111101", mrn: "MED-2026-0142", fullName: "Moussa Diop", givenName: "Moussa", familyName: "Diop", sex: "M", dateOfBirth: "1978-04-12" },
  { id: "11111111-1111-4111-8111-111111111102", mrn: "MED-2026-0189", fullName: "Aminata Fall", givenName: "Aminata", familyName: "Fall", sex: "F", dateOfBirth: "1991-09-23" },
  { id: "11111111-1111-4111-8111-111111111103", mrn: "MED-2026-0204", fullName: "Kofi Boateng", givenName: "Kofi", familyName: "Boateng", sex: "M", dateOfBirth: "1964-11-02" },
  { id: "11111111-1111-4111-8111-111111111104", mrn: "MED-2026-0217", fullName: "Fatou Ndiaye", givenName: "Fatou", familyName: "Ndiaye", sex: "F", dateOfBirth: "2018-02-15" },
];

function respond(service: string, subpath: string, _req: NextRequest) {
  // Facility settings / profile
  if (subpath.includes("facility/settings") || subpath.includes("settings")) {
    return {
      configured: true,
      timeZone: "Africa/Dakar",
      facilityName: "Hôpital Central Medicuria",
      currency: "XOF",
      codes: [],
    };
  }

  // Clinical security session capabilities
  if (subpath.includes("security/session")) {
    return {
      capabilities: [
        "patient:read", "patient:search", "patient:register", "triage:read", "triage:write", "triage:sign",
        "encounter.read", "encounter.write", "bed:read", "bed:write", "clinical_note:read", "clinical_note:write",
        "observation:read", "observation:write", "allergy:read", "allergy:write", "medication:read", "medication:prescribe",
        "mar:read", "mar:administer", "nursing:read", "nursing:write", "lab:read", "imaging:read", "pharmacy:read",
      ],
    };
  }

  // Beds / Ward Occupancy / Census / Board / Encounters
  if (subpath.includes("occupancy") || subpath.includes("census")) {
    return {
      asOf: now().toISOString(),
      totalBeds: 48,
      occupiedBeds: 34,
      availableBeds: 12,
      cleaningBeds: 2,
      wards: [
        { id: "ward-med-a", wardId: "ward-med-a", ward: "MED-A", name: "Internal Medicine A", code: "MED-A", bedsInService: 19, bedsOutOfService: 1, occupied: 16, free: 3, totalBeds: 20, occupiedBeds: 16, availableBeds: 3, cleaningBeds: 1 },
        { id: "ward-peds", wardId: "ward-peds", ward: "PEDS", name: "Pediatrics Ward", code: "PEDS", bedsInService: 14, bedsOutOfService: 0, occupied: 9, free: 5, totalBeds: 14, occupiedBeds: 9, availableBeds: 5, cleaningBeds: 0 },
        { id: "ward-mat", wardId: "ward-mat", ward: "MAT", name: "Maternity & OB", code: "MAT", bedsInService: 13, bedsOutOfService: 1, occupied: 9, free: 4, totalBeds: 14, occupiedBeds: 9, availableBeds: 4, cleaningBeds: 1 },
      ],
    };
  }
  if (subpath.includes("throughput")) {
    return { admissions: 7, discharges: 5, transfers: 2, periodDays: 1 };
  }
  if (subpath.includes("encounter-worklist") || subpath.includes("encounters")) {
    return {
      items: [
        { id: "22222222-2222-4222-8222-222222222201", encounterId: "22222222-2222-4222-8222-222222222201", patientId: PATIENTS[0].id, patientName: PATIENTS[0].fullName, mrn: PATIENTS[0].mrn, wardId: "ward-med-a", wardName: "Internal Medicine A", bedCode: "A-01", status: "IN_PROGRESS", admittedAt: minsAgo(320) },
        { id: "22222222-2222-4222-8222-222222222202", encounterId: "22222222-2222-4222-8222-222222222202", patientId: PATIENTS[1].id, patientName: PATIENTS[1].fullName, mrn: PATIENTS[1].mrn, wardId: "ward-mat", wardName: "Maternity & OB", bedCode: "M-02", status: "IN_PROGRESS", admittedAt: minsAgo(145) },
        { id: "22222222-2222-4222-8222-222222222203", encounterId: "22222222-2222-4222-8222-222222222203", patientId: PATIENTS[2].id, patientName: PATIENTS[2].fullName, mrn: PATIENTS[2].mrn, wardId: "ward-med-a", wardName: "Internal Medicine A", bedCode: "A-03", status: "IN_PROGRESS", admittedAt: minsAgo(600) },
      ],
      total: 3,
    };
  }
  if (subpath.includes("board/")) {
    const isPeds = subpath.includes("ward-peds");
    const isMat = subpath.includes("ward-mat");
    const wardId = isPeds ? "ward-peds" : isMat ? "ward-mat" : "ward-med-a";
    const wardName = isPeds ? "Pediatrics Ward" : isMat ? "Maternity & OB" : "Internal Medicine A";
    const beds = isPeds
      ? [
          { id: "bed-p01", bedId: "bed-p01", bed: "P-01", code: "P-01", status: "IN_SERVICE", revision: 2, assignmentId: "asg-p01", patientId: PATIENTS[3].id, patientName: PATIENTS[3].fullName, encounterId: "22222222-2222-4222-8222-222222222204", assignedAt: minsAgo(210) },
          { id: "bed-p02", bedId: "bed-p02", bed: "P-02", code: "P-02", status: "IN_SERVICE", revision: 1, assignmentId: null, patientId: null, encounterId: null, assignedAt: null },
        ]
      : isMat
        ? [
            { id: "bed-m02", bedId: "bed-m02", bed: "M-02", code: "M-02", status: "IN_SERVICE", revision: 3, assignmentId: "asg-m02", patientId: PATIENTS[1].id, patientName: PATIENTS[1].fullName, encounterId: "22222222-2222-4222-8222-222222222202", assignedAt: minsAgo(145) },
            { id: "bed-m03", bedId: "bed-m03", bed: "M-03", code: "M-03", status: "IN_SERVICE", revision: 1, assignmentId: null, patientId: null, encounterId: null, assignedAt: null },
            { id: "bed-m04", bedId: "bed-m04", bed: "M-04", code: "M-04", status: "OUT_OF_SERVICE", revision: 4, assignmentId: null, patientId: null, encounterId: null, assignedAt: null },
          ]
        : [
            { id: "bed-a01", bedId: "bed-a01", bed: "A-01", code: "A-01", status: "IN_SERVICE", revision: 5, assignmentId: "asg-a01", patientId: PATIENTS[0].id, patientName: PATIENTS[0].fullName, encounterId: "22222222-2222-4222-8222-222222222201", assignedAt: minsAgo(320) },
            { id: "bed-a02", bedId: "bed-a02", bed: "A-02", code: "A-02", status: "IN_SERVICE", revision: 1, assignmentId: null, patientId: null, encounterId: null, assignedAt: null },
            { id: "bed-a03", bedId: "bed-a03", bed: "A-03", code: "A-03", status: "IN_SERVICE", revision: 3, assignmentId: "asg-a03", patientId: PATIENTS[2].id, patientName: PATIENTS[2].fullName, encounterId: "22222222-2222-4222-8222-222222222203", assignedAt: minsAgo(600) },
            { id: "bed-a04", bedId: "bed-a04", bed: "A-04", code: "A-04", status: "OUT_OF_SERVICE", revision: 2, assignmentId: null, patientId: null, encounterId: null, assignedAt: null },
          ];
    return { wardId, wardName, beds };
  }

  // Lab critical & worklist
  if (subpath.includes("critical/open")) {
    return {
      notifications: [
        { id: "lab-crit-1", patientId: PATIENTS[0].id, patientName: PATIENTS[0].fullName, testName: "Serum Potassium (K+)", analyte: "Potassium", value: "6.4", unit: "mmol/L", flag: "CRITICAL_HIGH", reportedAt: minsAgo(18), status: "OPEN" },
      ],
      total: 1,
    };
  }
  if (service === "clinical" && subpath.includes("worklist") || subpath.includes("lab") && subpath.includes("worklist")) {
    return {
      specimens: [
        { id: "spec-1", specimenId: "LAB-2026-441", patientId: PATIENTS[0].id, patientName: PATIENTS[0].fullName, panel: "Basic Metabolic Panel", priority: "STAT", status: "IN_PROGRESS", collectedAt: minsAgo(45) },
        { id: "spec-2", specimenId: "LAB-2026-442", patientId: PATIENTS[3].id, patientName: PATIENTS[3].fullName, panel: "Malaria RDT + CBC", priority: "URGENT", status: "RECEIVED", collectedAt: minsAgo(22) },
      ],
      total: 2,
    };
  }

  // Dose administration / MAR
  if (subpath.includes("dose") || subpath.includes("mar")) {
    return {
      items: [
        { id: "dose-1", patientId: PATIENTS[0].id, patientName: PATIENTS[0].fullName, medicationName: "Ceftriaxone 1g IV", dose: "1 g", route: "IV", scheduledAt: minsAgo(15), status: "OVERDUE" },
        { id: "dose-2", patientId: PATIENTS[1].id, patientName: PATIENTS[1].fullName, medicationName: "Oxytocin 10 IU", dose: "10 IU", route: "IM", scheduledAt: minsFromNow(20), status: "DUE" },
        { id: "dose-3", patientId: PATIENTS[2].id, patientName: PATIENTS[2].fullName, medicationName: "Amlodipine 5mg PO", dose: "5 mg", route: "PO", scheduledAt: minsFromNow(45), status: "DUE" },
      ],
      total: 3,
    };
  }

  // Nursing tasks & handovers
  if (subpath.includes("my-tasks") || subpath.includes("tasks-to-verify") || subpath.includes("/tasks")) {
    return {
      tasks: [
        { id: "task-1", patientId: PATIENTS[0].id, patientName: PATIENTS[0].fullName, title: "Repeat vitals & ECG monitoring", category: "OBSERVATION", dueAt: minsFromNow(15), priority: "HIGH", status: "OPEN" },
        { id: "task-2", patientId: PATIENTS[2].id, patientName: PATIENTS[2].fullName, title: "Wound dressing check — left leg", category: "PROCEDURE", dueAt: minsFromNow(60), priority: "ROUTINE", status: "OPEN" },
      ],
      total: 2,
    };
  }
  if (subpath.includes("handovers")) {
    return {
      handovers: [
        { id: "ho-1", patientId: PATIENTS[0].id, patientName: PATIENTS[0].fullName, fromShift: "Night Shift", summary: "Hyperkalemia noted; repeat BMP pending", createdAt: minsAgo(35), status: "PENDING" },
      ],
      total: 1,
    };
  }

  // Pharmacy
  if (service === "pharmacy" || subpath.includes("pharmacy")) {
    if (subpath.includes("queue")) {
      return {
        items: [
          { id: "rx-1", patientId: PATIENTS[0].id, patientName: PATIENTS[0].fullName, medicineName: "Artemether/Lumefantrine 20/120mg", quantity: 24, status: "PENDING_DISPENSE", orderedAt: minsAgo(25) },
          { id: "rx-2", patientId: PATIENTS[3].id, patientName: PATIENTS[3].fullName, medicineName: "Amoxicillin 250mg/5mL Suspension", quantity: 1, status: "PENDING_DISPENSE", orderedAt: minsAgo(12) },
        ],
        total: 2,
      };
    }
    return { items: [], total: 0 };
  }

  // Scheduling / Appointments
  if (service === "scheduling" || subpath.includes("appointments")) {
    return {
      items: [
        { id: "appt-1", patientId: PATIENTS[1].id, patientName: PATIENTS[1].fullName, clinicName: "Antenatal Clinic", startAt: minsFromNow(30), status: "BOOKED" },
        { id: "appt-2", patientId: PATIENTS[3].id, patientName: PATIENTS[3].fullName, clinicName: "Pediatrics Outpatient", startAt: minsFromNow(75), status: "CHECKED_IN" },
      ],
      total: 2,
    };
  }

  // Allergies
  if (subpath.includes("allergies") || subpath.includes("summary/")) {
    return {
      status: "KNOWN_ALLERGIES",
      allergies: [
        { id: "alg-1", substance: "Penicillin", severity: "HIGH", reaction: "Anaphylaxis / urticaria" },
      ],
    };
  }

  // Billing / Finance / Currencies
  if (subpath.includes("currencies")) {
    return { defaultCurrency: "XOF", currencies: ["XOF", "EUR", "USD"] };
  }
  if (subpath.includes("invoices")) {
    return {
      items: [
        { id: "inv-1", invoiceNumber: "INV-2026-0881", patientId: PATIENTS[0].id, patientName: PATIENTS[0].fullName, totalMinor: 45000, currency: "XOF", status: "ISSUED", issuedAt: minsAgo(90) },
      ],
      total: 1,
    };
  }

  // Reliability / Backup posture
  if (subpath.includes("backup-posture")) {
    return { status: "HEALTHY", lastVerifiedAt: minsAgo(40), rpoMinutes: 15, encrypted: true };
  }

  // Analytics dashboard
  if (service === "analytics" || subpath.includes("dashboard")) {
    return {
      generatedAt: now().toISOString(),
      period: today(),
      indicators: [
        { code: "BED_OCCUPANCY", label: "Bed Occupancy", value: 70.8, unit: "%" },
        { code: "ED_WAIT_MEDIAN", label: "Median Triage Wait", value: 14, unit: "min" },
      ],
    };
  }

  // Patient Portal (M18) preview responses matching PatientPortal.tsx contracts
  if (service === "portal" || subpath.startsWith("portal")) {
    if (subpath.includes("time-zone")) {
      return { timeZone: "Africa/Dakar", configured: true };
    }
    if (subpath.includes("home")) {
      return {
        subject: PATIENTS[1].id,
        sections: {
          MANAGE_APPOINTMENTS: { allowed: true, count: 2 },
          VIEW_RECORD: { allowed: true, count: 2 },
          SEND_MESSAGES: { allowed: true, count: 1 },
          MANAGE_PREFERENCES: { allowed: true, count: 0 },
        },
      };
    }
    if (subpath.includes("record")) {
      return {
        items: [
          { releaseId: "rel-1", resourceRef: "Complete Blood Count — Hemoglobin 12.4 g/dL", releasedAt: minsAgo(180) },
          { releaseId: "rel-2", resourceRef: "Antenatal Outpatient Visit Summary", releasedAt: minsAgo(4320) },
        ],
      };
    }
    if (subpath.includes("appointments/services")) {
      return ["ANTENATAL_CLINIC", "GENERAL_MEDICINE", "PEDIATRICS_OPD"];
    }
    if (subpath.includes("appointments")) {
      return [
        { id: "44444444-4444-4444-8444-444444444401", status: "CONFIRMED", serviceCode: "ANTENATAL_CLINIC", startsAt: minsFromNow(1440), version: 2, locationRef: "Outpatient Wing B · Room 12", checkinEligible: true },
        { id: "44444444-4444-4444-8444-444444444402", status: "REQUESTED", serviceCode: "GENERAL_MEDICINE", startsAt: null, windowStart: minsFromNow(4320), windowEnd: minsFromNow(4500), version: 1, checkinEligible: false },
      ];
    }
    if (subpath.includes("threads/teams")) {
      return ["MATERNITY_CARE", "OUTPATIENT_NURSING", "PHARMACY_DESK"];
    }
    if (subpath.includes("threads")) {
      return [
        { id: "55555555-5555-4555-8555-555555555501", teamCode: "MATERNITY_CARE", subjectLine: "Antenatal laboratory follow-up", status: "OPEN", version: 1, unread: 1, lastMessageAt: minsAgo(90) },
      ];
    }
    if (subpath.includes("bills")) {
      return {
        invoices: [
          { ref: "INV-2026-0881", amount: "15000", currency: "XOF", status: "ISSUED" },
        ],
      };
    }
    if (subpath.includes("preferences")) {
      return {
        subject: PATIENTS[1].id,
        preferences: { languageCode: "en", channels: ["SMS", "EMAIL"], privacyFlags: ["NO_MARKETING"], version: 1 },
      };
    }
    if (subpath.includes("corrections")) {
      return [];
    }
  }

  // Patient search / lookup
  if (subpath.includes("patients") || subpath.includes("search")) {
    return { items: PATIENTS, patients: PATIENTS, total: PATIENTS.length };
  }

  return { items: [], rows: [], tasks: [], notifications: [], specimens: [], orders: [], handovers: [], total: 0 };
}

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ segments: string[] }> }
) {
  if (!demoLoginEnabled(process.env)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const { segments } = await ctx.params;
  const [service = "", ...rest] = segments || [];
  const subpath = rest.join("/");
  return NextResponse.json(respond(service, subpath, req));
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ segments: string[] }> }
) {
  if (!demoLoginEnabled(process.env)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const { segments } = await ctx.params;
  const [service = "", ...rest] = segments || [];
  const subpath = rest.join("/");
  return NextResponse.json(respond(service, subpath, req));
}
