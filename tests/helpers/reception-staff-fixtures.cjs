// SYNTHETIC-DATA ONLY fixtures for tests/e2e_reception_staff_browser.cjs.
// Each fixture makes the data a Reception staff step needs through the app's own BFF routes, signed in as a SYNTHETIC persona
// (deploy/synthetic/init/personas.catalog, pilot-roles.catalog, secrets.sh). Each one looks up first and creates only what is missing,
// with a stable command id / Idempotency-Key, so a re-run or a retry after a lost reply writes no duplicate. Everything it writes is
// labelled SYNTHETIC. A fixture that cannot be made answers "BLOCKED <route> <HTTP status> ..."; it never pretends to have worked.
// It refuses to run against any web origin other than the CI stack, localhost or the local demo (never app.medicuria.com / live).
const crypto = require("node:crypto");

const ALLOWED_HOSTS = new Set(["web-synthetic.test", "localhost", "127.0.0.1", "medicuria.hospital"]);
/** Throws unless the origin is the CI stack, localhost or the local demo. Called before any fixture writes. */
function guardOrigin(origin) {
  let host = "";
  try { host = new URL(origin).hostname.toLowerCase(); } catch { host = ""; }
  if (!ALLOWED_HOSTS.has(host)) throw new Error(`reception fixtures refuse to write to ${origin || "(no origin)"}: only web-synthetic.test, localhost or medicuria.hospital`);
  return host;
}
/** A UUID that is the same for the same parts, so the same fixture retried sends the same key. */
function stableUuid(...parts) {
  const h = crypto.createHash("sha256").update(["reception-staff-fixture", ...parts].join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const ok = s => [200, 201, 202].includes(s);
const brief = j => JSON.stringify(j ?? null).slice(0, 120);
const list = j => (Array.isArray(j) ? j : j?.items || j?.content || []);
const day = n => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);

/* (d) The registrar's HR staff record, linked to its account (staff.user_ref = token subject; hr Api.java:72 POST /staff,
 * StaffService.OnboardRequest {staffNumber,givenName,familyName,departmentId,positionId,hireDate,classification,userRef}).
 * Needs m24:staff_manage + m24:staff_read (hrofficer, personas.catalog M24). Department and position come from GET /organisation;
 * when no reception department exists a SYNTHETIC one is made (POST /departments, POST /positions). */
async function ensureRegistrarStaffRecord({ page, bff, me }) {
  if (!me) return { status: "BLOCKED registrar account id unknown" };
  const org = await bff(page, "GET", "/api/hr/proxy/organisation");
  if (org.status !== 200) return { status: `BLOCKED GET /api/hr/proxy/organisation ${org.status}` };
  const deps = org.json?.departments || [], positions = org.json?.positions || [];
  let dep = deps.find(d => /RECEP|ACCUEIL|FRONT|REGISTR/i.test(`${d.code} ${d.name}`));
  if (!dep) {
    const k = stableUuid("dept", "SYNRECEPTION");
    const c = await bff(page, "POST", "/api/hr/proxy/departments", { code: "SYNRECEPTION", name: "SYNTHETIC Reception" }, k);
    if (!ok(c.status) || !c.json?.id) return { status: `BLOCKED POST /api/hr/proxy/departments ${c.status} ${brief(c.json)}` };
    dep = c.json;
  }
  let pos = positions.find(p => (p.departmentId ?? p.department_id) === dep.id);
  if (!pos) {
    const k = stableUuid("position", dep.id);
    const c = await bff(page, "POST", "/api/hr/proxy/positions", { code: "SYNREGCLERK", title: "SYNTHETIC Registration clerk", departmentId: dep.id }, k);
    if (!ok(c.status) || !c.json?.id) return { status: `BLOCKED POST /api/hr/proxy/positions ${c.status} ${brief(c.json)}` };
    pos = c.json;
  }
  // Stable staff number per account: the lookup finds the record a previous run made.
  const staffNumber = ("SYNREG" + String(me).replace(/[^A-Za-z0-9]/g, "").slice(0, 12)).toUpperCase();
  const found = await bff(page, "GET", `/api/hr/proxy/staff?q=${encodeURIComponent(staffNumber)}&page=0&size=5`);
  if (found.status !== 200) return { status: `BLOCKED GET /api/hr/proxy/staff ${found.status}`, departmentId: dep.id };
  const hit = list(found.json).find(s => (s.staffNumber ?? s.staff_number) === staffNumber);
  if (hit) return { status: "exists", staffId: hit.id, staffNumber, departmentId: dep.id };
  const k = stableUuid("onboard", me);
  const c = await bff(page, "POST", "/api/hr/proxy/staff", { staffNumber, givenName: "SYNTHETIC", familyName: "E2E Registrar",
    departmentId: dep.id, positionId: pos.id, hireDate: day(0), classification: "STANDARD", userRef: me }, k);
  if (!ok(c.status)) return { status: `BLOCKED POST /api/hr/proxy/staff ${c.status} ${brief(c.json)}`, departmentId: dep.id };
  return { status: "created", staffId: c.json?.id, staffNumber, departmentId: dep.id };
}
/* The new record is ONBOARDING and My workday serves active staff only: the HR officer asks for ACTIVATE and another person, the HR approver,
 * decides (as deploy/synthetic/e2e/seed-demo-roster.mjs). `as(persona, page => ...)` runs a step signed in as that persona. */
async function activateRegistrarStaffRecord({ as, bff, staffNumber, officer = "hrofficer", approver = "hrapprover" }) {
  if (!staffNumber) return "BLOCKED no staff record to activate";
  const change = await as(officer, async p => {
    const s = list((await bff(p, "GET", `/api/hr/proxy/staff?q=${encodeURIComponent(staffNumber)}&page=0&size=5`)).json)
      .find(x => (x.staffNumber ?? x.staff_number) === staffNumber);
    if (!s) return { stop: "BLOCKED staff record not found" };
    if (s.status === "ACTIVE") return { stop: "exists" };
    const open = list((await bff(p, "GET", "/api/hr/proxy/changes?status=REQUESTED&size=100")).json).find(c => c.staffId === s.id && c.kind === "ACTIVATE");
    if (open) return open;
    const r = await bff(p, "POST", `/api/hr/proxy/staff/${s.id}/changes`, { expectedVersion: s.version, kind: "ACTIVATE", effectiveDate: day(0),
      reason: "SYNTHETIC-E2E reception fixture" }, stableUuid("activate", s.id, s.version));
    return ok(r.status) && r.json?.id ? r.json : { stop: `BLOCKED POST /api/hr/proxy/staff/{id}/changes ${r.status} ${brief(r.json)}` };
  });
  if (change.stop) return change.stop;
  return as(approver, async p => {
    const r = await bff(p, "POST", `/api/hr/proxy/changes/${change.id}/decision`, { expectedVersion: change.version, approve: true,
      note: "SYNTHETIC-E2E reception fixture" }, stableUuid("activate-decision", change.id));
    return ok(r.status) ? "activated" : `BLOCKED POST /api/hr/proxy/changes/{id}/decision ${r.status} ${brief(r.json)}`;
  });
}
/* One shift template, so a vacant shift can be rostered (hr Api.java POST /shift-templates; hrofficer). */
async function ensureShiftTemplate({ page, bff }) {
  const q = await bff(page, "GET", "/api/hr/proxy/shift-templates");
  const have = list(q.json)[0];
  if (q.status !== 200 || have) return { status: q.status === 200 ? "exists" : `BLOCKED GET /api/hr/proxy/shift-templates ${q.status}`, templateId: have?.id };
  const c = await bff(page, "POST", "/api/hr/proxy/shift-templates", { code: "SYNE2EDAY", startTime: "07:30", durationMinutes: 480 }, stableUuid("shift-template", "SYNE2EDAY"));
  return ok(c.status) && c.json?.id ? { status: "created", templateId: c.json.id } : { status: `BLOCKED POST /api/hr/proxy/shift-templates ${c.status} ${brief(c.json)}` };
}

/* (a) A DRAFT roster for the reception department covering the test week (hr Api.java:151 GET /rosters?departmentId&status,
 * :152 POST /rosters TimeService.RosterRequest {departmentId,periodStart,periodEnd}). Needs m24:roster_manage (hrofficer). */
async function ensureReceptionRoster({ page, bff, departmentId }) {
  if (!departmentId) return { status: "BLOCKED no reception department" };
  const q = await bff(page, "GET", `/api/hr/proxy/rosters?departmentId=${departmentId}&status=DRAFT&page=0`);
  if (q.status !== 200) return { status: `BLOCKED GET /api/hr/proxy/rosters ${q.status}` };
  const from = r => r.periodStart ?? r.period_start ?? "", to = r => r.periodEnd ?? r.period_end ?? "";
  const start = day(0), end = day(7);
  const have = list(q.json).find(r => from(r) <= day(1) && to(r) >= day(1));
  if (have) return { status: "exists", roster: have };
  const k = stableUuid("roster", departmentId, start);
  const c = await bff(page, "POST", "/api/hr/proxy/rosters", { departmentId, periodStart: start, periodEnd: end }, k);
  if (!ok(c.status) || !c.json?.id) return { status: `BLOCKED POST /api/hr/proxy/rosters ${c.status} ${brief(c.json)}` };
  return { status: "created", roster: c.json };
}

/* (b) One stock catalogue entry Reception can request (StockRequestService.catalogue: M22 STOCK_ITEM, not medication, class in
 * StockClassGuard.NON_MEDICATION_CLASSES). Made with OperationsApi.java:37 POST /M22/items NewItem{recordType,fields,commandId}, which
 * needs m22:create (storekeeper, pilot-roles.catalog). Examination gloves are a medical consumable that is not a medicine; the code has no
 * consumables class, so it is GENERAL_SUPPLIES with medication=false. quantity is a number (OperationWorkflow amount_type_denied). */
const STOCK_SKU = "SYN-RCP-GLOVES";
async function ensureReceptionStockItem({ page, bff }) {
  const q = await bff(page, "GET", "/api/operations/proxy/M22/items?limit=100");
  if (q.status !== 200) return { status: `BLOCKED GET /api/operations/proxy/M22/items ${q.status}` };
  const hit = list(q.json).find(i => (i.recordType ?? i.record_type) === "STOCK_ITEM" && i.fields?.sku === STOCK_SKU);
  if (hit) return { status: "exists", itemId: hit.id };
  const commandId = stableUuid("stock-item", STOCK_SKU);
  const c = await bff(page, "POST", "/api/operations/proxy/M22/items", { recordType: "STOCK_ITEM", commandId,
    fields: { title: "SYNTHETIC examination gloves (box of 100)", sku: STOCK_SKU, unit: "box", quantity: 50,
      stockClass: "GENERAL_SUPPLIES", medication: false, description: "SYNTHETIC-E2E reception consumable" } }, commandId);
  if (!ok(c.status)) return { status: `BLOCKED POST /api/operations/proxy/M22/items ${c.status} ${brief(c.json)}` };
  return { status: "created", itemId: c.json?.id };
}

/* (c) Unread messages to the registrar, one per journey that opens one. The registrar's inbox (GET connectors/M37/inbox) is read
 * first as registrar; only the missing count is sent by the composer (POST connectors/M37/compose, m37:create, notificationcomposer).
 * The key counts the SYNTHETIC rows already present, so a retry after a lost reply reuses the same key. */
async function countUnreadSynthetic({ page, bff }) {
  const r = await bff(page, "GET", "/api/operations/proxy/connectors/M37/inbox?limit=100");
  if (r.status !== 200) return { status: r.status, unread: 0, total: 0 };
  const rows = list(r.json).filter(m => /SYNTHETIC-E2E inbox/.test(m.title || ""));
  return { status: 200, unread: rows.filter(m => m.state !== "ACKNOWLEDGED" && m.state !== "READ").length, total: rows.length };
}
async function sendUnreadMessages({ page, bff, me, need, total }) {
  const out = [];
  for (let i = 0; i < need; i++) {
    const k = stableUuid("inbox", me, total + i);
    const r = await bff(page, "POST", "/api/operations/proxy/connectors/M37/compose", { recipientRef: "staff:" + me,
      title: `SYNTHETIC-E2E inbox ${total + i}`, body: "SYNTHETIC-E2E message for reception to open.", severity: "MEDIUM", locale: "en", commandId: k }, k);
    out.push(ok(r.status) ? "sent" : `BLOCKED POST /api/operations/proxy/connectors/M37/compose ${r.status} ${brief(r.json)}`);
  }
  return out;
}

module.exports = { guardOrigin, stableUuid, ensureRegistrarStaffRecord, activateRegistrarStaffRecord, ensureShiftTemplate, ensureReceptionRoster, ensureReceptionStockItem,
  countUnreadSynthetic, sendUnreadMessages, STOCK_SKU };
