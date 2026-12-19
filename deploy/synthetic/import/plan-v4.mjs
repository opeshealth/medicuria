// SYNTHETIC-DEMO ONLY. Pure planning logic for the opt-in v4 demo dataset importer (run-v4.mjs). No network, no file writes.
// Spec: the dataset's APPLICATION-IMPORT-HANDOFF.md. Every write goes through an owner service API, in the handoff's dependency order:
//   patient identity -> appointments -> triage/check-in -> encounter provisioning -> allergy review -> orders -> ADT -> billing -> operations.
// Each encounter keeps its own patient. The registry creates its own patient id, so every later step names the fixture patient and is
// resolved through an explicit source -> service id map at run time. Nothing is inserted into tables or projections; no audit is backdated.
import {createHash} from "node:crypto";

export const DATASET = "MEDICURIA_Demo_Dataset_v4_500";

/** Deterministic v5-shaped UUID from parts, so a rerun replays the same command instead of duplicating it. */
export function sid(...parts) {
  const h = createHash("sha1").update("demo-v4|" + parts.join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${(8 | (parseInt(h[16], 16) & 3)).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** RFC 4180 CSV (quoted fields, doubled quotes, CRLF), BOM stripped. Rows whose width differs from the header are returned in `bad`. */
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, "");
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f.replace(/\r$/, "")); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f.replace(/\r$/, "")); rows.push(row); }
  const [head = [], ...body] = rows.filter(r => !(r.length === 1 && r[0] === ""));
  const good = [], bad = [];
  for (const r of body) (r.length === head.length ? good : bad).push(r);
  return Object.assign(good.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]]))), {header: head, bad});
}

