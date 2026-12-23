// SYNTHETIC-DATA ONLY. Shared helper for the reception browser tests: change one hospital setting as an administrator persona,
// prove the screen follows it, and put the setting back afterwards (try/finally in the caller; restore() never throws).
//
// Reception settings: GET|POST /api/registry/proxy/reception-settings -> clinical-core PatientRegistryHttpHandler "reception-settings"
// (ReceptionSettings.java). GET answers {version, settings:[{key,value}]}; the three point lists come back as [{code,en,fr}] and are sent back
// as "code|English|French" lines; the other values are plain strings. POST carries the WHOLE object (every field is required) plus
// commandId, expectedVersion (the version read) and reasonCode. Changing needs patient:identity-settings (ReceptionSettings.CHANGE =
// IdentityProofSettings.CHANGE), which the synthetic stack grants to persona "identityadmin" (deploy/synthetic/init/secrets.sh:535).
//
// Nursing task reopen: GET|POST /api/nursing/proxy/task-reopen-settings -> /api/v1/clinical/nursing/task-reopen-settings
// (NursingTaskReopenSettings.java). GET {allowedBy, version, ...}; POST {commandId, expectedVersion, allowedBy, reasonCode}.
// Changing needs clinical:workflow_rules: persona "hospitaldirector" with MEDICURIA_SYNTHETIC_PILOT_ROLES=1 (init/pilot-roles.catalog:160).
const { randomUUID } = require("node:crypto");

const REASON = "E2E_SYNTHETIC_CHECK";
const RECEPTION_URL = "/api/registry/proxy/reception-settings";
const REOPEN_URL = "/api/nursing/proxy/task-reopen-settings";
const RECEPTION_ADMIN = process.env.E2E_ADMIN_PERSONA || "identityadmin";
const REOPEN_ADMIN = process.env.E2E_REOPEN_ADMIN_PERSONA || "hospitaldirector";
// Setting key (GET) -> POST field.
const FIELDS = {
  "m01.reception.pointBlocks": "pointBlocks", "m01.reception.pointFloors": "pointFloors", "m01.reception.pointDepartments": "pointDepartments",
  "m01.reception.defaultRegistrationLanguage": "defaultRegistrationLanguage", "m01.reception.stockRequestsScreen": "stockRequestsScreen",
  "m01.reception.frenchWording": "frenchWording", "m01.reception.unsavedChangesWarning": "unsavedChangesWarning",
  "m01.facility.displayLocaleFr": "displayLocaleFr", "m01.facility.displayLocaleEn": "displayLocaleEn",
  // V1156: what each reception page shows, the task defaults, the records office role, the slip sentence, the day plan and the installation type.
  "m01.reception.noAnswerButton": "noAnswerButton", "m01.reception.panelVisitType": "panelVisitType", "m01.reception.emergencyMark": "emergencyMark",
  "m01.reception.reviewQuestionRow": "reviewQuestionRow", "m01.reception.phonePointPicker": "phonePointPicker", "m01.reception.teamView": "teamView",
  "m01.reception.consentRemindersOnTasks": "consentRemindersOnTasks", "m01.reception.defaultTaskWard": "defaultTaskWard", "m01.reception.defaultTaskKind": "defaultTaskKind",
  "m01.reception.recordsOfficeRole": "recordsOfficeRole", "m01.reception.appointmentPreparationFr": "appointmentPreparationFr",
  "m01.reception.appointmentPreparationEn": "appointmentPreparationEn", "m01.reception.dayPlan": "dayPlan", "m01.reception.workdayGateScan": "workdayGateScan",
  "m01.facility.installationType": "installationType",
  "m01.reception.identityDocumentType": "identityDocumentType", // V1215
};
const asText = v => Array.isArray(v) ? v.map(x => typeof x === "string" ? x : [x.code, x.en ?? x.code, x.fr ?? x.en ?? x.code].join("|")).join("\n") : v;

async function call(page, method, url, body) {
  return page.evaluate(async ([m, u, b]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=").slice(1).join("=");
    const headers = { accept: "application/json", "x-synq-ops-csrf": csrf };
    if (b) { headers["Content-Type"] = "application/json"; headers["Idempotency-Key"] = b.commandId; }
    const r = await fetch(u, { method: m, cache: "no-store", headers, body: b ? JSON.stringify(b) : undefined });
    let json = null; try { json = await r.json(); } catch { json = null; }
    return { status: r.status, json };
  }, [method, url, body || null]);
}

/** Current reception settings as POST fields ({pointBlocks:"A|Block A|Bloc A\n...", unsavedChangesWarning:"OFF", ...}) and the version. */
async function readReception(page) {
  const r = await call(page, "GET", RECEPTION_URL);
  if (r.status !== 200) return { ok: false, status: r.status };
  const fields = {};
  for (const s of r.json?.settings || []) if (FIELDS[s.key]) fields[FIELDS[s.key]] = asText(s.value);
  return { ok: true, version: Number(r.json?.version ?? 0), fields };
}
/** Sends the whole object with `changes` laid over the current values. */
async function writeReception(page, changes) {
  const cur = await readReception(page);
  if (!cur.ok) return { status: cur.status, json: null };
  const body = { commandId: randomUUID(), expectedVersion: cur.version, ...cur.fields, ...changes, reasonCode: REASON };
  return call(page, "POST", RECEPTION_URL, body);
}

/**
 * Opens an admin context, sets `changes` and returns {restore()}. restore() writes the values read before the change back and never throws
 * (it returns a warning string when it could not). Throws `Blocked` (from drawn-module-nav) when the admin cannot read or change the setting.
 */
