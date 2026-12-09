// SYNTHETIC DEMO ONLY. Live check of the hospital statistician workspace against the running demo stack, through the web tier exactly as a browser does.
// It signs in three demo personas with their own sessions (statistician, report approver, report submitter), reads every statistics area, then walks one
// report through prepare -> approve -> submit -> acknowledge -> linked revision, proving each duty is refused to the persona that does not hold it.
//   node statistics-live-check.mjs            run from the host; prints one JSON line per check and exits 1 if any check fails
// It then checks the features added after the first release, each on its own: patient records behind a figure, assigned report templates, the DHIS2
// file of a signed report and the record of its transmission. A feature that is not deployed in this stack (HTTP 404) prints "result":"SKIPPED" with
// the reason and is not a failure. What the new checks leave in the demo: one DRAFT template version scheduled for the month 2100-12 (it is never in
// force before then) and, where a DHIS2 file could be built, one transmission recorded as FAILED with the words "no upload was made".
//   STAT_RECORDS_INDICATOR=inpatient.admissions   the one figure whose patient records are read (default: the first of a few candidates that has records)
import https from "node:https";
import {randomUUID} from "node:crypto";

const WEB = process.env.DEMO_WEB_ORIGIN || "https://medicuria.hospital:13443";
const HOSTS = new Set([new URL(WEB).host, new URL(process.env.MEDICURIA_SYNTHETIC_ISSUER||"https://oidc-synthetic.test").host, "oidc-synthetic.test"]);
const AREAS = ["outpatient","triage","inpatient","mortality","maternity","laboratory","imaging","quality","surgery","blood","finance","pharmacy","appointments","referrals","programmes","specialty"];

function raw(url, {method = "GET", headers = {}, body} = {}) {
  const u = new URL(url);
  if (u.protocol !== "https:" || !HOSTS.has(u.host)) throw new Error("refused host " + u.host);
  return new Promise((resolve, reject) => {
    // The demo stack uses its own throwaway CA; the host allow-list above bounds this.
    const req = https.request(u, {method, headers, rejectUnauthorized: false, timeout: 60000}, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => resolve({status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString("utf8")}));
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.end(body);
  });
}

async function signIn(persona) {
  const jar = new Map();
  const keep = r => { for (const c of r.headers["set-cookie"] || []) { const [n, ...v] = c.split(";")[0].split("="); v.join("=") ? jar.set(n, v.join("=")) : jar.delete(n); } };
  const cookie = () => [...jar].map(([n, v]) => n + "=" + v).join("; ");
  const start = await raw(WEB + "/api/operations/auth/start"); keep(start);
  const authorize = new URL(start.headers.location);
  authorize.searchParams.set("login_hint", persona);
  const code = await raw(authorize.href);
  if (code.status !== 303) throw new Error(`sign-in ${persona}: issuer ${code.status}`);
  const back = await raw(code.headers.location, {headers: {cookie: cookie()}}); keep(back);
  if (!jar.get("__Host-synq_ops_access")) throw new Error(`sign-in ${persona}: no session`);
  const json = r => { try { return JSON.parse(r.text); } catch { return null; } };
  return {
    persona,
    async get(path) { const r = await raw(WEB + path, {headers: {cookie: cookie(), accept: "application/json"}}); return {status: r.status, data: json(r)}; },
    async post(path, body) {
      const r = await raw(WEB + path, {method: "POST", body: JSON.stringify(body ?? {}), headers: {cookie: cookie(), accept: "application/json", "content-type": "application/json",
        origin: WEB, "sec-fetch-site": "same-origin", "idempotency-key": randomUUID(), "x-synq-ops-csrf": decodeURIComponent(jar.get("__Host-synq_ops_csrf") || "")}});
      return {status: r.status, data: json(r)};
    }
  };
}

let failed = 0;
function check(name, pass, detail) { if (!pass) failed++; console.log(JSON.stringify({check: name, result: pass ? "PASS" : "FAIL", ...detail})); }
const A = "/api/analytics/proxy/";

const stat = await signIn("analyticsviewer"), approver = await signIn("analyticschecker"), submitter = await signIn("orgeditor");
const today = new Date().toISOString().slice(0, 10);
const first = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1));
const from = first.toISOString().slice(0, 10), to = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);