const SEXES = new Set(["", "male", "female"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Child table -> [column, parent table]. Checked before any call is planned.
export const REFERENCES = {
  appointments: [["patient_id", "patients"]],
  encounters: [["patient_id", "patients"], ["appointment_id", "appointments"], ["previous_encounter_id", "encounters"]],
  triage: [["encounter_id", "encounters"]], vitals: [["encounter_id", "encounters"]],
  allergies: [["patient_id", "patients"]],
  lab_orders: [["encounter_id", "encounters"]],
  prescriptions: [["encounter_id", "encounters"]], prescription_items: [["prescription_id", "prescriptions"], ["medication_id", "medications"]],
  admissions: [["encounter_id", "encounters"]], bed_assignments: [["admission_id", "admissions"]], discharges: [["admission_id", "admissions"]],
};

/** Validates the dataset against itself and COVERAGE.json. Errors block an apply run; warnings are reported. */
export function validate(tables, coverage) {
  const errors = [], warnings = [];
  for (const need of ["patients", "encounters", "triage", "vitals", "allergies", "appointments", "lab_orders", "prescriptions", "prescription_items", "medications", "admissions"])
    if (!tables[need]) errors.push(`missing table ${need}.csv`);
  for (const [name, rows] of Object.entries(tables)) {
    if (rows.bad?.length) errors.push(`${name}.csv: ${rows.bad.length} row(s) with the wrong number of fields`);
    const ids = new Set();
    for (const r of rows) {
      if (r.id === undefined) break;
      if (!UUID.test(r.id)) { errors.push(`${name}.csv: id ${JSON.stringify(r.id)} is not a lowercase UUID`); break; }
      if (ids.has(r.id)) errors.push(`${name}.csv: duplicate id ${r.id}`);
      ids.add(r.id);
    }
    const expected = coverage?.counts?.[name];
    if (expected !== undefined && expected !== rows.length) errors.push(`${name}.csv: ${rows.length} rows, COVERAGE.json says ${expected}`);
  }
  for (const [child, refs] of Object.entries(REFERENCES)) {
    if (!tables[child]) continue;
    for (const [col, parent] of refs) {
      if (!tables[parent]) continue;
      const known = new Set(tables[parent].map(r => r.id));
      const orphans = tables[child].filter(r => r[col] && !known.has(r[col]));
      if (orphans.length) errors.push(`${child}.${col}: ${orphans.length} reference(s) to a missing ${parent} row (first ${orphans[0].id})`);
    }
  }
  for (const p of tables.patients ?? []) {
    // AGENTS.md: sex is male or female; not recorded is empty. Other fixture values are not mapped or guessed: that patient is left unimported.
    if (!SEXES.has(p.sex)) warnings.push(`patients ${p.id}: sex ${JSON.stringify(p.sex)} is neither male nor female; patient not imported`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date_of_birth)) errors.push(`patients ${p.id}: date_of_birth ${JSON.stringify(p.date_of_birth)}`);
    if (!p.name?.trim()) errors.push(`patients ${p.id}: no name`);
  }
  if (coverage?.cohorts && tables.patients) {
    const seen = {};
    for (const p of tables.patients) seen[p.cohort] = (seen[p.cohort] ?? 0) + 1;
    for (const [c, n] of Object.entries(coverage.cohorts)) if ((seen[c] ?? 0) !== n) warnings.push(`cohort ${c}: ${seen[c] ?? 0} patients, COVERAGE.json says ${n}`);
  }
  return {errors, warnings};
}

// Fixture encounter status -> encounter commands after provisioning (same mapping as visits-v4.mjs, which this replaces for the full import).
export const ENCOUNTER_PLAN = {
  waiting: ["checkin"], waiting_consultation: ["checkin"],
  vitals_taken: ["checkin", "activate"], in_consultation: ["checkin", "activate"], awaiting_results: ["checkin", "activate"],
  awaiting_pharmacy: ["checkin", "activate"], referred: ["checkin", "activate"],
  admission_requested: ["checkin", "activate", "request_admission"],
  admitted: ["checkin", "activate", "request_admission", "approve_admission"],
  discharge_ready: ["checkin", "activate", "request_admission", "approve_admission"],
};
// Terminal fixture states are history: replaying them would show a visit opened and closed today (handoff point 8).
export const HISTORICAL_STATUSES = new Set(["completed", "discharged", "left_without_seen"]);

const VITALS = [["temperature_c", "BODY_TEMPERATURE", "°C"], ["pulse_bpm", "HEART_RATE", "/min"], ["systolic_mmhg", "BP_SYSTOLIC", "mmHg"], ["diastolic_mmhg", "BP_DIASTOLIC", "mmHg"],
  ["respiration_per_min", "RESPIRATORY_RATE", "/min"], ["oxygen_saturation_pct", "SPO2_ROOM_AIR", "%"], ["weight_kg", "BODY_WEIGHT", "kg"], ["pain_score", "PAIN_SCORE", "/10"]];

const clean = s => (s ?? "").replace(/^SYNTHETIC:\s*/, "").trim();
const allergyCategory = s => /penicil|contrast|iod|sulf|aspirin|ibuprofen|drug|medic/i.test(s) ? "medication" : /peanut|arachide|egg|milk|shellfish|fish|food/i.test(s) ? "food" : "environment";

/**
 * Builds the ordered call plan. Paths and bodies name the FIXTURE patient as {"$patient": <source id>}; run-v4.mjs resolves it through the id map.
 * opts: {labTestCodes: {testName: catalogueCode}, priorityLabels: {fixturePriority: acuityLabel}, station, billing: bool}
 * Returns {journeys: [{patient, cohort, steps}], unimported: {table: {rows, reason}}, counts}.
 */
export function buildPlan(tables, opts = {}) {
  const pat = id => ({$patient: id});
  const byId = name => new Map((tables[name] ?? []).map(r => [r.id, r]));
  const group = (name, col) => { const m = new Map(); for (const r of tables[name] ?? []) { if (!m.has(r[col])) m.set(r[col], []); m.get(r[col]).push(r); } return m; };
  const encountersByPatient = group("encounters", "patient_id");
  const triageByEncounter = group("triage", "encounter_id");
  const vitalsByEncounter = new Map((tables.vitals ?? []).map(v => [v.encounter_id, v]));
  const allergiesByPatient = group("allergies", "patient_id");
  const labByEncounter = group("lab_orders", "encounter_id");
  const unimported = {}, counts = {planned: {}, skipped: {}};
  const skip = (table, reason, n = 1) => { const u = unimported[table] ??= {rows: 0, reasons: {}}; u.rows += n; u.reasons[reason] = (u.reasons[reason] ?? 0) + n; };
  const planned = (table, n = 1) => { counts.planned[table] = (counts.planned[table] ?? 0) + n; };

  const journeys = [];
  for (const p of tables.patients ?? []) {
    if (!SEXES.has(p.sex)) {
      const why = `fixture sex "${p.sex}" is neither male nor female (AGENTS.md section 1); not mapped or guessed`;
      skip("patients", why);
      for (const e of encountersByPatient.get(p.id) ?? []) skip("encounters", "patient not imported: " + why);
      if (allergiesByPatient.has(p.id)) skip("allergies", "patient not imported: " + why, allergiesByPatient.get(p.id).length);
      continue;
    }
    const steps = [];
    const add = s => { steps.push({stage: s.stage, key: s.key, needs: s.needs ?? [], ...s}); return s.key; };
    // 1. Identity. The registry assigns the service id; the receipt and the id map keep source -> service.
    const reg = add({stage: "registry", key: `registry:${p.id}`, source: {table: "patients", id: p.id}, persona: "registrar",
      method: "POST", path: "/api/v1/clinical/patients", mapsPatient: p.id,
      body: {commandId: sid(p.id, "register"), legalName: p.name, dateOfBirth: p.date_of_birth, birthInformation: "KNOWN",
        language: p.language === "fr" ? "fr" : "en", duplicateReviewCleared: true /* the v4 patients are distinct by construction (validated above), so the duplicate review is cleared */, ...(p.sex ? {administrativeSex: p.sex} : {})}});
    add({stage: "registry", key: `registry-readback:${p.id}`, needs: [reg], readback: true, source: {table: "patients", id: p.id}, persona: "registrar",
      method: "GET", path: ["/api/v1/clinical/patients/", pat(p.id)]});
    planned("patients");
    // Attributes (phone, address, MRN): the handoff keeps phones as non-dialable placeholders and the attribute codes must be
    // approved in the deployment first (maker-checker). Not invented here.
    skip("patient_attributes", "attribute codes are not approved in the demo deployment; phones are deliberate placeholders");

    for (const e of encountersByPatient.get(p.id) ?? []) {
      const triage = triageByEncounter.get(e.id) ?? [];
      const labs = labByEncounter.get(e.id) ?? [];
      if (HISTORICAL_STATUSES.has(e.status) || e.is_current !== "True") {
        const why = "historical fixture encounter: server-owned command times would show it as today's visit";
        skip("encounters", why); if (triage.length) skip("triage", why, triage.length); if (vitalsByEncounter.has(e.id)) skip("vitals", why);
        if (labs.length) skip("lab_orders", why, labs.length);
        continue;
      }
      if (!ENCOUNTER_PLAN[e.status]) { skip("encounters", `fixture status ${e.status} has no encounter mapping`); continue; }
      // 3. Triage / check-in (M03), one case per fixture triage row; case id = fixture triage id.
      let triageKey = null;
      for (const t of triage) {
        const base = ["/api/v1/triage/patients/", pat(p.id), `/cases/${t.id}`];
        const thread = `triage:${t.id}`;
        let k = add({stage: "triage", key: `${thread}:intake`, needs: [reg], thread, setsRevision: true, source: {table: "triage", id: t.id}, persona: "nurse",
          method: "POST", path: [...base, "/intake"], body: {commandId: sid(t.id, "intake"), expectedRevision: 0}});
        const emergency = t.priority === "critical";
        const v = vitalsByEncounter.get(e.id);
        const cmds = [
          ["nurse", "ARRIVAL_REASON", {text: clean(t.chief_complaint) || "Not stated"}],
          ["nurse", "FIRST_LOOK", emergency ? {text: "EMERGENCY", rationale: "SYNTHETIC-DEMO: critical in the demo dataset"} : {text: "NO_EMERGENCY_SIGNS"}],
          ["nurse", "QUEUE_ENQUEUE", {reference: opts.station ?? "7a3e0c10-0001-4e00-8a00-000000000001"}],
          ...(emergency ? [] : [["billing", "REGISTRATION_PAYMENT", null], ["nurse", "PAYMENT_CHECK", {}]]),
          ["nurse", "QUEUE_CALL", {}], ["nurse", "ASSESSMENT_BEGIN", {}],
          ["nurse", "ASSESSMENT_NARRATIVE", {text: `Presenting complaint: ${clean(t.chief_complaint) || "not stated"} (SYNTHETIC-DEMO)`}],
          // takenAt is the import time: the server refuses observations before arrival. The fixture time is kept in the receipt.
          ...(v ? VITALS.filter(([c]) => v[c] !== "" && v[c] != null).map(([c, code, unit]) => ["nurse", "OBSERVATION_RECORD",
            {observation: {id: sid(t.id, "obs", code), code, value: String(v[c]), unit, takenAt: "$now"}}, code]) : []),
          ["nurse", "ASSESSMENT_ATTEST", {}],
          ...(opts.priorityLabels?.[t.priority] ? [["doctor", "CLINICIAN_PRIORITY_SET", {text: opts.priorityLabels[t.priority]}]] : []),
        ];
        if (!opts.priorityLabels?.[t.priority]) skip("triage_priority", `no approved acuity label configured for fixture priority ${t.priority} (PRIORITY_MAP)`);
        for (const [persona, action, extra, tag] of cmds) {
          if (action === "REGISTRATION_PAYMENT") {
            if (!opts.billing) { skip("registration_clearances", "billing stage not enabled (BILLING=1)"); continue; }
            k = add({stage: "billing", key: `${thread}:payment`, needs: [k], source: {table: "registration_clearances", id: t.id}, persona: "billing",
              billing: {op: "payRegistration", visitRef: t.id, patient: pat(p.id)}});
            continue;
          }
          k = add({stage: "triage", key: `${thread}:${action}${tag ? ":" + tag : ""}`, needs: [k], thread, setsRevision: true, source: {table: "triage", id: t.id}, persona,
            method: "POST", path: [...base, "/commands"], body: {commandId: sid(t.id, action, tag ?? ""), expectedRevision: "$rev", action, ...extra},
            fixtureTime: tag ? v?.measured_at : undefined});
        }
        planned("triage"); if (v) planned("vitals");
        triageKey = k;
      }
      // 4. Encounter provisioning (encounter id = fixture id, patient = the encounter's own patient), then the screens' encounter commands.
      const ethread = `encounter:${e.id}`, EP = ["/api/v1/clinical/patients/", pat(e.patient_id), `/encounters/${e.id}`];
      const prov = add({stage: "encounter", key: `${ethread}:provision`, needs: [triageKey ?? reg], source: {table: "encounters", id: e.id}, persona: "registrar",
        method: "POST", path: ["/api/v1/clinical/synthetic/patients/", pat(e.patient_id), `/encounters/${e.id}/provision`], okStatuses: [200, 201, 409]});
      let ek = add({stage: "encounter", key: `${ethread}:summary`, needs: [prov], thread: ethread, readback: true, setsRevision: true, setsStage: true,
        source: {table: "encounters", id: e.id}, persona: "doctor", method: "GET", path: [...EP, "/summary"]});
      for (const op of ENCOUNTER_PLAN[e.status]) {
        ek = add({stage: "encounter", key: `${ethread}:${op}`, needs: [ek], thread: ethread, setsRevision: true, skipIfStage: op, source: {table: "encounters", id: e.id},
          persona: op === "approve_admission" ? "admitApprover" : "doctor", method: "POST", path: [...EP, "/commands"],
          body: {commandId: sid(e.id, op), expectedRevision: "$rev", operation: "encounter." + op, inputs: op === "request_admission" ? {reason: "SYNTHETIC-DEMO admission from dataset v4"} : {}}});
      }
      planned("encounters");
      if (["request_admission", "approve_admission"].some(o => ENCOUNTER_PLAN[e.status].includes(o))) planned("admissions");
      // 6. Orders: laboratory. The catalogue code must be resolved from the deployment; an unresolved test is not guessed.
      for (const o of labs) {
        if (o.status === "cancelled") { skip("lab_orders", "cancelled in the fixture: not placed"); continue; }
        const code = opts.labTestCodes?.[o.test_name];
        if (!code) { skip("lab_orders", `no catalogue code for "${o.test_name}" (LAB_TEST_MAP)`); continue; }
        add({stage: "orders", key: `lab:${o.id}`, needs: [ek], source: {table: "lab_orders", id: o.id}, persona: "labOrderer", method: "POST", path: "/api/v1/clinical/lab/orders",
          body: {commandId: sid(o.id, "lab-order"), patientId: pat(e.patient_id), encounterId: e.id, priority: o.priority, tests: [code]}, capturesId: "orderId"});
        planned("lab_orders");
        if (o.status !== "ordered") skip("lab_order_progress", `fixture status ${o.status}: specimen/result steps need M11 technician personas and are not replayed`);
      }
    }
    // 5. Allergy review (only rows the dataset holds; no row is not "no known allergies").
    for (const a of allergiesByPatient.get(p.id) ?? []) {
      add({stage: "allergy", key: `allergy:${a.id}`, needs: [reg], source: {table: "allergies", id: a.id}, persona: "doctor",
        method: "POST", path: ["/api/v1/clinical/patients/", pat(p.id), "/allergies"],
        body: {commandId: sid(a.id, "allergy"), type: "allergy", verificationStatus: "unconfirmed", substance: {text: a.substance}, sourceType: "EXTERNAL_RECORD",
          sourceRef: "demo-dataset-v4", category: allergyCategory(a.substance), clinicalStatus: a.status === "resolved" ? "resolved" : "active"}});
      planned("allergies");
    }
    journeys.push({patient: p.id, cohort: p.cohort, steps});
  }
  // 2. Appointments: no owner appointment API exists in the services today.
  if (tables.appointments) skip("appointments", "no owner appointment API in the services", tables.appointments.length);
  // Prescriptions go through prescriptions-v4.mjs (BFF prescribing routes, maker-checker personas, formulary ids); run-v4.mjs exports its input with mapped ids.
  if (tables.prescription_items) skip("prescription_items", "delegated to prescriptions-v4.mjs with the exported prescriptions-mapped.json", tables.prescription_items.length);
  // Everything else in COVERAGE.json without a planned owner call is reported as unimported by discrepancy().
  return {journeys, unimported, counts};
}

/** Source -> service id map. The registry is the only owner here that assigns its own id; others keep the fixture id. */
export class IdMap {
  constructor(init = {}) { this.patients = {...(init.patients ?? {})}; this.orders = {...(init.orders ?? {})}; }
  setPatient(source, service) {
    const had = this.patients[source];
    if (had && had !== service) throw new Error(`patient ${source} already maps to ${had}, server answered ${service}`);
    this.patients[source] = service;
  }
  patient(source) { const s = this.patients[source]; if (!s) throw new Error(`patient ${source} has no service id yet`); return s; }
  toJSON() { return {patients: this.patients, orders: this.orders}; }
}

/** Replaces {$patient} markers and "$rev"/"$now" placeholders. Throws if a patient is not mapped (the step must then not run). */
export function resolve(value, idMap, ctx = {}) {
  if (Array.isArray(value)) return value.map(v => resolve(v, idMap, ctx));
  if (value && typeof value === "object") {
    if ("$patient" in value) return idMap.patient(value.$patient);
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, idMap, ctx)]));
  }
  if (value === "$rev") return ctx.revision;
  if (value === "$now") return ctx.now;
  return value;
}
export const resolvePath = (path, idMap) => Array.isArray(path) ? resolve(path, idMap).join("") : path;

