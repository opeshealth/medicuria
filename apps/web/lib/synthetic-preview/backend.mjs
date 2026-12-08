/**
 * In-process synthetic hospital backend for Medicuria local UI preview ONLY.
 * Strictly gated on syntheticInProcessEnabled(process.env).
 * Intercepts ONLY requests to https://oidc-synthetic.test and https://*.medicuria.internal.
 */
import {
  SYNTHETIC_CELL_ID,
  SYNTHETIC_FACILITY_ID,
  SYNTHETIC_TENANT_ID,
  decodeSyntheticToken,
  getSyntheticDiscovery,
  getSyntheticJwks,
  handleSyntheticTokenPost,
} from "./oidc.mjs";
import {dispatchWardClinicalAccountingTrigger, getWardState, handleWardGet, handleWardPost} from "./ward-state.mjs";
import {handleM19Get, handleM19Post, isPatientAdmitted, queueClinicalOrderForCashier} from "./m19-state.mjs";
import {randomUUID} from "node:crypto";

function getEmarStore() {
  const g = globalThis;
  if (!g.__medicuriaSyntheticEmar) {
    g.__medicuriaSyntheticEmar = {
      doses: [
        {doseId: "d1000001-aaaa-4aaa-8aaa-000000000001", patientId: "a0000003-1111-4111-8111-000000000003", orderVersion: 1, medication: "LOCAL | PIP-TAZ-4.5G", medicationDisplay: "Piperacillin-Tazobactam 4.5 g IV", doseValue: "4.5", unit: "LOCAL | g", route: "LOCAL | IV", scheduledAt: nowIso(-35), overdue: true, status: "DUE", late: true, record: null},
        {doseId: "d1000002-aaaa-4aaa-8aaa-000000000002", patientId: "a0000001-1111-4111-8111-000000000001", orderVersion: 1, medication: "LOCAL | CEFT-1G", medicationDisplay: "Ceftriaxone 1 g IV", doseValue: "1", unit: "LOCAL | g", route: "LOCAL | IV", scheduledAt: nowIso(-18), overdue: true, status: "DUE", late: true, record: null},
        {doseId: "d1000003-aaaa-4aaa-8aaa-000000000003", patientId: "a0000002-1111-4111-8111-000000000002", orderVersion: 1, medication: "LOCAL | AMLOD-10", medicationDisplay: "Amlodipine 10 mg PO", doseValue: "10", unit: "LOCAL | mg", route: "LOCAL | PO", scheduledAt: nowIso(15), overdue: false, status: "DUE", late: false, record: null},
        {doseId: "d1000004-aaaa-4aaa-8aaa-000000000004", patientId: "a0000004-1111-4111-8111-000000000004", orderVersion: 1, medication: "LOCAL | OXY-10", medicationDisplay: "Oxytocin infusion check", doseValue: "10", unit: "LOCAL | IU", route: "LOCAL | IV", scheduledAt: nowIso(30), overdue: false, status: "DUE", late: false, record: null},
        {doseId: "d1000005-aaaa-4aaa-8aaa-000000000005", patientId: "a0000005-1111-4111-8111-000000000005", orderVersion: 1, medication: "LOCAL | PARA-1G", medicationDisplay: "Paracetamol 1 g IV", doseValue: "1", unit: "LOCAL | g", route: "LOCAL | IV", scheduledAt: nowIso(50), overdue: false, status: "DUE", late: false, record: null},
      ],
      corrections: {},
    };
  }
  return g.__medicuriaSyntheticEmar;
}

const FORMULARY_CATALOG = {
  "f0000001-0000-4000-8000-000000000001": {code: "AMOX-500", name: "Amoxicillin 500 mg Capsule", priceMinor: 5500},
  "f0000001-0000-4000-8000-000000000002": {code: "COAMOX-625", name: "Co-amoxiclav 625 mg", priceMinor: 9500},
  "f0000001-0000-4000-8000-000000000003": {code: "AL-20-120", name: "Artemether-Lumefantrine 20/120 mg Tablet", priceMinor: 6500},
  "f0000001-0000-4000-8000-000000000004": {code: "AMLOD-5", name: "Amlodipine 5 mg Tablet", priceMinor: 7500},
  "f0000001-0000-4000-8000-000000000005": {code: "METF-500", name: "Metformin 500 mg Tablet", priceMinor: 4500},
  "f0000001-0000-4000-8000-000000000006": {code: "PARA-500", name: "Paracetamol 500 mg Tablet", priceMinor: 2000},
  "f0000001-0000-4000-8000-000000000007": {code: "CEFT-1G", name: "Ceftriaxone 1 g IV Vial", priceMinor: 12500},
  "f0000001-0000-4000-8000-000000000008": {code: "OMEP-20", name: "Omeprazole 20 mg Capsule", priceMinor: 5000},
  "f0000001-0000-4000-8000-000000000009": {code: "SALB-100", name: "Salbutamol 100 mcg Inhaler", priceMinor: 8500},
  "f0000001-0000-4000-8000-000000000010": {code: "IBU-400", name: "Ibuprofen 400 mg Tablet", priceMinor: 3000},
};

const LAB_PRICE_MAP = {
  CBC: 10000,
  BMP: 15000,
  LFT: 18000,
  MALARIA: 5000,
  HBA1C: 12000,
  TROP: 22000,
  COAG: 14000,
  URINE: 8000,
  BCULT: 25000,
};

const IMG_PRICE_MAP = {
  CR: 20000,
  XR: 20000,
  US: 30000,
  CT: 75000,
  MR: 150000,
  MRI: 150000,
};

function getOrderStore() {
  const g = globalThis;
  if (!g.__medicuriaClinicalOrderStore) {
    g.__medicuriaClinicalOrderStore = {meds: [], labs: [], imaging: [], pharmacyQueue: []};
  }
  return g.__medicuriaClinicalOrderStore;
}