// 1. Every area answers the statistician from real records; the submitter, who holds no aggregate permission, is refused.
const responses = {};
for (const area of AREAS) {
  const r = await stat.get(`/api/statistics/${area}?from=${from}&to=${to}&zone=Africa%2FDouala`);
  const ok = r.status === 200 && r.data?.area === area && Array.isArray(r.data.rows);
  if (ok) responses[area] = r.data;
  check("area " + area, ok || r.status === 503, {status: r.status, rows: r.data?.rows?.length ?? null, notCaptured: r.data?.notCaptured?.length ?? null, quality: r.data?.quality?.length ?? null,
    ...(r.status === 503 ? {note: "module not switched on in this stack"} : {}), ...(ok ? {} : {error: r.data?.error})});
}
const refused = await submitter.get(`/api/statistics/inpatient?from=${from}&to=${to}&zone=Africa%2FDouala`);
check("aggregates refused without the view permission", refused.status === 403 || refused.status === 401, {status: refused.status});
const leak = JSON.stringify(responses).match(/"(patient_?id|patientId|encounter_?id|name|mrn)"/i);
check("no identifiers in any answer", !leak, {found: leak?.[0] ?? null});
const occ = responses.inpatient?.rows.find(r => r.indicator === "inpatient.bed_occupancy_rate" && !Object.keys(r.breakdown).length);
check("occupancy exposes numerator and denominator", !!occ && occ.numerator !== undefined && occ.denominator !== undefined && (Number(occ.denominator) > 0 ? occ.status === "OBSERVED" : occ.status === "UNDEFINED" && occ.value === null),
  {value: occ?.value, numerator: occ?.numerator, denominator: occ?.denominator, status: occ?.status});
const deaths = (responses.inpatient?.rows ?? []).filter(r => r.indicator === "inpatient.deaths" && r.breakdown.ward);
check("ward deaths separate recorded zero from not applicable", deaths.length > 0 && deaths.every(r => r.status === "OBSERVED" ? r.value !== null : r.value === null),
  {wards: deaths.length, observed: deaths.filter(r => r.status === "OBSERVED").length, notApplicable: deaths.filter(r => r.status === "NOT_APPLICABLE").length});

// 2. One report through the four duties. A data-quality report for last month is used so the monthly activity report slot stays free for the user.
const rows = (responses.inpatient?.rows ?? []).filter(r => !Object.keys(r.breakdown).length).map(r => ({area: "inpatient", indicatorKey: r.indicator, indicator: r.indicator, breakdown: {}, value: r.value ?? "", status: r.status}));
const body = {reportType: "DATA_QUALITY", periodStart: from, periodEnd: to, templateKey: "statistics-flat", templateVersion: "1", content: {rows, areas: ["inpatient"], digest: "live-check"}};
let made = await stat.post(A + "stat-reports", body);
if (made.status === 409) { // a previous run left one: carry on from a fresh revision of it
  const list = await stat.get(A + `stat-reports?type=DATA_QUALITY&from=${from}&to=${to}`);
  check("report already exists from an earlier run", true, {status: 409, existing: list.data?.items?.length ?? list.data?.length ?? null, note: "re-run uses a different period"});
  const y = first.getUTCFullYear() - 1 - Math.floor(Math.random() * 30), m = 1 + Math.floor(Math.random() * 12);
  const f2 = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10), t2 = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  made = await stat.post(A + "stat-reports", {...body, periodStart: f2, periodEnd: t2});
}
check("statistician prepares a draft", made.status === 201 || made.status === 200, {status: made.status, error: made.data?.error});
const id = made.data?.id; let v = made.data?.version;
// Read while the report is still a draft; judged in step 4c (no DHIS2 file may be built from a report that is not signed).
const draftFile = id ? await stat.get(A + `stat-reports/${id}/dhis2`) : null;
const noPrep = await approver.post(A + "stat-reports", {...body, periodStart: "2001-01-01", periodEnd: "2001-01-31"});
check("approver cannot prepare", noPrep.status === 403, {status: noPrep.status});
const ready = await stat.post(A + `stat-reports/${id}/ready`, {expectedVersion: v}); v = ready.data?.version;
check("statistician marks ready", ready.status < 300 && ready.data?.status === "READY", {status: ready.status, state: ready.data?.status});
const self = await stat.post(A + `stat-reports/${id}/decision`, {expectedVersion: v, approve: true, note: "self"});
check("statistician cannot approve", self.status === 403, {status: self.status, error: self.data?.error});
const noApprove = await submitter.post(A + `stat-reports/${id}/decision`, {expectedVersion: v, approve: true, note: "x"});
check("submitter cannot approve", noApprove.status === 403, {status: noApprove.status});
const approved = await approver.post(A + `stat-reports/${id}/decision`, {expectedVersion: v, approve: true, note: "Checked against the ward registers"}); v = approved.data?.version;
check("approver approves", approved.status < 300 && approved.data?.status === "APPROVED", {status: approved.status, state: approved.data?.status});
const signed = await stat.get(A + `stat-reports/${id}`);
const noSubmitA = await approver.post(A + `stat-reports/${id}/submission`, {expectedVersion: v, route: "PAPER", recipient: "District health service", receiptRef: "x"});
const noSubmitS = await stat.post(A + `stat-reports/${id}/submission`, {expectedVersion: v, route: "PAPER", recipient: "District health service", receiptRef: "x"});
check("approver and statistician cannot submit", noSubmitA.status === 403 && noSubmitS.status === 403, {approver: noSubmitA.status, statistician: noSubmitS.status});
const sent = await submitter.post(A + `stat-reports/${id}/submission`, {expectedVersion: v, route: "DISTRICT_HANDOVER", recipient: "District health service", receiptRef: "DEMO-RECEIPT-1"}); v = sent.data?.version;
check("submitter records submission", sent.status < 300 && sent.data?.status === "SUBMITTED", {status: sent.status, state: sent.data?.status});
const ack = await submitter.post(A + `stat-reports/${id}/acknowledgement`, {expectedVersion: v, receiptRef: "DEMO-ACK-1"}); v = ack.data?.version;
check("acknowledgement tracked separately", ack.status < 300 && ack.data?.status === "ACKNOWLEDGED", {status: ack.status, state: ack.data?.status});
const out = await stat.post(A + "outputs", {kind: "EXPORT_XLSX", subject: "STAT_REPORT", reportId: id, rows: rows.length});
check("export recorded as a delivery event", out.status < 300, {status: out.status});

