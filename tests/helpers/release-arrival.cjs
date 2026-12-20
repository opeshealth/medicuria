"use strict";
// releaseArrival: takes an arrival that reception identified and drives it, through the web app's own BFF routes only, past the M03 queue
// gate (services/clinical-core/src/main/java/org/medicuria/triage/ConsultationEligibility.java:87-108) until the arrival read shows it
// queued with a ticket. It never bypasses a server rule: every step is a signed-in persona calling the same route its screen calls, and a
// refusal is returned as blockedReason, never worked around.
//
// Gate order (ConsultationEligibility.java:96-108): no open triage case -> AWAITING_TRIAGE; assessment not signed -> AWAITING_VITALS;
// payment rule on and M19 not cleared -> AWAITING_PAYMENT (TriagePaymentClearance.java:72-82). Emergencies never wait for payment.
//
// Personas (synthetic sign-in buttons, tests/m03_triage_to_consultation.browser.cjs:65-66): triage nurse "wardnurse", cashier "cashier".
//
// Usage:
//   const { releaseArrival } = require("./helpers/release-arrival.cjs");
//   const res = await releaseArrival({ pageFor: persona => signedInPage(persona), arrivalId, patientId, pointId });
//   // or: { browser, signIn: (page, persona) => ..., web: WEB } and the helper opens and signs in its own contexts (closed at the end).
//   res = { released, steps: [{step, status, detail}], blockedReason, caseId, arrival }

