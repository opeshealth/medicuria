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
  [P.amadou]: {patientId: P.amadou, legalName: "Amadou Diallo", dateOfBirth: "1968-04-12", sex: "M", identityStatus: "VERIFIED", revision: 3},
  [P.aminata]: {patientId: P.aminata, legalName: "Aminata Sow", dateOfBirth: "1984-09-23", sex: "F", identityStatus: "VERIFIED", revision: 2},
  [P.jean]: {patientId: P.jean, legalName: "Jean-Baptiste Kouassi", dateOfBirth: "1955-11-04", sex: "M", identityStatus: "VERIFIED", revision: 4},
  [P.fatoumata]: {patientId: P.fatoumata, legalName: "Fatoumata Bah", dateOfBirth: "1992-02-17", sex: "F", identityStatus: "VERIFIED", revision: 1},
  [P.kwame]: {patientId: P.kwame, legalName: "Kwame Mensah", dateOfBirth: "1977-07-30", sex: "M", identityStatus: "PROVISIONAL", revision: 1},
  [P.mariama]: {patientId: P.mariama, legalName: "Mariama Camara", dateOfBirth: "1999-06-08", sex: "F", identityStatus: "VERIFIED", revision: 2},
  [P.chidi]: {patientId: P.chidi, legalName: "Chidi Okafor", dateOfBirth: "1961-12-19", sex: "M", identityStatus: "VERIFIED", revision: 2},
  [P.aissatou]: {patientId: P.aissatou, legalName: "Aïssatou Ndiaye", dateOfBirth: "1988-03-05", sex: "F", identityStatus: "PROVISIONAL", revision: 1},
  [P.ibrahim]: {patientId: P.ibrahim, legalName: "Ibrahim Traoré", dateOfBirth: "1973-08-21", sex: "M", identityStatus: "VERIFIED", revision: 1},
  [P.nadine]: {patientId: P.nadine, legalName: "Nadine Mbarga", dateOfBirth: "1995-01-14", sex: "F", identityStatus: "VERIFIED", revision: 2},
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

  // 2. Patient registry reads
  const regRead = /^\/api\/v1\/clinical\/patients\/([0-9a-f-]{36})$/i.exec(path);
  if (regRead) {
    const found = PATIENTS[regRead[1].toLowerCase()];
    if (found) return jsonRes(found);
    return jsonRes({patientId: regRead[1].toLowerCase(), legalName: "Patient Record", dateOfBirth: "1980-01-01", identityStatus: "VERIFIED", revision: 1});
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

  // 3. Triage (M03)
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

  // 4. Beds, Wards, Census, Throughput, Encounters (M04)
  if (path === "/api/v1/clinical/wards/occupancy" || path === "/api/v1/clinical/adt/census") {
    return jsonRes({
      wards: [
        {wardId: W.medA, ward: "MED-A", name: "Internal Medicine Ward A", bedsInService: 24, bedsOutOfService: 1, occupied: 20, free: 4, occupancyPercent: 83.3},
        {wardId: W.surgB, ward: "SURG-B", name: "Surgical Ward B", bedsInService: 20, bedsOutOfService: 0, occupied: 16, free: 4, occupancyPercent: 80.0},
        {wardId: W.icu, ward: "ICU", name: "Intensive Care Unit", bedsInService: 8, bedsOutOfService: 0, occupied: 7, free: 1, occupancyPercent: 87.5},
        {wardId: W.mat, ward: "MAT-1", name: "Maternity & Postnatal", bedsInService: 18, bedsOutOfService: 0, occupied: 13, free: 5, occupancyPercent: 72.2},
      ],
    });
  }
  if (path.startsWith("/api/v1/clinical/adt/throughput/")) {
    return jsonRes({facility: {admissions: 14, discharged: 11, deceased: 0, transfersOut: 2}});
  }
  const boardMatch = /^\/api\/v1\/clinical\/wards\/([0-9a-f-]{36})\/beds$/i.exec(path);
  if (boardMatch) {
    const wid = boardMatch[1].toLowerCase();
    if (wid === W.icu) {
      return jsonRes({
        beds: [
          {bedId: "b0000001-6666-4666-8666-000000000001", bed: "ICU-01", status: "OCCUPIED", patientId: P.chidi, encounterId: E.mariama, assignedAt: nowIso(-2400)},
          {bedId: "b0000002-6666-4666-8666-000000000002", bed: "ICU-02", status: "OCCUPIED", patientId: P.jean, encounterId: E.jean, assignedAt: nowIso(-4300)},
          {bedId: "b0000003-6666-4666-8666-000000000003", bed: "ICU-03", status: "AVAILABLE", patientId: null, encounterId: null, assignedAt: null},
        ],
      });
    }
    return jsonRes({
      beds: [
        {bedId: "b1000001-6666-4666-8666-000000000001", bed: "A-104", status: "OCCUPIED", patientId: P.amadou, encounterId: E.amadou, assignedAt: nowIso(-2900)},
        {bedId: "b1000002-6666-4666-8666-000000000002", bed: "A-105", status: "CLEANING", patientId: null, encounterId: null, assignedAt: null},
        {bedId: "b1000003-6666-4666-8666-000000000003", bed: "A-106", status: "AVAILABLE", patientId: null, encounterId: null, assignedAt: null},
        {bedId: "b1000004-6666-4666-8666-000000000004", bed: "A-107", status: "OCCUPIED", patientId: P.aminata, encounterId: E.aminata, assignedAt: nowIso(-1500)},
        {bedId: "b1000005-6666-4666-8666-000000000005", bed: "A-108", status: "OCCUPIED", patientId: P.kwame, encounterId: E.kwame, assignedAt: nowIso(-180)},
        {bedId: "b1000006-6666-4666-8666-000000000006", bed: "A-109", status: "AVAILABLE", patientId: null, encounterId: null, assignedAt: null},
      ],
    });
  }
  const placementMatch = /^\/api\/v1\/clinical\/encounters\/([0-9a-f-]{36})\/bed$/i.exec(path);
  if (placementMatch) {
    const place = PLACEMENTS[placementMatch[1].toLowerCase()];
    return jsonRes(place || {ward: null, bed: null, assignedAt: null});
  }
  if (path === "/api/v1/clinical/encounters/worklist") {
    return jsonRes({
      items: [
        {patientId: P.jean, encounterId: E.jean, stage: "ACTIVE", startedAt: nowIso(-4300), updatedAt: nowIso(-20)},
        {patientId: P.amadou, encounterId: E.amadou, stage: "ACTIVE", startedAt: nowIso(-2900), updatedAt: nowIso(-35)},
        {patientId: P.aminata, encounterId: E.aminata, stage: "DISCHARGE_PLANNED", startedAt: nowIso(-1500), updatedAt: nowIso(-55)},
        {patientId: P.fatoumata, encounterId: E.fatoumata, stage: "ACTIVE", startedAt: nowIso(-620), updatedAt: nowIso(-15)},
        {patientId: P.kwame, encounterId: E.kwame, stage: "ACTIVE", startedAt: nowIso(-180), updatedAt: nowIso(-10)},
        {patientId: P.mariama, encounterId: E.mariama, stage: "ACTIVE", startedAt: nowIso(-80), updatedAt: nowIso(-5)},
      ],
    });
  }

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
    return jsonRes({
      items: [
        {orderId: "f2000001-9999-4999-8999-000000000001", patientId: P.amadou, medication: "Ceftriaxone 1 g IV q12h", status: "AUTHORIZED", priority: "URGENT", reviewRequired: true, openStop: true, updatedAt: nowIso(-35)},
        {orderId: "f2000002-9999-4999-8999-000000000002", patientId: P.jean, medication: "Enoxaparin 40 mg SC daily", status: "HELD", priority: "STAT", reviewRequired: true, openStop: false, updatedAt: nowIso(-60)},
        {orderId: "f2000003-9999-4999-8999-000000000003", patientId: P.aminata, medication: "Amlodipine 10 mg PO daily", status: "DRAFT", priority: "ROUTINE", reviewRequired: false, openStop: false, updatedAt: nowIso(-15)},
      ],
    });
  }
  if (path.includes("/dose-administration") || path.includes("/doses/worklist")) {
    return jsonRes({
      total: 5,
      overdue: 2,
      items: [
        {doseId: "d1000001-aaaa-4aaa-8aaa-000000000001", patientId: P.jean, medicationDisplay: "Piperacillin-Tazobactam 4.5 g IV", scheduledAt: nowIso(-35), overdue: true},
        {doseId: "d1000002-aaaa-4aaa-8aaa-000000000002", patientId: P.amadou, medicationDisplay: "Ceftriaxone 1 g IV", scheduledAt: nowIso(-18), overdue: true},
        {doseId: "d1000003-aaaa-4aaa-8aaa-000000000003", patientId: P.aminata, medicationDisplay: "Amlodipine 10 mg PO", scheduledAt: nowIso(15), overdue: false},
        {doseId: "d1000004-aaaa-4aaa-8aaa-000000000004", patientId: P.fatoumata, medicationDisplay: "Oxytocin infusion check", scheduledAt: nowIso(30), overdue: false},
        {doseId: "d1000005-aaaa-4aaa-8aaa-000000000005", patientId: P.kwame, medicationDisplay: "Paracetamol 1 g IV", scheduledAt: nowIso(50), overdue: false},
      ],
    });
  }

  // 9. Nursing (M10)
  if (path.startsWith("/api/v1/clinical/nursing/")) {
    if (path.includes("handovers")) {
      return jsonRes({
        handovers: [
          {handoverId: "f3000001-bbbb-4bbb-8bbb-000000000001", patientId: P.jean, encounterId: E.jean, status: "SUBMITTED", submittedAt: nowIso(-25), situation: "Oxygen weaned from 6L to 4L; repeat ABG due at 14:00", outstandingTaskIds: ["t1", "t2"]},
          {handoverId: "f3000002-bbbb-4bbb-8bbb-000000000002", patientId: P.amadou, encounterId: E.amadou, status: "PENDING_ACCEPTANCE", submittedAt: nowIso(-10), situation: "Hypertensive spike responded to IV labetalol; hourly neuro obs", outstandingTaskIds: ["t3"]},
        ],
      });
    }
    return jsonRes({
      tasks: [
        {taskId: "f4000001-bbbb-4bbb-8bbb-000000000001", patientId: P.jean, encounterId: E.jean, description: "Repeat arterial blood gas & SpO2 chart", categoryDisplay: "Vitals / NEWS2", priority: "STAT", status: "DUE", dueAt: nowIso(-20), overdue: true, critical: true, verificationPending: false},
        {taskId: "f4000002-bbbb-4bbb-8bbb-000000000002", patientId: P.amadou, encounterId: E.amadou, description: "Hourly BP & neurological observation", categoryDisplay: "Monitoring", priority: "URGENT", status: "DUE", dueAt: nowIso(10), overdue: false, critical: true, verificationPending: true},
        {taskId: "f4000003-bbbb-4bbb-8bbb-000000000003", patientId: P.aminata, encounterId: E.aminata, description: "Discharge education & follow-up checklist", categoryDisplay: "Discharge", priority: "ROUTINE", status: "IN_PROGRESS", dueAt: nowIso(45), overdue: false, critical: false, verificationPending: false},
        {taskId: "f4000004-bbbb-4bbb-8bbb-000000000004", patientId: P.fatoumata, encounterId: E.fatoumata, description: "Postnatal fundus & lochia check", categoryDisplay: "Maternity", priority: "URGENT", status: "DUE", dueAt: nowIso(20), overdue: false, critical: false, verificationPending: true},
      ],
    });
  }

  // 10. Laboratory (M11)
  if (path.startsWith("/api/v1/clinical/lab/")) {
    if (path.includes("/critical/open")) {
      return jsonRes({
        notifications: [
          {notificationId: "f5000001-cccc-4ccc-8ccc-000000000001", patientId: P.jean, testDisplay: "Serum Potassium (K+)", value: "6.4 mmol/L", interpretation: "CRITICAL_HIGH", status: "OPEN", createdAt: nowIso(-38), dueAt: nowIso(-8), escalatedAt: nowIso(-5)},
          {notificationId: "f5000002-cccc-4ccc-8ccc-000000000002", patientId: P.amadou, testDisplay: "Troponin I (hs)", value: "420 ng/L", interpretation: "CRITICAL_HIGH", status: "OPEN", createdAt: nowIso(-14), dueAt: nowIso(16), escalatedAt: null},
        ],
      });
    }
    if (path.includes("/worklist")) {
      return jsonRes({
        specimens: [
          {specimenId: "sp-001", orderId: "lo-001", patientId: P.kwame, accessionNumber: "LAB-26-4091", testDisplay: "Malaria RDT + Thick Smear + CBC", priority: "STAT", status: "RECEIVED", receivedAt: nowIso(-32)},
          {specimenId: "sp-002", orderId: "lo-002", patientId: P.jean, accessionNumber: "LAB-26-4088", testDisplay: "Arterial Blood Gas + Lactate", priority: "STAT", status: "IN_PROGRESS", receivedAt: nowIso(-21)},
          {specimenId: "sp-003", orderId: "lo-003", patientId: P.aminata, accessionNumber: "LAB-26-4082", testDisplay: "Renal Panel (Urea / Creatinine / eGFR)", priority: "URGENT", status: "AWAITING_VERIFICATION", receivedAt: nowIso(-65)},
          {specimenId: "sp-004", orderId: "lo-004", patientId: P.fatoumata, accessionNumber: "LAB-26-4079", testDisplay: "Full Blood Count & Group/Save", priority: "ROUTINE", status: "RECEIVED", receivedAt: nowIso(-45)},
        ],
      });
    }
    const statusMatch = /\/orders\/status\/([A-Z_]+)$/.exec(path);
    const st = statusMatch?.[1] || "VERIFIED";
    const ordersByStatus = {
      REQUESTED: [
        {orderId: "lo100001-cccc-4ccc-8ccc-000000000001", patientId: P.ibrahim, priority: "URGENT", status: "REQUESTED", requestedAt: nowIso(-25), testDisplay: "HbA1c + Fasting Glucose"},
      ],
      ACCEPTED: [
        {orderId: "lo100002-cccc-4ccc-8ccc-000000000002", patientId: P.nadine, priority: "ROUTINE", status: "ACCEPTED", acceptedAt: nowIso(-40), testDisplay: "Liver Function Panel"},
      ],
      IN_PROGRESS: [
        {orderId: "lo100003-cccc-4ccc-8ccc-000000000003", patientId: P.kwame, priority: "STAT", status: "IN_PROGRESS", acceptedAt: nowIso(-30), testDisplay: "Malaria Thick Film + CBC"},
        {orderId: "lo100004-cccc-4ccc-8ccc-000000000004", patientId: P.jean, priority: "STAT", status: "IN_PROGRESS", acceptedAt: nowIso(-20), testDisplay: "ABG + Electrolytes"},
      ],
      AWAITING_VERIFICATION: [
        {orderId: "lo100005-cccc-4ccc-8ccc-000000000005", patientId: P.aminata, priority: "URGENT", status: "AWAITING_VERIFICATION", acceptedAt: nowIso(-70), testDisplay: "Creatinine & Electrolytes"},
      ],
      VERIFIED: [
        {orderId: "lo100006-cccc-4ccc-8ccc-000000000006", patientId: P.amadou, priority: "URGENT", status: "VERIFIED", acceptedAt: nowIso(-90), testDisplay: "Troponin I & D-Dimer"},
        {orderId: "lo100007-cccc-4ccc-8ccc-000000000007", patientId: P.mariama, priority: "ROUTINE", status: "VERIFIED", acceptedAt: nowIso(-120), testDisplay: "Beta-hCG & Urinalysis"},
      ],
      RECOLLECT_REQUIRED: [
        {orderId: "lo100008-cccc-4ccc-8ccc-000000000008", patientId: P.chidi, priority: "URGENT", status: "RECOLLECT_REQUIRED", acceptedAt: nowIso(-55), testDisplay: "Coagulation Profile (hemolysed)"},
      ],
    };
    return jsonRes({orders: ordersByStatus[st] || []});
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
    return jsonRes({
      items: [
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
    return jsonRes([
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

  // Billing / Cashier (M19)
  if (path.startsWith("/api/v1/operations/M19/billing/")) {
    if (path.endsWith("/config/currencies")) {
      return jsonRes({items: [{code: "XAF", symbol: "FCFA", minorUnits: 0, isDefault: true}]});
    }
    if (path.endsWith("/invoices")) {
      return jsonRes({
        items: [
          {invoiceId: "inv-001", invoiceNumber: "INV-2026-0812", patientId: P.amadou, status: "ISSUED", currency: "XAF", totalAmount: 185000, balanceDue: 65000, issuedAt: nowIso(-180)},
          {invoiceId: "inv-002", invoiceNumber: "INV-2026-0815", patientId: P.aminata, status: "ISSUED", currency: "XAF", totalAmount: 92500, balanceDue: 92500, issuedAt: nowIso(-75)},
          {invoiceId: "inv-003", invoiceNumber: "INV-2026-0819", patientId: P.chidi, status: "ISSUED", currency: "XAF", totalAmount: 340000, balanceDue: 120000, issuedAt: nowIso(-30)},
        ],
      });
    }
    if (path.endsWith("/payments")) {
      return jsonRes({
        items: [
          {paymentId: "pay-001", patientId: P.amadou, amount: 120000, currency: "XAF", method: "MOBILE_MONEY", status: "COMPLETED", receivedAt: nowIso(-120)},
          {paymentId: "pay-002", patientId: P.fatoumata, amount: 45000, currency: "XAF", method: "CASH", status: "COMPLETED", receivedAt: nowIso(-55)},
          {paymentId: "pay-003", patientId: P.mariama, amount: 78000, currency: "XAF", method: "CARD", status: "COMPLETED", receivedAt: nowIso(-20)},
        ],
      });
    }
    if (path.endsWith("/disputes")) {
      return jsonRes({
        items: [
          {disputeId: "dsp-001", invoiceId: "inv-003", patientId: P.chidi, status: "OPEN", amount: 45000, currency: "XAF", reason: "Duplicate imaging line item review", openedAt: nowIso(-210)},
        ],
      });
    }
    if (path.endsWith("/refunds")) {
      return jsonRes({
        items: [
          {refundId: "ref-001", paymentId: "pay-002", patientId: P.fatoumata, status: "REQUESTED", amount: 15000, currency: "XAF", reason: "Cancelled outpatient lab panel", requestedAt: nowIso(-95)},
        ],
      });
    }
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
  if (path === "/api/v1/operations/M31/items") {
    return jsonRes({
      items: [
        {id: "m31-1", title: "Near-miss look-alike medication shelf placement", status: "UNDER_REVIEW", severity: "MEDIUM", updatedAt: nowIso(-180)},
      ],
    });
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
  if (path.includes("/payroll-runs")) {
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

function handleAnalytics() {
  return jsonRes({
    indicators: [
      {code: "BED_OCCUPANCY", labelEn: "Hospital bed occupancy", labelFr: "Taux d’occupation des lits", value: 80.0, unit: "%", trend: "UP"},
      {code: "ED_MEDIAN_WAIT", labelEn: "ED median triage wait", labelFr: "Attente médiane au triage", value: 19, unit: "min", trend: "DOWN"},
      {code: "LAB_STAT_TAT", labelEn: "STAT lab turnaround", labelFr: "Délai labo urgent", value: 34, unit: "min", trend: "FLAT"},
      {code: "COLLECTION_RATE", labelEn: "Daily billing collection", labelFr: "Recouvrement journalier", value: 91.4, unit: "%", trend: "UP"},
    ],
  });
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
      return handleAnalytics();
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
      return jsonRes({
        items: [
          {id: "pt-001", patientId: P.aminata, status: "ACTIVE", channel: "SMS_OTP", updatedAt: nowIso(-140)},
          {id: "pt-002", patientId: P.mariama, status: "VERIFICATION_PENDING", channel: "EMAIL", updatedAt: nowIso(-45)},
        ],
      });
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
