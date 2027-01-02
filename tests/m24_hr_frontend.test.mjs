// M24 frontend verification: dictionaries, proxy allow-list, money handling and static UX rules.
// Run: node --test tests/m24_hr_frontend.test.mjs   (Node 22.18+ strips TypeScript types natively)
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "apps/web");
const imp = p => import(pathToFileURL(join(web, p)).href);
const i18n = await imp("lib/hr/i18n.ts");
const policy = await imp("lib/hr/proxy-policy.ts");
const client = await imp("lib/hr/client.ts");
const read = p => readFileSync(join(web, p), "utf8");
const U = "123e4567-e89b-42d3-a456-426614174000";
const javaDir = join(root, "services/hr-payroll-core/src/main/java/org/medicuria/hr");

test("gate scanner accepts typed local QR codes and restricts badge lifecycle routes",async()=>{
 const {scanType,witness}=await imp("lib/hr/gate-witness.ts");
 const badge="Medicuria:BADGE:1:"+U,gate="Medicuria:GATE:1:"+U;
 assert.equal(scanType(badge),"BADGE");assert.equal(scanType(gate),"GATE");
 for(const value of [U,"https://hospital.example/"+U,badge+"?employee=x",badge.replace(":1:",":2:"),gate.toUpperCase()])assert.equal(scanType(value),null);
 for(const route of ["gate/intent","gate/punch","staff/"+U+"/badge","staff/"+U+"/badge/revoke"]){
  assert.ok(policy.isAllowed("POST",route));assert.ok(!policy.isAllowed("GET",route));
  assert.equal(policy.safeQuery(new URLSearchParams({staffId:U}),route),null);
 }
 assert.ok(policy.isAllowed("GET","gate/access"));assert.ok(!policy.isAllowed("POST","gate/access"));
 await assert.rejects(witness("https://gate.example","attest","a".repeat(64),badge));
 await assert.rejects(witness("http://gate.example","attest","a".repeat(64),gate));
 await assert.rejects(witness("https://gate.example/extra","attest","a".repeat(64),gate));
});

test("a certificate-bearing scan rejects the workforce cookie host even on another port",async t=>{
 const {witness}=await imp("lib/hr/gate-witness.ts");
 const previous=Object.getOwnPropertyDescriptor(globalThis,"window");
 Object.defineProperty(globalThis,"window",{value:{location:new URL("https://staff.example:8443")},configurable:true});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,"window",previous);else delete globalThis.window;});
 const fetch=t.mock.method(globalThis,"fetch",async()=>new Response("terminal-proof"));
 await assert.rejects(witness("https://staff.example:9443","attest","a".repeat(64)),/invalid_gate_site/);
 assert.equal(fetch.mock.callCount(),0);
 assert.equal(await witness("https://gate.example:9443","attest","a".repeat(64)),"terminal-proof");
 assert.equal(fetch.mock.calls[0].arguments[1].credentials,"include");
});

test("English and French dictionaries define exactly the same keys with matching placeholders", () => {
 const en = Object.keys(i18n.dictionaries.en).sort(), fr = Object.keys(i18n.dictionaries.fr).sort();
 assert.deepEqual(fr, en);
 const ph = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
 for (const k of en) {
  assert.ok(i18n.dictionaries.en[k].trim() && i18n.dictionaries.fr[k].trim(), `empty ${k}`);
  assert.equal(ph(i18n.dictionaries.fr[k]), ph(i18n.dictionaries.en[k]), `placeholder mismatch ${k}`);
 }
 assert.notEqual(i18n.dictionaries.fr["nav.roster"], i18n.dictionaries.en["nav.roster"]);
});