async function withReceptionSettings({ browser, signIn, changes, Blocked }) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  try {
    await signIn(page, RECEPTION_ADMIN);
    const before = await readReception(page);
    if (!before.ok) throw new Blocked(`${RECEPTION_ADMIN} cannot read reception settings (${before.status})`);
    const original = {}; for (const k of Object.keys(changes)) original[k] = before.fields[k];
    const r = await writeReception(page, changes);
    if (![200, 201].includes(r.status)) throw new Blocked(`${RECEPTION_ADMIN} could not set ${JSON.stringify(changes)}: ${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
    return {
      original,
      async restore() {
        try {
          const back = await writeReception(page, original);
          return [200, 201].includes(back.status) ? null : `WARNING: reception settings ${Object.keys(original).join(",")} not restored (${back.status}); restore to ${JSON.stringify(original)}`;
        } catch (e) { return `WARNING: reception settings not restored: ${e.message}`; }
        finally { await ctx.close().catch(() => {}); }
      },
    };
  } catch (e) { await ctx.close().catch(() => {}); throw e; }
}

/** Same pattern for the nursing task reopen setting (OUTCOME_AUTHOR_OR_SUPERVISOR | OUTCOME_AUTHOR_ONLY | SUPERVISOR_ONLY | DISABLED). */
async function withTaskReopen({ browser, signIn, allowedBy, Blocked }) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const put = async v => {
    const cur = await call(page, "GET", REOPEN_URL);
    if (cur.status !== 200) return cur;
    const body = { commandId: randomUUID(), expectedVersion: Number(cur.json?.version ?? 0), allowedBy: v, reasonCode: REASON };
    return call(page, "POST", REOPEN_URL, body);
  };
  try {
    await signIn(page, REOPEN_ADMIN);
    const cur = await call(page, "GET", REOPEN_URL);
    if (cur.status !== 200) throw new Blocked(`${REOPEN_ADMIN} cannot read task-reopen-settings through the BFF (${cur.status})`);
    const original = cur.json?.allowedBy || "OUTCOME_AUTHOR_OR_SUPERVISOR";
    const r = await put(allowedBy);
    if (![200, 201].includes(r.status)) throw new Blocked(`${REOPEN_ADMIN} could not set allowedBy=${allowedBy}: ${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
    return {
      original,
      async restore() {
        try { const b = await put(original); return [200, 201].includes(b.status) ? null : `WARNING: task reopen setting not restored (${b.status}); restore to ${original}`; }
        catch (e) { return `WARNING: task reopen setting not restored: ${e.message}`; }
        finally { await ctx.close().catch(() => {}); }
      },
    };
  } catch (e) { await ctx.close().catch(() => {}); throw e; }
}

/**
 * Clinical workflow rule (GET|POST /api/hospital-settings/proxy/workflow-rules; WorkflowRulesHttpHandler: POST {key, commandId, enabled,
 * reasonCode, version}; clinical:workflow_rules, persona "hospitaldirector" with MEDICURIA_SYNTHETIC_PILOT_ROLES=1). Same pattern:
 * sets `enabled`, returns {original, restore()}; restore() never throws. Throws `Blocked` when the admin cannot read or change the rule.
 */
const RULES_URL = "/api/hospital-settings/proxy/workflow-rules";
async function withWorkflowRule({ browser, signIn, key, enabled, Blocked }) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const read = async () => { const r = await call(page, "GET", RULES_URL); return { status: r.status, rule: (r.json?.rules || []).find(x => x.key === key) }; };
  const put = async v => {
    const cur = await read();
    if (cur.status !== 200 || !cur.rule) return { status: cur.status, json: null };
    return call(page, "POST", RULES_URL, { key, commandId: randomUUID(), enabled: v, reasonCode: REASON, version: Number(cur.rule.version ?? 0) });
  };
  try {
    await signIn(page, REOPEN_ADMIN);
    const before = await read();
    if (before.status !== 200 || !before.rule) throw new Blocked(`${REOPEN_ADMIN} cannot read workflow rule ${key} (${before.status})`);
    const original = before.rule.enabled === true;
    const r = await put(enabled);
    if (![200, 201].includes(r.status)) throw new Blocked(`${REOPEN_ADMIN} could not set ${key}=${enabled}: ${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
    return {
      original,
      async restore() {
        try { const b = await put(original); return [200, 201].includes(b.status) ? null : `WARNING: workflow rule ${key} not restored (${b.status}); restore to ${original}`; }
        catch (e) { return `WARNING: workflow rule ${key} not restored: ${e.message}`; }
        finally { await ctx.close().catch(() => {}); }
      },
    };
  } catch (e) { await ctx.close().catch(() => {}); throw e; }
}

// Leaves a reception form by the given click and, when the shared "unsaved changes" dialog asks, answers "stay".
// null: nothing was asked. Otherwise the question, and whether html carried [data-reception-unsaved-dialog] while it was shown.
async function leaveAndStay(page, lang, leave) {
  await leave();
  const words = lang === "fr" ? "Des modifications ne sont pas enregistrées. Quitter quand même ?" : "You have unsaved changes. Leave anyway?";
  const dialog = page.locator("dialog[open]").filter({ hasText: words });
  if (!(await dialog.waitFor({ timeout: 3000 }).then(() => true, () => false))) return null;
  const marked = await page.evaluate(() => document.documentElement.hasAttribute("data-reception-unsaved-dialog"));
  await dialog.getByRole("button", { name: lang === "fr" ? "Continuer la saisie" : "Keep editing", exact: true }).click();
  await dialog.waitFor({ state: "detached", timeout: 5000 });
  return { message: words, marked };
}

module.exports = { leaveAndStay, withReceptionSettings, withTaskReopen, withWorkflowRule, readReception, writeReception, RECEPTION_ADMIN, REOPEN_ADMIN, REASON };