/** Encounter commands already done for a given server stage (a rerun resumes instead of repeating). */
export function doneForStage(stage) {
  if (!stage || stage === "PLANNED") return new Set();
  const done = new Set(["checkin"]);
  if (["ACTIVE", "ADMISSION_REQUESTED", "ADMITTED"].includes(stage)) done.add("activate");
  if (["ADMISSION_REQUESTED", "ADMITTED"].includes(stage)) done.add("request_admission");
  if (stage === "ADMITTED") done.add("approve_admission");
  return done;
}

/** Prescription rows for prescriptions-v4.mjs, patient ids translated to service ids; rows of unmapped patients are left out and counted. */
export function prescriptionsForDelegate(tables, idMap) {
  const rx = new Map((tables.prescriptions ?? []).map(r => [r.id, r]));
  const enc = new Map((tables.encounters ?? []).map(r => [r.id, r]));
  const med = new Map((tables.medications ?? []).map(r => [r.id, r]));
  const rows = [], unmapped = [];
  for (const i of tables.prescription_items ?? []) {
    const p = rx.get(i.prescription_id), e = p && enc.get(p.encounter_id);
    if (!e || i.status === "cancelled") continue;
    const service = idMap.patients[e.patient_id];
    if (!service) { unmapped.push(i.id); continue; }
    rows.push({item_id: i.id, patient_id: service, source_patient_id: e.patient_id, encounter_id: e.id, code: med.get(i.medication_id)?.name ?? i.medication_id,
      dose_quantity: i.dose_quantity, frequency_per_day: Number(i.frequency_per_day), as_needed: i.as_needed === "True", duration_days: Number(i.duration_days), quantity: i.quantity});
  }
  return {rows, unmapped};
}