const nowIso = (offsetMin = 0) => new Date(Date.now() + offsetMin * 60000).toISOString().replace(/\.\d{3}Z$/, "Z");
const dayOffset = (days = 0) => {
  const d = new Date(Date.now() + days * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Stable, realistic UUIDs for synthetic hospital preview records
const P = {
  amadou: "a0000001-1111-4111-8111-000000000001",
  aminata: "a0000002-1111-4111-8111-000000000002",
  jean: "a0000003-1111-4111-8111-000000000003",
  fatoumata: "a0000004-1111-4111-8111-000000000004",
  kwame: "a0000005-1111-4111-8111-000000000005",
  mariama: "a0000006-1111-4111-8111-000000000006",
  chidi: "a0000007-1111-4111-8111-000000000007",
  aissatou: "a0000008-1111-4111-8111-000000000008",
  ibrahim: "a0000009-1111-4111-8111-000000000009",
  nadine: "a0000010-1111-4111-8111-000000000010",
};

const E = {
  amadou: "e0000001-2222-4222-8222-000000000001",
  aminata: "e0000002-2222-4222-8222-000000000002",
  jean: "e0000003-2222-4222-8222-000000000003",
  fatoumata: "e0000004-2222-4222-8222-000000000004",
  kwame: "e0000005-2222-4222-8222-000000000005",
  mariama: "e0000006-2222-4222-8222-000000000006",
};

const W = {
  medA: "40000001-3333-4333-8333-000000000001",
  surgB: "40000002-3333-4333-8333-000000000002",
  icu: "40000003-3333-4333-8333-000000000003",
  mat: "40000004-3333-4333-8333-000000000004",
};

const PATIENTS = {
  [P.amadou]: {patientId: P.amadou, legalName: "Amadou Diallo", dateOfBirth: "1968-04-12", estimatedAgeYears: 58, sex: "M", administrativeSex: "male", phone: "+237677102201", birthInformation: "KNOWN", language: "fr", mergedInto: null, history: [], identityStatus: "VERIFIED", revision: 3},
  [P.aminata]: {patientId: P.aminata, legalName: "Aminata Sow", dateOfBirth: "1984-09-23", estimatedAgeYears: 42, sex: "F", administrativeSex: "female", phone: "+237677102202", birthInformation: "KNOWN", language: "en", mergedInto: null, history: [], identityStatus: "VERIFIED", revision: 2},
  [P.jean]: {patientId: P.jean, legalName: "Jean-Baptiste Kouassi", dateOfBirth: "1955-11-04", estimatedAgeYears: 71, sex: "M", administrativeSex: "male", phone: "+237677102203", birthInformation: "KNOWN", language: "fr", mergedInto: null, history: [], identityStatus: "VERIFIED", revision: 4},
  [P.fatoumata]: {patientId: P.fatoumata, legalName: "Fatoumata Bah", dateOfBirth: "1992-02-17", estimatedAgeYears: 34, sex: "F", administrativeSex: "female", phone: "+237677102204", birthInformation: "KNOWN", language: "fr", mergedInto: null, history: [], identityStatus: "VERIFIED", revision: 1},
  [P.kwame]: {patientId: P.kwame, legalName: "Kwame Mensah", dateOfBirth: "1977-07-30", estimatedAgeYears: 49, sex: "M", administrativeSex: "male", phone: "+237677102205", birthInformation: "KNOWN", language: "en", mergedInto: null, history: [], identityStatus: "PROVISIONAL", revision: 1},
  [P.mariama]: {patientId: P.mariama, legalName: "Mariama Camara", dateOfBirth: "1999-06-08", estimatedAgeYears: 27, sex: "F", administrativeSex: "female", phone: "+237677102206", birthInformation: "KNOWN", language: "fr", mergedInto: null, history: [], identityStatus: "VERIFIED", revision: 2},
  [P.chidi]: {patientId: P.chidi, legalName: "Chidi Okafor", dateOfBirth: "1961-12-19", estimatedAgeYears: 65, sex: "M", administrativeSex: "male", phone: "+237677102207", birthInformation: "KNOWN", language: "en", mergedInto: null, history: [], identityStatus: "VERIFIED", revision: 2},
  [P.aissatou]: {patientId: P.aissatou, legalName: "Aïssatou Ndiaye", dateOfBirth: "1988-03-05", estimatedAgeYears: 38, sex: "F", administrativeSex: "female", phone: "+237677102208", birthInformation: "KNOWN", language: "fr", mergedInto: null, history: [], identityStatus: "PROVISIONAL", revision: 1},
  [P.ibrahim]: {patientId: P.ibrahim, legalName: "Ibrahim Traoré", dateOfBirth: "1973-08-21", estimatedAgeYears: 53, sex: "M", administrativeSex: "male", phone: "+237677102209", birthInformation: "KNOWN", language: "fr", mergedInto: null, history: [], identityStatus: "VERIFIED", revision: 1},
  [P.nadine]: {patientId: P.nadine, legalName: "Nadine Mbarga", dateOfBirth: "1995-01-14", estimatedAgeYears: 31, sex: "F", administrativeSex: "female", phone: "+237677102210", birthInformation: "KNOWN", language: "fr", mergedInto: null, history: [], identityStatus: "VERIFIED", revision: 2},
};

const ALLERGIES = {
  [P.amadou]: {assessmentState: "HAS_ALLERGIES", entries: [{id: "al-1", substance: {display: "Penicillin G"}, criticality: "high", clinicalStatus: "active", verificationStatus: "confirmed"}]},
  [P.aminata]: {assessmentState: "NO_KNOWN_ALLERGIES", entries: []},
  [P.jean]: {assessmentState: "HAS_ALLERGIES", entries: [{id: "al-2", substance: {display: "Sulfonamides"}, criticality: "low", clinicalStatus: "active", verificationStatus: "confirmed"}]},
  [P.fatoumata]: {assessmentState: "NOT_ASSESSED", entries: []},
  [P.kwame]: {assessmentState: "HAS_ALLERGIES", entries: [{id: "al-3", substance: {display: "Ibuprofen (NSAIDs)"}, criticality: "high", clinicalStatus: "active", verificationStatus: "confirmed"}]},
};

const PLACEMENTS = {
  [E.amadou]: {ward: "MED-A", bed: "A-104", assignedAt: nowIso(-2900)},
  [E.aminata]: {ward: "MED-A", bed: "A-107", assignedAt: nowIso(-1500)},
  [E.jean]: {ward: "ICU", bed: "ICU-02", assignedAt: nowIso(-4300)},
  [E.fatoumata]: {ward: "MAT-1", bed: "M-203", assignedAt: nowIso(-620)},
  [E.kwame]: {ward: "SURG-B", bed: "B-211", assignedAt: nowIso(-180)},
};

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function bearerClaims(headers) {
  let auth = "";
  if (headers instanceof Headers) {
    auth = headers.get("authorization") || headers.get("Authorization") || "";
  } else if (headers && typeof headers === "object") {
    auth = headers.Authorization || headers.authorization || "";
  }
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return m ? decodeSyntheticToken(m[1]) : null;
}

function handleClinical(path, url, method, claims) {
  if (path === "/health/live") return jsonRes({process: "alive"});
  if (path === "/health/ready") return jsonRes({status: "ready"});

  // 1. Security session introspection (clinical-core contract)
  if (path === "/api/v1/security/session") {
    const caps = Array.isArray(claims?.medicuria_clinical_caps) && claims.medicuria_clinical_caps.length > 0
      ? claims.medicuria_clinical_caps
      : ["patient:read"];
    return jsonRes({
      actorId: claims?.sub || "99999999-9999-4999-8999-999999999999",
      tenantId: SYNTHETIC_TENANT_ID,
      facilityId: SYNTHETIC_FACILITY_ID,
      capabilities: caps,
    });
  }

  if (path === "/api/v1/facility/context") {
    return jsonRes({facilityId: SYNTHETIC_FACILITY_ID, revision: 12});
  }

  if (path === "/api/v1/clinical/observation-settings") {
    const g = globalThis;
    if (!g.__medicuriaObsSettings) {
      g.__medicuriaObsSettings = {
        version: 2, onDutyRole: "ON_DUTY_PHYSICIAN", alertTemplate: "CRITICAL_VITAL_ALERT",
        reminderMinutes: 15, retryMaxSeconds: 180, scanMaxAgeSeconds: 120,
        changedBy: "99999999-9999-4999-8999-999999999901", changedAt: nowIso(-240),
      };
    }
    return jsonRes(g.__medicuriaObsSettings);
  }

  if (path === "/api/v1/clinical/observation-policies") {
    const code = url.searchParams.get("code") || "LOINC:8867-4";
    return jsonRes({
      policies: [
        {
          policyId: "06000001-8888-4888-8888-000000000001", kind: "CRITICAL", code, unit: "bpm",
          version: 1, status: "ACTIVE", sourceRef: "NEWS2-RCP-2024",
          lower: "40", upper: "130", maxAgeSeconds: null, maxFutureSkewSeconds: null,
          proposedBy: "99999999-9999-4999-8999-999999999901", reviewedBy: "99999999-9999-4999-8999-999999999902",
        },
        {
          policyId: "06000002-8888-4888-8888-000000000001", kind: "REFERENCE_RANGE", code, unit: "bpm",
          version: 1, status: "ACTIVE", sourceRef: "WHO-CLINICAL-2024",
          lower: "60", upper: "100", maxAgeSeconds: null, maxFutureSkewSeconds: null,
          proposedBy: "99999999-9999-4999-8999-999999999901", reviewedBy: "99999999-9999-4999-8999-999999999902",
        },
      ],
    });
  }

  if (path === "/api/v1/clinical/observation-quarantine") {
    return jsonRes({
      items: [
        {
          quarantineId: "07000001-8888-4888-8888-000000000001", patientId: P.jean, encounterId: E.jean,
          operation: "DEVICE_INGEST", code: "LOINC:8310-5", unit: "Cel",
          reason: "PLAUSIBILITY_OUT_OF_RANGE", status: "OPEN", at: nowIso(-42),
        },
      ],
      nextCursor: null,
    });
  }

  // 2. Patient registry reads & helpers
  if (path === "/api/v1/clinical/patients/identity-proof-settings") {
    return jsonRes({evidenceKinds: "DEMOGRAPHICS,MRN,DOCUMENT,GUARDIAN,PROVISIONAL_RECORD", documentTypes: "NATIONAL_ID,PASSPORT,BIRTH_CERTIFICATE", intakeMinutes: 30});
  }
  const dupMatch = /^\/api\/v1\/clinical\/patients\/([0-9a-f-]{36})\/duplicate-candidates$/i.exec(path);
  if (dupMatch) return jsonRes({items: []});
  const attrMatch = /^\/api\/v1\/clinical\/patients\/([0-9a-f-]{36})\/attributes$/i.exec(path);
  if (attrMatch) return jsonRes({items: []});
  const encListMatch = /^\/api\/v1\/clinical\/patients\/([0-9a-f-]{36})\/encounters$/i.exec(path);
  if (encListMatch) {
    const pid = encListMatch[1].toLowerCase();
    const matchEnc = Object.entries(E).filter(([, eid]) => {
      const k = Object.keys(P).find((name) => P[name] === pid);
      return k && E[k] === eid;
    });
    return jsonRes({items: matchEnc.map(([, encounterId]) => ({encounterId, patientId: pid, stage: pid === P.aminata ? "DISCHARGE_PLANNED" : "ACTIVE", startedAt: nowIso(-180)}))});
  }

  // Longitudinal M04-M06 strict contracts
  const longMatch = /^\/api\/v1\/clinical\/patients\/([0-9a-f-]{36})\/encounters\/([0-9a-f-]{36})\/(.+)$/i.exec(path);
  if (longMatch) {
    const pid = longMatch[1].toLowerCase();
    const eid = longMatch[2].toLowerCase();
    const sub = longMatch[3];
    const sha = "a".repeat(64);
    const authorId = "99999999-9999-4999-8999-999999999901";
    const obsId1 = "02000001-8888-4888-8888-000000000001";
    const noteId1 = "f1000001-7777-4777-8777-000000000001";
    if (sub === "summary") {
      return jsonRes({
        encounterId: eid,
        revision: 3,
        stage: pid === P.aminata ? "DISCHARGE_PLANNED" : "ACTIVE",
        onLeave: false,
        notes: 2,
        observations: 4,
        auditHead: sha,
      });
    }
    if (sub === "audit") {
      return jsonRes({
        history: [{revision: 1, operation: "encounter.start", at: nowIso(-120), digest: sha}],
        nextRevision: null,
      });
    }
    if (sub === "note-index") {
      return jsonRes({
        notes: [{id: noteId1, status: "SIGNED", title: "Initial Clinical Assessment", confidential: false, parent: null}],
        nextId: null,
      });
    }
    if (sub === "observations") {
      const code = url.searchParams.get("code") || "8310-5";
      const valMap = {"8310-5": ["37.2", "Cel"], "8867-4": ["84", "bpm"], "9279-1": ["18", "/min"], "2708-6": ["98", "%"], "8480-6": ["128", "mmHg"], "8462-4": ["78", "mmHg"], "2339-0": ["104", "mg/dL"]};
      const [val, unit] = valMap[code] || ["98", "unit"];
      return jsonRes({
        observations: [{
          id: obsId1,
          code,
          value: val,
          unit,
          measuredAt: nowIso(-25),
          status: "VERIFIED",
          replaces: null,
          sourceType: "MANUAL_ENTRY",
          interpretation: "NO_CRITICAL_LIMIT_BREACHED",
        }],
        nextCursor: null,
      });
    }
    const noteDetail = /^notes\/([0-9a-f-]{36})$/i.exec(sub);
    if (noteDetail) {
      return jsonRes({
        id: noteDetail[1].toLowerCase(),
        status: "SIGNED",
        author: authorId,
        title: "Clinical Progress Note",
        body: "Patient stable, afebrile, tolerating oral therapy. Continue current monitoring plan.",
        confidential: false,
        signer: authorId,
        signedAt: nowIso(-20),
        cosignPending: false,
        sections: {Assessment: "Clinical improvement noted", Plan: "Continue current regimen and review labs"},
      });
    }
    const lineageMatch = /^observations\/([0-9a-f-]{36})\/lineage$/i.exec(sub);
    if (lineageMatch) {
      return jsonRes({
        lineage: [{
          id: lineageMatch[1].toLowerCase(),
          code: "8310-5",
          value: "37.2",
          unit: "Cel",
          measuredAt: nowIso(-25),
          status: "VERIFIED",
          replaces: null,
          sourceType: "MANUAL_ENTRY",
          verifier: authorId,
          device: null,
          interpretation: "NO_CRITICAL_LIMIT_BREACHED",
        }],
      });
    }
  }

  const regRead = /^\/api\/v1\/clinical\/patients\/([0-9a-f-]{36})$/i.exec(path);
  if (regRead) {
    const found = PATIENTS[regRead[1].toLowerCase()];
    if (found) return jsonRes(found);
    return jsonRes({patientId: regRead[1].toLowerCase(), legalName: "Patient Record", dateOfBirth: "1980-01-01", administrativeSex: "unknown", birthInformation: "KNOWN", language: "en", mergedInto: null, history: [], identityStatus: "VERIFIED", revision: 1});
  }
  const clinPatient = /^\/api\/v1\/patients\/([0-9a-f-]{36})$/i.exec(path);
  if (clinPatient) {
    const found = PATIENTS[clinPatient[1].toLowerCase()];
    return jsonRes({
      patientId: clinPatient[1].toLowerCase(),
      identityStatus: (found?.identityStatus || "VERIFIED").toLowerCase(),
      revision: found?.revision || 1,
    });
  }
  if (path === "/api/v1/clinical/patients/provisional-worklist") {
    return jsonRes({
      items: [
        {patientId: P.kwame, legalName: "Kwame Mensah", identityStatus: "PROVISIONAL", createdAt: nowIso(-95), provisionalReason: "Emergency arrival without national ID"},
        {patientId: P.aissatou, legalName: "Aïssatou Ndiaye", identityStatus: "PROVISIONAL", createdAt: nowIso(-42), provisionalReason: "Pending birth certificate verification"},
      ],
    });
  }
  if (path === "/api/v1/clinical/patients" || path === "/api/v1/clinical/patients/search") {
    return jsonRes({items: Object.values(PATIENTS), total: Object.keys(PATIENTS).length});
  }

  // 3. Triage (M03) & Consultation Points/Queue
  const singleTriage = /^\/api\/v1\/triage\/patients\/([0-9a-f-]{36})\/cases\/([0-9a-f-]{36})$/i.exec(path);
  if (singleTriage) {
    return jsonRes({
      case: {
        caseId: singleTriage[2].toLowerCase(),
        stage: "WAITING",
        revision: 3,
        station: null,
        assignee: null,
        arrivedAt: nowIso(-45),
        paused: false,
        safetyHold: false,
        manualEscalation: false,
      },
    });
  }
  if (path === "/api/v1/triage/consultation-points/resolve") {
    return jsonRes({pointId: "52000001-5555-4555-8555-000000000001", nameEn: "OPD Consultation Point 1", nameFr: "Point de consultation 1", department: "Outpatient Medicine", active: true});
  }
  if (path === "/api/v1/triage/consultation-points") {
    return jsonRes({
      points: [
        {pointId: "52000001-5555-4555-8555-000000000001", nameEn: "OPD Consultation Point 1", nameFr: "Point de consultation 1", department: "Outpatient Medicine", active: true},
        {pointId: "52000001-5555-4555-8555-000000000002", nameEn: "Acute Med Consult", nameFr: "Consultation médecine aiguë", department: "Acute Medicine", active: true},
      ],
    });
  }
  if (path === "/api/v1/triage/consultation-queue") {
    const g = globalThis;
    if (!g.__medicuriaConsultQueue) {
      g.__medicuriaConsultQueue = [
        {entryId: "30000001-5555-4555-8555-000000000001", patientId: P.amadou, pointId: "52000001-5555-4555-8555-000000000001", pointNameEn: "OPD Consultation Point 1", pointNameFr: "Point de consultation 1", source: "REGISTRATION", state: "WAITING", revision: 1, priorityCode: "P3", priorityLabelEn: "P3 · Urgent", priorityLabelFr: "P3 · Urgent", emergency: false, paymentState: "PAID", queuedAt: nowIso(-22)},
        {entryId: "30000002-5555-4555-8555-000000000002", patientId: P.nadine, pointId: "52000001-5555-4555-8555-000000000002", pointNameEn: "Acute Med Consult", pointNameFr: "Consultation médecine aiguë", source: "TRIAGE", state: "CALLED", revision: 2, priorityCode: "P2", priorityLabelEn: "P2 · Emergent", priorityLabelFr: "P2 · Très urgent", emergency: false, paymentState: "PAID", queuedAt: nowIso(-34)},
      ];
    }
    const pointFilter = url.searchParams.get("pointId")?.toLowerCase();
    const entries = pointFilter
      ? g.__medicuriaConsultQueue.filter((x) => (x.pointId || "").toLowerCase() === pointFilter)
      : g.__medicuriaConsultQueue;
    return jsonRes({entries, assignedPoints: 2, hidden: 0, truncated: false});
  }
  const cqTriage = /^\/api\/v1\/triage\/consultation-queue\/([0-9a-f-]{36})\/triage$/i.exec(path);
  if (cqTriage) {
    return jsonRes({
      signed: true,
      arrivalReason: "Fever and persistent cough for 3 days",
      narrative: "Alert, oriented, mild tachypnea; SpO2 97% on room air.",
      addenda: [],
      observations: [
        {code: "BODY_TEMPERATURE", value: 38.4, unit: "°C", takenAt: nowIso(-30)},
        {code: "HEART_RATE", value: 94, unit: "bpm", takenAt: nowIso(-30)},
      ],
    });
  }
  if (path === "/api/v1/triage/acuity-policy" || path === "/api/v1/triage/acuity-labels") {
    return jsonRes({
      active: {
        policyId: "51000001-4444-4444-8444-000000000001",
        version: 3,
        labels: [
          {code: "P1", rank: 1, labelEn: "P1 · Resuscitation", labelFr: "P1 · Réanimation"},
          {code: "P2", rank: 2, labelEn: "P2 · Emergent", labelFr: "P2 · Très urgent"},
          {code: "P3", rank: 3, labelEn: "P3 · Urgent", labelFr: "P3 · Urgent"},
          {code: "P4", rank: 4, labelEn: "P4 · Standard", labelFr: "P4 · Standard"},
          {code: "P5", rank: 5, labelEn: "P5 · Non-urgent", labelFr: "P5 · Non urgent"},
        ],
      },
    });
  }
  if (path === "/api/v1/triage/facility-queue") {
    const view = url.searchParams.get("view") || "FACILITY_QUEUE";
    const allCases = [
      {
        caseId: "c1000001-5555-4555-8555-000000000001",
        patientId: P.kwame,
        stage: "WAITING",
        revision: 3,
        arrivedAt: nowIso(-74),
        emergency: true,
        firstLook: "EMERGENCY",
        paymentState: "EMERGENCY_BYPASS",
        paymentCheckedAt: nowIso(-72),
        safetyHold: false,
        paused: false,
        manualEscalation: true,
        assignee: null,
        station: null,
        priorityCode: "P1",
        consultationPoint: "Resus Bay 1",
      },
      {
        caseId: "c1000002-5555-4555-8555-000000000002",
        patientId: P.chidi,
        stage: "ASSESSING",
        revision: 2,
        arrivedAt: nowIso(-48),
        emergency: true,
        firstLook: "EMERGENCY",
        paymentState: "EMERGENCY_BYPASS",
        paymentCheckedAt: nowIso(-46),
        safetyHold: true,
        paused: false,
        manualEscalation: false,
        assignee: "99999999-9999-4999-8999-999999999901",
        station: "52000001-5555-4555-8555-000000000001",
        priorityCode: "P2",
        consultationPoint: "ED Triage Desk 2",
      },
      {
        caseId: "c1000003-5555-4555-8555-000000000003",
        patientId: P.aissatou,
        stage: "PRIORITIZED",
        revision: 4,
        arrivedAt: nowIso(-39),
        emergency: false,
        firstLook: "NO_EMERGENCY_SIGNS",
        paymentState: "INSURED",
        paymentCheckedAt: nowIso(-35),
        safetyHold: false,
        paused: false,
        manualEscalation: false,
        assignee: "99999999-9999-4999-8999-999999999901",
        station: "52000001-5555-4555-8555-000000000001",
        priorityCode: "P3",
        consultationPoint: "Consult Box 3",
      },
      {
        caseId: "c1000004-5555-4555-8555-000000000004",
        patientId: P.ibrahim,
        stage: "ARRIVED",
        revision: 1,
        arrivedAt: nowIso(-18),
        emergency: false,
        firstLook: null,
        paymentState: "PAID",
        paymentCheckedAt: nowIso(-16),
        safetyHold: false,
        paused: false,
        manualEscalation: false,
        assignee: null,
        station: null,
        priorityCode: "P4",
        consultationPoint: "ED Intake",
      },
      {
        caseId: "c1000005-5555-4555-8555-000000000005",
        patientId: P.nadine,
        stage: "ASSIGNED",
        revision: 5,
        arrivedAt: nowIso(-62),
        emergency: false,
        firstLook: "NO_EMERGENCY_SIGNS",
        paymentState: "PAID",
        paymentCheckedAt: nowIso(-58),
        safetyHold: false,
        paused: false,
        manualEscalation: false,
        assignee: "99999999-9999-4999-8999-999999999902",
        station: "52000001-5555-4555-8555-000000000002",
        priorityCode: "P2",
        consultationPoint: "Acute Med Consult",
      },
    ];
    let items = allCases;
    if (view === "PENDING_REASSESSMENTS") items = [allCases[0], allCases[4]];
    if (view === "SAFETY_HOLDS") items = [allCases[1]];
    if (view === "PENDING_HANDOVERS") items = [allCases[2], allCases[4]];
    return jsonRes({items, truncated: false});
  }

  // 4. Beds, Wards, Census, Throughput, LOS, Outcomes, Rounds, Staff Grants, Encounters (M04)
  const wardGetRes = handleWardGet(path, url, claims, jsonRes);
  if (wardGetRes) return wardGetRes;

  // 5. Allergies (M07)
  const allergyMatch = /^\/api\/v1\/clinical\/(?:allergies\/)?(?:summary\/)?([0-9a-f-]{36})/i.exec(path) ||
    /^\/api\/v1\/clinical\/patients\/([0-9a-f-]{36})\/allergies/i.exec(path);
  if (allergyMatch) {
    return jsonRes(ALLERGIES[allergyMatch[1].toLowerCase()] || {assessmentState: "NO_KNOWN_ALLERGIES", entries: []});
  }

  // 6. Notes awaiting signature (M05)
  if (path.includes("/notes/awaiting-signature") || path.includes("/signature-worklist")) {
    const items = [
      {noteId: "f1000001-7777-4777-8777-000000000001", patientId: P.amadou, encounterId: E.amadou, kind: "SIGN", since: nowIso(-140)},
      {noteId: "f1000002-7777-4777-8777-000000000002", patientId: P.jean, encounterId: E.jean, kind: "COSIGN", since: nowIso(-85)},
      {noteId: "f1000003-7777-4777-8777-000000000003", patientId: P.aminata, encounterId: E.aminata, kind: "SIGN", since: nowIso(-30)},
    ];
    return jsonRes({items, page: 0, size: 25, total: items.length});
  }

  // 7. Observation alerts (M06) — exact 21-key verifyAlert contract
  if (path === "/api/v1/clinical/observation-alerts") {
    const obsId = url.searchParams.get("observationId");
    const allAlerts = [
      {
        alertId: "01000001-8888-4888-8888-000000000001",
        patientId: P.jean,
        encounterId: E.jean,
        observationId: "02000001-8888-4888-8888-000000000001",
        kind: "CRITICAL",
        direction: "HIGH",
        reason: "NEWS2 = 8 · SpO2 88% on 4L O2",
        route: "ON_DUTY_TEAM",
        handoff: "PENDING",
        recipientId: null,
        raisedAt: nowIso(-12),
        handoffAt: nowIso(-11),
        escalatedAt: nowIso(-4),
        acknowledgedAt: null,
        acknowledgedBy: null,
        actionAt: null,
        actionBy: null,
        actionCode: null,
        actionNoteId: null,
        version: 2,
        resolved: false,
      },
      {
        alertId: "01000002-8888-4888-8888-000000000002",
        patientId: P.amadou,
        encounterId: E.amadou,
        observationId: "02000002-8888-4888-8888-000000000002",
        kind: "CRITICAL",
        direction: "HIGH",
        reason: "BP 186/112 mmHg · HR 116 bpm",
        route: "RESPONSIBLE_CLINICIAN",
        handoff: "PENDING",
        recipientId: "99999999-9999-4999-8999-999999999901",
        raisedAt: nowIso(-28),
        handoffAt: nowIso(-27),
        escalatedAt: null,
        acknowledgedAt: null,
        acknowledgedBy: null,
        actionAt: null,
        actionBy: null,
        actionCode: null,
        actionNoteId: null,
        version: 1,
        resolved: false,
      },
      {
        alertId: "01000003-8888-4888-8888-000000000003",
        patientId: P.fatoumata,
        encounterId: E.fatoumata,
        observationId: "02000003-8888-4888-8888-000000000003",
        kind: "INTERPRETATION_UNAVAILABLE",
        direction: "LOW",
        reason: "Temp 35.4 C — verify probe reading",
        route: "ON_DUTY_TEAM",
        handoff: "ACCEPTED",
        recipientId: "99999999-9999-4999-8999-999999999902",
        raisedAt: nowIso(-45),
        handoffAt: nowIso(-44),
        escalatedAt: null,
        acknowledgedAt: nowIso(-30),
        acknowledgedBy: "99999999-9999-4999-8999-999999999902",
        actionAt: null,
        actionBy: null,
        actionCode: null,
        actionNoteId: null,
        version: 2,
        resolved: false,
      },
    ];
    const items = obsId ? allAlerts.filter((a) => a.observationId === obsId.toLowerCase()) : allAlerts;
    return jsonRes({items, nextCursor: null});
  }

  // 8. Medication Orders (M08) & MAR Doses (M09)
  if (path.startsWith("/api/v1/medication/")) {
    const store = getOrderStore();
    const baseMeds = [
      {orderId: "f2000001-9999-4999-8999-000000000001", patientId: P.amadou, medication: "Ceftriaxone 1 g IV q12h", status: "AUTHORIZED", priority: "URGENT", reviewRequired: true, openStop: true, updatedAt: nowIso(-35)},
      {orderId: "f2000002-9999-4999-8999-000000000002", patientId: P.jean, medication: "Enoxaparin 40 mg SC daily", status: "HELD", priority: "STAT", reviewRequired: true, openStop: false, updatedAt: nowIso(-60)},
      {orderId: "f2000003-9999-4999-8999-000000000003", patientId: P.aminata, medication: "Amlodipine 10 mg PO daily", status: "DRAFT", priority: "ROUTINE", reviewRequired: false, openStop: false, updatedAt: nowIso(-15)},
    ];
    const patMatch = /\/patients\/([0-9a-f-]{36})\/orders$/i.exec(path);
    const merged = [...store.meds, ...baseMeds];
    const items = patMatch ? merged.filter((m) => String(m.patientId || "").toLowerCase() === patMatch[1].toLowerCase()) : merged;
    return jsonRes({items});
  }
  if (path.includes("/dose-administration") || path.includes("/doses/worklist") || path === "/api/v1/clinical/medication-administration-worklist") {
    const emar = getEmarStore();
    const open = emar.doses.filter((d) => d.status === "DUE" || d.status === "CHECKED");
    return jsonRes({
      total: open.length,
      overdue: open.filter((d) => d.overdue).length,
      items: open.map((d) => ({
        doseId: d.doseId,
        patientId: d.patientId,
        medicationDisplay: d.medicationDisplay,
        scheduledAt: d.scheduledAt,
        overdue: d.overdue,
      })),
    });
  }
  const marRecMatch = /^\/api\/v1\/clinical\/patients\/([0-9a-f-]{36})\/medication-administration-record$/i.exec(path);
  if (marRecMatch) {
    const pid = marRecMatch[1].toLowerCase();
    const emar = getEmarStore();
    return jsonRes({
      patientId: pid,
      doses: emar.doses.filter((d) => d.patientId === pid),
      safety: {revision: 1, complete: true, missingInputIds: [], staleInputIds: []},
    });
  }
  const marHistMatch = /^\/api\/v1\/clinical\/medication-administrations\/([0-9a-f-]{36})$/i.exec(path);
  if (marHistMatch) {
    const did = marHistMatch[1].toLowerCase();
    const emar = getEmarStore();
    const dose = emar.doses.find((d) => d.doseId === did);
    return dose ? jsonRes({record: dose.record || {doseId: dose.doseId, occurredAt: nowIso(0)}, corrections: emar.corrections[did] || []}) : jsonRes({error: "not_found"}, 404);
  }

  // 9. Nursing (M10) — handled statefully by ward-state.mjs above

  // 10. Laboratory (M11)
  if (path.startsWith("/api/v1/clinical/lab/")) {
    const LO = {
      o1: "10100001-cccc-4ccc-8ccc-000000000001",
      o2: "10100002-cccc-4ccc-8ccc-000000000002",
      o3: "10100003-cccc-4ccc-8ccc-000000000003",
      o4: "10100004-cccc-4ccc-8ccc-000000000004",
      o5: "10100005-cccc-4ccc-8ccc-000000000005",
      o6: "10100006-cccc-4ccc-8ccc-000000000006",
      o7: "10100007-cccc-4ccc-8ccc-000000000007",
      o8: "10100008-cccc-4ccc-8ccc-000000000008",
    };
    const SP = {
      s1: "20100001-cccc-4ccc-8ccc-000000000001",
      s2: "20100002-cccc-4ccc-8ccc-000000000002",
      s3: "20100003-cccc-4ccc-8ccc-000000000003",
      s4: "20100004-cccc-4ccc-8ccc-000000000004",
      s6: "20100006-cccc-4ccc-8ccc-000000000006",
      s7: "20100007-cccc-4ccc-8ccc-000000000007",
    };
    const allOrders = [
      {orderId: LO.o1, patientId: P.ibrahim, encounterId: E.amadou, priority: "URGENT", status: "REQUESTED", requestedAt: nowIso(-25), tests: ["HBA1C", "GLUCOSE"], testDisplay: "HbA1c + Fasting Glucose", specimens: [{specimenId: SP.s1, accessionNo: "LAB7K9M3P2Q4R", specimenTypeCode: "WHOLE_BLOOD", status: "AWAITING_COLLECTION"}], panels: [{testCode: "HBA1C", requiredAnalytes: ["HBA1C"], missingAnalytes: ["HBA1C"]}]},
      {orderId: LO.o2, patientId: P.nadine, encounterId: E.aminata, priority: "ROUTINE", status: "ACCEPTED", acceptedAt: nowIso(-40), tests: ["LFT"], testDisplay: "Liver Function Panel", specimens: [{specimenId: SP.s2, accessionNo: "LAB8N4R5T6V7W", specimenTypeCode: "SERUM", status: "AWAITING_COLLECTION"}], panels: [{testCode: "LFT", requiredAnalytes: ["ALT", "AST"], missingAnalytes: ["ALT", "AST"]}]},
      {orderId: LO.o3, patientId: P.kwame, encounterId: E.kwame, priority: "STAT", status: "COLLECTED", acceptedAt: nowIso(-30), tests: ["MALARIA", "CBC"], testDisplay: "Malaria Thick Film + CBC", specimens: [{specimenId: SP.s3, accessionNo: "LAB3C5D7F9H2J", specimenTypeCode: "EDTA_BLOOD", status: "COLLECTED", collectedAt: nowIso(-22)}], panels: [{testCode: "CBC", requiredAnalytes: ["HB", "WBC", "PLT"], missingAnalytes: ["HB", "WBC", "PLT"]}]},
      {orderId: LO.o4, patientId: P.jean, encounterId: E.jean, priority: "STAT", status: "RECEIVED", acceptedAt: nowIso(-20), tests: ["BMP"], testDisplay: "ABG + Electrolytes", specimens: [{specimenId: SP.s4, accessionNo: "LAB5G6H8K9M2N", specimenTypeCode: "HEPARIN_BLOOD", status: "RECEIVED", collectedAt: nowIso(-18)}], panels: [{testCode: "BMP", requiredAnalytes: ["K", "NA", "CREAT"], missingAnalytes: ["K", "NA", "CREAT"]}]},
      {orderId: LO.o5, patientId: P.aminata, encounterId: E.aminata, priority: "URGENT", status: "PROCESSED", acceptedAt: nowIso(-70), tests: ["BMP"], testDisplay: "Creatinine & Electrolytes", specimens: [{specimenId: SP.s4, accessionNo: "LAB2P4Q6R8S9T", specimenTypeCode: "SERUM", status: "RECEIVED", collectedAt: nowIso(-60)}], panels: [{testCode: "BMP", requiredAnalytes: ["CREAT", "K"], missingAnalytes: []}]},
      {orderId: LO.o6, patientId: P.amadou, encounterId: E.amadou, priority: "URGENT", status: "VERIFIED", acceptedAt: nowIso(-90), requestedAt: nowIso(-95), tests: ["TROP", "CBC"], testDisplay: "Troponin I & Full Blood Count", specimens: [{specimenId: SP.s6, accessionNo: "LAB9X4Y5Z6B7C", specimenTypeCode: "SERUM", status: "RECEIVED", collectedAt: nowIso(-85)}], panels: [{testCode: "TROP", requiredAnalytes: ["TROP_I"], missingAnalytes: []},{testCode: "CBC", requiredAnalytes: ["HB", "WBC"], missingAnalytes: []}]},
      {orderId: LO.o7, patientId: P.mariama, encounterId: E.mariama, priority: "ROUTINE", status: "VERIFIED", acceptedAt: nowIso(-120), requestedAt: nowIso(-125), tests: ["CBC", "URINE"], testDisplay: "Complete Blood Count & Urinalysis", specimens: [{specimenId: SP.s7, accessionNo: "LAB4D5F6G7H8J", specimenTypeCode: "WHOLE_BLOOD", status: "RECEIVED", collectedAt: nowIso(-115)}], panels: [{testCode: "CBC", requiredAnalytes: ["HB"], missingAnalytes: []}]},
      {orderId: LO.o8, patientId: P.chidi, encounterId: E.mariama, priority: "URGENT", status: "RECOLLECT_REQUIRED", acceptedAt: nowIso(-55), tests: ["COAG"], testDisplay: "Coagulation Profile (hemolysed)", specimens: [{specimenId: SP.s1, accessionNo: "LAB6M7N8P9Q2R", specimenTypeCode: "CITRATE_BLOOD", status: "AWAITING_COLLECTION"}], panels: [{testCode: "COAG", requiredAnalytes: ["INR"], missingAnalytes: ["INR"]}]},
    ];
    if (path.includes("/critical/open")) {
      return jsonRes({
        notifications: [
          {notificationId: "f5000001-cccc-4ccc-8ccc-000000000001", patientId: P.jean, encounterId: E.jean, testCode: "BMP", analyteCode: "Serum Potassium (K+)", value: "6.4", unit: "mmol/L", interpretation: "CRITICAL_HIGH", status: "OPEN", attempts: 1, createdAt: nowIso(-38), dueAt: nowIso(-8), escalatedAt: nowIso(-5)},
          {notificationId: "f5000002-cccc-4ccc-8ccc-000000000002", patientId: P.amadou, encounterId: E.amadou, testCode: "TROP", analyteCode: "Troponin I (hs)", value: "420", unit: "ng/L", interpretation: "CRITICAL_HIGH", status: "OPEN", attempts: 0, createdAt: nowIso(-14), dueAt: nowIso(16), escalatedAt: null},
        ],
      });
    }
    if (path.includes("/config/REJECTION_REASON")) {
      return jsonRes({versions: [{configId: "c1", reasonCode: "HEMOLYZED", display: "Hemolysed specimen", status: "ACTIVE"},{configId: "c2", reasonCode: "INSUFFICIENT_VOLUME", display: "Insufficient volume", status: "ACTIVE"},{configId: "c3", reasonCode: "UNLABELED", display: "Unlabeled or mismatched tube", status: "ACTIVE"}]});
    }
    if (path.includes("/config/REFERENCE_INTERVAL")) {
      return jsonRes({versions: [{testCode: "TROP", analyteCode: "TROP_I", lowerBound: 0, upperBound: 14, unit: "ng/L", status: "ACTIVE"},{testCode: "CBC", analyteCode: "HB", lowerBound: 12.0, upperBound: 16.5, unit: "g/dL", status: "ACTIVE"},{testCode: "CBC", analyteCode: "WBC", lowerBound: 4.0, upperBound: 11.0, unit: "10^9/L", status: "ACTIVE"}]});
    }
    if (path.includes("/worklist")) {
      return jsonRes({
        specimens: [
          {specimenId: SP.s3, orderId: LO.o3, patientId: P.kwame, accessionNo: "LAB3C5D7F9H2J", testDisplay: "Malaria RDT + Thick Smear + CBC", tests: ["MALARIA", "CBC"], priority: "STAT", orderStatus: "RECEIVED", status: "RECEIVED", receivedAt: nowIso(-32)},
          {specimenId: SP.s4, orderId: LO.o4, patientId: P.jean, accessionNo: "LAB5G6H8K9M2N", testDisplay: "Arterial Blood Gas + Lactate", tests: ["BMP"], priority: "STAT", orderStatus: "RECEIVED", status: "RECEIVED", receivedAt: nowIso(-21)},
        ],
      });
    }
    const reportsMatch = /\/orders\/([0-9a-f-]{36})\/reports$/i.exec(path);
    if (reportsMatch) {
      return jsonRes({reports: [{reportId: "30100001-cccc-4ccc-8ccc-000000000001", reportVersion: 1, releasedAt: nowIso(-45), amendmentReasonCode: null, amendmentNote: null, resultIds: ["40100001-cccc-4ccc-8ccc-000000000001", "40100002-cccc-4ccc-8ccc-000000000002"]}]});
    }
    const resultsMatch = /\/orders\/([0-9a-f-]{36})\/results$/i.exec(path);
    if (resultsMatch) {
      return jsonRes({
        results: [
          {resultId: "40100001-cccc-4ccc-8ccc-000000000001", testCode: "TROP", analyteCode: "Troponin I (hs)", valueKind: "QUANTITY", valueNumeric: 420, unit: "ng/L", referenceLower: 0, referenceUpper: 14, interpretation: "CRITICAL_HIGH", status: "VERIFIED", sourceSystem: "ANALYZER_ROCHE", observedAt: nowIso(-65), enteredAt: nowIso(-60), verifiedAt: nowIso(-48)},
          {resultId: "40100002-cccc-4ccc-8ccc-000000000002", testCode: "CBC", analyteCode: "Haemoglobin (Hb)", valueKind: "QUANTITY", valueNumeric: 13.4, unit: "g/dL", referenceLower: 12.0, referenceUpper: 16.5, interpretation: "NORMAL", status: "VERIFIED", sourceSystem: "ANALYZER_SYSMEX", observedAt: nowIso(-65), enteredAt: nowIso(-60), verifiedAt: nowIso(-48)},
          {resultId: "40100003-cccc-4ccc-8ccc-000000000003", testCode: "CBC", analyteCode: "WBC Count", valueKind: "QUANTITY", valueNumeric: 12.8, unit: "10^9/L", referenceLower: 4.0, referenceUpper: 11.0, interpretation: "HIGH", status: "VERIFIED", sourceSystem: "ANALYZER_SYSMEX", observedAt: nowIso(-65), enteredAt: nowIso(-60), verifiedAt: nowIso(-48)},
        ],
      });
    }
    const store = getOrderStore();
    const mergedOrders = [...store.labs, ...allOrders];
    const patLabMatch = /\/patients\/([0-9a-f-]{36})\/orders$/i.exec(path);
    if (patLabMatch) {
      return jsonRes({orders: mergedOrders.filter((o) => String(o.patientId || "").toLowerCase() === patLabMatch[1].toLowerCase())});
    }
    const singleOrder = /\/orders\/([0-9a-f-]{36})$/i.exec(path);
    if (singleOrder) {
      const found = mergedOrders.find(o => o.orderId === singleOrder[1].toLowerCase()) || mergedOrders[5] || allOrders[5];
      return jsonRes(found);
    }
    const statusMatch = /\/orders\/status\/([A-Z_]+)$/.exec(path);
    if (statusMatch) {
      return jsonRes({orders: mergedOrders.filter(o => o.status === statusMatch[1])});
    }
    return jsonRes({orders: mergedOrders});
  }

  // 11. Imaging (M12)
  if (path.startsWith("/api/v1/imaging/")) {
    if (path.includes("/worklists/results")) {
      return jsonRes({
        items: [
          {request_id: "im100001-dddd-4ddd-8ddd-000000000001", version_id: "imv-1", patient_id: P.jean, procedure_display: "CT Chest Pulmonary Angiogram", modality_code: "CT", verified_at: nowIso(-22), critical_finding: true},
          {request_id: "im100002-dddd-4ddd-8ddd-000000000002", version_id: "imv-2", patient_id: P.amadou, procedure_display: "Chest X-Ray PA/Lateral", modality_code: "XR", verified_at: nowIso(-68), critical_finding: false},
        ],
      });
    }
    if (path.includes("/worklists/verification")) {
      return jsonRes({
        items: [
          {requestId: "im100003-dddd-4ddd-8ddd-000000000003", patientId: P.jean, procedureDisplay: "CT Brain Non-Contrast", modalityCode: "CT", priority: "STAT", lifecycleState: "REPORTED", criticalFinding: true, reportedAt: nowIso(-15)},
          {requestId: "im100004-dddd-4ddd-8ddd-000000000004", patientId: P.kwame, procedureDisplay: "Abdominal Ultrasound FAST", modalityCode: "US", priority: "URGENT", lifecycleState: "REPORTED", criticalFinding: false, reportedAt: nowIso(-35)},
        ],
      });
    }
    if (path.includes("/worklists/acquisition")) {
      return jsonRes({
        items: [
          {requestId: "im100005-dddd-4ddd-8ddd-000000000005", patientId: P.chidi, procedureDisplay: "Pelvic & Hip X-Ray AP", modalityCode: "XR", priority: "STAT", lifecycleState: "SCHEDULED", scheduledAt: nowIso(10)},
          {requestId: "im100006-dddd-4ddd-8ddd-000000000006", patientId: P.fatoumata, procedureDisplay: "Obstetric Doppler Ultrasound", modalityCode: "US", priority: "URGENT", lifecycleState: "SCHEDULED", scheduledAt: nowIso(25)},
        ],
      });
    }
    const store = getOrderStore();
    return jsonRes({
      items: [
        ...store.imaging,
        {requestId: "im100003-dddd-4ddd-8ddd-000000000003", patientId: P.jean, procedureDisplay: "CT Brain Non-Contrast", modalityCode: "CT", priority: "STAT", lifecycleState: "ACQUIRED", requestedAt: nowIso(-55)},
        {requestId: "im100005-dddd-4ddd-8ddd-000000000005", patientId: P.chidi, procedureDisplay: "Pelvic & Hip X-Ray AP", modalityCode: "XR", priority: "STAT", lifecycleState: "SCHEDULED", requestedAt: nowIso(-40)},
        {requestId: "im100006-dddd-4ddd-8ddd-000000000006", patientId: P.fatoumata, procedureDisplay: "Obstetric Doppler Ultrasound", modalityCode: "US", priority: "URGENT", lifecycleState: "REQUESTED", requestedAt: nowIso(-20)},
        {requestId: "im100007-dddd-4ddd-8ddd-000000000007", patientId: P.mariama, procedureDisplay: "MRI Lumbar Spine", modalityCode: "MR", priority: "ROUTINE", lifecycleState: "ACQUIRED", requestedAt: nowIso(-110)},
      ],
    });
  }

  return jsonRes({items: [], ok: true});
}

function handlePharmacy(path) {
  if (path.endsWith("/queue")) {
    const store = getOrderStore();
    return jsonRes([
      ...store.pharmacyQueue,
      {orderId: "rx-001", patientId: P.jean, medicationDisplay: "Piperacillin-Tazobactam 4.5 g IV", priority: "STAT", latestDispenseStatus: null, requestedAt: nowIso(-28)},
      {orderId: "rx-002", patientId: P.amadou, medicationDisplay: "Ceftriaxone 1 g IV", priority: "URGENT", latestDispenseStatus: "RESERVED", requestedAt: nowIso(-44)},
      {orderId: "rx-003", patientId: P.aminata, medicationDisplay: "Amlodipine 10 mg Tab × 30", priority: "ROUTINE", latestDispenseStatus: "PREPARED", requestedAt: nowIso(-62)},
      {orderId: "rx-004", patientId: P.kwame, medicationDisplay: "Artemether-Lumefantrine 20/120 mg", priority: "STAT", latestDispenseStatus: "DENIED", requestedAt: nowIso(-19)},
      {orderId: "rx-005", patientId: P.fatoumata, medicationDisplay: "Ferrous Sulfate + Folic Acid × 30", priority: "ROUTINE", latestDispenseStatus: null, requestedAt: nowIso(-12)},
    ]);
  }
  if (path.endsWith("/exceptions")) {
    return jsonRes([
      {exceptionId: "px-001", orderId: "rx-001", patientId: P.amadou, kind: "STOP_REQUESTED", status: "OPEN", stopConfirmationStatus: "PENDING", reason: "High-risk Penicillin allergy flag review", createdAt: nowIso(-22)},
      {exceptionId: "px-002", orderId: "rx-004", patientId: P.kwame, kind: "RELEASE_DENIED", status: "OPEN", stopConfirmationStatus: null, reason: "Lot verification mismatch on shelf B2", createdAt: nowIso(-14)},
    ]);
  }
  if (path.endsWith("/movements")) {
    return jsonRes([
      {movementId: "pm-001", medicationDisplay: "Morphine Sulfate 10 mg/mL Amp", lotNumber: "MOR-26A", quantity: 4, status: "PROPOSED", reason: "ICU controlled stock transfer", proposedAt: nowIso(-18)},
      {movementId: "pm-002", medicationDisplay: "Midazolam 5 mg/mL Amp", lotNumber: "MID-26C", quantity: 6, status: "PROPOSED", reason: "Emergency resuscitation tray top-up", proposedAt: nowIso(-35)},
    ]);
  }
  if (path.endsWith("/stock")) {
    return jsonRes([
      {batchId: "sb-001", medicationDisplay: "Ceftriaxone 1 g Vial", lotNumber: "CEF-2611", onHand: 140, available: 128, status: "ACTIVE", expiryDate: dayOffset(210)},
      {batchId: "sb-002", medicationDisplay: "Oxytocin 10 IU Amp", lotNumber: "OXY-2409", onHand: 18, available: 0, status: "ACTIVE", expiryDate: dayOffset(-4)},
      {batchId: "sb-003", medicationDisplay: "Insulin Regular 100 IU/mL", lotNumber: "INS-2603", onHand: 12, available: 0, status: "QUARANTINED", expiryDate: dayOffset(60)},
      {batchId: "sb-004", medicationDisplay: "Enoxaparin 40 mg Syringe", lotNumber: "ENO-2607", onHand: 0, available: 0, status: "ACTIVE", expiryDate: dayOffset(145)},
    ]);
  }
  return jsonRes([]);
}

function handleOperations(path, url) {
  // Facility display profile (M29)
  if (path === "/api/v1/operations/M29/facility-profile/display" || path === "/api/v1/operations/M29/facility-profile") {
    return jsonRes({
      configured: true,
      version: 4,
      timeZone: "Africa/Douala",
      values: {
        hospitalName: "Saint-Raphaël University Hospital",
        defaultCurrency: "XAF",
        defaultLanguage: "en",
        dateFormat: "DD/MM/YYYY",
        timeFormat: "24H",
        city: "Douala-CM",
        address: "Boulevard de la République, Akwa, Douala",
        phone: "+237 233 42 18 90",
        email: "records@saint-raphael.cm",
        logoMediaType: null,
        logoBase64: null,
        sealMediaType: null,
        sealBase64: null,
      },
    });
  }

  // Theatre cases (M14)
  if (path === "/api/v1/operations/M14/cases") {
    return jsonRes([
      {caseId: "op100001-eeee-4eee-8eee-000000000001", patientRef: P.kwame, procedureCode: "Laparoscopic Appendicectomy", laterality: "RIGHT", roomCode: "OR-1", priority: "EMERGENCY", state: "PRE_OP_VERIFIED", scheduledStart: nowIso(35), signIn: "COMPLETED", readinessConfirmed: true},
      {caseId: "op100002-eeee-4eee-8eee-000000000002", patientRef: P.chidi, procedureCode: "Right Hip Hemiarthroplasty", laterality: "RIGHT", roomCode: "OR-2", priority: "URGENT", state: "BOOKED", scheduledStart: nowIso(120), signIn: "PENDING", readinessConfirmed: false},
    ]);
  }

  // Blood Bank (M15)
  if (path === "/api/v1/operations/M15/units") {
    const st = url.searchParams.get("state") || "AVAILABLE";
    const byState = {
      AVAILABLE: [
        {unitId: "bb-001", unitNumber: "CM-DLA-260411", groupCode: "O+", component: "Packed Red Cells", state: "AVAILABLE", expiryDate: dayOffset(5), expired: false},
        {unitId: "bb-002", unitNumber: "CM-DLA-260412", groupCode: "O-", component: "Packed Red Cells", state: "AVAILABLE", expiryDate: dayOffset(3), expired: false},
        {unitId: "bb-003", unitNumber: "CM-DLA-260415", groupCode: "A+", component: "Packed Red Cells", state: "AVAILABLE", expiryDate: dayOffset(19), expired: false},
        {unitId: "bb-004", unitNumber: "CM-DLA-260418", groupCode: "B+", component: "Fresh Frozen Plasma", state: "AVAILABLE", expiryDate: dayOffset(45), expired: false},
        {unitId: "bb-005", unitNumber: "CM-DLA-260401", groupCode: "AB+", component: "Platelet Concentrate", state: "AVAILABLE", expiryDate: dayOffset(-1), expired: true},
      ],
      RESERVED: [
        {unitId: "bb-006", unitNumber: "CM-DLA-260420", groupCode: "O+", component: "Packed Red Cells", state: "RESERVED", expiryDate: dayOffset(12), expired: false, reservation: {patientId: P.kwame, crossmatchStatus: "COMPATIBLE", reactionOpen: false}},
      ],
      QUARANTINED: [
        {unitId: "bb-007", unitNumber: "CM-DLA-260425", groupCode: "A-", component: "Whole Blood", state: "QUARANTINED", expiryDate: dayOffset(24), expired: false},
      ],
      RECEIVED: [
        {unitId: "bb-008", unitNumber: "CM-DLA-260429", groupCode: "O+", component: "Packed Red Cells", state: "RECEIVED", expiryDate: dayOffset(32), expired: false},
      ],
      ISSUED: [
        {unitId: "bb-009", unitNumber: "CM-DLA-260405", groupCode: "B+", component: "Packed Red Cells", state: "ISSUED", expiryDate: dayOffset(8), expired: false, reservation: {patientId: P.jean, reactionOpen: true}},
      ],
    };
    return jsonRes(byState[st] || []);
  }

  // Billing / Cashier / SYSCOHADA Accounting (M19) — stateful engine
  if (path.startsWith("/api/v1/operations/M19/billing/")) {
    getWardState();
    const m19Res = handleM19Get(path, url, jsonRes);
    if (m19Res) return m19Res;
  }

  // Stores / Procurement / Facilities (M21, M22, M23)
  if (path.includes("/M22/stores/reports/reorder")) {
    return jsonRes([
      {itemId: "st-001", itemCode: "MED-ENOX-40", name: "Enoxaparin 40 mg Syringe", usableAvailable: 6, reorderPoint: 30, unit: "syringe"},
      {itemId: "st-002", itemCode: "CONS-GLV-M", name: "Sterile Nitrile Gloves (M)", usableAvailable: 14, reorderPoint: 40, unit: "box"},
      {itemId: "st-003", itemCode: "LAB-EDTA-4", name: "EDTA K3 Vacuum Tubes 4 mL", usableAvailable: 22, reorderPoint: 50, unit: "tray"},
    ]);
  }
  if (path.includes("/M22/stores/reports/expiry")) {
    return jsonRes([
      {itemId: "st-004", itemCode: "MED-OXY-10", name: "Oxytocin 10 IU Amp", lotNumber: "OXY-2409", usableAvailable: 18, expiryDate: dayOffset(11)},
      {itemId: "st-005", itemCode: "LAB-RDT-MAL", name: "Malaria Pf/Pan Rapid Kit", lotNumber: "MAL-2588", usableAvailable: 45, expiryDate: dayOffset(19)},
    ]);
  }
  if (path === "/api/v1/operations/M22/items") {
    return jsonRes({
      items: [
        {id: "m22-1", title: "Surgical Gauze 10×10 cm", status: "ACTIVE", quantity: 320, updatedAt: nowIso(-100)},
        {id: "m22-2", title: "IV Cannula 18G Green", status: "LOW_STOCK", quantity: 18, updatedAt: nowIso(-50)},
        {id: "m22-3", title: "0.9% Sodium Chloride 500 mL", status: "ACTIVE", quantity: 410, updatedAt: nowIso(-20)},
      ],
    });
  }
  if (path === "/api/v1/operations/M21/items") {
    return jsonRes({
      items: [
        {id: "m21-1", title: "PO-2026-0412 · Essential Antibiotics Restock", status: "PENDING_APPROVAL", amount: 4250000, currency: "XAF", updatedAt: nowIso(-180)},
        {id: "m21-2", title: "PO-2026-0418 · Haematology Reagents Q4", status: "ORDERED", amount: 2890000, currency: "XAF", updatedAt: nowIso(-65)},
        {id: "m21-3", title: "REQ-2026-0901 · ICU Ventilator Circuits", status: "SUBMITTED", amount: 960000, currency: "XAF", updatedAt: nowIso(-25)},
      ],
    });
  }
  if (path.includes("/M23/maintenance/inspections/pending")) {
    return jsonRes({
      items: [
        {id: "pm-1", assetName: "Mindray BeneHeart Defibrillator (ED-1)", severity: "CRITICAL", dueAt: nowIso(-40), status: "OVERDUE"},
        {id: "pm-2", assetName: "Dräger Evita V300 Ventilator (ICU-02)", severity: "HIGH", dueAt: nowIso(180), status: "DUE"},
      ],
    });
  }
  if (path === "/api/v1/operations/M23/items") {
    return jsonRes({
      items: [
        {id: "m23-1", title: "Autoclave #2 Pressure Sensor Fault", status: "IN_PROGRESS", priority: "HIGH", updatedAt: nowIso(-90)},
        {id: "m23-2", title: "Backup Generator 500 kVA Monthly Load Test", status: "SCHEDULED", priority: "MEDIUM", updatedAt: nowIso(-40)},
      ],
    });
  }

  // Notifications Inbox (M37)
  if (path.includes("/connectors/M37/inbox") || path.includes("/connectors/M37/queue")) {
    return jsonRes({
      items: [
        {itemId: "ntf-001", title: "Critical Lab K+ 6.4 mmol/L — ICU Bed 02", severity: "CRITICAL", state: "ESCALATED", ackDeadlineAt: nowIso(10), createdAt: nowIso(-14)},
        {itemId: "ntf-002", title: "Ward A handover waiting for acceptance", severity: "HIGH", state: "DELIVERED", ackDeadlineAt: nowIso(25), createdAt: nowIso(-22)},
      ],
    });
  }

  // Facility Config Items (M29)
  if (path === "/api/v1/operations/M29/items") {
    return jsonRes({
      items: [
        {id: "m29-1", title: "ED Triage Acuity Scale v3 (P1–P5)", status: "IN_FORCE", updatedAt: nowIso(-600)},
        {id: "m29-2", title: "Night-shift Pharmacy Release Policy", status: "PENDING_REVIEW", updatedAt: nowIso(-95)},
      ],
    });
  }

  // Transport (M25), Mortuary (M27), Incidents/Risk (M31), Medical Devices (M36)
  if (path === "/api/v1/operations/M25/items") {
    return jsonRes({
      items: [
        {id: "m25-1", title: "Ambulance Transfer — Jean-Baptiste Kouassi (CT Suite)", status: "DISPATCHED", priority: "STAT", updatedAt: nowIso(-18)},
        {id: "m25-2", title: "Porter Request — Wheelchair Ward A to Imaging", status: "PENDING", priority: "ROUTINE", updatedAt: nowIso(-32)},
      ],
    });
  }
  if (path === "/api/v1/operations/M27/cases") {
    return jsonRes({
      items: [
        {id: "m27-1", caseNumber: "MRT-2026-0041", status: "DOCUMENTATION_PENDING", updatedAt: nowIso(-240)},
      ],
    });
  }
  if (path.startsWith("/api/v1/operations/M31/")) {
    return handleM31(path, url, "GET", null);
  }
  if (path.includes("/M36/")) {
    return jsonRes({
      items: [
        {id: "m36-1", deviceName: "Mindray uMEC12 Bedside Monitor — ICU-02", status: "ONLINE", lastSeenAt: nowIso(-2)},
        {id: "m36-2", deviceName: "Sysmex XN-1000 Haematology Analyser", status: "ONLINE", lastSeenAt: nowIso(-5)},
      ],
    });
  }

  return jsonRes({items: []});
}

function handleScheduling(path) {
  const RES = {
    cardio: "71000001-1111-4111-8111-000000000001",
    med: "71000002-1111-4111-8111-000000000002",
    opd: "71000003-1111-4111-8111-000000000003",
    diab: "71000004-1111-4111-8111-000000000004",
  };
  const SLOTS = [
    {id: "72000001-2222-4222-8222-000000000001", status: "BOOKED", version: 2, created_at: nowIso(-300), starts_at: nowIso(-15), ends_at: nowIso(15), resource_id: RES.cardio},
    {id: "72000002-2222-4222-8222-000000000002", status: "BOOKED", version: 1, created_at: nowIso(-280), starts_at: nowIso(20), ends_at: nowIso(50), resource_id: RES.med},
    {id: "72000003-2222-4222-8222-000000000003", status: "OPEN", version: 1, created_at: nowIso(-260), starts_at: nowIso(60), ends_at: nowIso(90), resource_id: RES.opd},
    {id: "72000004-2222-4222-8222-000000000004", status: "OPEN", version: 1, created_at: nowIso(-240), starts_at: nowIso(110), ends_at: nowIso(140), resource_id: RES.diab},
  ];
  const RESOURCES = [
    {id: RES.cardio, status: "ACTIVE", version: 1, created_at: nowIso(-2000), resource_code: "CARDIO_RM2", resource_type: "CLINIC", roster_required: true, required_qualification: "CARDIOLOGY"},
    {id: RES.med, status: "ACTIVE", version: 1, created_at: nowIso(-2000), resource_code: "INTMED_RM1", resource_type: "CLINIC", roster_required: true},
    {id: RES.opd, status: "ACTIVE", version: 1, created_at: nowIso(-2000), resource_code: "OPD_BOX4", resource_type: "ROOM", roster_required: false},
    {id: RES.diab, status: "ACTIVE", version: 1, created_at: nowIso(-2000), resource_code: "DIAB_CLINIC", resource_type: "CLINIC", roster_required: false},
  ];
  const APPT_ROWS = [
    {id: "a1000001-ffff-4fff-8fff-000000000001", status: "ARRIVED", version: 2, created_at: nowIso(-180), starts_at: nowIso(-15), ends_at: nowIso(15), patient_ref: P.amadou, resource_id: RES.cardio, slot_id: SLOTS[0].id},
    {id: "a1000002-ffff-4fff-8fff-000000000002", status: "CONFIRMED", version: 1, created_at: nowIso(-160), starts_at: nowIso(20), ends_at: nowIso(50), patient_ref: P.aminata, resource_id: RES.med, slot_id: SLOTS[1].id},
    {id: "a1000003-ffff-4fff-8fff-000000000003", status: "CONFIRMED", version: 1, created_at: nowIso(-140), starts_at: nowIso(60), ends_at: nowIso(90), patient_ref: P.mariama, resource_id: RES.opd, slot_id: SLOTS[2].id},
    {id: "a1000004-ffff-4fff-8fff-000000000004", status: "REQUESTED", version: 1, created_at: nowIso(-120), starts_at: nowIso(110), ends_at: nowIso(140), patient_ref: P.ibrahim, resource_id: RES.diab, slot_id: SLOTS[3].id},
  ];

  if (path.endsWith("/facility/settings")) {
    return jsonRes({configured: true, timeZone: "Africa/Douala", version: 3});
  }
  if (path.endsWith("/staff-resources") || path.endsWith("/resources")) {
    return jsonRes(RESOURCES);
  }
  if (path.endsWith("/resources/page")) {
    return jsonRes({items: RESOURCES});
  }
  const availMatch = /\/resources\/([0-9a-f-]{36})\/availability$/i.exec(path);
  if (availMatch) {
    const rid = availMatch[1].toLowerCase();
    const resObj = RESOURCES.find((r) => r.id === rid) || RESOURCES[0];
    return jsonRes({
      resourceId: resObj.id,
      resourceCode: resObj.resource_code,
      slots: SLOTS.filter((s) => s.status === "OPEN").map((s) => ({slotId: s.id, startsAt: s.starts_at, endsAt: s.ends_at})),
    });
  }
  if (path.endsWith("/slots")) {
    return jsonRes(SLOTS);
  }
  if (path.endsWith("/slots/page")) {
    return jsonRes({items: SLOTS});
  }
  if (path.includes("/waitlist")) {
    const waitItems = [
      {id: "73000001-3333-4333-8333-000000000001", status: "WAITING", version: 1, created_at: nowIso(-420), patient_ref: P.ibrahim, resource_id: RES.cardio, priority: 2, offer_expires_at: null},
      {id: "73000002-3333-4333-8333-000000000002", status: "OFFERED", version: 2, created_at: nowIso(-180), patient_ref: P.nadine, resource_id: RES.opd, priority: 5, offer_expires_at: nowIso(240)},
    ];
    return jsonRes(path.endsWith("/waitlist") ? waitItems : {items: waitItems});
  }
  if (path.endsWith("/appointments/day")) {
    return jsonRes({
      total: 4,
      truncated: false,
      hasMore: false,
      statusCounts: {ARRIVED: 1, CONFIRMED: 2, REQUESTED: 1, FULFILLED: 0, NO_SHOW: 0},
      items: [
        {appointmentId: APPT_ROWS[0].id, patientRef: P.amadou, status: "ARRIVED", startsAt: nowIso(-15), endsAt: nowIso(15), resourceCode: "Cardiology Room 2", resourceType: "CLINIC"},
        {appointmentId: APPT_ROWS[1].id, patientRef: P.aminata, status: "CONFIRMED", startsAt: nowIso(20), endsAt: nowIso(50), resourceCode: "Internal Medicine 1", resourceType: "CLINIC"},
        {appointmentId: APPT_ROWS[2].id, patientRef: P.mariama, status: "CONFIRMED", startsAt: nowIso(60), endsAt: nowIso(90), resourceCode: "General Outpatient 4", resourceType: "ROOM"},
        {appointmentId: APPT_ROWS[3].id, patientRef: P.ibrahim, status: "REQUESTED", startsAt: nowIso(110), endsAt: nowIso(140), resourceCode: "Diabetology Clinic", resourceType: "CLINIC"},
      ],
    });
  }
  if (path.endsWith("/appointments/page")) {
    return jsonRes({items: APPT_ROWS});
  }
  if (path.endsWith("/appointments")) {
    return jsonRes(APPT_ROWS);
  }
  if (/\/appointments\/[0-9a-f-]{36}\/links$/i.test(path)) {
    return jsonRes({encounterRef: E.amadou, referralRef: null, linkedAt: nowIso(-10)});
  }
  if (/\/appointments\/[0-9a-f-]{36}\/history$/i.test(path)) {
    return jsonRes({
      events: [
        {action: "BOOKED", version: 1, created_at: nowIso(-180), actor_id: "99999999-9999-4999-8999-999999999901"},
        {action: "CONFIRMED", version: 2, created_at: nowIso(-90), actor_id: "99999999-9999-4999-8999-999999999901"},
      ],
    });
  }
  if (/\/appointments\/[0-9a-f-]{36}$/i.test(path)) {
    return jsonRes({startsAt: nowIso(-15), endsAt: nowIso(15), resourceCode: "CARDIO_RM2", resourceType: "CLINIC"});
  }
  return jsonRes({items: APPT_ROWS});
}

function handleReferrals() {
  return jsonRes({
    items: [
      {id: "f6000001-1234-4234-8234-000000000001", patient_ref: P.jean, status: "SENT", urgency: "EMERGENCY", owner_side: "RECEIVING", response_deadline: nowIso(45), updated_at: nowIso(-20), created_at: nowIso(-40)},
      {id: "f6000002-1234-4234-8234-000000000002", patient_ref: P.aminata, status: "ACCEPTED", urgency: "URGENT", owner_side: "REFERRING", response_deadline: nowIso(240), updated_at: nowIso(-60), created_at: nowIso(-180)},
    ],
  });
}

function handleInsurance(path) {
  if (path.includes("/authorizations")) {
    return jsonRes({
      items: [
        {authorizationId: "auth-001", patientId: P.chidi, payerName: "CNPS Santé", status: "PENDING", amount: 340000, currency: "XAF", requestedAt: nowIso(-110)},
      ],
    });
  }
  return jsonRes({
    items: [
      {claimId: "clm-001", claimNumber: "CLM-26-1091", patientId: P.amadou, payerName: "Allianz Cameroun", status: "SUBMITTED", amount: 185000, currency: "XAF", submittedAt: nowIso(-360)},
      {claimId: "clm-002", claimNumber: "CLM-26-1094", patientId: P.aminata, payerName: "AXA Santé", status: "UNDER_REVIEW", amount: 92500, currency: "XAF", submittedAt: nowIso(-140)},
    ],
  });
}

function handleHr(path) {
  if (path.includes("/leave-requests")) {
    return jsonRes({
      items: [
        {id: "lv-001", staffName: "Clarisse Ndongo (RN)", leaveType: "ANNUAL", status: "SUBMITTED", startsOn: dayOffset(7), endsOn: dayOffset(14)},
        {id: "lv-002", staffName: "Dr. Pascal Eboa", leaveType: "CME_TRAINING", status: "SUBMITTED", startsOn: dayOffset(3), endsOn: dayOffset(5)},
      ],
    });
  }
  if (path.includes("/changes") || path.includes("/payment-account-changes")) {
    return jsonRes({
      items: [
        {id: "hc-001", staffName: "Samuel Mballa (Lab Tech)", changeType: "BANK_IBAN_UPDATE", status: "REQUESTED", requestedAt: nowIso(-160)},
      ],
    });
  }
  if (path.includes("/attendance/overlaps")) {
    return jsonRes({items: []});
  }
  // The M24 service serves payroll runs at /hr/runs (proxied as /api/hr/proxy/runs); "payroll-runs" never existed (audit PA-10).
  if (/\/runs(?:\/|$)/.test(path)) {
    return jsonRes({
      items: [
        {id: "pr-001", periodLabel: "December 2026 — Mid-Month", status: "DRAFT", employeeCount: 284, updatedAt: nowIso(-220)},
      ],
    });
  }
  if (path.includes("/rosters/") && path.endsWith("/check")) {
    return jsonRes({ok: true, gaps: 1, uncoveredShifts: [{shiftCode: "NIGHT-ICU", date: dayOffset(1), needed: 1}]});
  }
  if (/\/rosters\/[0-9a-f-]{36}$/i.test(path)) {
    return jsonRes({
      id: "r1000001-3456-4456-8456-000000000001",
      shifts: [
        {id: "sh-1", templateCode: "DAY-WARD-A", staffNumber: "RN-104", familyName: "Ndongo", startsAt: nowIso(-180), endsAt: nowIso(300), overtime: false},
        {id: "sh-2", templateCode: "DAY-ICU", staffNumber: "RN-118", familyName: "Tchoumba", startsAt: nowIso(-180), endsAt: nowIso(300), overtime: true},
      ],
    });
  }
  return jsonRes({
    items: [
      {id: "r1000001-3456-4456-8456-000000000001", departmentCode: "MED-A", periodStart: dayOffset(-2), periodEnd: dayOffset(12), period_end: dayOffset(12), status: "PUBLISHED"},
      {id: "r1000002-3456-4456-8456-000000000002", departmentCode: "ICU", periodStart: dayOffset(-2), periodEnd: dayOffset(12), period_end: dayOffset(12), status: "PUBLISHED"},
    ],
  });
}

function getM31State() {
  const g = globalThis;
  if (!g.__medicuriaSyntheticM31) {
    const TPL1 = "d1000001-3100-4100-8100-000000000001";
    const TPL2 = "d1000002-3100-4100-8100-000000000002";
    const TPL3 = "d1000003-3100-4100-8100-000000000003";
    const DOC1 = "d2000001-3100-4100-8100-000000000001";
    const DOC2 = "d2000002-3100-4100-8100-000000000002";
    const DOC3 = "d2000003-3100-4100-8100-000000000003";
    const DIG1 = "a7f3c91e4b2d8065e1f0a9c3b8d7e6f5a4c3b2d1e0f9a8b7c6d5e4f3a2b1c0d1";
    const DIG2 = "b8e4d02f5c3e9176f2a1b0d4c9e8f7a6b5d4c3e2f1a0b9c8d7e6f5a4b3c2d1e2";
    const DIG3 = "c9f5e13a6d4f0287a3b2c1e5d0f9a8b7c6e5d4f3a2b1c0d9e8f7a6b5c4d3e2f3";
    g.__medicuriaSyntheticM31 = {
      items: [
        {id: TPL1, recordType: "TEMPLATE", status: "PUBLISHED", version: 3, fields: {title: "Discharge Summary (A4 Bilingual)", module: "M04", code: "P08"}},
        {id: TPL2, recordType: "TEMPLATE", status: "DRAFT", version: 1, fields: {title: "Informed Surgical Consent Form", module: "M32", code: "P12"}},
        {id: TPL3, recordType: "TEMPLATE", status: "APPROVED", version: 2, fields: {title: "Emergency Triage & Handover Sheet", module: "M03", code: "DOC-M03-01"}},
        {id: "d5000001-3100-4100-8100-000000000001", recordType: "RETENTION_CODE", status: "ACTIVE", version: 1, fields: {retentionCode: "CLINICAL_INPATIENT_20Y", retentionPeriodMonths: 240, reviewBasisRef: "MOH-CMR-2024-ART18"}},
        {id: "d5000002-3100-4100-8100-000000000001", recordType: "RETENTION_CODE", status: "ACTIVE", version: 1, fields: {retentionCode: "SURGICAL_RECORD_30Y", retentionPeriodMonths: 360, reviewBasisRef: "MOH-CMR-2024-ART22"}},
        {id: "d5000003-3100-4100-8100-000000000001", recordType: "RETENTION_CODE", status: "ACTIVE", version: 1, fields: {retentionCode: "CONSENT_15Y", retentionPeriodMonths: 180, reviewBasisRef: "MOH-CMR-2024-ART14"}},
      ],
      definitions: {
        [TPL1]: {
          itemId: TPL1, definitionVersion: 3, contentDigest: DIG1, fieldSchemaDigest: DIG2, renderVersion: "2.2.0", storageRef: "m31://templates/p08-v3",
          definition: {
            schemaVersion: "1", layout: {columns: 2},
            sections: [
              {key: "clinicalSummary", title: {en: "Hospital course & diagnoses", fr: "Évolution hospitalière et diagnostics"}, fields: [
                {key: "admissionReason", type: "textarea", label: {en: "Reason for admission", fr: "Motif d’admission"}, required: true, binding: "encounter.admissionReason"},
                {key: "primaryDiagnosis", type: "text", label: {en: "Primary discharge diagnosis", fr: "Diagnostic principal de sortie"}, required: true, binding: "diagnosis.primary"},
                {key: "dischargeDisposition", type: "select", label: {en: "Discharge disposition", fr: "Mode de sortie"}, required: true, options: [
                  {value: "HOME", label: {en: "Discharged home", fr: "Retour à domicile"}},
                  {value: "TRANSFER", label: {en: "Transferred to specialty centre", fr: "Transféré vers un centre spécialisé"}},
                ]},
              ]},
              {key: "followUp", title: {en: "Medications & follow-up", fr: "Traitements et suivi"}, fields: [
                {key: "dischargeMeds", type: "textarea", label: {en: "Reconciled discharge medications", fr: "Ordonnance de sortie conciliée"}, required: true},
                {key: "followUpDate", type: "date", label: {en: "Follow-up clinic date", fr: "Date de consultation de suivi"}, required: false},
                {key: "redFlagsExplained", type: "checkbox", label: {en: "Warning signs reviewed with patient", fr: "Signes d’alerte expliqués au patient"}, required: true},
              ]},
            ],
          },
        },
        [TPL2]: {
          itemId: TPL2, definitionVersion: 1, contentDigest: DIG2, fieldSchemaDigest: DIG3, renderVersion: "2.2.0", storageRef: "m31://templates/p12-v1",
          definition: {
            schemaVersion: "1", layout: {columns: 1},
            sections: [
              {key: "procedureInfo", title: {en: "Procedure disclosure", fr: "Information sur l’intervention"}, fields: [
                {key: "procedureName", type: "text", label: {en: "Proposed procedure", fr: "Acte proposé"}, required: true},
                {key: "risksBenefits", type: "textarea", label: {en: "Material risks, benefits & alternatives", fr: "Risques majeurs, bénéfices et alternatives"}, required: true},
                {key: "patientConsent", type: "checkbox", label: {en: "Voluntary informed consent confirmed", fr: "Consentement libre et éclairé confirmé"}, required: true},
              ]},
            ],
          },
        },
        [TPL3]: {
          itemId: TPL3, definitionVersion: 2, contentDigest: DIG3, fieldSchemaDigest: DIG1, renderVersion: "2.2.0", storageRef: "m31://templates/m03-v2",
          definition: {
            schemaVersion: "1", layout: {columns: 2},
            sections: [
              {key: "triageCore", title: {en: "Emergency triage assessment", fr: "Évaluation de triage"}, fields: [
                {key: "acuity", type: "select", label: {en: "Acuity level", fr: "Niveau d’urgence"}, required: true, options: [
                  {value: "RED", label: {en: "Immediate (Red)", fr: "Immédiat (Rouge)"}},
                  {value: "ORANGE", label: {en: "Very urgent (Orange)", fr: "Très urgent (Orange)"}},
                  {value: "YELLOW", label: {en: "Urgent (Yellow)", fr: "Urgent (Jaune)"}},
                ]},
                {key: "chiefComplaint", type: "textarea", label: {en: "Chief complaint", fr: "Motif de recours"}, required: true},
              ]},
            ],
          },
        },
      },
      documents: [
        {
          itemId: DOC1, title: "Discharge Summary — Amadou Diallo (Cardiology)", status: "DOCUMENT_SIGNED", itemVersion: 2, documentVersion: 1, language: "en",
          contentDigest: DIG1, signatureRef: "SIG-2026-0842-DR-NDIAYE", signedAt: nowIso(-210),
          accessScope: {facilityId: SYNTHETIC_FACILITY_ID, readPermission: "m31:read", printPermission: "m31:print", canPrint: true},
          retentionCode: "CLINICAL_INPATIENT_20Y", retentionPeriodMonths: 240, retentionCodeStatus: "ACTIVE", retentionBasisRef: "MOH-CMR-2024-ART18", retentionReviewAt: dayOffset(365),
          printCount: 1, lastPrintedAt: nowIso(-180), printRefusal: null,
          versions: [{documentVersion: 1, disposition: "SIGNED", language: "en", contentDigest: DIG1, retentionCode: "CLINICAL_INPATIENT_20Y", recordedAt: nowIso(-210)}],
          prints: [{printId: "d3000001-3100-4100-8100-000000000001", printSequence: 1, documentVersion: 1, printKind: "ORIGINAL", copyNumber: 1, purpose: "Patient discharge handover copy", printedBy: "Dr. M. Ndiaye", printedAt: nowIso(-180)}],
        },
        {
          itemId: DOC2, title: "Operative Summary — Jean-Baptiste Kouassi (Orthopaedics)", status: "DOCUMENT_SIGNED", itemVersion: 3, documentVersion: 2, language: "fr",
          contentDigest: DIG2, signatureRef: "SIG-2026-0839-DR-MBALLA", signedAt: nowIso(-340),
          accessScope: {facilityId: SYNTHETIC_FACILITY_ID, readPermission: "m31:read", printPermission: "m31:print", canPrint: true},
          retentionCode: "SURGICAL_RECORD_30Y", retentionPeriodMonths: 360, retentionCodeStatus: "ACTIVE", retentionBasisRef: "MOH-CMR-2024-ART22", retentionReviewAt: dayOffset(730),
          printCount: 0, lastPrintedAt: null, printRefusal: null,
          versions: [
            {documentVersion: 1, disposition: "AMENDMENT", language: "fr", contentDigest: DIG3, retentionCode: "SURGICAL_RECORD_30Y", recordedAt: nowIso(-400)},
            {documentVersion: 2, disposition: "RESIGNED", language: "fr", contentDigest: DIG2, retentionCode: "SURGICAL_RECORD_30Y", recordedAt: nowIso(-340)},
          ],
          prints: [],
        },
        {
          itemId: DOC3, title: "Informed Consent Copy — Aminata Touré (Endoscopy)", status: "DOCUMENT_DRAFT", itemVersion: 1, documentVersion: 1, language: "en",
          contentDigest: DIG3, signatureRef: null, signedAt: null,
          accessScope: {facilityId: SYNTHETIC_FACILITY_ID, readPermission: "m31:read", printPermission: "m31:print", canPrint: false},
          retentionCode: "CONSENT_15Y", retentionPeriodMonths: 180, retentionCodeStatus: "ACTIVE", retentionBasisRef: "MOH-CMR-2024-ART14", retentionReviewAt: dayOffset(180),
          printCount: 0, lastPrintedAt: null, printRefusal: "document_not_signed",
          versions: [{documentVersion: 1, disposition: "DRAFT", language: "en", contentDigest: DIG3, retentionCode: "CONSENT_15Y", recordedAt: nowIso(-60)}],
          prints: [],
        },
      ],
      printHtml: {},
      branding: {
        nameEn: "Medicuria Teaching Hospital — Douala",
        nameFr: "Hôpital Universitaire Medicuria — Douala",
        address: "Boulevard de la Liberté, Akwa, Douala, Cameroon",
        contact: "+237 233 42 18 90 · records@medicuria.org",
        footerEn: "Medicuria Clinical Information System — Controlled institutional record. Verify via QR code.",
        footerFr: "Système d’information clinique Medicuria — Document institutionnel contrôlé. Vérifier par code QR.",
      },
    };
  }
  return g.__medicuriaSyntheticM31;
}

function handleM31(path, url, method, body) {
  const st = getM31State();
  const rel = path.replace(/^\/api\/v1\/operations\/M31\//, "");

  if (rel === "print-branding") return jsonRes({branding: st.branding});
  if (rel === "signing-settings") {
    return jsonRes({settings: {version: 2, dischargeSummaryTitles: ["Discharge summary", "Résumé de sortie"], requireNativeSignature: true, countersignatureRequired: false}});
  }
  if (rel === "signer-credentials") {
    return jsonRes({items: [{credentialId: "d4000001-3100-4100-8100-000000000001", staffName: "Dr. M. Ndiaye", licence: "ONMC-4421", status: "ACTIVE", validFrom: dayOffset(-180), validUntil: dayOffset(545)}]});
  }
  if (rel === "retention/catalogue") {
    return jsonRes({items: [
      {code: "CLINICAL_INPATIENT_20Y", months: 240, basisRef: "MOH-CMR-2024-ART18", status: "ACTIVE"},
      {code: "SURGICAL_RECORD_30Y", months: 360, basisRef: "MOH-CMR-2024-ART22", status: "ACTIVE"},
      {code: "CONSENT_15Y", months: 180, basisRef: "MOH-CMR-2024-ART14", status: "ACTIVE"},
    ]});
  }
  if (rel === "retention/review-due") return jsonRes({items: []});

  if (rel === "items") {
    if (method === "POST" && body) {
      const id = `d10000${String(st.items.length + 10).padStart(2, "0")}-3100-4100-8100-000000000001`;
      const created = {id, recordType: body.recordType || "TEMPLATE", status: "DRAFT", version: 1, fields: body.fields || {title: "New Template"}};
      st.items.unshift(created);
      return jsonRes(created, 201);
    }
    return jsonRes(st.items);
  }

  const tplDefMatch = /^templates\/([0-9a-f-]{36})\/definition$/i.exec(rel);
  if (tplDefMatch) {
    const id = tplDefMatch[1];
    if (method === "POST" && body) {
      const prev = st.definitions[id];
      const next = {
        itemId: id,
        definitionVersion: (prev?.definitionVersion || 0) + 1,
        definition: body.definition || body,
        contentDigest: "e1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2",
        fieldSchemaDigest: "f2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3",
        renderVersion: "2.2.0",
        storageRef: `m31://templates/${id}/v${(prev?.definitionVersion || 0) + 1}`,
      };
      st.definitions[id] = next;
      return jsonRes(next, 200);
    }
    if (st.definitions[id]) return jsonRes(st.definitions[id]);
    return jsonRes({error: "not_found"}, 404);
  }

  const transMatch = /^items\/([0-9a-f-]{36})\/transitions$/i.exec(rel);
  if (transMatch && method === "POST") {
    const item = st.items.find((x) => x.id === transMatch[1]);
    if (item && body?.action) {
      const nextMap = {APPROVE: "APPROVED", PUBLISH: "PUBLISHED", RETIRE: "RETIRED"};
      item.status = nextMap[body.action] || item.status;
      item.version += 1;
      return jsonRes(item, 200);
    }
  }

  if (rel === "documents") {
    const statusFilter = url.searchParams.get("status");
    const list = statusFilter ? st.documents.filter((d) => d.status === statusFilter) : st.documents;
    return jsonRes(list);
  }

  const docMatch = /^documents\/([0-9a-f-]{36})$/i.exec(rel);
  if (docMatch) {
    const doc = st.documents.find((d) => d.itemId === docMatch[1]);
    return doc ? jsonRes(doc) : jsonRes({error: "not_found"}, 404);
  }

  const printRelMatch = /^documents\/([0-9a-f-]{36})\/print-releases$/i.exec(rel);
  if (printRelMatch && method === "POST") {
    const doc = st.documents.find((d) => d.itemId === printRelMatch[1]);
    if (!doc) return jsonRes({error: "not_found"}, 404);
    const seq = doc.prints.length + 1;
    const printId = `d30000${String(seq + 10).padStart(2, "0")}-3100-4100-8100-000000000001`;
    const kind = body?.printKind || (seq === 1 ? "ORIGINAL" : "COPY");
    const html = `<!doctype html><html lang="${doc.language || "en"}"><head><meta charset="utf-8"><title>${doc.title}</title><style>body{font-family:system-ui,sans-serif;margin:24px;color:#0f172a}header{border-bottom:2px solid #0f766e;padding-bottom:12px;margin-bottom:16px;display:flex;justify-content:space-between}code{font-family:monospace;font-size:12px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:16px 0;padding:12px;border:1px solid #cbd5e1}</style></head><body data-print-release="${printId}"><header><div><strong>${st.branding.nameEn}</strong><div>${st.branding.address}</div></div><div><strong>Print #${seq} (${kind})</strong><div>Digest: <code>${doc.contentDigest?.slice(0, 16)}</code></div></div></header><h1>${doc.title}</h1><div class="meta"><div><strong>Version:</strong> v${doc.documentVersion}</div><div><strong>Signature:</strong> ${doc.signatureRef || "Pending"}</div><div><strong>Retention:</strong> ${doc.retentionCode}</div><div><strong>Purpose:</strong> ${body?.printPurpose || "Clinical copy"}</div></div><p>Verified institutional rendition released via the Medicuria controlled print pipeline.</p></body></html>`;
    const row = {printId, printSequence: seq, documentVersion: doc.documentVersion || 1, printKind: kind, copyNumber: seq, purpose: body?.printPurpose || "Clinical copy", printedBy: "Authorized Staff", printedAt: nowIso(0)};
    doc.prints.unshift(row);
    doc.printCount = doc.prints.length;
    doc.lastPrintedAt = row.printedAt;
    st.printHtml[printId] = html;
    return jsonRes({printId, itemId: doc.itemId, documentVersion: doc.documentVersion || 1, contentDigest: doc.contentDigest, printSequence: seq, printKind: kind, copyNumber: seq, printedAt: row.printedAt, html}, 200);
  }

  const docContentMatch = /^documents\/([0-9a-f-]{36})\/content$/i.exec(rel);
  if (docContentMatch) {
    const doc = st.documents.find((d) => d.itemId === docContentMatch[1]);
    if (!doc) return jsonRes({error: "not_found"}, 404);
    const tplDef = st.definitions[doc.templateId] || Object.values(st.definitions)[0];
    if (method === "POST" && body) {
      doc.values = {...(doc.values || {}), ...(body.values || {})};
      if (body.language === "en" || body.language === "fr") doc.language = body.language;
      doc.itemVersion = (doc.itemVersion || 1) + 1;
      return jsonRes({
        itemId: doc.itemId, itemVersion: doc.itemVersion, status: doc.status,
        definition: tplDef.definition, values: doc.values, language: doc.language || "en",
        contentDigest: doc.contentDigest, storageRef: `m31://documents/${doc.itemId}/v${doc.itemVersion}`,
      }, 200);
    }
    return jsonRes({
      itemId: doc.itemId, itemVersion: doc.itemVersion || 1, status: doc.status,
      definition: tplDef.definition,
      values: doc.values || {admissionReason: "Acute clinical episode managed per institutional protocol.", primaryDiagnosis: "Confirmed clinical diagnosis", followUpPlan: "Outpatient follow-up in 14 days."},
      language: doc.language || "en",
      contentDigest: doc.contentDigest, storageRef: `m31://documents/${doc.itemId}/v${doc.itemVersion || 1}`,
    });
  }

  const docSigMatch = /^documents\/([0-9a-f-]{36})\/signatures$/i.exec(rel);
  if (docSigMatch) {
    const doc = st.documents.find((d) => d.itemId === docSigMatch[1]);
    if (!doc) return jsonRes({error: "not_found"}, 404);
    const signatures = doc.signatureRef ? [{
      signatureId: "d6000001-3100-4100-8100-000000000001",
      role: "AUTHOR", signerName: "Dr. M. Ndiaye", licence: "ONMC-4421",
      signedAt: doc.signedAt || nowIso(-180), contentDigest: doc.contentDigest, status: "VALID",
    }] : [];
    return jsonRes({signatures, revocationReasons: ["CLINICAL_CORRECTION", "WRONG_PATIENT_CHART", "SUPERSEDED_BY_AMENDMENT"]});
  }

  const sigReviewMatch = /^documents\/([0-9a-f-]{36})\/(signing-reviews|countersigning-reviews)$/i.exec(rel);
  if (sigReviewMatch && method === "POST") {
    const doc = st.documents.find((d) => d.itemId === sigReviewMatch[1]);
    if (!doc) return jsonRes({error: "not_found"}, 404);
    return jsonRes({
      itemId: doc.itemId, itemVersion: doc.itemVersion || 1, status: doc.status,
      contentDigest: doc.contentDigest, language: doc.language || "en",
      amendmentReason: body?.amendmentReason,
    }, 200);
  }

  const storedHtmlMatch = /^documents\/([0-9a-f-]{36})\/(print-releases|renditions)\/([^/]+)$/i.exec(rel);
  if (storedHtmlMatch) {
    const html = st.printHtml[storedHtmlMatch[3]] || `<!doctype html><html><body data-print-release="${storedHtmlMatch[3]}"><h1>Medicuria Stored Rendition</h1><p>Document ID: ${storedHtmlMatch[1]}</p></body></html>`;
    return new Response(html, {status: 200, headers: {"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store"}});
  }

  return jsonRes({items: [], ok: true});
}

function getAnalyticsState() {
  const g = globalThis;
  if (!g.__medicuriaSyntheticAnalytics) {
    const M_ED_WAIT = "a2800001-2800-4800-8800-000000000001";
    const M_BED_OCC = "a2800002-2800-4800-8800-000000000002";
    const M_LAB_TAT = "a2800003-2800-4800-8800-000000000003";
    const M_READMIT = "a2800004-2800-4800-8800-000000000004";
    const M_REV_DAY = "a2800005-2800-4800-8800-000000000005";
    const M_COLL_RT = "a2800006-2800-4800-8800-000000000006";
    const M_CLAIM_DEN = "a2800007-2800-4800-8800-000000000007";
    const M_DRAFT = "a2800008-2800-4800-8800-000000000008";

    const R_CLIN = "b2800001-2800-4800-8800-000000000001";
    const R_ED = "b2800002-2800-4800-8800-000000000002";
    const R_LAB = "b2800003-2800-4800-8800-000000000003";
    const R_FIN = "b2800004-2800-4800-8800-000000000004";
    const R_INS = "b2800005-2800-4800-8800-000000000005";
    const R_PHARM = "b2800006-2800-4800-8800-000000000006";

    const RUN1 = "c2800001-2800-4800-8800-000000000001";
    const RUN2 = "c2800002-2800-4800-8800-000000000002";
    const RUN3 = "c2800003-2800-4800-8800-000000000003";

    const EXP1 = "e2800001-2800-4800-8800-000000000001";
    const EXP2 = "e2800002-2800-4800-8800-000000000002";

    g.__medicuriaSyntheticAnalytics = {
      metrics: [
        {id: M_BED_OCC, metricKey: "inpatient.bed_occupancy_rate", versionNo: 2, nameEn: "Inpatient bed occupancy rate", nameFr: "Taux d’occupation des lits", domain: "CLINICAL", unit: "PERCENT", minCell: 5, status: "APPROVED", createdBy: "Analytics Lead", version: 2},
        {id: M_ED_WAIT, metricKey: "emergency.median_triage_wait", versionNo: 1, nameEn: "Emergency median triage wait", nameFr: "Délai médian de triage aux urgences", domain: "CLINICAL", unit: "MINUTES", minCell: 5, status: "APPROVED", createdBy: "ED Director", version: 1},
        {id: M_LAB_TAT, metricKey: "laboratory.stat_turnaround", versionNo: 2, nameEn: "STAT laboratory turnaround time", nameFr: "Délai de rendu laboratoire urgent", domain: "CLINICAL", unit: "MINUTES", minCell: 5, status: "APPROVED", createdBy: "Lab Director", version: 2},
        {id: M_READMIT, metricKey: "inpatient.readmission_30d", versionNo: 1, nameEn: "30-day unplanned readmission rate", nameFr: "Taux de réadmission imprévue à 30 jours", domain: "CLINICAL", unit: "PERCENT", minCell: 5, status: "APPROVED", createdBy: "Medical Director", version: 1},
        {id: M_REV_DAY, metricKey: "billing.daily_billed_revenue", versionNo: 3, nameEn: "Daily billed hospital revenue", nameFr: "Recettes hospitalières facturées par jour", domain: "FINANCIAL", unit: "AMOUNT", minCell: 5, status: "APPROVED", createdBy: "Finance Director", version: 3},
        {id: M_COLL_RT, metricKey: "billing.collection_rate", versionNo: 2, nameEn: "Billing collection rate", nameFr: "Taux de recouvrement de facturation", domain: "FINANCIAL", unit: "PERCENT", minCell: 5, status: "APPROVED", createdBy: "Finance Director", version: 2},
        {id: M_CLAIM_DEN, metricKey: "insurance.claim_denial_rate", versionNo: 1, nameEn: "Insurance claim denial rate", nameFr: "Taux de rejet des dossiers d’assurance", domain: "FINANCIAL", unit: "PERCENT", minCell: 5, status: "APPROVED", createdBy: "RCM Manager", version: 1},
        {id: M_DRAFT, metricKey: "pharmacy.antibiotic_stewardship", versionNo: 1, nameEn: "Restricted antimicrobial review rate", nameFr: "Taux de revue des antibiotiques restreints", domain: "CLINICAL", unit: "PERCENT", minCell: 10, status: "DRAFT", createdBy: "Chief Pharmacist", version: 1},
      ],
      reports: [
        {id: R_CLIN, reportKey: "clinical_activity_summary", versionNo: 2, nameEn: "Clinical Activity & Inpatient Census Report", nameFr: "Rapport d’activité clinique et occupation des lits", metricKeys: ["inpatient.bed_occupancy_rate", "inpatient.readmission_30d"], maxPeriodDays: 90, requiredPermission: "m28:clinical_read", status: "APPROVED", version: 2},
        {id: R_ED, reportKey: "emergency_triage_performance", versionNo: 1, nameEn: "Emergency Department Triage & Escalation Report", nameFr: "Rapport de performance du triage et des urgences", metricKeys: ["emergency.median_triage_wait"], maxPeriodDays: 90, requiredPermission: "m28:clinical_read", status: "APPROVED", version: 1},
        {id: R_LAB, reportKey: "diagnostics_turnaround_audit", versionNo: 2, nameEn: "Laboratory & Diagnostics Turnaround Report", nameFr: "Rapport des délais laboratoire et diagnostic", metricKeys: ["laboratory.stat_turnaround"], maxPeriodDays: 90, requiredPermission: "m28:clinical_read", status: "APPROVED", version: 2},
        {id: R_FIN, reportKey: "revenue_collection_ledger", versionNo: 3, nameEn: "Hospital Revenue & Billing Collection Report", nameFr: "Rapport des recettes et du recouvrement", metricKeys: ["billing.daily_billed_revenue", "billing.collection_rate"], maxPeriodDays: 365, requiredPermission: "m28:financial_read", status: "APPROVED", version: 3},
        {id: R_INS, reportKey: "insurance_claims_adjudication", versionNo: 1, nameEn: "Insurance Claims & Payer Denial Report", nameFr: "Rapport des demandes et rejets d’assurance", metricKeys: ["insurance.claim_denial_rate", "billing.collection_rate"], maxPeriodDays: 180, requiredPermission: "m28:financial_read", status: "APPROVED", version: 1},
        {id: R_PHARM, reportKey: "pharmacy_dispensing_utilization", versionNo: 1, nameEn: "Pharmacy Dispensing & Essential Medicines Report", nameFr: "Rapport de dispensation et médicaments essentiels", metricKeys: ["inpatient.bed_occupancy_rate"], maxPeriodDays: 90, requiredPermission: "m28:clinical_read", status: "APPROVED", version: 1},
      ],
      runs: [
        {
          id: RUN1, reportKey: "clinical_activity_summary", reportVersion: 2,
          nameEn: "Clinical Activity & Inpatient Census Report", nameFr: "Rapport d’activité clinique et occupation des lits",
          periodStart: dayOffset(-30), periodEnd: dayOffset(0), trigger: "MANUAL", status: "SUCCEEDED", errorCode: null,
          createdAt: nowIso(-90), finishedAt: nowIso(-88),
          result: {
            periodStart: dayOffset(-30), periodEnd: dayOffset(0),
            sections: [
              {
                metricKey: "inpatient.bed_occupancy_rate", metricVersion: 2, domain: "CLINICAL", state: "AVAILABLE",
                rows: [
                  {dimensionKey: "INTERNAL_MEDICINE", currency: null, state: "OK", numerator: "42", denominator: "50", value: "84.0", cohortSize: 50, unknownCount: 0, stale: false},
                  {dimensionKey: "SURGERY", currency: null, state: "OK", numerator: "31", denominator: "40", value: "77.5", cohortSize: 40, unknownCount: 0, stale: false},
                  {dimensionKey: "MATERNITY", currency: null, state: "OK", numerator: "27", denominator: "32", value: "84.4", cohortSize: 32, unknownCount: 0, stale: false},
                  {dimensionKey: "ICU", currency: null, state: "OK", numerator: "11", denominator: "12", value: "91.7", cohortSize: 12, unknownCount: 0, stale: false},
                ],
              },
              {
                metricKey: "inpatient.readmission_30d", metricVersion: 1, domain: "CLINICAL", state: "AVAILABLE",
                rows: [
                  {dimensionKey: "ALL_WARDS", currency: null, state: "OK", numerator: "14", denominator: "268", value: "5.2", cohortSize: 268, unknownCount: 1, stale: false},
                ],
              },
            ],
          },
        },
        {
          id: RUN2, reportKey: "revenue_collection_ledger", reportVersion: 3,
          nameEn: "Hospital Revenue & Billing Collection Report", nameFr: "Rapport des recettes et du recouvrement",
          periodStart: dayOffset(-30), periodEnd: dayOffset(0), trigger: "SCHEDULED", status: "SUCCEEDED", errorCode: null,
          createdAt: nowIso(-240), finishedAt: nowIso(-238),
          result: {
            periodStart: dayOffset(-30), periodEnd: dayOffset(0),
            sections: [
              {
                metricKey: "billing.daily_billed_revenue", metricVersion: 3, domain: "FINANCIAL", state: "AVAILABLE",
                rows: [
                  {dimensionKey: "OUTPATIENT", currency: "XAF", state: "OK", numerator: "18450000", denominator: null, value: "18450000", cohortSize: 642, unknownCount: 0, stale: false},
                  {dimensionKey: "INPATIENT", currency: "XAF", state: "OK", numerator: "34920000", denominator: null, value: "34920000", cohortSize: 268, unknownCount: 0, stale: false},
                  {dimensionKey: "DIAGNOSTICS", currency: "XAF", state: "OK", numerator: "11680000", denominator: null, value: "11680000", cohortSize: 489, unknownCount: 0, stale: false},
                ],
              },
              {
                metricKey: "billing.collection_rate", metricVersion: 2, domain: "FINANCIAL", state: "AVAILABLE",
                rows: [
                  {dimensionKey: "CASH_MOBILE_MONEY", currency: "XAF", state: "OK", numerator: "96.4", denominator: "100", value: "96.4", cohortSize: 810, unknownCount: 0, stale: false},
                  {dimensionKey: "INSURANCE_THIRD_PARTY", currency: "XAF", state: "OK", numerator: "84.2", denominator: "100", value: "84.2", cohortSize: 312, unknownCount: 4, stale: false},
                ],
              },
            ],
          },
        },
        {
          id: RUN3, reportKey: "emergency_triage_performance", reportVersion: 1,
          nameEn: "Emergency Department Triage & Escalation Report", nameFr: "Rapport de performance du triage et des urgences",
          periodStart: dayOffset(-14), periodEnd: dayOffset(0), trigger: "MANUAL", status: "SUCCEEDED", errorCode: null,
          createdAt: nowIso(-45), finishedAt: nowIso(-44),
          result: {
            periodStart: dayOffset(-14), periodEnd: dayOffset(0),
            sections: [
              {
                metricKey: "emergency.median_triage_wait", metricVersion: 1, domain: "CLINICAL", state: "AVAILABLE",
                rows: [
                  {dimensionKey: "ACUITY_RED", currency: null, state: "OK", numerator: "4", denominator: null, value: "4", cohortSize: 19, unknownCount: 0, stale: false},
                  {dimensionKey: "ACUITY_ORANGE", currency: null, state: "OK", numerator: "12", denominator: null, value: "12", cohortSize: 64, unknownCount: 0, stale: false},
                  {dimensionKey: "ACUITY_YELLOW", currency: null, state: "OK", numerator: "24", denominator: null, value: "24", cohortSize: 148, unknownCount: 0, stale: false},
                ],
              },
            ],
          },
        },
      ],
      exports: [
        {id: EXP1, runId: RUN1, reportKey: "clinical_activity_summary", periodStart: dayOffset(-30), periodEnd: dayOffset(0), format: "CSV", status: "READY", purpose: "Monthly Hospital Board clinical governance pack", artifactSha256: "7f4a9c2e8b1d6034e5f2a1b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8", artifactBytes: 1842, expiresAt: dayOffset(7), version: 2, downloads: 1, createdAt: nowIso(-75)},
        {id: EXP2, runId: RUN2, reportKey: "revenue_collection_ledger", periodStart: dayOffset(-30), periodEnd: dayOffset(0), format: "CSV", status: "REQUESTED", purpose: "Finance Committee reconciliation review", artifactSha256: null, artifactBytes: null, expiresAt: dayOffset(7), version: 1, downloads: 0, createdAt: nowIso(-25)},
      ],
      sources: [
        {id: "f2800001-2800-4800-8800-000000000001", sourceKey: "clinical.adt", name: "ADT & Bed Management Feed", domain: "CLINICAL", ownerRef: "Inpatient Ops", contractVersion: 2, requiredFields: ["encounter_id", "ward_code", "event_type"], maxLatenessMinutes: 15, maxStalenessMinutes: 60, status: "VERIFIED", version: 2, watermark: nowIso(-4), credentialExpiresAt: dayOffset(180)},
        {id: "f2800002-2800-4800-8800-000000000002", sourceKey: "clinical.triage", name: "Emergency Triage & Acuity Feed", domain: "CLINICAL", ownerRef: "Emergency Dept", contractVersion: 1, requiredFields: ["case_id", "acuity_code", "arrived_at"], maxLatenessMinutes: 10, maxStalenessMinutes: 30, status: "VERIFIED", version: 1, watermark: nowIso(-6), credentialExpiresAt: dayOffset(180)},
        {id: "f2800003-2800-4800-8800-000000000003", sourceKey: "diagnostics.lab", name: "Laboratory LIS Turnaround Feed", domain: "CLINICAL", ownerRef: "Pathology & Lab", contractVersion: 2, requiredFields: ["order_id", "priority", "verified_at"], maxLatenessMinutes: 15, maxStalenessMinutes: 60, status: "VERIFIED", version: 2, watermark: nowIso(-9), credentialExpiresAt: dayOffset(180)},
        {id: "f2800004-2800-4800-8800-000000000004", sourceKey: "finance.billing", name: "Billing & Cashier Ledger Feed", domain: "FINANCIAL", ownerRef: "Finance Office", contractVersion: 3, requiredFields: ["invoice_id", "currency", "amount"], maxLatenessMinutes: 30, maxStalenessMinutes: 120, status: "VERIFIED", version: 3, watermark: nowIso(-11), credentialExpiresAt: dayOffset(180)},
      ],
      feedSettings: {runIntervalSeconds: 300, overlapMinutes: 15, batchSize: 200, maxPages: 25, version: 2},
      suppressionPolicies: [
        {id: "52800001-2800-4800-8800-000000000001", domain: "CLINICAL", versionNo: 2, minCellFloor: 5, minFacilities: 3, governanceRef: "DPO-POL-2026-01", status: "APPROVED", createdBy: "Privacy Officer", approvedBy: "Medical Director", version: 2},
        {id: "52800002-2800-4800-8800-000000000002", domain: "FINANCIAL", versionNo: 1, minCellFloor: 5, minFacilities: 3, governanceRef: "FIN-GOV-2026-04", status: "APPROVED", createdBy: "Finance Director", approvedBy: "Hospital Director", version: 1},
      ],
    };
  }
  return g.__medicuriaSyntheticAnalytics;
}

function handleAnalytics(path, url, method, body) {
  const st = getAnalyticsState();
  const rel = path.replace(/^\/api\/v1\/analytics\//, "");

  if (rel === "dashboard") {
    return jsonRes({
      tiles: [
        {metricKey: "inpatient.bed_occupancy_rate", nameEn: "Inpatient bed occupancy", nameFr: "Occupation des lits", unit: "PERCENT", periodStart: dayOffset(-7), periodEnd: dayOffset(0), state: "OK", numerator: "111", denominator: "134", value: "82.8", cohortSize: 134, unknownCount: 0, stale: false, computedAt: nowIso(-8)},
        {metricKey: "emergency.median_triage_wait", nameEn: "ED median triage wait", nameFr: "Attente médiane au triage", unit: "MINUTES", periodStart: dayOffset(-7), periodEnd: dayOffset(0), state: "OK", numerator: "16", denominator: null, value: "16", cohortSize: 231, unknownCount: 0, stale: false, computedAt: nowIso(-6)},
        {metricKey: "laboratory.stat_turnaround", nameEn: "STAT lab turnaround", nameFr: "Délai labo urgent", unit: "MINUTES", periodStart: dayOffset(-7), periodEnd: dayOffset(0), state: "OK", numerator: "32", denominator: null, value: "32", cohortSize: 118, unknownCount: 0, stale: false, computedAt: nowIso(-9)},
        {metricKey: "inpatient.readmission_30d", nameEn: "30-day readmission rate", nameFr: "Réadmission à 30 jours", unit: "PERCENT", periodStart: dayOffset(-30), periodEnd: dayOffset(0), state: "OK", numerator: "14", denominator: "268", value: "5.2", cohortSize: 268, unknownCount: 1, stale: false, computedAt: nowIso(-15)},
        {metricKey: "billing.collection_rate", nameEn: "Billing collection rate", nameFr: "Taux de recouvrement", unit: "PERCENT", periodStart: dayOffset(-30), periodEnd: dayOffset(0), state: "OK", numerator: "91.4", denominator: "100", value: "91.4", cohortSize: 1122, unknownCount: 4, stale: false, computedAt: nowIso(-11)},
        {metricKey: "insurance.claim_denial_rate", nameEn: "Insurance claim denial rate", nameFr: "Taux de rejet assurance", unit: "PERCENT", periodStart: dayOffset(-30), periodEnd: dayOffset(0), state: "OK", numerator: "6.8", denominator: "100", value: "6.8", cohortSize: 312, unknownCount: 2, stale: false, computedAt: nowIso(-14)},
      ],
      freshness: st.sources.map((s) => ({
        sourceKey: s.sourceKey, name: s.name, domain: s.domain, status: s.status, watermark: s.watermark, stale: false, quarantined: 0, factCount: 1420,
      })),
    });
  }

  if (rel === "freshness") {
    return jsonRes(st.sources.map((s) => ({sourceKey: s.sourceKey, name: s.name, domain: s.domain, status: s.status, watermark: s.watermark, stale: false, quarantined: 0, factCount: 1420})));
  }

  if (rel === "metrics") {
    if (method === "POST" && body) {
      const created = {
        id: `a28000${String(st.metrics.length + 20).padStart(2, "0")}-2800-4800-8800-000000000001`,
        metricKey: body.metricKey, versionNo: 1, nameEn: body.nameEn, nameFr: body.nameFr, domain: body.domain,
        unit: body.unit, minCell: body.minCell || 5, status: "DRAFT", createdBy: "Staff Author", version: 1,
      };
      st.metrics.unshift(created);
      return jsonRes(created, 201);
    }
    const dom = url.searchParams.get("domain");
    const status = url.searchParams.get("status");
    const items = st.metrics.filter((m) => (!dom || m.domain === dom) && (!status || m.status === status));
    return jsonRes({items, page: 0, size: 100, total: items.length});
  }

  const metricDec = /^metrics\/([0-9a-f-]{36})\/decision$/i.exec(rel);
  if (metricDec && method === "POST") {
    const m = st.metrics.find((x) => x.id === metricDec[1]);
    if (m) {
      m.status = body?.approve ? "APPROVED" : "REJECTED";
      m.version += 1;
      return jsonRes(m);
    }
  }

  if (rel === "metric-values") {
    const key = url.searchParams.get("metricKey") || "inpatient.bed_occupancy_rate";
    const def = st.metrics.find((m) => m.metricKey === key) || st.metrics[0];
    const isFin = def.domain === "FINANCIAL";
    const baseSeries = key === "billing.daily_billed_revenue"
      ? [1920000, 2140000, 2050000, 2380000, 2290000, 2510000, 2460000]
      : key === "emergency.median_triage_wait"
      ? [22, 19, 21, 17, 18, 15, 16]
      : key === "laboratory.stat_turnaround"
      ? [38, 36, 35, 34, 31, 33, 32]
      : key === "inpatient.readmission_30d"
      ? [6.1, 5.8, 5.9, 5.5, 5.4, 5.1, 5.2]
      : key === "insurance.claim_denial_rate"
      ? [8.2, 7.9, 7.4, 7.2, 7.0, 6.9, 6.8]
      : [79.2, 80.5, 81.8, 84.1, 82.0, 83.4, 82.8];
    const items = baseSeries.map((val, idx) => ({
      id: `v28000${String(idx + 1).padStart(2, "0")}-2800-4800-8800-000000000001`,
      metricKey: key,
      unit: def.unit,
      periodStart: dayOffset(-(7 - idx) * 7),
      periodEnd: dayOffset(-(6 - idx) * 7),
      dimensionKey: "FACILITY_TOTAL",
      currency: isFin ? "XAF" : null,
      state: "OK",
      numerator: String(val),
      denominator: def.unit === "PERCENT" ? "100" : null,
      value: String(val),
      cohortSize: 120 + idx * 14,
      unknownCount: idx % 3 === 0 ? 1 : 0,
      sourceWatermark: nowIso(-10),
    }));
    return jsonRes({items, page: 0, size: 25, total: items.length});
  }

  if (rel === "cell-aggregates") {
    const key = url.searchParams.get("metricKey") || "inpatient.bed_occupancy_rate";
    const def = st.metrics.find((m) => m.metricKey === key) || st.metrics[0];
    return jsonRes({
      metricKey: key, state: "OK", minFacilities: 3,
      items: [
        {dimension: "LITTORAL_REGION", currency: def.domain === "FINANCIAL" ? "XAF" : null, state: "OK", value: def.unit === "AMOUNT" ? "148200000" : "81.4", facilities: 5},
        {dimension: "CENTRE_REGION", currency: def.domain === "FINANCIAL" ? "XAF" : null, state: "OK", value: def.unit === "AMOUNT" ? "132450000" : "79.8", facilities: 4},
      ],
    });
  }

  if (rel === "reports") {
    if (method === "POST" && body) {
      const created = {
        id: `b28000${String(st.reports.length + 20).padStart(2, "0")}-2800-4800-8800-000000000001`,
        reportKey: body.reportKey, versionNo: 1, nameEn: body.nameEn, nameFr: body.nameFr,
        metricKeys: body.metricKeys || [], maxPeriodDays: body.maxPeriodDays || 90,
        requiredPermission: body.requiredPermission || "m28:read", status: "DRAFT", version: 1,
      };
      st.reports.unshift(created);
      return jsonRes(created, 201);
    }
    const status = url.searchParams.get("status");
    const items = st.reports.filter((r) => !status || r.status === status);
    return jsonRes({items, page: 0, size: 100, total: items.length});
  }

  const repRunMatch = /^reports\/([0-9a-f-]{36})\/runs$/i.exec(rel);
  if (repRunMatch && method === "POST") {
    const rep = st.reports.find((r) => r.id === repRunMatch[1]) || st.reports[0];
    const runId = `c28000${String(st.runs.length + 10).padStart(2, "0")}-2800-4800-8800-000000000001`;
    const pStart = body?.periodStart || dayOffset(-30);
    const pEnd = body?.periodEnd || dayOffset(0);
    const created = {
      id: runId, reportKey: rep.reportKey, reportVersion: rep.versionNo, nameEn: rep.nameEn, nameFr: rep.nameFr,
      periodStart: pStart, periodEnd: pEnd, trigger: "MANUAL", status: "SUCCEEDED", errorCode: null,
      createdAt: nowIso(0), finishedAt: nowIso(0),
      result: {
        periodStart: pStart, periodEnd: pEnd,
        sections: rep.metricKeys.map((mk) => ({
          metricKey: mk, metricVersion: 1, domain: mk.startsWith("billing.") || mk.startsWith("insurance.") ? "FINANCIAL" : "CLINICAL", state: "AVAILABLE",
          rows: [
            {dimensionKey: "FACILITY_TOTAL", currency: mk.startsWith("billing.") ? "XAF" : null, state: "OK", numerator: mk.includes("revenue") ? "65050000" : "84.6", denominator: mk.includes("rate") || mk.includes("readmission") ? "100" : null, value: mk.includes("revenue") ? "65050000" : "84.6", cohortSize: 318, unknownCount: 0, stale: false},
          ],
        })),
      },
    };
    st.runs.unshift(created);
    return jsonRes(created, 201);
  }

  const repDecMatch = /^reports\/([0-9a-f-]{36})\/decision$/i.exec(rel);
  if (repDecMatch && method === "POST") {
    const rep = st.reports.find((r) => r.id === repDecMatch[1]);
    if (rep) {
      rep.status = body?.approve ? "APPROVED" : "REJECTED";
      rep.version += 1;
      return jsonRes(rep);
    }
  }

  if (/^reports\/[0-9a-f-]{36}\/schedule$/i.test(rel) && method === "POST") {
    return jsonRes({ok: true, scheduled: true, everyMinutes: body?.everyMinutes || 1440, lookbackDays: body?.lookbackDays || 30});
  }

  if (rel === "runs/process" && method === "POST") {
    for (const r of st.runs) {
      if (r.status === "QUEUED") { r.status = "SUCCEEDED"; r.finishedAt = nowIso(0); }
    }
    return jsonRes({processed: st.runs.length});
  }

  if (rel === "runs") {
    const status = url.searchParams.get("status");
    const items = st.runs.filter((r) => !status || r.status === status);
    return jsonRes({items, page: 0, size: 100, total: items.length});
  }

  const runDetail = /^runs\/([0-9a-f-]{36})$/i.exec(rel);
  if (runDetail) {
    const r = st.runs.find((x) => x.id === runDetail[1]);
    return r ? jsonRes(r) : jsonRes({error: "not_found"}, 404);
  }

  const runExpMatch = /^runs\/([0-9a-f-]{36})\/exports$/i.exec(rel);
  if (runExpMatch && method === "POST") {
    const run = st.runs.find((x) => x.id === runExpMatch[1]) || st.runs[0];
    const expId = `e28000${String(st.exports.length + 10).padStart(2, "0")}-2800-4800-8800-000000000001`;
    const created = {
      id: expId, runId: run.id, reportKey: run.reportKey, periodStart: run.periodStart, periodEnd: run.periodEnd,
      format: "CSV", status: "REQUESTED", purpose: body?.purpose || "Governance export", artifactSha256: null, artifactBytes: null,
      expiresAt: dayOffset(7), version: 1, downloads: 0, createdAt: nowIso(0),
    };
    st.exports.unshift(created);
    return jsonRes(created, 201);
  }

  if (rel === "exports") {
    return jsonRes({items: st.exports, page: 0, size: 10, total: st.exports.length});
  }

  const expDecMatch = /^exports\/([0-9a-f-]{36})\/decision$/i.exec(rel);
  if (expDecMatch && method === "POST") {
    const e = st.exports.find((x) => x.id === expDecMatch[1]);
    if (e) {
      e.status = body?.approve ? "READY" : "REJECTED";
      e.version += 1;
      if (body?.approve) {
        e.artifactSha256 = "9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b";
        e.artifactBytes = 1640;
      }
      return jsonRes(e);
    }
  }

  const expDlMatch = /^exports\/([0-9a-f-]{36})\/download$/i.exec(rel);
  if (expDlMatch && method === "POST") {
    const e = st.exports.find((x) => x.id === expDlMatch[1]) || st.exports[0];
    e.downloads += 1;
    const run = st.runs.find((r) => r.id === e.runId) || st.runs[0];
    const csvLines = ["report_key,period_start,period_end,metric_key,dimension,currency,value,cohort_size,state"];
    for (const sec of run.result?.sections || []) {
      for (const row of sec.rows || []) {
        csvLines.push([run.reportKey, run.periodStart, run.periodEnd, sec.metricKey, row.dimensionKey, row.currency || "", row.value || "", row.cohortSize, row.state].join(","));
      }
    }
    const content = csvLines.join("\n") + "\n";
    return jsonRes({
      filename: `${e.reportKey}_${e.periodStart}_${e.periodEnd}.csv`,
      sha256: e.artifactSha256 || "9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b",
      watermark: `Medicuria Analytics Export · ${nowIso(0)}`,
      content,
    });
  }

  if (rel === "sources") {
    if (method === "POST" && body) {
      const created = {
        id: `f28000${String(st.sources.length + 10).padStart(2, "0")}-2800-4800-8800-000000000001`,
        ...body, status: "PENDING", version: 1, watermark: null, credentialExpiresAt: null,
      };
      st.sources.push(created);
      return jsonRes(created, 201);
    }
    return jsonRes(st.sources);
  }

  const srcAction = /^sources\/([0-9a-f-]{36})\/(verification|suspension|resubmission)$/i.exec(rel);
  if (srcAction && method === "POST") {
    const s = st.sources.find((x) => x.id === srcAction[1]);
    if (s) {
      if (srcAction[2] === "suspension") s.status = "SUSPENDED";
      else if (srcAction[2] === "resubmission") s.status = "PENDING";
      else s.status = body?.approve ? "VERIFIED" : "SUSPENDED";
      s.version += 1;
      return jsonRes(s);
    }
  }

  if (rel === "feed-settings") {
    if (method === "POST" && body) {
      st.feedSettings = {...st.feedSettings, ...body, version: st.feedSettings.version + 1};
    }
    return jsonRes(st.feedSettings);
  }

  if (rel === "suppression-policies") {
    if (method === "POST" && body) {
      const created = {
        id: `528000${String(st.suppressionPolicies.length + 10).padStart(2, "0")}-2800-4800-8800-000000000001`,
        domain: body.domain, versionNo: 1, minCellFloor: body.minCellFloor, minFacilities: body.minFacilities,
        governanceRef: body.governanceRef, status: "DRAFT", createdBy: "Staff Author", approvedBy: null, version: 1,
      };
      st.suppressionPolicies.unshift(created);
      return jsonRes(created, 201);
    }
    return jsonRes({items: st.suppressionPolicies, page: 0, size: 10, total: st.suppressionPolicies.length});
  }

  const supDec = /^suppression-policies\/([0-9a-f-]{36})\/decision$/i.exec(rel);
  if (supDec && method === "POST") {
    const p = st.suppressionPolicies.find((x) => x.id === supDec[1]);
    if (p) {
      p.status = body?.approve ? "APPROVED" : "REJECTED";
      p.approvedBy = body?.approve ? "Governance Approver" : null;
      p.version += 1;
      return jsonRes(p);
    }
  }

  if (rel === "facility-settings" || rel.startsWith("facility-settings/")) {
    return jsonRes({configured: true, version: 1, settings: {exportRetentionDays: 7, defaultLookbackDays: 30}});
  }

  if (rel === "programme-indicators" || rel.startsWith("programme-indicators/")) {
    return jsonRes({items: [{id: "92800001-2800-4800-8800-000000000001", code: "UHC_ANC4", nameEn: "4+ Antenatal Care Visits", nameFr: "4+ Consultations prénatales", value: "78.4", unit: "PERCENT", status: "ACTIVE"}]});
  }

  return jsonRes({items: [], page: 0, size: 25, total: 0});
}

function handleReliability(path) {
  if (path.includes("/backup-posture")) {
    return jsonRes({status: "HEALTHY", lastVerifiedAt: nowIso(-190), rpoMinutes: 15, encrypted: true});
  }
  if (path.includes("/posture-alarms")) {
    return jsonRes({
      items: [
        {id: "alm-1", title: "Imaging PACS archive sync latency > 5 s", severity: "WARNING", state: "OPEN", raisedAt: nowIso(-45)},
      ],
    });
  }
  return jsonRes({
    items: [
      {id: "inc-1", title: "Secondary lab analyser HL7 reconnect", severity: "MEDIUM", status: "MONITORING", openedAt: nowIso(-130)},
    ],
  });
}

function handlePortal(path, url, method, parsedBody) {
  if (!path.startsWith("/api/v1/portal/me/")) {
    return jsonRes({
      items: [
        {id: "pt-001", patientId: P.aminata, status: "ACTIVE", channel: "SMS_OTP", updatedAt: nowIso(-140)},
        {id: "pt-002", patientId: P.mariama, status: "VERIFICATION_PENDING", channel: "EMAIL", updatedAt: nowIso(-45)},
      ],
    });
  }
  const sub = path.slice("/api/v1/portal/me/".length);
  const subject = url.searchParams.get("subject") || "";
  const g = globalThis;
  if (!g.__medicuriaPortalState) {
    g.__medicuriaPortalState = {
      appointments: [
        {id: "a1000002-ffff-4fff-8fff-000000000002", status: "CONFIRMED", serviceCode: "INTERNAL_MEDICINE", startsAt: nowIso(20), endsAt: nowIso(50), windowStart: nowIso(20), windowEnd: nowIso(50), version: 1, locationRef: "Internal Medicine Clinic · Room 1", preparationRef: "Arrive 15 min early with your clinic card.", cancellationPolicyRef: "Cancel at least 2 hours before start.", declineReason: null, checkinEligible: true},
        {id: "a1000005-ffff-4fff-8fff-000000000005", status: "REQUESTED", serviceCode: "CARDIOLOGY", startsAt: null, windowStart: nowIso(2880), windowEnd: nowIso(2940), version: 1, locationRef: "Cardiology Outpatient Wing", preparationRef: null, cancellationPolicyRef: null, declineReason: null, checkinEligible: false},
      ],
      threads: [
        {id: "th100001-1111-4111-8111-000000000001", teamCode: "CARE_COORDINATION", subjectLine: "Follow-up blood pressure review", status: "OPEN", version: 1, unread: 1, lastMessageAt: nowIso(-45), messages: [
          {id: "tm-1", senderKind: "CARE_TEAM", body: "Please bring your home blood pressure readings to Thursday's visit.", createdAt: nowIso(-45), attachmentRefs: []},
        ]},
      ],
      bills: [
        {ref: "INV-2026-0815", amount: "92500", currency: "XAF", status: "ISSUED", description: "Outpatient consultation & renal panel", issuedAt: nowIso(-75), payerShare: "0 XAF"},
      ],
      preferences: {languageCode: "en", channels: ["PORTAL_INBOX", "SMS"], privacyFlags: ["REQUIRE_PROXY_ALERT"], version: 1},
      corrections: [],
    };
  }
  const st = g.__medicuriaPortalState;
  if (method === "POST") {
    if (sub === "appointments" && parsedBody) {
      const created = {
        id: "a1000099-ffff-4fff-8fff-" + String(Date.now()).slice(-12).padStart(12, "0"),
        status: "REQUESTED",
        serviceCode: parsedBody.serviceCode || "GENERAL_CONSULTATION",
        startsAt: null,
        windowStart: parsedBody.windowStart || nowIso(1440),
        windowEnd: parsedBody.windowEnd || nowIso(1470),
        version: 1,
        locationRef: parsedBody.locationRef || "Main Outpatient Clinic",
        preparationRef: null,
        cancellationPolicyRef: null,
        declineReason: null,
        checkinEligible: false,
      };
      st.appointments.unshift(created);
      return jsonRes({id: created.id, status: created.status}, 201);
    }
    const ci = /^appointments\/([0-9a-f-]{36})\/check-in$/i.exec(sub);
    if (ci) {
      const a = st.appointments.find((x) => x.id === ci[1].toLowerCase());
      if (a) { a.status = "CHECKED_IN"; a.checkinEligible = false; a.version += 1; }
      return jsonRes({status: "CHECKED_IN"}, 200);
    }
    const cancel = /^appointments\/([0-9a-f-]{36})\/cancel$/i.exec(sub);
    if (cancel) {
      const a = st.appointments.find((x) => x.id === cancel[1].toLowerCase());
      if (a) { a.status = "CANCELLED"; a.checkinEligible = false; a.version += 1; }
      return jsonRes({status: "CANCELLED"}, 200);
    }
    if (sub === "threads" && parsedBody) {
      const th = {
        id: "th100099-1111-4111-8111-" + String(Date.now()).slice(-12).padStart(12, "0"),
        teamCode: parsedBody.teamCode || "CARE_COORDINATION",
        subjectLine: parsedBody.subjectLine || "Patient inquiry",
        status: "OPEN",
        version: 1,
        unread: 0,
        lastMessageAt: nowIso(0),
        messages: [{id: "tm-" + Date.now(), senderKind: "PATIENT", body: parsedBody.body || "", createdAt: nowIso(0), attachmentRefs: parsedBody.attachmentRefs || []}],
      };
      st.threads.unshift(th);
      return jsonRes({id: th.id, status: "OPEN"}, 201);
    }
    const msgAdd = /^threads\/([0-9a-f-]{36})\/messages$/i.exec(sub);
    if (msgAdd && parsedBody) {
      const th = st.threads.find((x) => x.id === msgAdd[1].toLowerCase());
      if (th) {
        th.messages.push({id: "tm-" + Date.now(), senderKind: "PATIENT", body: parsedBody.body || "", createdAt: nowIso(0), attachmentRefs: parsedBody.attachmentRefs || []});
        th.lastMessageAt = nowIso(0);
      }
      return jsonRes({status: "SENT"}, 201);
    }
    const markRead = /^threads\/([0-9a-f-]{36})\/read$/i.exec(sub);
    if (markRead) {
      const th = st.threads.find((x) => x.id === markRead[1].toLowerCase());
      if (th) th.unread = 0;
      return jsonRes({status: "READ"}, 200);
    }
    if (sub === "bills/pay") {
      const invRef = url.searchParams.get("invoice");
      const bill = st.bills.find((b) => b.ref === invRef);
      if (bill) bill.status = "SETTLED";
      return jsonRes({status: "INITIATED", receiptRef: "RCP-PORTAL-" + Date.now().toString().slice(-5)}, 200);
    }
    if (sub === "preferences" && parsedBody) {
      st.preferences = {
        languageCode: parsedBody.languageCode || st.preferences.languageCode,
        channels: Array.isArray(parsedBody.channels) ? parsedBody.channels : st.preferences.channels,
        privacyFlags: Array.isArray(parsedBody.privacyFlags) ? parsedBody.privacyFlags : st.preferences.privacyFlags,
        version: (st.preferences.version || 0) + 1,
      };
      return jsonRes({status: "SAVED", preferences: st.preferences}, 200);
    }
    if (sub === "corrections" && parsedBody) {
      st.corrections.unshift({id: "cr-" + Date.now(), targetRef: parsedBody.targetRef || "Demographics", status: "SUBMITTED", resolutionCode: null});
      return jsonRes({status: "SUBMITTED"}, 201);
    }
    return jsonRes({status: "OK"}, 200);
  }

  if (sub === "home") {
    return jsonRes({
      subject: subject || null,
      proxySubjects: [
        {patientId: P.mariama, displayName: "Mariama Camara", relationship: "Dependent"},
      ],
      sections: {
        MANAGE_APPOINTMENTS: {allowed: true, count: st.appointments.filter((a) => a.status !== "CANCELLED").length},
        VIEW_RECORD: {allowed: true, count: 3},
        SEND_MESSAGES: {allowed: true, count: st.threads.reduce((acc, x) => acc + (x.unread || 0), 0)},
        MANAGE_PREFERENCES: {allowed: true, count: st.corrections.length},
      },
    });
  }
  if (sub === "time-zone") return jsonRes({timeZone: "Africa/Douala"});
  if (sub === "record") {
    return jsonRes({
      items: [
        {releaseId: "rel-001", resourceRef: "LAB:RENAL-PANEL-2026-081", releasedAt: nowIso(-190), category: "LAB_RESULT", title: "Renal Function Panel (Urea / Creatinine / eGFR)", summary: "Creatinine 84 µmol/L (within reference range). eGFR > 90 mL/min/1.73m²."},
        {releaseId: "rel-002", resourceRef: "RX:AMLODIPINE-10MG", releasedAt: nowIso(-150), category: "PRESCRIPTION", title: "Outpatient Prescription — Amlodipine 10 mg PO daily", summary: "Take 1 tablet by mouth once daily for blood pressure control. 30-day supply."},
        {releaseId: "rel-003", resourceRef: "VISIT:INTERNAL-MED-2026", releasedAt: nowIso(-140), category: "VISIT_SUMMARY", title: "Internal Medicine Follow-up Summary", summary: "Blood pressure stable at 128/78 mmHg. Continue current therapy and repeat electrolytes in 4 weeks."},
      ],
    });
  }
  if (sub === "record/open") {
    const resRef = url.searchParams.get("resource") || "VISIT:SUMMARY";
    return jsonRes({
      resourceRef: resRef,
      releasedAt: nowIso(-140),
      category: resRef.startsWith("LAB:") ? "LAB_RESULT" : resRef.startsWith("RX:") ? "PRESCRIPTION" : "VISIT_SUMMARY",
      summary: resRef.startsWith("LAB:")
        ? "Serum Creatinine: 84 µmol/L (Ref 53–97) · eGFR: >90 mL/min/1.73m² · Electrolytes normal."
        : resRef.startsWith("RX:")
        ? "Amlodipine 10 mg tablet — 1 tablet orally once daily for 30 days. Prescriber: Internal Medicine."
        : "Consultation summary verified by care team. Continue antihypertensive regimen and keep next follow-up.",
      details: {facility: "Saint-Raphaël University Hospital", verification: "RELEASED_BY_CLINICIAN", resourceRef: resRef},
    });
  }
  if (sub === "appointments") return jsonRes(st.appointments);
  if (sub === "appointments/services") return jsonRes(["GENERAL_CONSULTATION", "INTERNAL_MEDICINE", "CARDIOLOGY", "DIABETOLOGY", "PEDIATRICS"]);
  if (sub === "appointments/slots") {
    return jsonRes([
      {startsAt: nowIso(1440), endsAt: nowIso(1470), resourceId: "71000002-1111-4111-8111-000000000002"},
      {startsAt: nowIso(1500), endsAt: nowIso(1530), resourceId: "71000002-1111-4111-8111-000000000002"},
      {startsAt: nowIso(2880), endsAt: nowIso(2910), resourceId: "71000001-1111-4111-8111-000000000001"},
    ]);
  }
  const apptId = /^appointments\/([0-9a-f-]{36})$/i.exec(sub);
  if (apptId) return jsonRes(st.appointments.find((a) => a.id === apptId[1].toLowerCase()) || st.appointments[0]);
  if (sub === "threads/teams") return jsonRes(["CARE_COORDINATION", "INTERNAL_MEDICINE_TEAM", "CARDIOLOGY_TEAM", "PHARMACY_DESK", "BILLING_SUPPORT"]);
  if (sub === "threads") return jsonRes(st.threads.map(({messages: _m, ...rest}) => rest));
  const threadId = /^threads\/([0-9a-f-]{36})$/i.exec(sub);
  if (threadId) return jsonRes(st.threads.find((x) => x.id === threadId[1].toLowerCase()) || st.threads[0]);
  if (sub === "bills") return jsonRes({invoices: st.bills});
  if (sub === "preferences") return jsonRes({subject: subject || P.aminata, preferences: st.preferences});
  if (sub === "corrections") return jsonRes(st.corrections);
  return jsonRes({items: []});
}

export async function handleSyntheticFetch(input, init = {}) {
  const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
  if (!rawUrl || typeof rawUrl !== "string") return null;

  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  const method = (init?.method || (typeof input === "object" && input?.method) || "GET").toUpperCase();

  // 1. Synthetic OIDC issuer (https://oidc-synthetic.test)
  if (url.origin === "https://oidc-synthetic.test") {
    if (url.pathname === "/.well-known/openid-configuration") {
      return jsonRes(getSyntheticDiscovery());
    }
    if (url.pathname === "/jwks") {
      return jsonRes(getSyntheticJwks());
    }
    if (url.pathname === "/token" && method === "POST") {
      const bodyText = typeof init?.body === "string" ? init.body : init?.body ? String(init.body) : "";
      const out = handleSyntheticTokenPost(bodyText, process.env);
      return jsonRes(out.body, out.status);
    }
    return jsonRes({error: "not_found"}, 404);
  }

  // 2. Synthetic internal hospital services (https://*.medicuria.internal)
  if (!url.hostname.endsWith(".medicuria.internal")) {
    return null;
  }

  const service = url.hostname.slice(0, -".medicuria.internal".length);
  const claims = bearerClaims(init?.headers || (typeof input === "object" ? input?.headers : null));

  // Accept POST/PUT/PATCH mutations smoothly in preview mode so forms & inline actions work end-to-end
  if (method === "POST" || method === "PUT" || method === "PATCH") {
    let parsedBody = null;
    if (typeof init?.body === "string" && init.body.trim()) {
      try { parsedBody = JSON.parse(init.body); } catch { parsedBody = null; }
    }
    if (service === "portal") {
      return handlePortal(url.pathname, url, method, parsedBody);
    }
    if (service === "operations" && url.pathname.startsWith("/api/v1/operations/M19/billing/")) {
      getWardState();
      const m19PostRes = handleM19Post(url.pathname, parsedBody, claims, jsonRes);
      if (m19PostRes) return m19PostRes;
    }
    if (service === "clinical") {
      if (url.pathname === "/api/v1/clinical/medication-dose-checks" && parsedBody) {
        return jsonRes({checkId: randomUUID(), safetyRevision: 2, witnessRequired: false}, 201);
      }
      if (url.pathname === "/api/v1/clinical/medication-dose-witnesses" && parsedBody) {
        return jsonRes({attestationId: randomUUID()}, 201);
      }
      if (url.pathname === "/api/v1/clinical/medication-administrations" && parsedBody) {
        const emar = getEmarStore();
        const did = String(parsedBody.doseId || "").toLowerCase();
        const patId = String(parsedBody.patientId || P.amadou).toLowerCase();
        const dose = emar.doses.find((d) => d.doseId === did);
        const routeCode = String(parsedBody.route?.code || dose?.route?.split(" | ")[1] || "IV").toUpperCase();
        const medLabel = dose?.medicationDisplay || parsedBody.medication?.code || "Médicament eMAR";
        const doseLabel = `${parsedBody.doseValue || dose?.doseValue || ""} ${parsedBody.unit?.code || ""}`.trim();
        const occurredAt = parsedBody.occurredAt || nowIso(0);
        if (dose) {
          dose.status = "ADMINISTERED";
          dose.overdue = false;
          dose.late = false;
          dose.record = {occurredAt};
        }
        const wardSt = getWardState();
        const activeBed = wardSt.beds.find((b) => String(b.patientId || "").toLowerCase() === patId && b.assignmentId);
        if (activeBed || isPatientAdmitted(patId)) {
          dispatchWardClinicalAccountingTrigger({
            eventType: "EMAR_DOSE_ADMINISTERED",
            patientId: patId,
            encounterId: activeBed?.encounterId || null,
            referenceId: `EMAR-${did || randomUUID()}`,
            routeCode,
            label: `eMAR ${routeCode}: ${medLabel}${doseLabel ? ` · ${doseLabel}` : ""}`,
            actor: claims?.name || "Infirmier(ère) eMAR",
          });
        }
        return jsonRes({doseId: did, status: "ADMINISTERED", occurredAt}, 201);
      }
      if (url.pathname === "/api/v1/clinical/medication-dose-outcomes" && parsedBody) {
        const emar = getEmarStore();
        const did = String(parsedBody.doseId || "").toLowerCase();
        const dose = emar.doses.find((d) => d.doseId === did);
        if (dose) {
          dose.status = String(parsedBody.outcome || "HELD");
          dose.overdue = false;
        }
        return jsonRes({doseId: did, status: dose?.status || "HELD"}, 201);
      }
      if (url.pathname === "/api/v1/medication/orders" && parsedBody) {
        const orderId = randomUUID();
        const patId = String(parsedBody.patientId || P.amadou).toLowerCase();
        const patName = PATIENTS[patId]?.legalName;
        const form = FORMULARY_CATALOG[String(parsedBody.formularyEntryId || "").toLowerCase()];
        const medName = form?.name || String(parsedBody.medication || parsedBody.indicationText || "Prescribed Medication").split("|")[0].trim();
        const doseTxt = parsedBody.dose?.value ? `${parsedBody.dose.value} ${parsedBody.dose.unitCode || ""}`.trim() : "";
        const freqTxt = parsedBody.frequency?.code || "";
        const desc = [medName, doseTxt, freqTxt].filter(Boolean).join(" · ");
        const priceMinor = form?.priceMinor || 8500;
        const actor = claims?.name || "Prescripteur";
        const store = getOrderStore();
        store.meds.unshift({
          orderId,
          patientId: patId,
          medication: desc,
          status: "ACTIVE",
          priority: String(parsedBody.priority || "routine").toUpperCase(),
          reviewRequired: false,
          openStop: false,
          updatedAt: nowIso(0),
        });
        store.pharmacyQueue.unshift({
          orderId,
          patientId: patId,
          medicationDisplay: desc,
          priority: String(parsedBody.priority || "routine").toUpperCase(),
          latestDispenseStatus: null,
          requestedAt: nowIso(0),
        });
        const queuedInv = queueClinicalOrderForCashier({
          patientRef: patId,
          patientName: patName,
          orderCategory: "MEDICATION",
          sourceKind: "DISPENSE",
          orderRef: orderId,
          description: desc,
          amountMinor: priceMinor,
          actor,
        });
        return jsonRes({orderId, status: "ACTIVE", queuedInvoiceId: queuedInv.invoiceId, queuedInvoiceNumber: queuedInv.invoiceNumber, queuedToFolio: Boolean(queuedInv.queuedToFolio)}, 201);
      }

      if (url.pathname === "/api/v1/clinical/lab/orders" && parsedBody) {
        const orderId = randomUUID();
        const patId = String(parsedBody.patientId || P.amadou).toLowerCase();
        const patName = PATIENTS[patId]?.legalName;
        const tests = Array.isArray(parsedBody.tests) && parsedBody.tests.length
          ? parsedBody.tests.map((x) => String(x).toUpperCase())
          : [String(parsedBody.testCode || "CBC").toUpperCase()];
        const panelLabel = String(parsedBody.panelName || tests.join(", "));
        const totalLab = tests.reduce((s, code) => s + (LAB_PRICE_MAP[code] || 10000), 0);
        const actor = claims?.name || "Prescripteur";
        const store = getOrderStore();
        store.labs.unshift({
          orderId,
          patientId: patId,
          encounterId: String(parsedBody.encounterId || E.amadou).toLowerCase(),
          priority: String(parsedBody.priority || "ROUTINE").toUpperCase(),
          status: "REQUESTED",
          requestedAt: nowIso(0),
          tests,
          testDisplay: panelLabel,
          specimens: [{specimenId: randomUUID(), accessionNo: `LAB-${String(Date.now()).slice(-6)}`, specimenTypeCode: "WHOLE_BLOOD", status: "AWAITING_COLLECTION"}],
          panels: tests.map((t) => ({testCode: t, requiredAnalytes: [t], missingAnalytes: [t]})),
        });
        const queuedInv = queueClinicalOrderForCashier({
          patientRef: patId,
          patientName: patName,
          orderCategory: "LAB_TEST",
          sourceKind: "LAB_TEST",
          orderRef: orderId,
          description: `Lab: ${panelLabel}`,
          amountMinor: totalLab,
          actor,
        });
        return jsonRes({orderId, status: "REQUESTED", queuedInvoiceId: queuedInv.invoiceId, queuedInvoiceNumber: queuedInv.invoiceNumber, queuedToFolio: Boolean(queuedInv.queuedToFolio)}, 201);
      }

      const labResultVerifyMatch = /^\/api\/v1\/clinical\/lab\/results\/([0-9a-f-]{36})\/verifications$/i.exec(url.pathname);
      if (labResultVerifyMatch && parsedBody) {
        const resId = labResultVerifyMatch[1].toLowerCase();
        const decision = String(parsedBody.decision || "VERIFIED").toUpperCase();
        const patId = String(parsedBody.patientId || P.amadou).toLowerCase();
        const testCode = String(parsedBody.testCode || "TROP").toUpperCase();
        const analyteLabel = String(parsedBody.analyteCode || parsedBody.testDisplay || testCode);
        if (decision === "VERIFIED") {
          const wardSt = getWardState();
          const activeBed = wardSt.beds.find((b) => String(b.patientId || "").toLowerCase() === patId && b.assignmentId);
          if (activeBed || isPatientAdmitted(patId)) {
            dispatchWardClinicalAccountingTrigger({
              eventType: "LAB_RESULT_VERIFIED",
              patientId: patId,
              encounterId: activeBed?.encounterId || null,
              referenceId: `LAB-VER-${resId}`,
              testCode,
              label: `Validation biologique labo: ${analyteLabel}`,
              amountMinorOverride: LAB_PRICE_MAP[testCode] || 10000,
              actor: claims?.name || "Biologiste labo",
            });
          }
        }
        return jsonRes({resultId: resId, status: decision, verifiedAt: nowIso(0)}, 201);
      }

      const labReportReleaseMatch = /^\/api\/v1\/clinical\/lab\/orders\/([0-9a-f-]{36})\/report$/i.exec(url.pathname);
      if (labReportReleaseMatch) {
        const ordId = labReportReleaseMatch[1].toLowerCase();
        const store = getOrderStore();
        const foundOrd = store.labs.find((o) => o.orderId === ordId);
        const patId = String(parsedBody?.patientId || foundOrd?.patientId || P.amadou).toLowerCase();
        const testCode = String(foundOrd?.tests?.[0] || parsedBody?.testCode || "CBC").toUpperCase();
        const panelLabel = String(foundOrd?.testDisplay || parsedBody?.testDisplay || testCode);
        if (foundOrd) foundOrd.status = "VERIFIED";
        const wardSt = getWardState();
        const activeBed = wardSt.beds.find((b) => String(b.patientId || "").toLowerCase() === patId && b.assignmentId);
        if (activeBed || isPatientAdmitted(patId)) {
          dispatchWardClinicalAccountingTrigger({
            eventType: "LAB_RESULT_VERIFIED",
            patientId: patId,
            encounterId: activeBed?.encounterId || foundOrd?.encounterId || null,
            referenceId: `LAB-RPT-${ordId}`,
            testCode,
            label: `Bilan labo vérifié & publié: ${panelLabel}`,
            amountMinorOverride: LAB_PRICE_MAP[testCode] || 10000,
            actor: claims?.name || "Biologiste labo",
          });
        }
        return jsonRes({orderId: ordId, reportId: randomUUID(), reportVersion: 1, releasedAt: nowIso(0), status: "VERIFIED"}, 201);
      }

      if (url.pathname === "/api/v1/imaging/requests" && parsedBody) {
        const requestId = randomUUID();
        const patId = String(parsedBody.patientId || P.amadou).toLowerCase();
        const patName = PATIENTS[patId]?.legalName;
        const modality = String(parsedBody.modalityCode || "CR").toUpperCase();
        const procDisplay = String(parsedBody.procedureDisplay || parsedBody.procedureCode || "Diagnostic Imaging");
        const accessionNumber = `IMG-${String(Date.now()).slice(-6)}`;
        const imgPrice = IMG_PRICE_MAP[modality] || 35000;
        const actor = claims?.name || "Prescripteur";
        const store = getOrderStore();
        store.imaging.unshift({
          requestId,
          accessionNumber,
          patientId: patId,
          procedureDisplay: procDisplay,
          modalityCode: modality,
          priority: String(parsedBody.priority || "ROUTINE").toUpperCase(),
          lifecycleState: "REQUESTED",
          requestedAt: nowIso(0),
        });
        const queuedInv = queueClinicalOrderForCashier({
          patientRef: patId,
          patientName: patName,
          orderCategory: "IMAGING",
          sourceKind: "IMAGING",
          orderRef: accessionNumber,
          description: `${procDisplay} [${modality}]`,
          amountMinor: imgPrice,
          actor,
        });
        return jsonRes({requestId, accessionNumber, lifecycleState: "REQUESTED", queuedInvoiceId: queuedInv.invoiceId, queuedInvoiceNumber: queuedInv.invoiceNumber, queuedToFolio: Boolean(queuedInv.queuedToFolio)}, 201);
      }

      const wardPostRes = handleWardPost(url.pathname, parsedBody, claims, jsonRes);
      if (wardPostRes) return wardPostRes;
    }
    if (service === "clinical" && url.pathname === "/api/v1/clinical/patients/search") {
      const qName = String(parsedBody?.legalName || "").trim().toLowerCase();
      const qPhone = String(parsedBody?.phone || "").replace(/\D/g, "");
      const qDob = String(parsedBody?.dateOfBirth || "").trim();
      const matched = Object.values(PATIENTS).filter((p) => {
        if (qDob && p.dateOfBirth !== qDob) return false;
        if (qPhone) return (p.phone || "").replace(/\D/g, "").includes(qPhone);
        if (qName) return p.legalName.toLowerCase().includes(qName);
        return true;
      });
      return jsonRes({items: matched.map((p) => ({patientId: p.patientId, identityStatus: p.identityStatus}))}, 200);
    }
    const idProofMatch = /^\/api\/v1\/clinical\/patients\/([0-9a-f-]{36})\/identity-proofs$/i.exec(url.pathname);
    if (service === "clinical" && idProofMatch) {
      return jsonRes({token: "synthetic-proof-" + idProofMatch[1].toLowerCase(), proofId: "91000001-aaaa-4aaa-8aaa-000000000001", assurance: "VERIFIED"}, 201);
    }
    if (service === "scheduling" && url.pathname === "/api/v1/scheduling/patient-proofs") {
      const rawTok = String(parsedBody?.token || "");
      const pid = rawTok.startsWith("synthetic-proof-") ? rawTok.slice("synthetic-proof-".length) : P.amadou;
      return jsonRes({proofId: "91000001-aaaa-4aaa-8aaa-000000000001", patientRef: pid}, 201);
    }
    if (service === "clinical" && url.pathname === "/api/v1/triage/consultation-queue" && parsedBody) {
      const g = globalThis;
      g.__medicuriaConsultQueue = g.__medicuriaConsultQueue || [];
      const pid = String(parsedBody.patientId || P.amadou).toLowerCase();
      const existing = g.__medicuriaConsultQueue.find((x) => x.patientId === pid);
      if (existing) {
        return jsonRes({entryId: existing.entryId, created: false, state: existing.state}, 200);
      }
      const seq = (g.__medicuriaConsultQueue.length + 1).toString(16).padStart(7, "0").slice(-7);
      const entryId = `3${seq}-3333-4333-8333-000000000001`;
      g.__medicuriaConsultQueue.push({
        entryId,
        pointId: String(parsedBody.pointId || "52000001-5555-4555-8555-000000000001").toLowerCase(),
        pointNameEn: "OPD Consultation Point 1",
        pointNameFr: "Point de consultation 1",
        patientId: pid,
        source: "REGISTRATION",
        state: "WAITING",
        priorityCode: parsedBody.emergency ? "P1" : "P3",
        priorityLabelEn: parsedBody.emergency ? "P1 · Resuscitation" : "P3 · Urgent",
        priorityLabelFr: parsedBody.emergency ? "P1 · Réanimation" : "P3 · Urgent",
        emergency: Boolean(parsedBody.emergency),
        paymentState: parsedBody.emergency ? "EMERGENCY_BYPASS" : "CLEARED",
        triageSummary: null,
        revision: 1,
        queuedAt: nowIso(0),
      });
      return jsonRes({entryId, created: true, state: "WAITING"}, 201);
    }
    const cqAct = /^\/api\/v1\/triage\/consultation-queue\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (service === "clinical" && cqAct && parsedBody) {
      const g = globalThis;
      const list = g.__medicuriaConsultQueue || [];
      const idx = list.findIndex((x) => x.entryId === cqAct[1].toLowerCase());
      let nextState = "REMOVED";
      let nextRevision = 1;
      if (idx >= 0) {
        const cur = list[idx];
        const act = parsedBody.action;
        if (act === "CALL") cur.state = "CALLED";
        else if (act === "RECALL" || act === "NO_ANSWER") cur.state = "WAITING";
        else if (act === "START") cur.state = "IN_CONSULTATION";
        else if (act === "COMPLETE" || act === "REMOVE") list.splice(idx, 1);
        cur.revision += 1;
        nextState = act === "COMPLETE" || act === "REMOVE" ? "REMOVED" : cur.state;
        nextRevision = cur.revision;
      }
      return jsonRes({ok: true, entryId: cqAct[1].toLowerCase(), state: nextState, revision: nextRevision}, 200);
    }
    if (service === "analytics") {
      return handleAnalytics(url.pathname, url, method, parsedBody);
    }
    if (service === "operations" && url.pathname.startsWith("/api/v1/operations/M31/")) {
      return handleM31(url.pathname, url, method, parsedBody);
    }
    const alertMut = /^\/api\/v1\/clinical\/observation-alerts\/([0-9a-f-]{36})\/(acknowledge|action|escalate)$/i.exec(url.pathname);
    if (service === "clinical" && alertMut) {
      const actor = claims?.sub || "99999999-9999-4999-8999-999999999901";
      const act = alertMut[2];
      const acked = act === "acknowledge" || act === "action";
      const acted = act === "action";
      return jsonRes({
        alertId: alertMut[1].toLowerCase(),
        patientId: P.jean,
        encounterId: E.jean,
        observationId: "02000001-8888-4888-8888-000000000001",
        kind: "CRITICAL",
        direction: "HIGH",
        reason: "NEWS2 = 8 · SpO2 88% on 4L O2",
        route: "ON_DUTY_TEAM",
        handoff: "ACCEPTED",
        recipientId: actor,
        raisedAt: nowIso(-12),
        handoffAt: nowIso(-11),
        escalatedAt: act === "escalate" ? nowIso(0) : nowIso(-4),
        acknowledgedAt: acked ? nowIso(0) : null,
        acknowledgedBy: acked ? actor : null,
        actionAt: acted ? nowIso(0) : null,
        actionBy: acted ? actor : null,
        actionCode: acted ? "PATIENT_ASSESSED" : null,
        actionNoteId: null,
        version: 3,
        resolved: acked && acted,
      }, 200);
    }
    if (service === "clinical" && url.pathname === "/api/v1/clinical/observation-settings" && parsedBody) {
      const g = globalThis;
      g.__medicuriaObsSettings = {
        version: (parsedBody.version ?? 1) + 1,
        onDutyRole: parsedBody.onDutyRole || "ON_DUTY_PHYSICIAN",
        alertTemplate: parsedBody.alertTemplate || "CRITICAL_VITAL_ALERT",
        reminderMinutes: parsedBody.reminderMinutes ?? 15,
        retryMaxSeconds: parsedBody.retryMaxSeconds ?? 180,
        scanMaxAgeSeconds: parsedBody.scanMaxAgeSeconds ?? 120,
        changedBy: claims?.sub || "99999999-9999-4999-8999-999999999901",
        changedAt: nowIso(0),
      };
      return jsonRes(g.__medicuriaObsSettings, 200);
    }
    if (service === "clinical" && url.pathname === "/api/v1/clinical/observation-policies") {
      return jsonRes({policyId: "06000099-8888-4888-8888-000000000001", status: "PROPOSED", replay: false}, 201);
    }
    const obsPolDec = /^\/api\/v1\/clinical\/observation-policies\/[0-9a-f-]{36}\/(activate|reject|retire)$/i.exec(url.pathname);
    if (service === "clinical" && obsPolDec) {
      const statusMap = {activate: "ACTIVE", reject: "REJECTED", retire: "RETIRED"};
      return jsonRes({status: statusMap[obsPolDec[1].toLowerCase()] || "ACTIVE"}, 200);
    }
    if (service === "scheduling" && url.pathname.endsWith("/patient-selection")) {
      return jsonRes({patientRef: P.amadou}, 200);
    }
    return jsonRes({
      ok: true,
      id: "90000001-aaaa-4aaa-8aaa-000000000001",
      status: "ACCEPTED",
      version: 2,
      updatedAt: nowIso(0),
    }, 200);
  }

  switch (service) {
    case "clinical":
      return handleClinical(url.pathname, url, method, claims);
    case "pharmacy":
      return handlePharmacy(url.pathname);
    case "operations":
      return handleOperations(url.pathname, url);
    case "scheduling":
      return handleScheduling(url.pathname);
    case "referrals":
      return handleReferrals();
    case "insurance":
      return handleInsurance(url.pathname);
    case "hr":
      return handleHr(url.pathname);
    case "analytics":
      return handleAnalytics(url.pathname, url, method, null);
    case "reliability":
      return handleReliability(url.pathname);
    case "content":
      if (url.pathname.includes("/formulary")) {
        return jsonRes({
          items: [
            {id: "fm-001", code: "CEF-1G-IV", name: "Ceftriaxone 1 g IV Powder", status: "ACTIVE", tier: "ESSENTIAL", updatedAt: nowIso(-600)},
            {id: "fm-002", code: "AML-10-PO", name: "Amlodipine 10 mg Tablet", status: "ACTIVE", tier: "ESSENTIAL", updatedAt: nowIso(-480)},
            {id: "fm-003", code: "ENOX-40-SC", name: "Enoxaparin 40 mg Prefilled Syringe", status: "ACTIVE", tier: "RESTRICTED", updatedAt: nowIso(-120)},
          ],
          total: 3,
        });
      }
      return jsonRes({items: [], total: 0});
    case "nutrition":
      return jsonRes({
        items: [
          {id: "nt-001", patientId: P.jean, dietCode: "RENAL_LOW_K", status: "PREPARING", mealWindow: "LUNCH", updatedAt: nowIso(-35)},
          {id: "nt-002", patientId: P.amadou, dietCode: "LOW_SODIUM_DASH", status: "SCHEDULED", mealWindow: "LUNCH", updatedAt: nowIso(-20)},
        ],
      });
    case "audit":
      return jsonRes({
        items: [
          {id: "au-001", eventType: "BREAK_GLASS_ACCESS", actor: "Dr. M. Ndiaye", status: "PENDING_REVIEW", createdAt: nowIso(-95)},
          {id: "au-002", eventType: "EXPORT_REQUEST", actor: "Compliance Officer", status: "APPROVED", createdAt: nowIso(-240)},
        ],
      });
    case "portal":
      return handlePortal(url.pathname, url, method, null);
    case "privacy":
      return jsonRes({
        items: [
          {id: "pr-001", kind: "DATA_ACCESS_REQUEST", patientId: P.amadou, status: "OPEN", dueAt: dayOffset(14)},
        ],
      });
    case "integrations":
      return jsonRes({
        items: [
          {id: "ig-001", channel: "HL7_LAB_ANALYSER", status: "DELIVERED", latencyMs: 142, updatedAt: nowIso(-5)},
          {id: "ig-002", channel: "DICOM_PACS_WORKLIST", status: "ACTIVE", latencyMs: 88, updatedAt: nowIso(-3)},
        ],
      });
    case "offline":
      return jsonRes({
        items: [
          {id: "of-001", deviceId: "TAB-WARD-A-02", pendingCommands: 0, status: "SYNCED", syncedAt: nowIso(-6)},
        ],
      });
    default:
      return jsonRes({items: [], ok: true, cellId: SYNTHETIC_CELL_ID});
  }
}