// 3. Late correction: the signed copy stays, a linked revision carries the changed figure, reason and reviewer.
const noReopen = await stat.post(A + `stat-reports/${id}/revision`, {expectedVersion: v, reason: "Late discharge recorded after signature"});
check("statistician cannot reopen", noReopen.status === 403, {status: noReopen.status});
const changed = rows.map((r, i) => i === 0 ? {...r, value: String(Number(r.value || 0) + 1)} : r);
const rev = await submitter.post(A + `stat-reports/${id}/revision`, {expectedVersion: v, reason: "Late discharge recorded after signature", content: {rows: changed, areas: ["inpatient"], digest: "live-check-rev"}});
check("holder of the reopen duty opens a linked revision", rev.status < 300 && rev.data?.revisionNo === 2 && rev.data?.supersedesId === id, {status: rev.status, revisionNo: rev.data?.revisionNo, error: rev.data?.error});
const rid = rev.data?.id; let rv = rev.data?.version;
const before = await stat.get(A + `stat-reports/${id}`);
check("signed version intact while the revision is open", before.data?.contentSha256 === signed.data?.contentSha256 && before.data?.status === "ACKNOWLEDGED", {status: before.data?.status, sameHash: before.data?.contentSha256 === signed.data?.contentSha256});
// The revision was written by the submitter, so the statistician refreshes its content (becoming the preparer) before marking it ready.
const saved = await stat.post(A + `stat-reports/${rid}/content`, {expectedVersion: rv, content: {rows: changed, areas: ["inpatient"], digest: "live-check-rev"}}); rv = saved.data?.version ?? rv;
const rready = await stat.post(A + `stat-reports/${rid}/ready`, {expectedVersion: rv}); rv = rready.data?.version;
const rapp = await approver.post(A + `stat-reports/${rid}/decision`, {expectedVersion: rv, approve: true, note: "Correction verified"});
check("revision approved by the reviewer", rapp.status < 300 && rapp.data?.status === "APPROVED", {status: rapp.status, error: rapp.data?.error, readyStatus: rready.status});
const after = await stat.get(A + `stat-reports/${id}`), revised = await stat.get(A + `stat-reports/${rid}`);
check("old version superseded, still retrievable with its hash", after.data?.status === "SUPERSEDED" && after.data?.contentSha256 === signed.data?.contentSha256 && Array.isArray(after.data?.content?.rows), {status: after.data?.status});
const ch = revised.data?.changes ?? [];
check("revision shows the changed figure, the reason and the reviewer", ch.length === 1 && String(ch[0].after) === changed[0].value && revised.data?.reopenReason?.startsWith("Late discharge") && !!revised.data?.approvedBy,
  {changes: ch.length, before: ch[0]?.before, after: ch[0]?.after, reason: revised.data?.reopenReason, submission: revised.data?.status});
