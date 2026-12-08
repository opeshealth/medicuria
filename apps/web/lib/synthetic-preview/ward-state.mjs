/**
 * Stateful in-memory Ward, Bed, ADT, Rounding, Staff-Grant, and Nursing store
 * for Medicuria local synthetic preview. Enforces exact M04/M10 contracts
 * (IN_SERVICE/OUT_OF_SERVICE, assignmentId, revision, bed:manage separation).
 */
import {randomUUID} from "node:crypto";
import {accrueInpatientClinicalEvent, bedChargeCodeForWard, ensureInpatientFolio, evaluatePatientDischargeClearance} from "./m19-state.mjs";

const nowIso = (offsetMin = 0) => new Date(Date.now() + offsetMin * 60000).toISOString().replace(/\.\d{3}Z$/, "Z");
const dayOffset = (days = 0) => {
  const d = new Date(Date.now() + days * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const WARDS_IDS = {
  medA: "40000001-3333-4333-8333-000000000001",
  surgB: "40000002-3333-4333-8333-000000000002",
  icu: "40000003-3333-4333-8333-000000000003",
  mat: "40000004-3333-4333-8333-000000000004",
  ped: "40000005-3333-4333-8333-000000000005",
  obsEd: "40000006-3333-4333-8333-000000000006",
  iso: "40000007-3333-4333-8333-000000000007",
};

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
  chidi: "e0000007-2222-4222-8222-000000000007",
  aissatou: "e0000008-2222-4222-8222-000000000008",
  ibrahim: "e0000009-2222-4222-8222-000000000009",
  nadine: "e0000010-2222-4222-8222-000000000010",
};

function makeBed(bedId, wardId, bed, room, opts = {}) {
  const occupied = Boolean(opts.patientId && opts.encounterId);
  return {
    bedId,
    wardId,
    bed,
    room,
    status: opts.outOfService ? "OUT_OF_SERVICE" : "IN_SERVICE",
    revision: opts.revision ?? 1,
    assignmentId: occupied ? opts.assignmentId : null,
    encounterId: occupied ? opts.encounterId : null,
    patientId: occupied ? opts.patientId : null,
    assignedAt: occupied ? opts.assignedAt : null,
    equipment: opts.equipment ?? ["OXYGEN"],
    meta: {
      evs: opts.evs ?? "CLEAN",
      iso: opts.iso ?? "NONE",
      cohort: opts.cohort ?? "ANY",
      acuity: opts.acuity ?? "STANDARD",
      expectedDischarge: opts.expectedDischarge ?? "",
    },
    lastRoundAt: opts.lastRoundAt ?? null,
    lastRoundBy: opts.lastRoundBy ?? null,
    nextRoundDueAt: opts.nextRoundDueAt ?? null,
    lastNews2: opts.lastNews2 ?? null,
  };
}

function createInitialState() {
  const wards = [
    {wardId: WARDS_IDS.medA, ward: "MED-A", wardNumber: "W-01", name: "Internal Medicine Ward A", specialty: "MEDICINE", floor: "Floor 2", wing: "East Wing", roundingHours: 2},
    {wardId: WARDS_IDS.surgB, ward: "SURG-B", wardNumber: "W-02", name: "Surgical Ward B", specialty: "SURGERY", floor: "Floor 2", wing: "West Wing", roundingHours: 2},
    {wardId: WARDS_IDS.icu, ward: "ICU", wardNumber: "W-03", name: "Intensive Care Unit", specialty: "ICU", floor: "Floor 3", wing: "North Wing", roundingHours: 1},
    {wardId: WARDS_IDS.mat, ward: "MAT-1", wardNumber: "W-04", name: "Maternity & Postnatal", specialty: "MATERNITY", floor: "Floor 1", wing: "South Wing", roundingHours: 2},
    {wardId: WARDS_IDS.ped, ward: "PED-1", wardNumber: "W-05", name: "Pediatrics & Neonatal", specialty: "PEDIATRICS", floor: "Floor 1", wing: "East Wing", roundingHours: 2},
    {wardId: WARDS_IDS.obsEd, ward: "OBS-ED", wardNumber: "W-06", name: "Emergency Observation Unit", specialty: "EMERGENCY", floor: "Ground Floor", wing: "Acute Wing", roundingHours: 1},
    {wardId: WARDS_IDS.iso, ward: "ISO-1", wardNumber: "W-07", name: "Isolation & Infectious Diseases", specialty: "ISOLATION", floor: "Floor 3", wing: "South Wing", roundingHours: 1},
  ];

  const beds = [
    // W-01 MED-A (8 beds)
    makeBed("b1000001-6666-4666-8666-000000000001", WARDS_IDS.medA, "A-101", "Bay A", {equipment: ["OXYGEN"]}),
    makeBed("b1000002-6666-4666-8666-000000000002", WARDS_IDS.medA, "A-102", "Bay A", {
      assignmentId: "ba100002-6666-4666-8666-000000000002", patientId: P.aissatou, encounterId: E.aissatou, assignedAt: nowIso(-940),
      equipment: ["OXYGEN", "MONITOR"], cohort: "F", acuity: "STANDARD", lastRoundAt: nowIso(-80), lastRoundBy: "Clarisse Ndongo (RN)", nextRoundDueAt: nowIso(40), lastNews2: 2,
    }),
    makeBed("b1000003-6666-4666-8666-000000000003", WARDS_IDS.medA, "A-103", "Bay A", {equipment: ["OXYGEN"]}),
    makeBed("b1000004-6666-4666-8666-000000000004", WARDS_IDS.medA, "A-104", "Bay B", {
      assignmentId: "ba100004-6666-4666-8666-000000000004", patientId: P.amadou, encounterId: E.amadou, assignedAt: nowIso(-2900),
      equipment: ["OXYGEN", "TELEMETRY", "MONITOR"], cohort: "M", acuity: "HIGH", expectedDischarge: dayOffset(2),
      lastRoundAt: nowIso(-135), lastRoundBy: "Clarisse Ndongo (RN)", nextRoundDueAt: nowIso(-15), lastNews2: 5,
    }),
    makeBed("b1000005-6666-4666-8666-000000000005", WARDS_IDS.medA, "A-105", "Bay B", {evs: "DIRTY", equipment: ["OXYGEN"]}),
    makeBed("b1000006-6666-4666-8666-000000000006", WARDS_IDS.medA, "A-106", "Bay B", {equipment: ["OXYGEN"]}),
    makeBed("b1000007-6666-4666-8666-000000000007", WARDS_IDS.medA, "A-107", "Side Room 1", {
      assignmentId: "ba100007-6666-4666-8666-000000000007", patientId: P.aminata, encounterId: E.aminata, assignedAt: nowIso(-1500),
      equipment: ["OXYGEN"], cohort: "F", acuity: "STANDARD", expectedDischarge: dayOffset(0),
      lastRoundAt: nowIso(-55), lastRoundBy: "Clarisse Ndongo (RN)", nextRoundDueAt: nowIso(65), lastNews2: 1,
    }),
    makeBed("b1000008-6666-4666-8666-000000000008", WARDS_IDS.medA, "A-108", "Side Room 2", {outOfService: true, evs: "IN_PROGRESS", equipment: ["OXYGEN"]}),

    // W-02 SURG-B (6 beds)
    makeBed("b2000001-6666-4666-8666-000000000001", WARDS_IDS.surgB, "B-201", "Post-Op Bay 1", {equipment: ["OXYGEN", "MONITOR"]}),
    makeBed("b2000002-6666-4666-8666-000000000002", WARDS_IDS.surgB, "B-202", "Post-Op Bay 1", {
      assignmentId: "ba200002-6666-4666-8666-000000000002", patientId: P.kwame, encounterId: E.kwame, assignedAt: nowIso(-180),
      equipment: ["OXYGEN", "MONITOR"], cohort: "M", acuity: "HIGH", expectedDischarge: dayOffset(3),
      lastRoundAt: nowIso(-140), lastRoundBy: "Pauline Mbock (RN)", nextRoundDueAt: nowIso(-20), lastNews2: 4,
    }),
    makeBed("b2000003-6666-4666-8666-000000000003", WARDS_IDS.surgB, "B-203", "Post-Op Bay 2", {equipment: ["OXYGEN"]}),
    makeBed("b2000004-6666-4666-8666-000000000004", WARDS_IDS.surgB, "B-204", "Post-Op Bay 2", {
      assignmentId: "ba200004-6666-4666-8666-000000000004", patientId: P.chidi, encounterId: E.chidi, assignedAt: nowIso(-1120),
      equipment: ["OXYGEN", "MONITOR"], cohort: "M", acuity: "STANDARD", expectedDischarge: dayOffset(4),
      lastRoundAt: nowIso(-50), lastRoundBy: "Pauline Mbock (RN)", nextRoundDueAt: nowIso(70), lastNews2: 2,
    }),
    makeBed("b2000005-6666-4666-8666-000000000005", WARDS_IDS.surgB, "B-205", "Side Room S1", {evs: "DIRTY", equipment: ["OXYGEN"]}),
    makeBed("b2000006-6666-4666-8666-000000000006", WARDS_IDS.surgB, "B-206", "Side Room S2", {equipment: ["OXYGEN", "MONITOR"]}),

    // W-03 ICU (5 beds)
    makeBed("b3000001-6666-4666-8666-000000000001", WARDS_IDS.icu, "ICU-01", "Critical Pod A", {
      assignmentId: "ba300001-6666-4666-8666-000000000001", patientId: P.ibrahim, encounterId: E.ibrahim, assignedAt: nowIso(-2100),
      equipment: ["OXYGEN", "MONITOR", "VENTILATOR", "TELEMETRY"], cohort: "M", acuity: "HIGH",
      lastRoundAt: nowIso(-45), lastRoundBy: "Sonia Tchoumba (ICU RN)", nextRoundDueAt: nowIso(15), lastNews2: 5,
    }),
    makeBed("b3000002-6666-4666-8666-000000000002", WARDS_IDS.icu, "ICU-02", "Critical Pod A", {
      assignmentId: "ba300002-6666-4666-8666-000000000002", patientId: P.jean, encounterId: E.jean, assignedAt: nowIso(-4300),
      equipment: ["OXYGEN", "MONITOR", "VENTILATOR", "TELEMETRY"], cohort: "M", acuity: "CRITICAL", iso: "DROPLET",
      lastRoundAt: nowIso(-75), lastRoundBy: "Sonia Tchoumba (ICU RN)", nextRoundDueAt: nowIso(-15), lastNews2: 8,
    }),
    makeBed("b3000003-6666-4666-8666-000000000003", WARDS_IDS.icu, "ICU-03", "Critical Pod B", {equipment: ["OXYGEN", "MONITOR", "VENTILATOR"]}),
    makeBed("b3000004-6666-4666-8666-000000000004", WARDS_IDS.icu, "ICU-04", "Critical Pod B", {equipment: ["OXYGEN", "MONITOR", "TELEMETRY"]}),
    makeBed("b3000005-6666-4666-8666-000000000005", WARDS_IDS.icu, "ICU-05", "Isolation Cubicle", {equipment: ["OXYGEN", "MONITOR", "VENTILATOR", "ISOLATION"], evs: "IN_PROGRESS"}),

    // W-04 MAT-1 (6 beds)
    makeBed("b4000001-6666-4666-8666-000000000001", WARDS_IDS.mat, "M-201", "Postnatal Bay 1", {
      assignmentId: "ba400001-6666-4666-8666-000000000001", patientId: P.nadine, encounterId: E.nadine, assignedAt: nowIso(-360),
      equipment: ["OXYGEN", "CRIB"], cohort: "F", acuity: "STANDARD", expectedDischarge: dayOffset(1),
      lastRoundAt: nowIso(-60), lastRoundBy: "Hélène Foka (Midwife)", nextRoundDueAt: nowIso(60), lastNews2: 1,
    }),
    makeBed("b4000002-6666-4666-8666-000000000002", WARDS_IDS.mat, "M-202", "Postnatal Bay 1", {equipment: ["OXYGEN", "CRIB"], cohort: "F"}),
    makeBed("b4000003-6666-4666-8666-000000000003", WARDS_IDS.mat, "M-203", "Postnatal Suite 1", {
      assignmentId: "ba400003-6666-4666-8666-000000000003", patientId: P.fatoumata, encounterId: E.fatoumata, assignedAt: nowIso(-620),
      equipment: ["OXYGEN", "MONITOR", "CRIB"], cohort: "F", acuity: "HIGH", expectedDischarge: dayOffset(2),
      lastRoundAt: nowIso(-130), lastRoundBy: "Hélène Foka (Midwife)", nextRoundDueAt: nowIso(-10), lastNews2: 3,
    }),
    makeBed("b4000004-6666-4666-8666-000000000004", WARDS_IDS.mat, "M-204", "Postnatal Suite 2", {equipment: ["OXYGEN", "CRIB"], cohort: "F"}),
    makeBed("b4000005-6666-4666-8666-000000000005", WARDS_IDS.mat, "M-205", "Antenatal Bay", {equipment: ["OXYGEN", "MONITOR"], cohort: "F"}),
    makeBed("b4000006-6666-4666-8666-000000000006", WARDS_IDS.mat, "M-206", "Antenatal Bay", {equipment: ["OXYGEN"], cohort: "F", evs: "DIRTY"}),

    // W-05 PED-1 (6 beds)
    makeBed("b5000001-6666-4666-8666-000000000001", WARDS_IDS.ped, "P-101", "Pediatric Bay A", {equipment: ["OXYGEN", "CRIB"]}),
    makeBed("b5000002-6666-4666-8666-000000000002", WARDS_IDS.ped, "P-102", "Pediatric Bay A", {
      assignmentId: "ba500002-6666-4666-8666-000000000002", patientId: P.mariama, encounterId: E.mariama, assignedAt: nowIso(-420),
      equipment: ["OXYGEN", "MONITOR"], cohort: "F", acuity: "STANDARD", expectedDischarge: dayOffset(1),
      lastRoundAt: nowIso(-70), lastRoundBy: "Clarisse Ndongo (RN)", nextRoundDueAt: nowIso(50), lastNews2: 1,
    }),
    makeBed("b5000003-6666-4666-8666-000000000003", WARDS_IDS.ped, "P-103", "Pediatric Bay B", {equipment: ["OXYGEN", "CRIB"]}),
    makeBed("b5000004-6666-4666-8666-000000000004", WARDS_IDS.ped, "P-104", "Pediatric Bay B", {equipment: ["OXYGEN", "CRIB"]}),
    makeBed("b5000005-6666-4666-8666-000000000005", WARDS_IDS.ped, "P-105", "Neonatal Cubicle 1", {equipment: ["OXYGEN", "MONITOR", "CRIB"]}),
    makeBed("b5000006-6666-4666-8666-000000000006", WARDS_IDS.ped, "P-106", "Neonatal Cubicle 2", {equipment: ["OXYGEN", "MONITOR", "CRIB"]}),

    // W-06 OBS-ED (5 beds)
    makeBed("b6000001-6666-4666-8666-000000000001", WARDS_IDS.obsEd, "E-01", "Acute Bay", {equipment: ["OXYGEN", "MONITOR", "TELEMETRY"]}),
    makeBed("b6000002-6666-4666-8666-000000000002", WARDS_IDS.obsEd, "E-02", "Acute Bay", {equipment: ["OXYGEN", "MONITOR"]}),
    makeBed("b6000003-6666-4666-8666-000000000003", WARDS_IDS.obsEd, "E-03", "Acute Bay", {evs: "DIRTY", equipment: ["OXYGEN", "MONITOR"]}),
    makeBed("b6000004-6666-4666-8666-000000000004", WARDS_IDS.obsEd, "E-04", "Short-Stay Pod", {equipment: ["OXYGEN"]}),
    makeBed("b6000005-6666-4666-8666-000000000005", WARDS_IDS.obsEd, "E-05", "Short-Stay Pod", {equipment: ["OXYGEN"]}),

    // W-07 ISO-1 (4 beds)
    makeBed("b7000001-6666-4666-8666-000000000001", WARDS_IDS.iso, "ISO-01", "Neg-Pressure 1", {iso: "AIRBORNE", equipment: ["OXYGEN", "MONITOR", "ISOLATION"]}),
    makeBed("b7000002-6666-4666-8666-000000000002", WARDS_IDS.iso, "ISO-02", "Neg-Pressure 2", {outOfService: true, evs: "IN_PROGRESS", iso: "AIRBORNE", equipment: ["OXYGEN", "MONITOR", "ISOLATION"]}),
    makeBed("b7000003-6666-4666-8666-000000000003", WARDS_IDS.iso, "ISO-03", "Contact Room 1", {iso: "CONTACT", equipment: ["OXYGEN", "ISOLATION"]}),
    makeBed("b7000004-6666-4666-8666-000000000004", WARDS_IDS.iso, "ISO-04", "Droplet Room 1", {iso: "DROPLET", equipment: ["OXYGEN", "ISOLATION"]}),
  ];

  const rounds = [
    {
      roundId: "rd100001-6666-4666-8666-000000000001",
      wardId: WARDS_IDS.medA,
      bedId: "b1000004-6666-4666-8666-000000000004",
      bed: "A-104",
      patientId: P.amadou,
      encounterId: E.amadou,
      roundType: "NURSING_HOURLY",
      recordedAt: nowIso(-135),
      recordedBy: "Clarisse Ndongo (RN)",
      checks: {pain: true, position: true, potty: true, possessions: true, ivSite: true, skinFalls: true},
      painScore: 3,
      news2Score: 5,
      escalationNeeded: false,
      note: "BP trending down to 158/96 post-labetalol. IV cannula patent on left forearm, bed rails up, call bell in reach.",
    },
    {
      roundId: "rd100002-6666-4666-8666-000000000002",
      wardId: WARDS_IDS.icu,
      bedId: "b3000002-6666-4666-8666-000000000002",
      bed: "ICU-02",
      patientId: P.jean,
      encounterId: E.jean,
      roundType: "MULTIDISCIPLINARY",
      recordedAt: nowIso(-75),
      recordedBy: "Dr. M. Ndiaye & Sonia Tchoumba (ICU RN)",
      checks: {pain: true, position: true, potty: true, possessions: true, ivSite: true, skinFalls: true},
      painScore: 2,
      news2Score: 8,
      escalationNeeded: true,
      note: "Weaning O2 carefully; repeat ABG and potassium check ordered. Pressure-area turning q2h maintained.",
    },
    {
      roundId: "rd100003-6666-4666-8666-000000000003",
      wardId: WARDS_IDS.surgB,
      bedId: "b2000002-6666-4666-8666-000000000002",
      bed: "B-202",
      patientId: P.kwame,
      encounterId: E.kwame,
      roundType: "SHIFT_SAFETY",
      recordedAt: nowIso(-140),
      recordedBy: "Pauline Mbock (RN)",
      checks: {pain: true, position: true, potty: true, possessions: true, ivSite: true, skinFalls: true},
      painScore: 4,
      news2Score: 4,
      escalationNeeded: false,
      note: "Post-op abdominal dressing clean and dry. IV paracetamol given; encouraging deep breathing exercises.",
    },
    {
      roundId: "rd100004-6666-4666-8666-000000000004",
      wardId: WARDS_IDS.mat,
      bedId: "b4000003-6666-4666-8666-000000000003",
      bed: "M-203",
      patientId: P.fatoumata,
      encounterId: E.fatoumata,
      roundType: "NURSING_HOURLY",
      recordedAt: nowIso(-130),
      recordedBy: "Hélène Foka (Midwife)",
      checks: {pain: true, position: true, potty: true, possessions: true, ivSite: true, skinFalls: true},
      painScore: 2,
      news2Score: 3,
      escalationNeeded: false,
      note: "Fundus firm and central, lochia normal. Oxytocin infusion rate verified; baby latching well.",
    },
  ];

  const staffGrants = [
    {
      grantId: "sg100001-6666-4666-8666-000000000001",
      wardId: WARDS_IDS.medA,
      staffId: "99999999-9999-4999-8999-999999999902",
      staffName: "Clarisse Ndongo (RN)",
      roleLabel: "Ward Nurse — Home Ward",
      privilege: "ADMIT",
      grantedAt: nowIso(-1440 * 14),
      validUntil: null,
      grantedBy: "Ward Manager",
    },
    {
      grantId: "sg100002-6666-4666-8666-000000000002",
      wardId: WARDS_IDS.medA,
      staffId: "99999999-9999-4999-8999-999999999905",
      staffName: "Pauline Mbock (RN)",
      roleLabel: "Float Nurse Pass (Surgery -> Med A)",
      privilege: "FLOAT_ACCESS",
      grantedAt: nowIso(-180),
      validUntil: nowIso(360),
      grantedBy: "Ward Manager",
    },
    {
      grantId: "sg100003-6666-4666-8666-000000000003",
      wardId: WARDS_IDS.icu,
      staffId: "99999999-9999-4999-8999-999999999906",
      staffName: "Sonia Tchoumba (ICU RN)",
      roleLabel: "Critical Care Nurse",
      privilege: "TRANSFER",
      grantedAt: nowIso(-1440 * 30),
      validUntil: null,
      grantedBy: "Nursing Supervisor",
    },
    {
      grantId: "sg100004-6666-4666-8666-000000000004",
      wardId: WARDS_IDS.surgB,
      staffId: "99999999-9999-4999-8999-999999999905",
      staffName: "Pauline Mbock (RN)",
      roleLabel: "Surgical Ward Nurse",
      privilege: "ADMIT",
      grantedAt: nowIso(-1440 * 20),
      validUntil: null,
      grantedBy: "Ward Manager",
    },
    {
      grantId: "sg100005-6666-4666-8666-000000000005",
      wardId: WARDS_IDS.mat,
      staffId: "99999999-9999-4999-8999-999999999907",
      staffName: "Hélène Foka (Midwife)",
      roleLabel: "Maternity Nurse / Midwife",
      privilege: "DISCHARGE",
      grantedAt: nowIso(-1440 * 25),
      validUntil: null,
      grantedBy: "Ward Manager",
    },
  ];

  const encounters = [
    {patientId: P.jean, encounterId: E.jean, stage: "ACTIVE", revision: 2, startedAt: nowIso(-4300), updatedAt: nowIso(-20)},
    {patientId: P.amadou, encounterId: E.amadou, stage: "ACTIVE", revision: 2, startedAt: nowIso(-2900), updatedAt: nowIso(-35)},
    {patientId: P.aminata, encounterId: E.aminata, stage: "DISCHARGE_PLANNED", revision: 2, startedAt: nowIso(-1500), updatedAt: nowIso(-55)},
    {patientId: P.fatoumata, encounterId: E.fatoumata, stage: "ACTIVE", revision: 1, startedAt: nowIso(-620), updatedAt: nowIso(-15)},
    {patientId: P.kwame, encounterId: E.kwame, stage: "ACTIVE", revision: 1, startedAt: nowIso(-180), updatedAt: nowIso(-10)},
    {patientId: P.mariama, encounterId: E.mariama, stage: "ACTIVE", revision: 1, startedAt: nowIso(-420), updatedAt: nowIso(-5)},
    {patientId: P.chidi, encounterId: E.chidi, stage: "ACTIVE", revision: 1, startedAt: nowIso(-1120), updatedAt: nowIso(-40)},
    {patientId: P.aissatou, encounterId: E.aissatou, stage: "ACTIVE", revision: 1, startedAt: nowIso(-940), updatedAt: nowIso(-25)},
    {patientId: P.ibrahim, encounterId: E.ibrahim, stage: "ACTIVE", revision: 1, startedAt: nowIso(-2100), updatedAt: nowIso(-30)},
    {patientId: P.nadine, encounterId: E.nadine, stage: "ACTIVE", revision: 1, startedAt: nowIso(-360), updatedAt: nowIso(-18)},
  ];

  const outcomes = [
    {
      outcomeId: "oc100001-6666-4666-8666-000000000001",
      encounterId: E.aminata,
      patientId: P.aminata,
      outcome: "DISCHARGED",
      status: "PROPOSED",
      reason: "BP controlled on oral Amlodipine; follow-up booked in 2 weeks.",
      proposedAt: nowIso(-45),
      confirmedAt: null,
      proposedBy: "99999999-9999-4999-8999-999999999901",
    },
  ];

  const consents = {
    [E.amadou]: {decision: "GRANTED", basis: "PATIENT", evidenceRef: "CONSENT-2026-0842", recordedAt: nowIso(-2890)},
    [E.jean]: {decision: "GRANTED", basis: "LEGAL_REPRESENTATIVE", evidenceRef: "CONSENT-2026-0811", recordedAt: nowIso(-4290)},
    [E.kwame]: {decision: "GRANTED", basis: "PATIENT", evidenceRef: "CONSENT-2026-0915", recordedAt: nowIso(-175)},
  };

  const throughput = {admissions: 14, discharged: 11, deceased: 0, transfersOut: 2, releasedInError: 0};

  // M10 Nursing Tasks using exact NursingWorkbench statuses: PLANNED | ASSIGNED | PERFORMED | VERIFIED | NOT_DONE | CANCELLED
  const nursingTasks = [
    {taskId: "f4000001-bbbb-4bbb-8bbb-000000000001", wardId: WARDS_IDS.icu, patientId: P.jean, encounterId: E.jean, description: "Repeat arterial blood gas & SpO2 chart", categoryCode: "OBSERVATION", categoryDisplay: "Vitals / NEWS2", priority: "STAT", status: "ASSIGNED", dueAt: nowIso(-20), overdue: true, critical: true, verificationPending: false, version: 1},
    {taskId: "f4000002-bbbb-4bbb-8bbb-000000000002", wardId: WARDS_IDS.medA, patientId: P.amadou, encounterId: E.amadou, description: "Hourly BP & neurological observation", categoryCode: "OBSERVATION", categoryDisplay: "Monitoring", priority: "URGENT", status: "PERFORMED", dueAt: nowIso(-10), overdue: false, critical: true, verificationPending: true, version: 2},
    {taskId: "f4000003-bbbb-4bbb-8bbb-000000000003", wardId: WARDS_IDS.medA, patientId: P.aminata, encounterId: E.aminata, description: "Discharge education & follow-up checklist", categoryCode: "EDUCATION", categoryDisplay: "Discharge", priority: "ROUTINE", status: "ASSIGNED", dueAt: nowIso(45), overdue: false, critical: false, verificationPending: false, version: 1},
    {taskId: "f4000004-bbbb-4bbb-8bbb-000000000004", wardId: WARDS_IDS.mat, patientId: P.fatoumata, encounterId: E.fatoumata, description: "Postnatal fundus & lochia check", categoryCode: "OBSERVATION", categoryDisplay: "Maternity", priority: "URGENT", status: "PLANNED", dueAt: nowIso(20), overdue: false, critical: false, verificationPending: false, version: 1},
    {taskId: "f4000005-bbbb-4bbb-8bbb-000000000005", wardId: WARDS_IDS.surgB, patientId: P.kwame, encounterId: E.kwame, description: "Post-op abdominal wound dressing check", categoryCode: "WOUND_CARE", categoryDisplay: "Wound care", priority: "URGENT", status: "ASSIGNED", dueAt: nowIso(-5), overdue: true, critical: false, verificationPending: false, version: 1},
  ];

  const nursingHandovers = [
    {handoverId: "f3000001-bbbb-4bbb-8bbb-000000000001", patientId: P.jean, encounterId: E.jean, status: "PENDING_ACCEPTANCE", submittedAt: nowIso(-25), situation: "Oxygen weaned from 6L to 4L; repeat ABG due at 14:00", background: "ICU Day 3 pneumonia + hyperkalaemia watch", assessment: "NEWS2 8 — needs close SpO2 & K+ monitoring", recommendation: "Notify ICU registrar if SpO2 < 92% or K+ > 6.0", outstandingTaskIds: ["f4000001-bbbb-4bbb-8bbb-000000000001"], version: 1},
    {handoverId: "f3000002-bbbb-4bbb-8bbb-000000000002", patientId: P.amadou, encounterId: E.amadou, status: "PENDING_ACCEPTANCE", submittedAt: nowIso(-10), situation: "Hypertensive spike responded to IV labetalol; hourly neuro obs", background: "Admitted for hypertensive urgency; Penicillin G allergy", assessment: "BP 158/96, alert and oriented", recommendation: "Continue q1h BP monitoring and 2h nursing rounds", outstandingTaskIds: ["f4000002-bbbb-4bbb-8bbb-000000000002"], version: 1},
  ];

  const carePlans = [
    {
      carePlanId: "cp100001-bbbb-4bbb-8bbb-000000000001",
      patientId: P.amadou,
      encounterId: E.amadou,
      status: "ACTIVE",
      revision: 1,
      problem: "Hypertensive urgency with high-risk Penicillin allergy",
      goal: "Maintain systolic BP < 150 mmHg without neurological deficit",
      interventions: ["Hourly BP monitoring", "Low-sodium DASH diet", "Fall risk precautions"],
      updatedAt: nowIso(-120),
    },
  ];

  return {wards, beds, rounds, staffGrants, encounters, outcomes, consents, throughput, nursingTasks, nursingHandovers, carePlans};
}

export function getWardState() {
  const g = globalThis;
  if (!g.__medicuriaWardStateV2) {
    g.__medicuriaWardStateV2 = createInitialState();
  }
  return g.__medicuriaWardStateV2;
}

/**
 * Automated ward management accounting trigger that intercepts
 * - 'EMAR_DOSE_ADMINISTERED' ('eMAR dose administered')
 * - 'ROUND_COMPLETED' ('round completed')
 * - 'LAB_RESULT_VERIFIED' ('lab result verified')
 * and automatically updates the admitted inpatient's unbilled WIP (SYSCOHADA 4181) ledger.
 */
export function dispatchWardClinicalAccountingTrigger({
  eventType,
  patientId,
  encounterId = null,
  referenceId = "",
  label = "",
  routeCode = "IV",
  roundType = "NURSING_HOURLY",
  testCode = "CBC",
  amountMinorOverride = null,
  actor = "Clinicien",
}) {
  const st = getWardState();
  const pat = String(patientId || P.amadou).toLowerCase();
  const activeBed = st.beds.find((b) => String(b.patientId || "").toLowerCase() === pat && b.assignmentId);
  const ward = activeBed ? st.wards.find((w) => w.wardId === activeBed.wardId) : null;
  const wardCode = ward?.ward || "MED-A";
  const bedCode = activeBed?.bed || null;
  const enc = encounterId || activeBed?.encounterId || null;

  const ev = String(eventType || "").toUpperCase();
  if (ev === "EMAR_DOSE_ADMINISTERED") {
    const rCode = String(routeCode || "IV").toUpperCase();
    return accrueInpatientClinicalEvent({
      patientRef: pat,
      encounterRef: enc,
      wardCode,
      bedCode,
      chargeCode: rCode === "PO" ? "EMAR_PO" : "EMAR_IV",
      sourceKind: "EMAR_DOSE",
      sourceRef: referenceId || `EMAR-${randomUUID()}`,
      description: label || `eMAR ${rCode} administré${bedCode ? ` · ${bedCode}` : ""}`,
      quantity: 1,
      amountMinorOverride,
      actor,
    });
  }
  if (ev === "ROUND_COMPLETED") {
    const isMd = roundType === "PHYSICIAN_ROUND" || roundType === "MULTIDISCIPLINARY";
    return accrueInpatientClinicalEvent({
      patientRef: pat,
      encounterRef: enc,
      wardCode,
      bedCode,
      chargeCode: isMd ? "ROUND_MD" : "ROUND_NURS",
      sourceKind: "WARD_ROUND",
      sourceRef: referenceId || `ROUND-${randomUUID()}`,
      description: label || `${isMd ? "Visite médicale / Tour" : "Tour de salle infirmier"}${bedCode ? ` · ${bedCode} (${wardCode})` : ""}`,
      quantity: 1,
      amountMinorOverride,
      actor,
    });
  }
  if (ev === "LAB_RESULT_VERIFIED") {
    const tCode = String(testCode || "LAB").toUpperCase();
    return accrueInpatientClinicalEvent({
      patientRef: pat,
      encounterRef: enc,
      wardCode,
      bedCode,
      chargeCode: "LAB_BILAN",
      sourceKind: "LAB_TEST",
      sourceRef: referenceId || `LAB-VER-${randomUUID()}`,
      description: label || `Résultat labo vérifié (${tCode})${bedCode ? ` · ${bedCode}` : ""}`,
      quantity: 1,
      amountMinorOverride,
      actor,
    });
  }
  return null;
}

function wardSummary(st, w) {
  const wb = st.beds.filter((b) => b.wardId === w.wardId);
  const bedsInService = wb.filter((b) => b.status === "IN_SERVICE").length;
  const bedsOutOfService = wb.filter((b) => b.status === "OUT_OF_SERVICE").length;
  const occupiedBeds = wb.filter((b) => b.status === "IN_SERVICE" && Boolean(b.assignmentId));
  const occupied = occupiedBeds.length;
  const free = Math.max(0, bedsInService - occupied);
  const occupancyPercent = bedsInService > 0 ? Number(((occupied / bedsInService) * 100).toFixed(1)) : 0;
  const stayHours = occupiedBeds.map((b) => {
    const ms = b.assignedAt ? Date.now() - Date.parse(b.assignedAt) : 0;
    return Math.max(1, Math.round(ms / 3600000));
  });
  const longestStayHours = stayHours.length ? Math.max(...stayHours) : 0;
  const averageStayHours = stayHours.length ? Math.round(stayHours.reduce((a, x) => a + x, 0) / stayHours.length) : 0;
  return {
    wardId: w.wardId,
    ward: w.ward,
    wardNumber: w.wardNumber,
    name: w.name,
    specialty: w.specialty,
    floor: w.floor,
    wing: w.wing,
    roundingHours: w.roundingHours,
    bedsInService,
    bedsOutOfService,
    occupied,
    free,
    occupancyPercent,
    longestStayHours,
    averageStayHours,
  };
}

function hasCap(claims, cap) {
  return Array.isArray(claims?.medicuria_clinical_caps) && claims.medicuria_clinical_caps.includes(cap);
}

export function handleWardGet(path, url, claims, jsonRes) {
  const st = getWardState();

  if (path === "/api/v1/clinical/wards/occupancy") {
    return jsonRes({
      asOf: nowIso(0),
      wards: st.wards.map((w) => wardSummary(st, w)),
    });
  }

  if (path === "/api/v1/clinical/adt/census") {
    const wards = st.wards.map((w) => wardSummary(st, w));
    const bedsInService = wards.reduce((s, w) => s + w.bedsInService, 0);
    const occupied = wards.reduce((s, w) => s + w.occupied, 0);
    const free = wards.reduce((s, w) => s + w.free, 0);
    const occupancyPercent = bedsInService > 0 ? Number(((occupied / bedsInService) * 100).toFixed(1)) : 0;
    return jsonRes({
      asOf: nowIso(0),
      facility: {bedsInService, occupied, free, occupancyPercent},
      wards,
    });
  }

  if (path.startsWith("/api/v1/clinical/adt/throughput/")) {
    return jsonRes({facility: {...st.throughput}});
  }

  if (path.startsWith("/api/v1/clinical/adt/length-of-stay/")) {
    return jsonRes({
      facility: {encounters: 18, meanHours: 54, medianHours: 42, minHours: 8, maxHours: 168},
    });
  }

  if (path === "/api/v1/clinical/adt/outcomes") {
    const actor = claims?.sub || "";
    return jsonRes({
      items: st.outcomes
        .filter((o) => o.status === "PROPOSED")
        .map((o) => ({
          ...o,
          ownProposal: Boolean(actor && o.proposedBy === actor),
          clearance: evaluatePatientDischargeClearance(o.patientId),
        })),
      truncated: false,
    });
  }

  const outEnc = /^\/api\/v1\/clinical\/adt\/encounters\/([0-9a-f-]{36})\/outcome$/i.exec(path);
  if (outEnc) {
    const found = st.outcomes.find((o) => o.encounterId === outEnc[1].toLowerCase());
    return found ? jsonRes({...found, clearance: evaluatePatientDischargeClearance(found.patientId)}) : jsonRes({error: "not_found"}, 404);
  }

  const conEnc = /^\/api\/v1\/clinical\/adt\/encounters\/([0-9a-f-]{36})\/consent$/i.exec(path);
  if (conEnc) {
    const found = st.consents[conEnc[1].toLowerCase()];
    return found ? jsonRes(found) : jsonRes({error: "not_found"}, 404);
  }

  const boardMatch = /^\/api\/v1\/clinical\/wards\/([0-9a-f-]{36})\/beds$/i.exec(path);
  if (boardMatch) {
    const wid = boardMatch[1].toLowerCase();
    const ward = st.wards.find((w) => w.wardId === wid);
    if (!ward) return jsonRes({error: "not_found"}, 404);
    const enrichedBeds = st.beds
      .filter((b) => b.wardId === wid)
      .map((b) => (b.patientId && b.assignmentId ? {...b, clearance: evaluatePatientDischargeClearance(b.patientId)} : b));
    return jsonRes({
      ward: wardSummary(st, ward),
      beds: enrichedBeds,
    });
  }

  const roundsMatch = /^\/api\/v1\/clinical\/wards\/([0-9a-f-]{36})\/rounds$/i.exec(path);
  if (roundsMatch) {
    const wid = roundsMatch[1].toLowerCase();
    return jsonRes({
      wardId: wid,
      rounds: st.rounds.filter((r) => r.wardId === wid).sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt)),
    });
  }

  const grantsMatch = /^\/api\/v1\/clinical\/adt\/wards\/([0-9a-f-]{36})\/staff-grants$/i.exec(path);
  if (grantsMatch) {
    const wid = grantsMatch[1].toLowerCase();
    return jsonRes({
      wardId: wid,
      grants: st.staffGrants.filter((g) => g.wardId === wid),
    });
  }

  const placementMatch = /^\/api\/v1\/clinical\/encounters\/([0-9a-f-]{36})\/bed$/i.exec(path);
  if (placementMatch) {
    const encId = placementMatch[1].toLowerCase();
    const bed = st.beds.find((b) => b.encounterId === encId && b.assignmentId);
    if (!bed) return jsonRes({error: "not_found"}, 404);
    const ward = st.wards.find((w) => w.wardId === bed.wardId);
    return jsonRes({wardId: bed.wardId, ward: ward?.ward || "", wardNumber: ward?.wardNumber || "", bedId: bed.bedId, bed: bed.bed, assignedAt: bed.assignedAt});
  }

  if (path === "/api/v1/clinical/encounters/worklist") {
    const patientFilter = (url.searchParams.get("patient") || "").trim().toLowerCase();
    const items = patientFilter ? st.encounters.filter((x) => x.patientId.toLowerCase() === patientFilter) : st.encounters;
    return jsonRes({items});
  }

  // Nursing (M10)
  if (path.startsWith("/api/v1/clinical/nursing/")) {
    if (path.includes("handovers")) {
      return jsonRes({handovers: st.nursingHandovers});
    }
    if (path.includes("care-plans")) {
      return jsonRes({carePlans: st.carePlans, items: st.carePlans});
    }
    if (path.includes("policies")) {
      return jsonRes({policies: [{policyId: "np-1", title: "2-Hourly Intentional Ward Rounding", status: "ACTIVE", version: 1}]});
    }
    if (path.includes("tasks-to-verify")) {
      return jsonRes({tasks: st.nursingTasks.filter((t) => t.status === "PERFORMED" || t.verificationPending)});
    }
    const wardTaskMatch = /\/wards\/([0-9a-f-]{36})\/tasks$/i.exec(path);
    if (wardTaskMatch) {
      const wid = wardTaskMatch[1].toLowerCase();
      return jsonRes({tasks: st.nursingTasks.filter((t) => t.wardId === wid)});
    }
    return jsonRes({tasks: st.nursingTasks});
  }

  return null;
}

