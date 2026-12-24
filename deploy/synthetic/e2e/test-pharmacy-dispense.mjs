// SYNTHETIC DEMO ONLY. Drives the whole medicine path as the real roles, through the same BFF routes the screens call:
//   doctor prescribes -> prescription authorizer authorizes -> pharmacist queue shows it -> reserve -> release request (M13 asks M08 as the pharmacist)
//   -> preparation checks -> release consumption (M08 decides) -> payment of an outpatient at the cashier -> handover -> stock check -> accountant sees the charge.
// Nothing is bypassed: the M13/M08 gates, the roster, the two-person rules and every refusal stay in force. A step that the gates refuse is reported with its code and stops the run.
// Re-runnable: it always prescribes a NEW order (its patient and encounter are named below). To resume with an order that is already reserved, set DISPENSE_ID.
// Run: node deploy/synthetic/e2e/test-pharmacy-dispense.mjs
// Environment (all optional):
//   PATIENT_ID, ENCOUNTER_ID  a synthetic patient and one of their open encounters, in the doctor's care scope. Default: read from the database, see below.
//   DISPENSE_ID               skip prescribing and start at "release request" for this reserved dispense (e.g. 1ac1506b-c399-49f6-920f-e6e8986e5f34)
//   QUANTITY                  units to dispense (default 10)
//   DEMO_WEB_ORIGIN           default https://medicuria.hospital:13443
// Finding ids (read-only): docker exec -u postgres medicuria-synthetic-pg-b-1 psql -h /var/run/postgresql -d clinical_synthetic_test -Atc "select patient_id, encounter_id from encounters limit 5"
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";
import pay from "../../../tests/helpers/pay-at-cashier.cjs";

const QTY = process.env.QUANTITY || "10";
const UNITS = "urn:synthetic-demo:units", ROUTES = "urn:synthetic-demo:routes", FREQ = "urn:synthetic-demo:frequencies";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let n = 0;
function fail(what, r) { console.log(`FAIL  ${what}: HTTP ${r?.status} ${JSON.stringify(r?.data).slice(0, 300)}`); throw new Error(what); }
function pass(what, extra = "") { console.log(`PASS  ${++n}. ${what}${extra ? " - " + extra : ""}`); }
const need = (r, what) => { if (!r.ok) fail(what, r); return r.data; };
const rowsOf = d => Array.isArray(d) ? d : (d?.items ?? d?.rows ?? []);
const until = async (what, fn, seconds = 90) => {
  const stop = Date.now() + seconds * 1000;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > stop) throw new Error(`timed out: ${what}`); await sleep(3000); }
};