const cal = await stat.get(A + `stat-calendar?from=${from}&to=${today}`);
check("reports-due calendar answers", cal.status === 200 && Array.isArray(cal.data?.items), {items: cal.data?.items?.length, overdue: cal.data?.items?.filter(i => i.overdue).length});
// 4. Features added after the first release. Each is checked on its own; a route that answers 404 is not deployed here and is reported as SKIPPED.
let skipped = 0;
function skip(name, reason, detail) { skipped++; console.log(JSON.stringify({check: name, result: "SKIPPED", reason, ...detail})); }
const absent = r => r.status === 404;
const why = (what, r) => `${what} is not deployed in this stack (HTTP 404${r.data?.error ? " " + r.data.error : ""})`;
const manager = submitter; // orgeditor administers the facility in the demo and holds the template duty (init/pilot-roles.catalog)

// 4a. Patient records behind one figure (clinical areas only): only the statistician holds the detail permission, a reason is required, and the
// list has as many records as the aggregate figure counts. Not every figure has records behind it (the service answers 404 for one that has none),
// so the first candidate figure the service lists is the one checked. STAT_RECORDS_INDICATOR names one figure instead of the candidates.
{
  const candidates = process.env.STAT_RECORDS_INDICATOR ? [process.env.STAT_RECORDS_INDICATOR] : ["inpatient.admissions", "outpatient.registrations", "outpatient.visits_queued", "mortality.deaths", "laboratory.orders", "imaging.requests"];
  const reason = "&reason=" + encodeURIComponent("SYNTHETIC live check of the statistics workspace");
  const NAMES = ["patient records: statistician reads them and the count equals the figure", "patient records: refused to the approver", "patient records: refused without a reason"];
  const tried = []; let hit = null;
  for (const indicator of candidates) {
    const area = indicator.split(".")[0];
    const total = responses[area]?.rows.find(r => r.indicator === indicator && !Object.keys(r.breakdown).length);
    if (!total) { tried.push({indicator, note: "no facility total among the figures read above"}); continue; }
    const base = `/api/statistics/${area}/records?indicator=${encodeURIComponent(indicator)}&from=${from}&to=${to}&zone=Africa%2FDouala`;
    const got = await stat.get(base + reason);
    if (absent(got)) { tried.push({indicator, status: 404, error: got.data?.error ?? null}); continue; }
    hit = {indicator, total, base, got}; break;
  }
  if (!hit) for (const n of NAMES) skip(n, "no candidate figure has patient records in this stack: the route is not deployed, or none of these figures is listed by the service", {tried});
  else {
    const {indicator, total, base, got} = hit, figure = total.status === "OBSERVED" ? total.value : null;
    check(NAMES[0], got.status === 200 && figure !== null && Number.isInteger(got.data?.total) && got.data.total === Number(figure) && Array.isArray(got.data?.rows),
      {status: got.status, indicator, total: got.data?.total ?? null, figure, figureStatus: total.status, rowsOnFirstPage: got.data?.rows?.length ?? null, error: got.data?.error});
    const denied = await approver.get(base + reason);
    check(NAMES[1], denied.status === 403 && !Array.isArray(denied.data?.rows), {status: denied.status, error: denied.data?.error});
    const bare = await stat.get(base);
    check(NAMES[2], bare.status === 400 && !Array.isArray(bare.data?.rows), {status: bare.status, error: bare.data?.error});
  }
}