export function handleWardPost(path, body, claims, jsonRes) {
  const st = getWardState();
  const actorName = claims?.name || "Ward Clinician";
  const actorId = claims?.sub || "99999999-9999-4999-8999-999999999901";

  // 1. Create ward (requires bed:manage)
  if (path === "/api/v1/clinical/wards" && body) {
    if (!hasCap(claims, "bed:manage")) return jsonRes({error: "forbidden"}, 403);
    const code = String(body.code || "").trim().toUpperCase();
    const name = String(body.name || "").trim();
    if (!code || !name) return jsonRes({error: "invalid_request"}, 400);
    if (st.wards.some((w) => w.ward.toUpperCase() === code)) return jsonRes({error: "conflict"}, 409);
    const wardId = randomUUID();
    const wardNumber = `W-${String(st.wards.length + 1).padStart(2, "0")}`;
    st.wards.push({
      wardId,
      ward: code,
      wardNumber,
      name,
      specialty: String(body.specialty || "GENERAL").toUpperCase(),
      floor: String(body.floor || "Floor 2"),
      wing: String(body.wing || "Central Wing"),
      roundingHours: 2,
    });
    return jsonRes({wardId, ward: code, wardNumber, name}, 201);
  }

  // 2. Create bed in ward (requires bed:manage)
  const addBed = /^\/api\/v1\/clinical\/wards\/([0-9a-f-]{36})\/beds$/i.exec(path);
  if (addBed && body) {
    if (!hasCap(claims, "bed:manage")) return jsonRes({error: "forbidden"}, 403);
    const wid = addBed[1].toLowerCase();
    const code = String(body.code || "").trim().toUpperCase();
    if (!code) return jsonRes({error: "invalid_request"}, 400);
    if (st.beds.some((b) => b.wardId === wid && b.bed.toUpperCase() === code)) return jsonRes({error: "conflict"}, 409);
    const bedId = randomUUID();
    st.beds.push(makeBed(bedId, wid, code, String(body.room || "Main Bay"), {
      equipment: Array.isArray(body.equipment) && body.equipment.length ? body.equipment : ["OXYGEN"],
    }));
    return jsonRes({bedId, bed: code}, 201);
  }

  // 3. Assign patient to bed
  const assignBed = /^\/api\/v1\/clinical\/beds\/([0-9a-f-]{36})\/assignments$/i.exec(path);
  if (assignBed && body) {
    const bed = st.beds.find((b) => b.bedId === assignBed[1].toLowerCase());
    if (!bed) return jsonRes({error: "not_found"}, 404);
    if (bed.status !== "IN_SERVICE" || bed.assignmentId) return jsonRes({error: "state_conflict"}, 409);
    const encId = String(body.encounterId || "").toLowerCase();
    const patId = String(body.patientId || "").toLowerCase();
    if (!encId || !patId) return jsonRes({error: "invalid_request"}, 400);
    // Ensure encounter does not hold another bed simultaneously
    if (st.beds.some((b) => b.encounterId === encId && b.assignmentId)) return jsonRes({error: "state_conflict"}, 409);
    const ward = st.wards.find((w) => w.wardId === bed.wardId);
    const intervalMin = (ward?.roundingHours || 2) * 60;
    bed.assignmentId = randomUUID();
    bed.encounterId = encId;
    bed.patientId = patId;
    bed.assignedAt = nowIso(0);
    bed.meta.evs = "CLEAN";
    bed.nextRoundDueAt = nowIso(intervalMin);
    st.throughput.admissions += 1;
    ensureInpatientFolio({
      patientRef: patId,
      encounterRef: encId,
      wardCode: ward?.ward || "MED-A",
      bedCode: bed.bed,
      admittedAt: bed.assignedAt,
    });
    accrueInpatientClinicalEvent({
      patientRef: patId,
      encounterRef: encId,
      wardCode: ward?.ward || "MED-A",
      bedCode: bed.bed,
      chargeCode: bedChargeCodeForWard(ward?.ward),
      sourceKind: "BED_DAY",
      sourceRef: `BED-ASSIGN-${bed.assignmentId}`,
      description: `Admission & Journée 1 · Lit ${bed.bed} (${ward?.ward || "MED-A"})`,
      quantity: 1,
      actor: actorName,
    });
    return jsonRes({assignmentId: bed.assignmentId, bedId: bed.bedId}, 201);
  }

  // 4. Release bed assignment (checks financial clearance gate on DISCHARGED unless override flag set)
  const relBed = /^\/api\/v1\/clinical\/bed-assignments\/([0-9a-f-]{36})\/release$/i.exec(path);
  if (relBed && body) {
    const bed = st.beds.find((b) => b.assignmentId === relBed[1].toLowerCase());
    if (!bed) return jsonRes({error: "not_found"}, 404);
    if (body.reason === "DISCHARGED" && !body.forceEmergencyOverride && bed.patientId) {
      const clr = evaluatePatientDischargeClearance(bed.patientId);
      if (!clr.cleared && clr.netPayableMinor > 0) {
        return jsonRes({
          error: "financial_clearance_required",
          code: "financial_clearance_required",
          outstandingMinor: clr.netPayableMinor,
          accountId: clr.accountId,
          currency: clr.currency,
        }, 409);
      }
    }
    bed.assignmentId = null;
    bed.encounterId = null;
    bed.patientId = null;
    bed.assignedAt = null;
    bed.meta.evs = body.reason === "ASSIGNED_IN_ERROR" ? "CLEAN" : "DIRTY";
    bed.meta.expectedDischarge = "";
    bed.nextRoundDueAt = null;
    if (body.reason === "DISCHARGED") st.throughput.discharged += 1;
    else if (body.reason === "DECEASED") st.throughput.deceased += 1;
    else if (body.reason === "ASSIGNED_IN_ERROR") st.throughput.releasedInError += 1;
    return jsonRes({released: true, bedId: bed.bedId}, 200);
  }

  // 5. Toggle bed service status
  const svcBed = /^\/api\/v1\/clinical\/beds\/([0-9a-f-]{36})\/service$/i.exec(path);
  if (svcBed && body) {
    const bed = st.beds.find((b) => b.bedId === svcBed[1].toLowerCase());
    if (!bed) return jsonRes({error: "not_found"}, 404);
    if (!body.inService && bed.assignmentId) return jsonRes({error: "state_conflict"}, 409);
    bed.status = body.inService ? "IN_SERVICE" : "OUT_OF_SERVICE";
    bed.revision += 1;
    if (body.inService && bed.meta.evs === "IN_PROGRESS") bed.meta.evs = "CLEAN";
    return jsonRes({bedId: bed.bedId, status: bed.status, revision: bed.revision}, 200);
  }

  // 6. Atomic bed transfer
  const xferBed = /^\/api\/v1\/clinical\/encounters\/([0-9a-f-]{36})\/bed-transfer$/i.exec(path);
  if (xferBed && body) {
    const encId = xferBed[1].toLowerCase();
    const dest = st.beds.find((b) => b.bedId === String(body.toBedId || "").toLowerCase());
    if (!dest || dest.status !== "IN_SERVICE" || dest.assignmentId) return jsonRes({error: "state_conflict"}, 409);
    const src = st.beds.find((b) => b.encounterId === encId && b.assignmentId);
    const enc = st.encounters.find((e) => e.encounterId === encId);
    const patId = src?.patientId || enc?.patientId;
    if (!patId) return jsonRes({error: "not_found"}, 404);
    if (src) {
      src.assignmentId = null;
      src.encounterId = null;
      src.patientId = null;
      src.assignedAt = null;
      src.meta.evs = "DIRTY";
      src.nextRoundDueAt = null;
    }
    const destWard = st.wards.find((w) => w.wardId === dest.wardId);
    const intervalMin = (destWard?.roundingHours || 2) * 60;
    dest.assignmentId = randomUUID();
    dest.encounterId = encId;
    dest.patientId = patId;
    dest.assignedAt = nowIso(0);
    dest.meta.evs = "CLEAN";
    dest.nextRoundDueAt = nowIso(intervalMin);
    if (body.reason === "TRANSFERRED") st.throughput.transfersOut += 1;
    ensureInpatientFolio({
      patientRef: patId,
      encounterRef: encId,
      wardCode: destWard?.ward || "MED-A",
      bedCode: dest.bed,
    });
    if (src && src.wardId !== dest.wardId) {
      accrueInpatientClinicalEvent({
        patientRef: patId,
        encounterRef: encId,
        wardCode: destWard?.ward || "MED-A",
        bedCode: dest.bed,
        chargeCode: bedChargeCodeForWard(destWard?.ward),
        sourceKind: "BED_DAY",
        sourceRef: `BED-XFER-${dest.assignmentId}`,
        description: `Mutation unité · Lit ${dest.bed} (${destWard?.ward || "MED-A"})`,
        quantity: 1,
        actor: actorName,
      });
    }
    return jsonRes({assignmentId: dest.assignmentId, toBedId: dest.bedId}, 200);
  }

  // 7. Persist bed operational metadata (EVS, isolation, cohort, acuity, expected discharge)
  const metaBed = /^\/api\/v1\/clinical\/beds\/([0-9a-f-]{36})\/meta$/i.exec(path);
  if (metaBed && body) {
    const bed = st.beds.find((b) => b.bedId === metaBed[1].toLowerCase());
    if (!bed) return jsonRes({error: "not_found"}, 404);
    if (["CLEAN", "DIRTY", "IN_PROGRESS"].includes(body.evs)) bed.meta.evs = body.evs;
    if (["NONE", "CONTACT", "DROPLET", "AIRBORNE"].includes(body.iso)) bed.meta.iso = body.iso;
    if (["ANY", "F", "M"].includes(body.cohort)) bed.meta.cohort = body.cohort;
    if (["STANDARD", "HIGH", "CRITICAL"].includes(body.acuity)) bed.meta.acuity = body.acuity;
    if (typeof body.expectedDischarge === "string") bed.meta.expectedDischarge = body.expectedDischarge.slice(0, 10);
    return jsonRes({bedId: bed.bedId, meta: bed.meta}, 200);
  }

  // 8. Record intentional nursing / multidisciplinary ward round
  const postRound = /^\/api\/v1\/clinical\/wards\/([0-9a-f-]{36})\/rounds$/i.exec(path);
  if (postRound && body) {
    const wid = postRound[1].toLowerCase();
    const ward = st.wards.find((w) => w.wardId === wid);
    const bed = st.beds.find((b) => b.bedId === String(body.bedId || "").toLowerCase() && b.wardId === wid);
    if (!ward || !bed) return jsonRes({error: "not_found"}, 404);
    const recordedAt = nowIso(0);
    const intervalMin = (ward.roundingHours || 2) * 60;
    const round = {
      roundId: randomUUID(),
      wardId: wid,
      bedId: bed.bedId,
      bed: bed.bed,
      patientId: bed.patientId,
      encounterId: bed.encounterId,
      roundType: ["NURSING_HOURLY", "SHIFT_SAFETY", "PHYSICIAN_ROUND", "MULTIDISCIPLINARY"].includes(body.roundType) ? body.roundType : "NURSING_HOURLY",
      recordedAt,
      recordedBy: actorName,
      checks: {
        pain: Boolean(body.checks?.pain),
        position: Boolean(body.checks?.position),
        potty: Boolean(body.checks?.potty),
        possessions: Boolean(body.checks?.possessions),
        ivSite: Boolean(body.checks?.ivSite),
        skinFalls: Boolean(body.checks?.skinFalls),
      },
      painScore: Number.isFinite(Number(body.painScore)) ? Math.max(0, Math.min(10, Number(body.painScore))) : null,
      news2Score: Number.isFinite(Number(body.news2Score)) ? Math.max(0, Math.min(20, Number(body.news2Score))) : bed.lastNews2,
      escalationNeeded: Boolean(body.escalationNeeded),
      note: String(body.note || "").trim().slice(0, 800),
    };
    st.rounds.unshift(round);
    bed.lastRoundAt = recordedAt;
    bed.lastRoundBy = actorName;
    bed.nextRoundDueAt = nowIso(intervalMin);
    if (round.news2Score !== null) bed.lastNews2 = round.news2Score;
    if (bed.patientId) {
      const isMd = round.roundType === "PHYSICIAN_ROUND" || round.roundType === "MULTIDISCIPLINARY";
      dispatchWardClinicalAccountingTrigger({
        eventType: "ROUND_COMPLETED",
        patientId: bed.patientId,
        encounterId: bed.encounterId,
        referenceId: `ROUND-${round.roundId}`,
        roundType: round.roundType,
        label: `${isMd ? "Visite médicale / Tour" : "Tour de salle infirmier"} · ${bed.bed} (${ward.ward})`,
        actor: actorName,
      });
    }
    return jsonRes({round}, 201);
  }

  // 9. Staff ward grants (create + revoke, requires bed:manage)
  const postGrant = /^\/api\/v1\/clinical\/adt\/wards\/([0-9a-f-]{36})\/staff-grants$/i.exec(path);
  if (postGrant && body) {
    if (!hasCap(claims, "bed:manage")) return jsonRes({error: "forbidden"}, 403);
    const wid = postGrant[1].toLowerCase();
    const staffId = String(body.staffId || "").toLowerCase();
    const privilege = String(body.privilege || "");
    if (st.staffGrants.some((g) => g.wardId === wid && g.staffId === staffId && g.privilege === privilege)) {
      return jsonRes({error: "conflict"}, 409);
    }
    const grantId = randomUUID();
    st.staffGrants.unshift({
      grantId,
      wardId: wid,
      staffId,
      staffName: body.staffName || `Staff ${staffId.slice(0, 8)}`,
      roleLabel: body.roleLabel || (privilege === "FLOAT_ACCESS" ? "Cross-Ward Float Pass" : "Assigned Ward Privilege"),
      privilege,
      grantedAt: nowIso(0),
      validUntil: body.validUntil || null,
      grantedBy: actorName,
    });
    return jsonRes({grantId}, 201);
  }

  const revokeGrant = /^\/api\/v1\/clinical\/adt\/wards\/([0-9a-f-]{36})\/staff-grants\/([0-9a-f-]{36})\/revoke$/i.exec(path);
  if (revokeGrant) {
    if (!hasCap(claims, "bed:manage")) return jsonRes({error: "forbidden"}, 403);
    const wid = revokeGrant[1].toLowerCase();
    const gid = revokeGrant[2].toLowerCase();
    const idx = st.staffGrants.findIndex((g) => g.wardId === wid && g.grantId === gid);
    if (idx < 0) return jsonRes({error: "not_found"}, 404);
    st.staffGrants.splice(idx, 1);
    return jsonRes({revoked: true, grantId: gid}, 200);
  }

  // 10. ADT outcomes & consent
  const postOutcome = /^\/api\/v1\/clinical\/adt\/encounters\/([0-9a-f-]{36})\/outcome$/i.exec(path);
  if (postOutcome && body) {
    const encId = postOutcome[1].toLowerCase();
    const outcome = {
      outcomeId: randomUUID(),
      encounterId: encId,
      patientId: String(body.patientId || "").toLowerCase(),
      outcome: String(body.outcome || "DISCHARGED"),
      status: "PROPOSED",
      reason: String(body.reason || "").trim(),
      proposedAt: nowIso(0),
      confirmedAt: null,
      proposedBy: actorId,
    };
    st.outcomes = st.outcomes.filter((o) => o.encounterId !== encId);
    st.outcomes.unshift(outcome);
    return jsonRes(outcome, 201);
  }

  const actOutcome = /^\/api\/v1\/clinical\/adt\/outcomes\/([0-9a-f-]{36})\/(confirm|withdraw)$/i.exec(path);
  if (actOutcome) {
    const oid = actOutcome[1].toLowerCase();
    const found = st.outcomes.find((o) => o.outcomeId === oid);
    if (!found) return jsonRes({error: "not_found"}, 404);
    if (actOutcome[2] === "confirm") {
      if (found.outcome === "DISCHARGED" && !body?.forceEmergencyOverride && found.patientId) {
        const clr = evaluatePatientDischargeClearance(found.patientId);
        if (!clr.cleared && clr.netPayableMinor > 0) {
          return jsonRes({
            error: "financial_clearance_required",
            code: "financial_clearance_required",
            outstandingMinor: clr.netPayableMinor,
            accountId: clr.accountId,
            currency: clr.currency,
          }, 409);
        }
      }
      found.status = "CONFIRMED";
      found.confirmedAt = nowIso(0);
      const bed = st.beds.find((b) => b.encounterId === found.encounterId && b.assignmentId);
      if (bed) {
        bed.assignmentId = null;
        bed.encounterId = null;
        bed.patientId = null;
        bed.assignedAt = null;
        bed.meta.evs = "DIRTY";
      }
      st.throughput.discharged += 1;
    } else {
      found.status = "WITHDRAWN";
    }
    return jsonRes(found, 200);
  }

  const postConsent = /^\/api\/v1\/clinical\/adt\/encounters\/([0-9a-f-]{36})\/consent$/i.exec(path);
  if (postConsent && body) {
    const encId = postConsent[1].toLowerCase();
    const rec = {
      decision: String(body.decision || "GRANTED"),
      basis: String(body.basis || "PATIENT"),
      evidenceRef: String(body.evidenceRef || ""),
      recordedAt: nowIso(0),
    };
    st.consents[encId] = rec;
    return jsonRes(rec, 201);
  }

  // 11. Nursing M10 task & handover mutations
  const taskAct = /^\/api\/v1\/clinical\/nursing\/tasks\/([0-9a-f-]{36})\/(assign|perform|not-done|verify|cancel)$/i.exec(path);
  if (taskAct) {
    const tid = taskAct[1].toLowerCase();
    const t = st.nursingTasks.find((x) => x.taskId === tid);
    if (!t) return jsonRes({error: "not_found"}, 404);
    const op = taskAct[2].toLowerCase();
    if (op === "assign") t.status = "ASSIGNED";
    else if (op === "perform") {
      t.status = "PERFORMED";
      t.overdue = false;
      t.verificationPending = true;
      const ward = st.wards.find((w) => w.wardId === t.wardId);
      const bed = st.beds.find((b) => b.patientId === t.patientId && b.assignmentId);
      if (bed && t.patientId) {
        accrueInpatientClinicalEvent({
          patientRef: t.patientId,
          encounterRef: t.encounterId,
          wardCode: ward?.ward || "MED-A",
          bedCode: bed.bed,
          chargeCode: "NURS_PROC",
          sourceKind: "NURSING_TASK",
          sourceRef: `NURS-${t.taskId}`,
          description: `Soin infirmier: ${t.description}`,
          quantity: 1,
          actor: actorName,
        });
      }
    }
    else if (op === "not-done") { t.status = "NOT_DONE"; t.overdue = false; }
    else if (op === "verify") { t.status = "VERIFIED"; t.verificationPending = false; }
    else if (op === "cancel") { t.status = "CANCELLED"; t.overdue = false; }
    t.version = (t.version || 1) + 1;
    return jsonRes(t, 200);
  }

  const hoAct = /^\/api\/v1\/clinical\/nursing\/handovers\/([0-9a-f-]{36})\/(acknowledge|reject|withdraw)$/i.exec(path);
  if (hoAct) {
    const hid = hoAct[1].toLowerCase();
    const h = st.nursingHandovers.find((x) => x.handoverId === hid);
    if (!h) return jsonRes({error: "not_found"}, 404);
    const op = hoAct[2].toLowerCase();
    h.status = op === "acknowledge" ? "ACKNOWLEDGED" : op === "reject" ? "REJECTED" : "WITHDRAWN";
    h.version = (h.version || 1) + 1;
    return jsonRes(h, 200);
  }

  return null;
}