/** Counts a step as ok / refused / blocked / not run. */
export function outcomeOf(rec) { return rec?.outcome ?? "not_run"; }

/**
 * Discrepancy report: for each COVERAGE.json count, fixture rows vs rows planned, imported, refused, blocked and unimported (with reasons);
 * per cohort, how many patients completed every planned step.
 */
export function discrepancy(coverage, tables, plan, receipt) {
  const byTable = {};
  const row = t => byTable[t] ??= {fixture: coverage?.counts?.[t] ?? tables[t]?.length ?? null, planned: 0, imported: 0, refused: 0, blocked: 0, notRun: 0, unimported: 0, reasons: {}};
  const seen = new Set();
  for (const j of plan.journeys) for (const s of j.steps) {
    if (s.readback) continue;
    const id = s.source.table + ":" + s.source.id;
    const r = receipt.steps?.[s.key];
    const tag = {ok: "imported", refused: "refused", blocked: "blocked", replayed: "imported", skipped_done: "imported"}[outcomeOf(r)] ?? "notRun";
    // A source row counts once, by its worst step (a triage case with a refused vital is not "imported").
    const prev = seen.has(id) ? byTable[s.source.table]._rows[id] : null;
    const t = row(s.source.table); t._rows ??= {};
    const rank = {imported: 0, notRun: 1, blocked: 2, refused: 3};
    if (!seen.has(id)) { seen.add(id); t.planned++; t._rows[id] = tag; t[tag]++; }
    else if (rank[tag] > rank[prev]) { t[prev]--; t[tag]++; t._rows[id] = tag; }
  }
  for (const [t, u] of Object.entries(plan.unimported)) { const r = row(t); r.unimported += u.rows; Object.assign(r.reasons, u.reasons); }
  for (const t of Object.keys(coverage?.counts ?? {})) { const r = row(t); if (!r.planned && !r.unimported) { r.unimported = r.fixture; r.reasons["no owner adapter in this importer"] = r.fixture; } }
  for (const r of Object.values(byTable)) delete r._rows;
  const cohorts = {};
  for (const j of plan.journeys) {
    const c = cohorts[j.cohort] ??= {expected: coverage?.cohorts?.[j.cohort] ?? null, patients: 0, allStepsOk: 0, stopped: 0, stoppedAt: {}};
    c.patients++;
    const bad = j.steps.find(s => !["ok", "replayed", "skipped_done"].includes(outcomeOf(receipt.steps?.[s.key])));
    if (!bad) c.allStepsOk++;
    else { c.stopped++; const r = receipt.steps?.[bad.key]; const k = `${bad.key.split(":")[0]}:${bad.key.split(":").at(-1)} ${outcomeOf(r)} ${r?.status ?? ""} ${r?.code ?? ""}`.trim(); c.stoppedAt[k] = (c.stoppedAt[k] ?? 0) + 1; }
  }
  return {dataset: DATASET, generatedAt: new Date().toISOString(), tables: byTable, cohorts,
    limits: ["Fixture audit_events are provenance, not the application's audit chain.", "Command times are import times set by the server; fixture chronology is kept in the receipt only.",
      "Imported records are not clinical, legal or production approval."]};
}