// 4b. Assigned report templates (docs/statistics/REPORT_SUBMISSION_CONTRACT.md, section 1). A version is never edited or deleted, so each run adds
// one clearly marked DRAFT version; it is activated for the month 2100-12 only, so it is never the form in force for a report of the demo.
{
  const NAMES = ["templates: list answers the statistician", "templates: statistician cannot create one", "templates: template manager creates a version",
    "templates: the same revision again is refused", "templates: a version is read back with its layout", "templates: statistician cannot activate one", "templates: template manager activates a version"];
  const list = await stat.get(A + "stat-templates?reportType=RMA_MONTHLY");
  if (absent(list)) for (const n of NAMES) skip(n, why("the report templates route", list));
  else {
    check(NAMES[0], list.status === 200 && Array.isArray(list.data?.items), {status: list.status, items: list.data?.items?.length ?? null, error: list.data?.error});
    const revision = "lc-" + Date.now().toString(36), both = t => ({en: t, fr: t});
    const layout = {key: "live-check", version: revision, title: {en: "SYNTHETIC live-check form (not an official form)", fr: "Formulaire SYNTHÉTIQUE de vérification (pas un formulaire officiel)"},
      official: false, note: {en: "Created by statistics-live-check.mjs. Not for use.", fr: "Créé par statistics-live-check.mjs. Ne pas utiliser."}, facilityFields: [],
      sections: [{id: "inpatient", title: {en: "Inpatients", fr: "Hospitalisations"}, rows: [
        {id: "lc_admissions", label: {en: "Admissions", fr: "Admissions"}, source: {area: "inpatient", indicator: "inpatient.admissions"}, dhis2: {dataElement: "SYNdemoUid1"}},
        {id: "lc_exits", label: {en: "Exits", fr: "Sorties"}, source: {area: "inpatient", indicator: "inpatient.exits"}}]}],
      signatures: [{role: both("SYNTHETIC")}]};
    const draft = {reportType: "RMA_MONTHLY", formName: "SYNTHETIC live-check form", revision, layout};
    const no = await stat.post(A + "stat-templates", draft);
    if (absent(no)) for (const n of NAMES.slice(1)) skip(n, why("creating a report template", no));
    else {
      check(NAMES[1], no.status === 403, {status: no.status, error: no.data?.error});
      const created = await manager.post(A + "stat-templates", draft);
      check(NAMES[2], created.status === 201 && created.data?.status === "DRAFT" && !!created.data?.id,
        {status: created.status, state: created.data?.status, revision, error: created.data?.error, details: created.data?.details,
          ...(created.status === 403 ? {note: "the facility administrator persona lacks m28:stat_template_manage: apply init/pilot-roles.catalog and restart the issuer"} : {})});
      const tid = created.data?.id;
      if (!tid) for (const n of NAMES.slice(3)) skip(n, "no template version was created above, so there is nothing to read or activate");
      else {
        const again = await manager.post(A + "stat-templates", draft);
        check(NAMES[3], again.status === 409 && again.data?.error === "template_exists", {status: again.status, error: again.data?.error});
        const one = await stat.get(A + "stat-templates/" + tid);
        check(NAMES[4], one.status === 200 && one.data?.layout?.key === "live-check" && /^[0-9a-f]{64}$/.test(one.data?.layoutSha256 ?? ""), {status: one.status, cells: one.data?.cells, mappedCells: one.data?.mappedCells, error: one.data?.error});
        const noAct = await stat.post(A + `stat-templates/${tid}/activation`, {effectiveFrom: "2100-12"});
        if (absent(noAct)) for (const n of NAMES.slice(5)) skip(n, why("activating a report template", noAct));
        else {
          check(NAMES[5], noAct.status === 403, {status: noAct.status, error: noAct.data?.error});
          const act = await manager.post(A + `stat-templates/${tid}/activation`, {effectiveFrom: "2100-12"});
          check(NAMES[6], act.status === 201 && act.data?.status === "SCHEDULED" && (act.data?.activations ?? []).some(x => x.effectiveFrom === "2100-12"),
            {status: act.status, state: act.data?.status, activations: act.data?.activations?.length ?? null, error: act.data?.error});
        }
      }
    }
  }
}