test("every translation key used by a component exists", () => {
 const keys = new Set(Object.keys(i18n.dictionaries.en));
 const dir = join(web, "components/hr");
 for (const f of readdirSync(dir).filter(x => x.endsWith(".tsx"))) {
  const src = readFileSync(join(dir, f), "utf8");
  for (const m of src.matchAll(/\bt\("([\w.]+)"/g)) assert.ok(keys.has(m[1]), `${f}: unknown key ${m[1]}`);
  for (const m of src.matchAll(/(?:title|intro|message)="([\w.]+)"/g)) if (m[1].includes(".")) assert.ok(keys.has(m[1]), `${f}: unknown key ${m[1]}`);
  for (const m of src.matchAll(/\bkey:"((?:nav|hub)\.[\w.]+)"/g)) assert.ok(keys.has(m[1]), `${f}: key ${m[1]}`);
 }
});

test("server error codes users can hit have specific, translated messages", () => {
 const codes = new Set();
 for (const f of ["StaffService", "TimeService", "PayrollService", "Platform", "domain/Domain"])
  for (const m of readFileSync(join(javaDir, `${f}.java`), "utf8").matchAll(/"([a-z]+(?:_[a-z]+)+)"/g)) codes.add(m[1]);
 const must = ["permission_denied", "approver_must_be_independent", "reviewer_must_be_independent", "decider_must_be_independent", "confirmer_must_be_independent", "stale_version",
  "invalid_transition", "duplicate_record", "effective_date_conflict", "reason_required", "period_locked", "run_already_live", "attendance_overlap", "rules_not_approved", "negative_net", "evidence_mismatch",
  "payment_exists", "reversal_requires_correction", "roster_conflict", "rest_violation", "coverage_gap", "insufficient_leave", "invalid_rule_set", "invalid_account", "reconciliation_incomplete"];
 for (const c of must) { assert.ok(codes.has(c) || c === "reconciliation_incomplete" || c === "invalid_rule_set", `server no longer emits ${c}`); assert.notEqual(i18n.errorKey(c), "err.generic", c); }
 assert.equal(i18n.errorKey("brand_new_code"), "err.generic");
 assert.equal(i18n.safetyLabel("en", "NO_ACCOUNT:S1"), "No payment account (S1)");
 assert.equal(i18n.translate("fr", "common.page", {page: 2, pages: 5}), "Page 2 sur 5");
 assert.equal(i18n.detectLang(null, "fr-CM"), "fr");
});

test("proxy allow-list admits only documented browser routes", () => {
 assert.equal(policy.isAllowed("GET","me/workday"),true);
 assert.equal(policy.isAllowed("POST","me/workday"),false);
 assert.equal(policy.safeQuery(new URLSearchParams({staffId:U}),"me/workday"),null);
 assert.equal(policy.safeQuery(new URLSearchParams("date=2026-11-09&date=2026-11-10"),"me/workday"),null);
 assert.equal(policy.safeQuery(new URLSearchParams("date=2026-11-09"),"me/workday").get("date"),"2026-11-09");
 for (const p of ["organisation", "staff", `staff/${U}`, "changes", "shift-templates", "rosters", `rosters/${U}`, `rosters/${U}/check`, "attendance", "attendance/overlaps", "leave-requests", `leave-balances/${U}`,
  "leave-policy", "rule-sets", "periods", `periods/${U}/adjustments`, "runs", `runs/${U}`, `runs/${U}/payments`, `runs/${U}/reconciliation`]) assert.ok(policy.isAllowed("GET", p), p);
 for (const p of ["departments", "positions", "staff", `staff/${U}/changes`, `changes/${U}/decision`, "changes/apply-due", `staff/${U}/contracts`, `contracts/${U}/decision`, `staff/${U}/payment-account`,
  "shift-templates", "coverage", "rosters", `rosters/${U}/shifts`, `shifts/${U}/remove`, `shifts/${U}/overtime-authorization`, `rosters/${U}/submit`, `rosters/${U}/review`, `rosters/${U}/revise`,
  "attendance", "attendance/import", `attendance/${U}/dispute`, `attendance/${U}/correction`, `attendance/${U}/decision`, "leave-requests", `leave-requests/${U}/decision`, "leave-types", "holidays",
  "rule-sets", `rule-sets/${U}/decision`, "periods", `periods/${U}/runs`, "adjustments", `adjustments/${U}/decision`, `runs/${U}/submit`, `runs/${U}/decision`, `runs/${U}/reversal`,
  `runs/${U}/export`, `runs/${U}/payments`, `runs/${U}/reconcile`, `payments/${U}/confirmation`]) assert.ok(policy.isAllowed("POST", p), p);
 for (const p of ["../x", "actuator/health", `runs/${U}/delete`, "runs/not-a-uuid/decision", `payments/${U}/confirm`, `staff/${U}/salary`]) assert.ok(!policy.isAllowed("POST", p) && !policy.isAllowed("GET", p), p);
 assert.ok(!policy.isAllowed("PUT", "staff") && !policy.isAllowed("DELETE", `staff/${U}`));
 assert.ok(!policy.isAllowed("GET", `runs/${U}/decision`), "mutations are not readable");
 assert.ok(!policy.isSafeSegments(["a", ".."]) && !policy.isSafeSegments(["a%2fb"]) && !policy.isSafeSegments([]));
 assert.ok(policy.safeQuery(new URLSearchParams("q=a&page=0&size=25&departmentId=" + U)));
 assert.equal(policy.safeQuery(new URLSearchParams("cell=x")), null);
 assert.equal(policy.safeQuery(new URLSearchParams("facility=x")), null);
});

test("money is handled as exact decimal strings, never as numbers", () => {
 const {validMoney, showMoney} = client;
 assert.ok(validMoney("400000") && validMoney("250000.50") && validMoney("0.0001"));
 for (const bad of ["", "1e3", "-5", "1,000", "12.12345", "0x10", " ", "NaN", "9".repeat(16)]) assert.ok(!validMoney(bad), bad);
 assert.equal(showMoney("1234567", "en"), "1\u202f234\u202f567");
 assert.equal(showMoney("1234567.5000", "en"), "1\u202f234\u202f567.5");
 assert.equal(showMoney("1234567.0000", "en"), "1\u202f234\u202f567");
 assert.equal(showMoney("0.1000", "fr"), "0,1");
 assert.equal(showMoney("12345.67", "fr").replace(/\s/g, " "), "12 345,67".replace(/\s/g, " "));
 assert.equal(showMoney(null, "en"), "—");
 // no component converts money with Number(), parseFloat() or toFixed()
 for (const f of readdirSync(join(web, "components/hr")).filter(x => x.endsWith(".tsx"))) {
  const src = readFileSync(join(web, "components/hr", f), "utf8");
  assert.ok(!/parseFloat|\.toFixed\(|Number\((?:ct|af|conf|l\.|run|x\.)(?:[\w.]*(?:base|amount|gross|net|total))/i.test(src), `${f}: money conversion`);
 }
 assert.equal(client.parseJsonObject("{").problem, "invalid_json");
 assert.equal(client.parseJsonObject("[]").problem, "not_an_object");
 assert.deepEqual([401, 403, 404, 409, 422, 500].map(client.classify), ["unauthorized", "forbidden", "notfound", "conflict", "invalid", "unavailable"]);
});

test("client call() never throws and sends idempotency + CSRF on writes", async () => {
 const realFetch = globalThis.fetch, realNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
 try {
  Object.defineProperty(globalThis, "navigator", {value: {onLine: false}, configurable: true});
  assert.equal((await client.call("GET", "runs")).kind, "offline");
  Object.defineProperty(globalThis, "navigator", {value: {onLine: true}, configurable: true});
  let seen;
  globalThis.fetch = async (url, init) => { seen = {url, init}; return new Response(JSON.stringify({error: "period_locked", details: []}), {status: 409}); };
  const r = await client.call("POST", `periods/${U}/runs`, {body: {}, key: U});
  assert.equal(r.kind, "conflict"); assert.equal(r.code, "period_locked");
  assert.equal(seen.init.headers["Idempotency-Key"], U); assert.equal(seen.init.credentials, "same-origin");
  assert.match(String(seen.url), /^\/api\/hr\/proxy\/periods\//);
  globalThis.fetch = async () => { throw new TypeError("net"); };
  assert.equal((await client.call("GET", "runs")).kind, "unavailable");
 } finally {
  globalThis.fetch = realFetch;
  if (realNav) Object.defineProperty(globalThis, "navigator", realNav); else delete globalThis.navigator;
 }
});

test("the six canonical routes, hub and guarded proxy exist", () => {
 const canonical = read("app/workforce/clinical/[screenId]/page.tsx");
 for (const [index, [dir, comp]] of [["directory", "Directory"], ["employment", "Employment"], ["roster", "Roster"], ["attendance", "Attendance"], ["preparation", "Preparation"], ["approval", "Approval"]].entries()) {
  const screenId = `M24-S0${index + 1}`;
  const page = `app/workforce/hr/${dir}/page.tsx`;
  assert.ok(existsSync(join(web, page)), page);
  // The approvals address sends the director to their own page and everybody else to this screen.
  assert.ok(read(dir === "approval" ? "app/workforce/hr/decisions-address.ts" : page).includes(`screenPath("${screenId}")`));
  if (dir === "approval") assert.match(read(page), /return decisionsAddress\(\)/);
  else assert.ok(read(page).includes(`redirect(screenPath("${screenId}"))`));
  assert.match(canonical, new RegExp(`"${screenId}"\\s*:\\s*${comp}\\b`));
  assert.ok(existsSync(join(web, `components/hr/${comp}.tsx`)));
 }
 assert.ok(existsSync(join(web, "app/workforce/hr/page.tsx")));
 const proxy = read("app/api/hr/proxy/[...segments]/route.ts");
 for (const needle of ["isAllowed", "opsCheckCsrf", "opsCheckOrigin", "Idempotency-Key", 'redirect:"error"', "no-store", "MEDICURIA_HR_API_ORIGIN", "/api/v1/hr/"]) assert.ok(proxy.includes(needle), needle);
});

test("static UX rules (flat, tokens only, no clipping, shell-owned page padding)", () => {
 for (const file of ["components/hr/hr.module.css", "components/hr/gate.module.css"]) {
  const css = read(file);
  assert.ok(!/box-shadow|text-shadow|drop-shadow|gradient|transform:\s*scale|margin:\s*-/.test(css), file);
  assert.ok(!/overflow:\s*hidden/.test(css) && !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(css), `${file}: literal colour`);
  assert.deepEqual([...css.matchAll(/\b(\d+)px/g)].map(m => m[1]).filter(n => n !== "1" && n !== "2" && n !== "720"), [], `${file}: pixel sizes`);
  assert.ok(!/min-height:\s*100vh|max-width:\s*1440/.test(css), `${file}: the shell owns the page frame`);
 }
 const css = read("components/hr/hr.module.css");
 assert.ok(/prefers-reduced-motion/.test(css) && /minmax\(0,1fr\)/.test(css) && /@media\(max-width:720px\)/.test(css));
 const ui = read("components/hr/ui.tsx");
 assert.ok(ui.includes("className={`button-${tone}`}") && ui.includes("<StateMessage") && ui.includes("useConfirmDialog(lang)"));
});

test("every control is wired or disabled with a visible reason; no dead links", () => {
 const dir = join(web, "components/hr");
 for (const f of readdirSync(dir).filter(x => x.endsWith(".tsx"))) {
  const src = readFileSync(join(dir, f), "utf8");
  assert.ok(!/href="#"|onClick=\{\(\)=>\{\}\}|onClick=\{undefined\}/.test(src), `${f}: dead control`);
  for (const m of src.matchAll(/<button\b[^>]*>/g)) {
   if(m[0].includes('type="submit"')){
    const before=src.slice(0,m.index);
    const form=before.lastIndexOf("<form ");
    assert.ok(form>before.lastIndexOf("</form>")&&before.slice(form).includes("onSubmit="), `${f}: submit without form handler`);
    continue;
   }
   assert.match(m[0], /type="button"|type=\{/, `${f}: button without type`);
   if (!/role="tab"/.test(m[0]) && !/aria-pressed/.test(m[0]) && f !== "ui.tsx") assert.match(m[0], /onClick=/, `${f}: button without handler: ${m[0].slice(0, 80)}`);
  }
  for (const m of src.matchAll(/<ActionButton\b[^>]*?\/?>/gs)) assert.match(m[0], /onClick=/, `${f}: ActionButton without handler`);
 }
 const ui = read("components/hr/ui.tsx");
 assert.ok(/aria-describedby=\{why\?id:undefined\}/.test(ui) && /disabled=\{!!why\|\|busy\}/.test(ui));
 assert.ok(/role="alert"/.test(ui) && /role="status"/.test(ui) && /dashboards\/kit\/Form/.test(ui) && /htmlFor=\{id\}/.test(read("components/dashboards/kit/Form.tsx")));
});

test("S06 shows authorizations and plain variance in EN and FR, with no tolerance or threshold wording and a dynamic key that always resolves", () => {
 const src = read("components/hr/pay/Runs.tsx"); // the run page of the drawn payroll kit shows the authorizations and variance
 for (const k of ["pa.auth.title", "pa.auth.preparedBy", "pa.auth.submittedBy", "pa.auth.decidedBy", "pa.var.title", "pa.var.none", "pa.var.currencyChanged", "pa.var.truncated"])
  assert.ok(src.includes(`t("${k}")`), `Approval.tsx must render ${k}`);
 for (const kind of ["NEW", "DROPPED", "CHANGED"]) for (const l of ["en", "fr"]) assert.ok(i18n.dictionaries[l][`pa.var.${kind}`], `pa.var.${kind} ${l}`);
 assert.ok(/pa\.var\."\+v\.kind/.test(src), "variance rows use the closed server kinds");
 assert.match(i18n.dictionaries.en["pa.var.intro"], /No tolerance/);
 assert.match(i18n.dictionaries.fr["pa.var.intro"], /Aucune tolérance/);
 assert.ok(!/threshold|seuil|tolerance:\s*\d/i.test(src), "no invented variance threshold in the screen");
 assert.match(i18n.dictionaries.en["pa.mustDiffer"], /prepared or submitted/);
});

test("the employment record is opened on its canonical address with the staff id (the legacy redirect drops the query string)", () => {
 // Updated 2026-12-22: the staff list opens the full staff file, and the link to the employment record is in that file.
 const src = read("components/hr/people/StaffFile.tsx");
 assert.ok(!src.includes("/workforce/hr/employment?"), "must not link through the legacy redirect, which discards ?staffId=");
 assert.equal((src.match(/\$\{screenPath\("M24-S02"\)\}\?staffId=\$\{s\.id\}/g) ?? []).length, 1, "written once");
 assert.match(read("app/workforce/hr/employment/page.tsx"), /redirect\(screenPath\("M24-S02"\)\)/);
 assert.match(read("components/hr/Employment.tsx"), /get\("staffId"\)/);
});

test("payment-account change routes are allow-listed (list and independent decision) and the vault token is only ever sent, never listed", () => {
 assert.ok(policy.isAllowed("GET", "payment-account-changes"));
 assert.ok(policy.isAllowed("POST", `payment-account-changes/${U}/decision`));
 assert.ok(!policy.isAllowed("POST", "payment-account-changes"));
 assert.ok(!policy.isAllowed("GET", `payment-account-changes/${U}/decision`));
 const src = read("components/hr/Employment.tsx");
 assert.ok(!/c\.accountToken/.test(src), "history shows masks only");
 for (const k of ["emp.accountRequested", "emp.accountHistory", "enum.acct.REQUESTED"]) for (const l of ["en", "fr"]) assert.ok(i18n.dictionaries[l][k], `${k} ${l}`);
});

test("HR screens take their title from the menu and repeat no navigation of their own", () => {
 const src = read("components/hr/ui.tsx");
 assert.match(src, /<h1 id="hr-heading">\{screenLabel\(screen,lang\)\}<\/h1>/);
 assert.equal((src.match(/<h1\b/g) ?? []).length, 1);
 assert.ok(!/<nav\b|aria-current|<Link\b|className=\{styles\.skip\}/.test(src), "the shell owns the menu, the skip link and the current-page mark");
 assert.ok(!existsSync(join(web, "components/hr/Hub.tsx")), "there is no second HR landing page");
 assert.match(read("app/workforce/hr/page.tsx"), /redirect\(screenPath\("M24-S01"\)\)/);
 for (const [file, id] of [["Directory", "M24-S01"], ["Employment", "M24-S02"], ["Roster", "M24-S03"], ["Attendance", "M24-S04"], ["Preparation", "M24-S05"], ["Approval", "M24-S06"]])
  assert.ok(read(`components/hr/${file}.tsx`).includes(`<HrFrame screen="${id}"`), file);
 for (const f of readdirSync(join(web, "components/hr")).filter(x => x.endsWith(".tsx")))
  assert.ok(!/\.slice\(0,\s*8\)/.test(read(`components/hr/${f}`)), `${f}: people are shown by name, never an identifier fragment`);
});

test("a list refused to a job is left out of its area, unless the person can send an entry; and an action a job may not do is not offered", () => {
 const hub = read("components/hr/people/Hub.tsx");
 assert.doesNotMatch(hub, /cannot read this list/);
 assert.match(hub, /refused=rows\.phase==="failed"&&rows\.failure\?\.kind==="forbidden",gone=refused&&!creates;/);
 assert.match(hub, /if\(gone\)return null;/);
 assert.match(hub, /return !need\|\|mayRead\(need\)\|\|creates\(c\);/);
 assert.match(hub, /No list of this area is open to your job\./);
 assert.match(hub, /rows\.phase==="failed"\?failed:/);
 assert.match(read("components/hr/Employment.tsx"), /const may=\(right:string\)=>caps\.phase!=="loading"&&caps\.can\(right\)!==false;[\s\S]*may\(M24\.staffApprove\)&&<div className=\{styles\.actions\}><ActionButton need=\{M24\.staffApprove\} icon=\{CalendarCheck\}/);
});

test("the staff list opens the full staff file, and the file leads to the employment record", () => {
 const dir = read("components/hr/Directory.tsx"), file = read("components/hr/people/StaffFile.tsx");
 assert.match(dir, /href=\{HR_PATH\.file\(r\.id\)\}><FolderOpen aria-hidden="true"\/><span>\{t\("dir\.file"\)\}/);
 assert.match(file, /t\("Employment record","Dossier d’emploi"\)\} icon=\{FolderOpen\} href=\{`\$\{screenPath\("M24-S02"\)\}\?staffId=\$\{s\.id\}`\}/);
 for (const l of ["en", "fr"]) assert.ok(i18n.dictionaries[l]["dir.file"], l);
});

test("a part of the staff file kept from a job is said in words, not as a service that failed", () => {
 const file = read("components/hr/people/StaffFile.tsx");
 assert.ok(file.includes('if(d.phase==="failed"&&refused(d.failure))return'), "each list of the file");
 assert.ok(file.includes("your job does not show this list.") && file.includes("votre poste n’affiche pas cette liste."));
 assert.ok(!file.includes("Attendance records are not shown: not allowed for your role or not answered."));
 assert.ok(file.includes('seesAttendance||own?["attendance","absences"]:["absences"]'), "attendance is not said twice");
});

test("nobody approves their own pay: the line is held out on the server, in the database and on the pages (V1546)",()=>{
 const java=readFileSync(join(javaDir,"PayrollService.java"),"utf8"),sql=readFileSync(join(root,"services/hr-payroll-core/db/migration/V1546__m24_own_pay_held_out.sql"),"utf8");
 assert.match(java,/status='APPROVED',held_staff_id=\?/);
 assert.match(java,/public Reply approveHeldPay\([\s\S]*?Violation\("decider_is_subject"\)[\s\S]*?Violation\("approver_must_be_independent"\)[\s\S]*?db\.audit\(/);
 assert.match(sql,/BEFORE UPDATE ON medicuria_hr\.payroll_runs/);assert.match(sql,/BEFORE INSERT ON medicuria_hr\.payment_instructions/);
 // A payslip list never shows pay that is still waiting: the person's own list and the staff file.
 for(const f of ["PayrollService.java","StaffFileReads.java"])assert.match(readFileSync(join(javaDir,f),"utf8"),/r\.held_staff_id IS DISTINCT FROM l\.staff_id OR r\.held_approved_by IS NOT NULL/);
 const run=read("components/hr/pay/Runs.tsx");
 assert.ok(run.includes('"held-pay/approval"')&&run.includes('t("run.paysMe")')&&run.includes("r.heldPayIsMine===true"));
 assert.ok(read("components/hr/pay/PayApprovals.tsx").includes("r.heldPayWaiting===true"));
});
test("the roster page offers its forms only to those who make rosters, and says a refusal once",()=>{
 const src=read("components/hr/Roster.tsx");
 assert.match(src,/const makes=caps\.phase!=="loading"&&caps\.can\(M24\.rosterManage\)!==false;/);
 for(const k of ["ro.addShift"])assert.match(src,new RegExp('\\{makes&&<form [^\\n]*\\r?\\n\\s*<h3>\\{t\\("'+k.replace(".","\\.")+'"\\)\\}</h3>'),k);
 // The three forms of the page open in front of the lists from the page head (28 December): still offered only to those who make rosters.
 for(const k of ["new","addTemplate","coverage"]){
  assert.ok(src.includes('<InFrontDialog open={makes&&form==="'+k+'"}'),k);
  assert.ok(src.includes('{makes&&<button type="button" className="button-'+(k==="new"?"primary":"secondary")+' b" aria-haspopup="dialog" onClick={()=>{setFailure(null);setForm("'+k+'");}}>'),k);
 }
 assert.match(src,/list\.failure\?\.status===403\)return /);
 assert.match(src,/useMayRead\("hrRosters"\);if\(!may\)return null;/);
});