const { randomUUID, createHash } = require("node:crypto");
// M19 takes only a UUID as Idempotency-Key (BillingApi.java: UUID.fromString, else 422 idempotency_key_required): a stable name-based
// UUID (v5 layout from SHA-1) keeps a retry of the same step on the same key.
const keyFor = name => { const h = createHash("sha1").update("medicuria-e2e:" + name).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`; };

const PERSONAS = { nurse: "wardnurse", cashier: "cashier" };
// Screen of each triage command: tests/m03_triage_to_consultation.browser.cjs:572.
const SCREEN_OF = { FIRST_LOOK: "M03-S01", QUEUE_ENQUEUE: "M03-S01", PAYMENT_CHECK: "M03-S01", QUEUE_CALL: "M03-S01",
  ASSESSMENT_BEGIN: "M03-S03", ASSESSMENT_NARRATIVE: "M03-S03", OBSERVATION_RECORD: "M03-S03", ASSESSMENT_ATTEST: "M03-S03" };
// Synthetic routine vital signs (same codes and units as tests/m03_triage_to_consultation.browser.cjs:580, normal values).
const VITALS = [["BODY_TEMPERATURE", "°C", "36.8"], ["HEART_RATE", "/min", "78"], ["BP_SYSTOLIC", "mmHg", "122"], ["BP_DIASTOLIC", "mmHg", "78"], ["RESPIRATORY_RATE", "/min", "16"]];

class Refused extends Error {}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const codeOf = r => (r && r.json && (r.json.code || r.json.error)) || "";

/** Same-origin call from a signed-in page with session cookie + CSRF + Idempotency-Key, as tests/m03_triage_to_consultation.browser.cjs:438-452. */
async function api(page, method, url, body, extra = {}) {
  return page.evaluate(async ([m, u, b, x]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=") || /csrf=/.test(c)) || "").split("=").slice(1).join("=");
    const headers = { accept: "application/json", ...x };
    let payload;
    if (m !== "GET") {
      payload = JSON.stringify(b ?? {});
      let id = null; try { id = JSON.parse(payload).commandId || null; } catch { id = null; }
      Object.assign(headers, { "Content-Type": "application/json", "x-synq-ops-csrf": csrf, "Idempotency-Key": x["Idempotency-Key"] || id || crypto.randomUUID() });
    }
    const r = await fetch(u, { method: m, headers, body: payload, cache: "no-store" });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { json = null; }
    return { status: r.status, json };
  }, [method, url, body ?? null, extra]);
}

async function releaseArrival(opts) {
  const { arrivalId, patientId, pointId } = opts;
  const personas = { ...PERSONAS, ...(opts.personas || {}) };
  const timeoutMs = opts.timeoutMs ?? 90000;
  const steps = [];
  const opened = [];
  const note = (step, status, detail = "") => steps.push({ step, status, detail: String(detail).slice(0, 300) });
  const must = (ok, msg) => { if (!ok) throw new Refused(msg); };
  const pages = {};
  async function pageOf(role) {
    const persona = personas[role];
    if (pages[persona]) return pages[persona];
    if (opts.pageFor) return (pages[persona] = await opts.pageFor(persona));
    if (!opts.browser || !opts.signIn || !opts.web) throw new Refused(`no page for ${persona}: pass pageFor or browser+signIn+web`);
    const ctx = await opts.browser.newContext({ ignoreHTTPSErrors: true });
    opened.push(ctx);
    const page = await ctx.newPage();
    await opts.signIn(page, persona);
    return (pages[persona] = page);
  }
  const get = async (page, url, what) => {
    const r = await api(page, "GET", url);
    must(r.status === 200, `${what}: GET answered ${r.status} ${codeOf(r)}`);
    return r.json;
  };
  // Arrival read: GET /api/clinical/triage/arrivals?pointId= (apps/web/lib/consultation/arrivals-bff.mjs:18-22 ->
  // ConsultationArrivalHttpHandler.java:296-306: arrivals[].admission / queueState / paymentState).
  const readArrival = async page => {
    const j = await get(page, "/api/clinical/triage/arrivals" + (pointId ? "?pointId=" + pointId : ""), "arrivals read");
    return (j.arrivals || []).find(a => a.arrivalId === arrivalId) || null;
  };
  const isQueued = a => !!a && (a.admission === "QUEUED" || ["WAITING", "CALLED", "IN_CONSULTATION"].includes(a.queueState));

  let caseId = null, arrival = null;
  try {
    const nurse = await pageOf("nurse");
    arrival = await readArrival(nurse);
    must(arrival, `arrival ${arrivalId} is not in today's arrivals read`);
    note("read-arrival", "PASS", `admission=${arrival.admission} queueState=${arrival.queueState} paymentState=${arrival.paymentState}`);
    if (isQueued(arrival)) return { released: true, steps, blockedReason: null, caseId, arrival };

    // Triage case: reuse the patient's open case from the facility triage queue (tests/m03_triage_to_consultation.browser.cjs:682),
    // else open one through the intake route (apps/web/lib/triage-arrival.mjs:11-27, test usage :697-700).
    const fq = await get(nurse, "/api/clinical/triage/facility-queue?view=FACILITY_QUEUE", "triage queue");
    caseId = ((fq.items || []).find(i => i.patientId === patientId) || {}).caseId || null;
    if (!caseId) {
      caseId = randomUUID();
      const r = await api(nurse, "POST", "/api/clinical/triage/intake", { caseId, commandId: randomUUID(), patientId });
      must(r.status === 200 && r.json?.caseId === caseId, `triage intake answered ${r.status} ${codeOf(r)}`);
      note("triage-intake", "PASS", caseId);
    } else note("triage-intake", "PASS", "reused open case " + caseId);

    // One triage command with the case's current revision: GET /api/clinical/triage/{p}/{c} then POST /api/clinical/triage/commands/{p}/{c}
    // (tests/m03_triage_to_consultation.browser.cjs:573-579; BFF apps/web/app/api/clinical/triage/commands/[patientId]/[caseId]/route.ts).
    const readCase = async () => (await get(nurse, `/api/clinical/triage/${patientId}/${caseId}`, "triage case read")).case || {};
    const triage = async (action, extra = {}, okStatuses = [200]) => {
      const revision = (await readCase()).revision;
      const r = await api(nurse, "POST", `/api/clinical/triage/commands/${patientId}/${caseId}`,
        { screen: SCREEN_OF[action], commandId: randomUUID(), expectedRevision: revision, action, ...extra });
      note("triage-" + action, okStatuses.includes(r.status) ? "PASS" : "REFUSED", `${r.status} ${codeOf(r)}`);
      must(okStatuses.includes(r.status), `${action} answered ${r.status} ${codeOf(r)}`);
      return r;
    };
    const tolerant = [200, 409];   // a step already done on a reused case answers state_conflict; the next step decides

    // Routine path (tests/m03_triage_to_consultation.browser.cjs:707): first look, station queue, payment check.
    await triage("FIRST_LOOK", { text: "NO_EMERGENCY_SIGNS" }, tolerant);
    const stations = (await get(nurse, "/api/clinical/triage/stations", "triage stations")).stations || [];
    const station = (stations.find(s => s.active) || {}).id;
    must(station, "no active triage station (MEDICURIA_M03_TRIAGE_STATIONS)");
    await triage("QUEUE_ENQUEUE", { reference: station }, tolerant);
    await triage("PAYMENT_CHECK", {}, tolerant);

    // Cashier: consultation fee from the M19 worklist, then collect (tests/m03_triage_to_consultation.browser.cjs:590-615;
    // BFF apps/web/app/api/billing-and-cashier/proxy/[...segments]/route.ts). Skipped when the visit needs no payment.
    let call = await triage("QUEUE_CALL", {}, [200, 409]);
    const payCodes = ["payment_not_cleared", "payment_clearance_unavailable"];
    if (call.status === 409 && payCodes.includes(codeOf(call))) {
      const cashier = await pageOf("cashier");
      const BASE = "/api/billing-and-cashier/proxy/";
      const shifts = await get(cashier, BASE + "shifts?status=OPEN", "cashier open shift");
      if (!Array.isArray(shifts) || !shifts.length) {
        const r = await api(cashier, "POST", BASE + "shifts", { currency: "XAF", openingFloatMinor: 0 }, { "Idempotency-Key": keyFor("release-shift-" + caseId) });
        must(r.status >= 200 && r.status < 300, `open shift answered ${r.status} ${codeOf(r)}`);
        note("cashier-open-shift", "PASS");
      }
      let fee = null;
      for (let i = 0; i < 60 && !fee; i++) {
        const list = await get(cashier, BASE + "worklists/consultation-fees?view=PENDING&limit=200", "consultation fee list");
        // The fee is keyed by the triage case (charge point TRIAGE) or by the arrival id (M19 consultation_fee_charge_point = RECEPTION).
        const items = list.items || [];
        const row = items.find(x => x.visitRef === caseId) || items.find(x => x.visitRef === arrivalId);
        must(!row || row.state !== "NOT_CONFIGURED", `consultation fee NOT_CONFIGURED (${row?.reason})`);
        if (row?.state === "AWAITING_PAYMENT" && row.collectable) fee = row; else await sleep(1000);
      }
      must(fee, "the consultation fee never reached AWAITING_PAYMENT in the cashier worklist");
      const visitRef = fee.visitRef;   // pay the fee that was found: the case's or the arrival's
      const paid = await api(cashier, "POST", `${BASE}consultation-fees/${visitRef}/collect`,
        { tenderCode: "CASH", amountMinor: fee.amountDueMinor, receivedMinor: fee.amountDueMinor, businessKey: "RELEASE-" + visitRef },
        { "Idempotency-Key": keyFor("release-collect-" + visitRef) });
      note("cashier-collect", paid.status >= 200 && paid.status < 300 ? "PASS" : "REFUSED", `${paid.status} ${codeOf(paid)} ${fee.amountDueMinor}`);
      must(paid.status >= 200 && paid.status < 300, `collect answered ${paid.status} ${codeOf(paid)}`);
      await triage("PAYMENT_CHECK", {}, tolerant);
      call = await triage("QUEUE_CALL");
    } else must(call.status === 200, `QUEUE_CALL answered ${call.status} ${codeOf(call)}`);

    // Assessment with vital signs, then sign and send to the arrival's point (tests/m03_triage_to_consultation.browser.cjs:581-585, :726-727).
    await triage("ASSESSMENT_BEGIN", {}, tolerant);
    await triage("ASSESSMENT_NARRATIVE", { text: "Presenting complaint (SYNTHETIC): reception release" });
    for (const [code, unit, value] of VITALS)
      await triage("OBSERVATION_RECORD", { observation: { id: randomUUID(), code, value, unit, takenAt: new Date().toISOString() } });
    const signed = await triage("ASSESSMENT_ATTEST", pointId ? { reference: pointId } : {});
    const handoff = signed.json?.handoff;
    note("handoff", handoff?.outcome === "QUEUED" ? "PASS" : "PENDING", JSON.stringify(handoff || null));

    // Poll the arrivals read until the gate (and its outbox re-check, ConsultationEligibility.java:389-390) shows a ticket.
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      arrival = await readArrival(nurse);
      if (isQueued(arrival)) { note("arrival-queued", "PASS", `queueState=${arrival.queueState} #${arrival.queueNumber}`); return { released: true, steps, blockedReason: null, caseId, arrival }; }
      await sleep(2000);
    }
    const reason = `arrival still ${arrival?.admission ?? "unknown"} (queueState=${arrival?.queueState}, paymentState=${arrival?.paymentState}) after ${timeoutMs} ms`;
    note("arrival-queued", "BLOCKED", reason);
    return { released: false, steps, blockedReason: reason, caseId, arrival };
  } catch (e) {
    note("error", "BLOCKED", e.message);
    return { released: false, steps, blockedReason: e.message, caseId, arrival };
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
}

module.exports = { releaseArrival, PERSONAS, api };