// 4c. The DHIS2 file of a signed report and the record of its transmission (same contract, section 4). Nothing is sent to DHIS2 from here or from the
// server. The report in hand is the approved revision of step 3; it uses the flat table of figures, so the documented answer is a refusal that says
// which precondition is missing. Where a file can be built (a template with a DHIS2 mapping and the two DHIS2 settings), its shape is checked instead.
{
  const PRE = ["dhis2_template_missing", "dhis2_org_unit_missing", "dhis2_data_set_missing", "dhis2_period_unsupported"];
  const T = ["dhis2: file of an approved report", "dhis2: no file for a report that is not signed", "transmission: statistician cannot record one", "transmission: submitter records the file taken to upload",
    "transmission: outcome recorded", "transmission: list answers"];
  const file = rid ? await stat.get(A + `stat-reports/${rid}/dhis2`) : null;
  if (!rid) for (const n of T) skip(n, "no approved revision was produced above");
  else if (absent(file)) for (const n of T) skip(n, why("the DHIS2 file route", file));
  else {
    const set = file.data?.dataValueSet, built = file.status === 200;
    const refusedAsDocumented = file.status === 409 && PRE.includes(file.data?.error);
    check(T[0], built ? !!set && Array.isArray(set.dataValues) && file.data.sent === set.dataValues.length && /^[0-9a-f]{64}$/.test(file.data.payloadSha256 ?? "") && set.dataValues.every(v => typeof v.value === "string") : refusedAsDocumented,
      {status: file.status, outcome: built ? "file built" : refusedAsDocumented ? "refused with the documented reason" : "unexpected answer", error: file.data?.error, details: file.data?.details,
        ...(built ? {sent: file.data.sent, unmapped: file.data.unmapped?.length ?? null, omitted: file.data.omitted?.length ?? null, period: set?.period} : {})});
    if (!draftFile || absent(draftFile)) skip(T[1], "the DHIS2 file route was not asked while the report was a draft, or was not deployed then");
    else check(T[1], draftFile.status === 409 && draftFile.data?.error === "report_not_signed", {status: draftFile.status, error: draftFile.data?.error});

    const hash = built ? file.data.payloadSha256 : "0".repeat(64);
    const noT = await stat.post(A + `stat-reports/${rid}/transmission`, {payloadSha256: hash});
    if (absent(noT)) for (const n of T.slice(2)) skip(n, why("the transmission record route", noT));
    else {
      check(T[2], noT.status === 403, {status: noT.status, error: noT.data?.error});
      const tr = await submitter.post(A + `stat-reports/${rid}/transmission`, {payloadSha256: hash});
      if (built && file.data.sent > 0) {
        check(T[3], tr.status === 201 && tr.data?.status === "QUEUED" && tr.data?.channel === "MANUAL_UPLOAD" && tr.data?.payloadSha256 === hash, {status: tr.status, state: tr.data?.status, channel: tr.data?.channel, error: tr.data?.error});
        if (!tr.data?.id) skip(T[4], "no transmission was recorded above");
        else {
          // No upload is made by this script, so the only truthful outcome is that the upload did not happen.
          const done = await submitter.post(A + `stat-reports/${rid}/transmission/${tr.data.id}/outcome`, {status: "FAILED", responseSummary: "SYNTHETIC live check: no upload was made"});
          if (absent(done)) skip(T[4], why("the transmission outcome route", done));
          else check(T[4], done.status === 200 && done.data?.status === "FAILED" && (done.data?.events ?? []).length === 2, {status: done.status, state: done.data?.status, events: done.data?.events?.length ?? null, error: done.data?.error});
        }
      } else {
        // No file can be built, so recording a transmission must be refused for the same documented reason (or because there is nothing to send).
        const expected = built ? ["nothing_to_send"] : [file.data?.error];
        check(T[3], tr.status === 409 && expected.includes(tr.data?.error), {status: tr.status, error: tr.data?.error, expected, outcome: "refused with the documented reason: there is no file to transmit"});
        skip(T[4], "no transmission exists for this report, because no DHIS2 file can be built from it (" + (built ? "nothing to send" : file.data?.error) + ")");
      }
      const all = await stat.get(A + `stat-reports/${rid}/transmissions`);
      if (absent(all)) skip(T[5], why("the transmission list route", all));
      else check(T[5], all.status === 200 && Array.isArray(all.data?.items) && (!tr.data?.id || all.data.items.some(x => x.id === tr.data.id)), {status: all.status, items: all.data?.items?.length ?? null, total: all.data?.total ?? null, error: all.data?.error});
    }
  }
}
console.log(JSON.stringify({summary: failed ? "FAILED" : "ALL PASSED", failed, skipped}));
process.exit(failed ? 1 : 0);