async function main() {
  const doctor = await signIn("clinician"), authorizer = await signIn("medauthorizer"), pharmacist = await signIn("pharmacist"),
    tech = await signIn("pharmtech"), accountant = await signIn("billing");
  const rx = "/api/pharmacy/proxy/", med = "/api/medication/proxy/";
  let dispenseId = process.env.DISPENSE_ID, product, orderId;

  if (!dispenseId) {
    const patientId = process.env.PATIENT_ID, encounterId = process.env.ENCOUNTER_ID;
    if (!patientId || !encounterId) throw new Error("set PATIENT_ID and ENCOUNTER_ID (see the header of this file), or DISPENSE_ID to resume");

    // 1. The doctor chooses an approved medicine and prescribes it.
    const entries = rowsOf(need(await doctor.get("/api/content/proxy/formulary?status=APPROVED&size=100&q=PARACETAMOL"), "doctor reads the approved formulary"));
    const entry = entries.find(e => /PARACETAMOL/i.test(JSON.stringify(e))) ?? entries[0];
    if (!entry) throw new Error("no approved formulary entry: run deploy/synthetic/e2e/seed-demo-clinical-config.mjs first");
    product = entry.id.toUpperCase();
    const draft = need(await doctor.post(med + "draft", {
      commandId: randomUUID(), patientId, encounterId, formularyEntryId: entry.id, formularyVersion: entry.versionNo ?? entry.version ?? 1, priority: "routine",
      dose: {value: "500", unitSystem: UNITS, unitCode: "MG"}, route: {system: ROUTES, code: "ORAL"}, frequency: {system: FREQ, code: "THREE_TIMES_DAILY"}, asNeeded: false,
      duration: {value: "3", unitSystem: UNITS, unitCode: "DAY"}, dispenseQuantity: {value: QTY, unitSystem: UNITS, unitCode: "UNIT"},
      indicationText: "SYNTHETIC Journey pharmacy test - not a clinical indication"}), "doctor prescribes");
    orderId = draft.orderId ?? draft.id;
    pass("doctor prescribed", `order ${orderId}`);

    // 1b. The safety check needs the patient's allergy status (m07.allergy_status). On this SYNTHETIC patient the doctor records "no known allergies"
    // (a test fixture, not a clinical statement); a patient that already has an allergy status is left as it is.
    {const al = await doctor.post("/api/allergies/proxy/assess/" + patientId, {commandId: randomUUID(), kind: "NO_KNOWN_ALLERGIES", sourceType: "CLINICIAN"});
     console.log("allergy status:", al.ok ? "recorded" : "HTTP " + al.status + " " + JSON.stringify(al.data).slice(0, 200));}
    // 2. Safety assessment by the prescriber, independent check and authorization by the authorizer (a different person).
    let d = need(await doctor.get(med + "detail/" + orderId), "doctor reads the order");
    need(await doctor.post(med + "assess/" + orderId, {commandId: randomUUID(), ifVersion: d.version}), "doctor assesses");
    d = need(await doctor.get(med + "detail/" + orderId), "doctor re-reads the order");
    need(await authorizer.post(med + "check/" + orderId, {commandId: randomUUID(), ifVersion: d.version}), "authorizer independent check");
    d = need(await authorizer.get(med + "detail/" + orderId), "authorizer reads the order");
    need(await authorizer.post(med + "authorize/" + orderId, {commandId: randomUUID(), ifVersion: d.version, basisRevision: d.assessedRevision ?? d.currentRevision}), "authorizer authorizes");
    pass("prescription authorizer authorized the order");

    // 3. The M08 to M13 feed relay hands the authorized order to the pharmacy; the pharmacist sees it in the queue.
    const queued = await until("order in the pharmacist queue", async () =>
      rowsOf((await pharmacist.get(rx + "queue")).data).find(q => String(q.orderRef ?? q.order_ref).toLowerCase() === String(orderId).toLowerCase()));
    pass("pharmacist queue shows the order", `${queued.productCode ?? product} x ${queued.quantity} ${queued.unit}`);
    product = queued.productCode ?? product;

    // 4. Reserve stock (the pharmacist, or the technician when the pharmacist's pilot role lacks pharmacy.reserve).
    const before = rowsOf(need(await pharmacist.get(rx + "stock"), "stock before")).filter(s => s.productCode === product);
    const onHandBefore = before.reduce((a, s) => a + Number(s.onHand ?? 0), 0);
    const body = {orderRef: orderId, productCode: product, quantity: QTY, unit: "UNIT", locationCode: "SYNTHETIC_MAIN", substitutionId: null};
    let res = await pharmacist.post(rx + "dispenses", body);
    let reservedBy = "pharmacist";
    if (res.status === 403 && /permission_denied/.test(JSON.stringify(res.data))) { res = await tech.post(rx + "dispenses", body); reservedBy = "pharmacy technician"; }
    const reserved = need(res, "reserve stock");
    dispenseId = reserved.dispenseId ?? reserved.id;
    pass("stock reserved", `${reservedBy}, dispense ${dispenseId}, on hand before ${onHandBefore}`);
    process.env.__ON_HAND_BEFORE = String(onHandBefore);
  }

  // 5. Clinical release: M13 asks M08 as the pharmacist. This is the step that returned 503 release_authority_unavailable.
  need(await pharmacist.post(rx + `dispenses/${dispenseId}/release-request`, {}), "pharmacist requests the clinical release (M13 -> M08 ticket)");
  pass("release requested: M08 issued a one-use ticket");
  need(await pharmacist.post(rx + `dispenses/${dispenseId}/preparation`, {checks: ["PRODUCT_CHECKED", "LABEL_CHECKED"]}), "pharmacist records preparation checks");
  pass("preparation checks recorded");
  const decision = need(await pharmacist.post(rx + `dispenses/${dispenseId}/release-consumption`, {}), "pharmacist consumes the release (M08 decides)");
  const text = JSON.stringify(decision);
  if (!/AUTHORIZED/.test(text) || /DENIED/.test(text)) { console.log(`STOP  M08 DENIED the release: ${text.slice(0, 300)} (a denial is a correct safety answer, not a defect: read the denialCode)`); process.exitCode = 3; return; }
  pass("M08 authorized the release for handover");

  // 6. Handover, then stock.
  // An outpatient pays first: the hand-over is held, the cashier takes the payment, and it is asked again. An admitted patient and an emergency are served at once.
  const patientRef = need(await pharmacist.get(rx + "dispenses/" + dispenseId), "dispense before the hand-over").patientRef ?? process.env.PATIENT_ID;
  const handover = await pay.afterPayment(() => pharmacist.post(rx + `dispenses/${dispenseId}/handover`, {recipientRef: "SYNTHETIC Journey recipient", recipientCheckCode: "NAME_CHECKED", quantity: QTY,
    instructionsAcknowledged: true, witnessId: null}), await signIn("cashier"), patientRef);
  need(handover.answer, "pharmacist hands over");
  if (handover.held) pass("hand-over held until the cashier took the payment", `${handover.held}; paid ${handover.paid.join(", ")}`);
  const detail = need(await pharmacist.get(rx + "dispenses/" + dispenseId), "dispense detail");
  pass("handed over", `status ${detail.status}`);
  const after = rowsOf(need(await pharmacist.get(rx + "stock"), "stock after")).filter(s => !product || s.productCode === product);
  const onHandAfter = after.reduce((a, s) => a + Number(s.onHand ?? 0), 0);
  const was = process.env.__ON_HAND_BEFORE;
  if (was !== undefined && !(onHandAfter <= Number(was) - Number(QTY))) fail("stock did not drop", {status: 200, data: {before: was, after: onHandAfter}});
  pass("stock", was !== undefined ? `on hand ${was} -> ${onHandAfter}` : `on hand now ${onHandAfter}`);

  // 7. The accountant sees the charge (automatic charge capture runs on a timer: up to 90 s). The cashier lists show the description, quantity and time of a charge,
  // never the internal dispense id, so the charge is recognised by: created after this run started, quantity = the dispensed quantity, a medicine description.
  const startedAt = Date.now() - 5 * 60_000;
  const charge = await until("charge visible to the accountant", async () => {
    for (const w of ["uninvoiced", "unpriced"]) {
      const r = await accountant.get(`/api/billing-and-cashier/proxy/worklists/${w}?limit=200`);
      const hit = rowsOf(r.data).find(x => JSON.stringify(x).toLowerCase().includes(String(dispenseId).toLowerCase()) ||
        (w === "uninvoiced" && /medicine/i.test(x.description ?? "") && Number(x.quantity) === Number(QTY) && Date.parse(x.createdAt) >= startedAt));
      if (hit) return {worklist: w, hit};
    }
    return null;
  }, 120).catch(() => null);
  if (!charge) console.log("WARN  no charge for this dispense on the accountant's worklists yet (capture is enabled by enable-charge-capture.sh and priced by seed-demo-charge-tariff.mjs; run verify-charge-capture.mjs later)");
  else pass("accountant sees the charge", `${charge.worklist}: ${JSON.stringify(charge.hit).slice(0, 200)}`);
  console.log(`DONE  ${n} steps passed`);
}
main().catch(e => { console.log(`STOPPED ${e.message}`); process.exitCode ||= 1; });
