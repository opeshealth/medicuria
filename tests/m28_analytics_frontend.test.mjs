// M28 frontend verification: dictionaries, proxy allow-list, number formatting, honesty rules and static UX rules.
// Run: node --test tests/m28_analytics_frontend.test.mjs   (Node 22.18+ strips TypeScript types natively)
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "apps/web");
const imp = p => import(pathToFileURL(join(web, p)).href);
const i18n = await imp("lib/analytics/i18n.ts");
const policy = await imp("lib/analytics/proxy-policy.ts");
const client = await imp("lib/analytics/client.ts");
const read = p => readFileSync(join(web, p), "utf8");
const U = "123e4567-e89b-42d3-a456-426614174000";
const javaDir = join(root, "services/analytics-core/src/main/java/org/medicuria/analytics");
const compDir = join(web, "components/analytics");
const tsx = () => readdirSync(compDir).filter(x => x.endsWith(".tsx"));

test("English and French dictionaries define exactly the same keys with matching placeholders", () => {
 const en = Object.keys(i18n.dictionaries.en).sort(), fr = Object.keys(i18n.dictionaries.fr).sort();
 assert.deepEqual(fr, en);
 const ph = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
 for (const k of en) {
  assert.ok(i18n.dictionaries.en[k].trim() && i18n.dictionaries.fr[k].trim(), `empty ${k}`);
  assert.equal(ph(i18n.dictionaries.fr[k]), ph(i18n.dictionaries.en[k]), `placeholder mismatch ${k}`);
 }
 assert.notEqual(i18n.dictionaries.fr["nav.dashboard"], i18n.dictionaries.en["nav.dashboard"]);
});

test("every translation key used by a component exists", () => {
 const keys = new Set(Object.keys(i18n.dictionaries.en));
 for (const f of tsx()) {
  const src = readFileSync(join(compDir, f), "utf8");
  for (const m of src.matchAll(/\bt\("([\w.]+)"/g)) assert.ok(keys.has(m[1]), `${f}: unknown key ${m[1]}`);
  for (const m of src.matchAll(/(?:title|intro|message)="([\w.]+)"/g)) if (m[1].includes(".")) assert.ok(keys.has(m[1]), `${f}: unknown key ${m[1]}`);
  for (const m of src.matchAll(/\bkey:"((?:nav|hub)\.[\w.]+)"/g)) assert.ok(keys.has(m[1]), `${f}: key ${m[1]}`);
 }
 for (const m of read("components/analytics/Analytics.tsx").matchAll(/"(an\.\w+Title|an\.\w+Intro)"/g)) assert.ok(keys.has(m[1]), m[1]);
});

test("server error codes users can hit have specific, translated messages", () => {
 const codes = new Set();
 for (const f of ["IngestService", "MetricService", "ReportService", "Platform", "domain/Domain"])
  for (const m of readFileSync(join(javaDir, `${f}.java`), "utf8").matchAll(/"([a-z]+(?:_[a-z]+)+)"/g)) codes.add(m[1]);
 const must = ["permission_denied", "approver_must_be_independent", "stale_version", "invalid_transition", "report_not_approved", "export_not_ready", "export_expired",
  "unsupported_format", "invalid_period", "invalid_export", "invalid_query", "invalid_source", "verifier_must_be_independent", "invalid_feed_settings", "evidence_mismatch", "invalid_pagination"];
 for (const c of must) { assert.ok(codes.has(c), `server no longer emits ${c}`); assert.notEqual(i18n.errorKey(c), "err.generic", c); }
 assert.equal(i18n.errorKey("brand_new_code"), "err.generic");
 assert.equal(i18n.translate("fr", "common.page", {page: 2, pages: 5}), "Page 2 sur 5");
 assert.equal(i18n.detectLang(null, "fr-CM"), "fr");
 assert.equal(i18n.safetyLabel("en", "SUPPRESSED"), "Hidden: group too small");
 for (const s of ["OK", "INCOMPLETE", "SUPPRESSED", "NO_DATA"]) assert.notEqual(i18n.enumLabel("en", "state", s), s);
});

test("suppression-policy routes are allow-listed strictly (list, create, decision only)", () => {
 assert.ok(policy.isAllowed("GET", "suppression-policies") && policy.isAllowed("POST", "suppression-policies"));
 assert.ok(policy.isAllowed("POST", `suppression-policies/${U}/decision`));
 for (const p of [`suppression-policies/${U}`, `suppression-policies/${U}/approve`, "suppression-policies/x/decision", `suppression-policies/${U}/decision/extra`]) {
  assert.ok(!policy.isAllowed("POST", p), p); assert.ok(!policy.isAllowed("GET", p), p);
 }
 assert.ok(!policy.isAllowed("PUT", "suppression-policies") && !policy.isAllowed("DELETE", "suppression-policies"));
});
test("proxy allow-list admits only documented browser routes and never ingestion or administration", () => {
 for (const p of ["freshness", "metrics", "metric-values", "dashboard", "cell-aggregates", "reports", "runs", `runs/${U}`, "exports"]) assert.ok(policy.isAllowed("GET", p), p);
 for (const p of [`reports/${U}/runs`, `runs/${U}/exports`, `exports/${U}/decision`, `exports/${U}/download`, "runs/process", "metrics", `metrics/${U}/decision`, "reports", `reports/${U}/decision`, `reports/${U}/schedule`]) assert.ok(policy.isAllowed("POST", p), p);
 for (const p of ["sources", "feed-settings", `sources/${U}/verification`, `sources/${U}/suspension`, `sources/${U}/resubmission`]) assert.ok(policy.isAllowed("POST", p), p);
 for (const p of [`sources/${U}`, `sources/${U}/events`, `sources/${U}/credentials`, `sources/${U}/rebuild`, "sources/x/verification", "quarantine", `quarantine/${U}/discard`, "metrics/x/values",
  "schedules/run-due", "exports/expire-due", "../x", "actuator/health", "runs/not-a-uuid/exports"])
  assert.ok(!policy.isAllowed("POST", p), p);
 // Drawing 18: calculate an indicator now; the analytics service requires m28:compute (MetricService.compute).
 assert.ok(policy.isAllowed("POST", `metrics/${U}/values`) && !policy.isAllowed("GET", `metrics/${U}/values`));
 for (const p of ["sources", "feed-settings"]) assert.ok(policy.isAllowed("GET", p), p);
 assert.ok(policy.isAllowed("GET", "programme-indicators") && policy.isAllowed("POST", `programme-indicators/${U}/values`), "programme indicators of the programme pages");
 assert.ok(!policy.isAllowed("POST", "programme-indicators/x/values") && !policy.isAllowed("GET", `programme-indicators/${U}/values`));
 assert.ok(policy.safeQuery(new URLSearchParams("pageId=UHC-F-P12")));
 for (const p of ["quarantine", "feed-sources", `sources/${U}`, `sources/${U}/credentials`]) assert.ok(!policy.isAllowed("GET", p), p);
 assert.ok(!policy.isAllowed("PUT", "reports") && !policy.isAllowed("DELETE", `runs/${U}`));
 assert.ok(!policy.isAllowed("GET", `exports/${U}/download`), "mutations are not readable");
 assert.ok(!policy.isSafeSegments(["a", ".."]) && !policy.isSafeSegments(["a%2fb"]) && !policy.isSafeSegments([]));
 assert.ok(policy.safeQuery(new URLSearchParams("domain=CLINICAL&metricKey=a.b&from=2026-01-01&to=2026-02-01&page=0&size=25")));
 assert.equal(policy.safeQuery(new URLSearchParams("cell=x")), null);
 assert.equal(policy.safeQuery(new URLSearchParams("facility=x")), null);
});

test("numbers are formatted with integer arithmetic and unknown is never shown as zero", () => {
 assert.equal(client.percentText("0.700000", "en"), "70.0%");
 assert.equal(client.percentText("0.7", "fr").replace(/[\s  ]/g, " "), "70,0 %");
 assert.equal(client.percentText("0.1235", "en"), "12.4%");
 assert.equal(client.percentText(null, "en"), "—");
 assert.equal(client.percentText("abc", "en"), "—");
 assert.equal(client.plainText("1234567", "en"), "1\u202f234\u202f567");
 assert.equal(client.plainText("1234567.5000", "en"), "1\u202f234\u202f567.5");
 assert.equal(client.plainText("1234567.0000", "en"), "1\u202f234\u202f567");
 assert.equal(client.plainText(null, "en"), "—");
 const base = {unit: "COUNT", value: "42", numerator: "42"};
 assert.equal(client.showValue({...base, state: "OK"}, "en"), "42");
 assert.equal(client.showValue({...base, state: "SUPPRESSED"}, "en"), "—");
 assert.equal(client.showValue({...base, state: "NO_DATA"}, "en"), "—");
 assert.equal(client.showValue({unit: "COUNT", value: null, numerator: null, state: "OK"}, "en"), "—");
 const rows = [
  {dimensionKey: "ALL", currency: null, periodStart: "2026-01-01", state: "OK", value: "3", numerator: "3"},
  {dimensionKey: "ALL", currency: null, periodStart: "2026-02-01", state: "NO_DATA", value: null, numerator: null},
  {dimensionKey: "ALL", currency: null, periodStart: "2026-03-01", state: "SUPPRESSED", value: "9", numerator: "9"},
  {dimensionKey: "WARD", currency: null, periodStart: "2026-03-01", state: "OK", value: "5", numerator: "5"}];
 const pts = client.seriesPoints(rows, null);
 assert.deepEqual(pts.map(p => p.y), [3, null, null], "unknown and hidden points are gaps, never zero or the hidden number");
 const cur = client.seriesPoints([{...rows[0], currency: "XAF "}, {...rows[0], currency: "EUR", periodStart: "2026-02-01", value: "9", numerator: "9"}], "XAF");
 assert.equal(cur.length, 1, "currencies are never mixed");
 assert.deepEqual([401, 403, 404, 409, 422, 500].map(client.classify), ["unauthorized", "forbidden", "notfound", "conflict", "invalid", "unavailable"]);
 const src = ["Analytics", "Dashboard", "Reports"].map(f => readFileSync(join(compDir, f + ".tsx"), "utf8")).join("\n");
 assert.ok(!/parseFloat|\.toFixed\(/.test(src), "no float formatting in components");
});

test("client call() never throws and sends idempotency + CSRF on writes", async () => {
 const realFetch = globalThis.fetch, realNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
 try {
  Object.defineProperty(globalThis, "navigator", {value: {onLine: false}, configurable: true});
  assert.equal((await client.call("GET", "dashboard")).kind, "offline");
  Object.defineProperty(globalThis, "navigator", {value: {onLine: true}, configurable: true});
  let seen;
  globalThis.fetch = async (url, init) => { seen = {url, init}; return new Response(JSON.stringify({error: "approver_must_be_independent", details: []}), {status: 409}); };
  const r = await client.call("POST", `exports/${U}/decision`, {body: {}, key: U});
  assert.equal(r.kind, "conflict"); assert.equal(r.code, "approver_must_be_independent");
  assert.equal(seen.init.headers["Idempotency-Key"], U); assert.equal(seen.init.credentials, "same-origin");
  assert.match(String(seen.url), /^\/api\/analytics\/proxy\/exports\//);
  globalThis.fetch = async () => { throw new TypeError("net"); };
  assert.equal((await client.call("GET", "dashboard")).kind, "unavailable");
 } finally {
  globalThis.fetch = realFetch;
  if (realNav) Object.defineProperty(globalThis, "navigator", realNav); else delete globalThis.navigator;
 }
});

test("the five canonical routes, hub and guarded proxy exist", () => {
 const canonical = read("app/workforce/clinical/[screenId]/page.tsx")+read("app/workforce/clinical/[screenId]/screens.tsx"); // the page chooses a screen; screens.tsx loads it
 const navigation = read("components/analytics/ui.tsx");
 const screens = [
  ["dashboard", "M28-S01", "Dashboard"],
  ["clinical", "M28-S02", "Analytics", "CLINICAL"],
  ["financial", "M28-S03", "Analytics", "FINANCIAL"],
  ["reports", "M28-S04", "Reports"],
  ["exports", "M28-S05", "Exports"],
 ];
 for (const [dir, id, component, domain] of screens) {
  assert.ok(read(`app/workforce/analytics/${dir}/page.tsx`).includes(`redirect(screenPath("${id}"))`));
  assert.ok(navigation.includes(`"${id}"`));
  // Static import, or the lazy (next/dynamic) import of the same default export from the same module.
  assert.ok(canonical.includes(`import ${component} from`) || canonical.includes(`const ${component}=nextDynamic(()=>import("../../../../components/analytics/${component}"));`));
  assert.ok(canonical.includes(domain
   ? `if(screenId==="${id}")return <Analytics domain="${domain}"/>`
   : `"${id}":${component}`));
  assert.ok(existsSync(join(web, `components/analytics/${component}.tsx`)));
 }
 assert.ok(existsSync(join(web, "app/workforce/analytics/page.tsx")));
 const proxy = read("app/api/analytics/proxy/[...segments]/route.ts");
 assert.match(proxy,/\[200,201,202,/,"queued reports must keep their HTTP 202 through the proxy");
 assert.match(proxy,/boundedText\(upstream\.body,\(download\?32:2\)\*1024\*1024\)/);

 for (const needle of ["isAllowed", "staff.bearerFor", "sec-fetch-site", "staff.publicOrigin", "Idempotency-Key", 'redirect:"error"', "no-store", "MEDICURIA_ANALYTICS_API_ORIGIN", "/api/v1/analytics/"]) assert.ok(proxy.includes(needle), needle);
});

test("honesty rules: CSV only, no ingestion from the browser, hidden states explained", () => {
 const ex = read("components/analytics/Exports.tsx");
 assert.ok(/format:"CSV"/.test(ex));
 const all = tsx().map(f => readFileSync(join(compDir, f), "utf8")).join("\n");
 assert.ok(!/\/events|\/credentials|feed-sources|["`]quarantine|rebuild/.test(all), "browser code must not call ingestion or receive a feed credential");
 const parts = read("components/analytics/parts.tsx");
 assert.ok(/explain\.SUPPRESSED/.test(parts) && /explain\.NO_DATA/.test(parts) && /explain\.INCOMPLETE/.test(parts) && /explain\.stale/.test(parts));
});

test("static UX rules (no glow, no scaling, no clipping, approved palette, 44px targets)", () => {
 const css = read("components/analytics/analytics.module.css");
 assert.ok(!/box-shadow|text-shadow|drop-shadow|transform:\s*scale|margin:\s*-/.test(css));
 assert.ok(!/overflow:\s*hidden/.test(css) && !/font-size:\s*(?:[0-9]|1[01])px/.test(css));
 assert.ok(/minmax\(0,1fr\)/.test(css) && /@media\s*\(min-width:768px\)/.test(css), "phone first, wider layouts from 768px");
 assert.ok(!/#[0-9a-fA-F]{3,6}|rgba?\(/.test(css), "colours come from the global tokens");
 assert.ok(!/\.btn\b/.test(css) && !/min-height:\s*\d+px/.test(css), "buttons and inputs take their 44px height from the shared styles");
});

test("every control is wired or disabled with a visible reason; no dead links", () => {
 for (const f of tsx()) {
  const src = readFileSync(join(compDir, f), "utf8");
  assert.ok(!/href="#"|onClick=\{\(\)=>\{\}\}|onClick=\{undefined\}/.test(src), `${f}: dead control`);
  for (const m of src.matchAll(/<button\b[^>]*>/g)) {
   assert.match(m[0], /type="button"|type=\{/, `${f}: button without type`);
   if (!/aria-pressed/.test(m[0])) assert.match(m[0], /onClick=/, `${f}: button without handler: ${m[0].slice(0, 80)}`);
  }
  for (const m of src.matchAll(/<ActionButton\b[^>]*?\/?>/gs)) assert.match(m[0], /onClick=/, `${f}: ActionButton without handler`);
 }
 const ui = read("components/analytics/ui.tsx");
 assert.ok(/aria-describedby=\{why\?id:undefined\}/.test(ui) && /disabled=\{!!why\} busy=\{busy\}/.test(ui));
 assert.ok(/role="alert"/.test(ui) && /role="status"/.test(ui) && /htmlFor=\{id\}/.test(ui));
});

const {createM28StaffAuthorization,bindVerifiedM28StaffRuntime,getM28StaffAuthorization} =
 await imp("app/api/analytics/proxy/staff-authorization.mjs");
const {reauthorizeOrRevokeStaff} = await imp("lib/oidc-reauthorize-or-revoke.mjs");
const {STAFF_TICKET_COOKIE} = await imp("lib/opaque-staff-session.mjs");
const {generateKeyPairSync,sign,verify,randomUUID} = await import("node:crypto");

const p03Issuer = "https://fixture-idp.medicuria.example.com/realms/fixture";
const p03Origin = "https://fixture-staff.medicuria.example.com";
const p03Workforce = "https://fixture-workforce.medicuria.example.com/";
const {privateKey:p03SigningKey,publicKey:p03PublicKey} = generateKeyPairSync("rsa",{modulusLength:2048});
const json64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");

function p03Fixture({claims={},introspection={},workforce={},expired=false,outage=false}={}){
 const now = Math.floor(Date.now()/1000)*1000;
 const actorId=randomUUID(),tenantId=randomUUID(),facilityId=randomUUID(),shiftId=randomUUID();
 const capabilities=["m28:read_operations","m28:report_read"];
 const tokenInput=json64({alg:"RS256",typ:"JWT"})+"."+json64({
  iss:p03Issuer,sub:actorId,aud:"medicuria-analytics",exp:now/1000+120,
  medicuria_cell:tenantId,medicuria_facility:facilityId,medicuria_permissions:capabilities,...claims
 });
 const bearer=tokenInput+"."+sign("RSA-SHA256",Buffer.from(tokenInput),p03SigningKey).toString("base64url");
 const record={bearer,subject:actorId,actorId,tenantId,facilityId,shiftId,role:"analytics_reader",revision:4,
  capabilities,issuedAt:now-1000,expiresAt:expired?now:now+120000};
 const introspectionEndpoint=p03Issuer+"/protocol/openid-connect/token/introspect";
 let revoked=false, requests=0;
 const ticket="A".repeat(43);
 const authorize=request=>reauthorizeOrRevokeStaff(request,{
  nowMs:now,
  sessionStore:{read:async reference=>reference===ticket&&!revoked?record:null,revoke:async()=>{revoked=true;return true;}},
  introspectionConfig:{issuer:p03Issuer,clientId:"fixture-web",clientSecret:"x".repeat(40),
   apiAudience:"medicuria-analytics",introspectionEndpoint},
  workforceConfig:{issuer:p03Issuer,expectedTenantId:tenantId,expectedFacilityId:facilityId,workforceOrigin:p03Workforce},
  fetcher:async (url,options)=>{
   requests++;
   if(outage)throw new Error("fixture issuer unavailable");
   if(url===introspectionEndpoint){
    const submitted=new URLSearchParams(options.body).get("token");
    assert.ok(submitted===bearer);
    const [header,payload,signature]=submitted.split(".");
    assert.ok(verify("RSA-SHA256",Buffer.from(header+"."+payload),p03PublicKey,Buffer.from(signature,"base64url")));
    return Response.json({active:true,sub:actorId,client_id:"fixture-web",exp:now/1000+120,
     iss:p03Issuer,token_type:"Bearer",aud:"medicuria-analytics",...introspection},{headers:{"Cache-Control":"no-store"}});
   }
   assert.equal(url,new URL("internal/v1/staff/grants/active",p03Workforce).href);
   return Response.json({actorId,tenantId,facilityId,shiftId,subject:actorId,issuer:p03Issuer,revision:4,
    capabilities,role:"analytics_reader",status:"ACTIVE",shiftStartsAt:new Date(now-1000).toISOString().replace(".000Z","Z"),
    shiftEndsAt:new Date(now+300000).toISOString().replace(".000Z","Z"),...workforce},{headers:{"Cache-Control":"no-store"}});
  }
 });
 const staff=createM28StaffAuthorization({authorize,configuration:{
  expectedTenantId:tenantId,expectedFacilityId:facilityId,publicOrigin:p03Origin+"/"
 }});
 return {staff,bearer,request:new Request(p03Origin+"/api/analytics/proxy/dashboard",
  {headers:{cookie:STAFF_TICKET_COOKIE+"="+ticket}}),revoked:()=>revoked,requests:()=>requests};
}

test("M28 uses the P03 opaque-session checks and refuses unverified runtime binding",async()=>{
 assert.equal(getM28StaffAuthorization(),null);
 assert.throws(()=>bindVerifiedM28StaffRuntime({authorize:async()=>({})}));
 const {staff,bearer,request,requests}=p03Fixture();
 assert.equal(await staff.bearerFor(request),bearer);
 assert.equal(requests(),2);
});

test("M28 denies revoked, expired, changed, mis-scoped and unavailable P03 authority",async()=>{
 for(const [label,overrides] of [
  ["revoked",{introspection:{active:false}}],
  ["expired",{expired:true}],
  ["wrong audience",{introspection:{aud:"other-service"}}],
  ["changed grant",{workforce:{revision:5}}],
  ["changed capabilities",{workforce:{capabilities:["m28:read_operations"]}}],
  ["wrong workforce facility",{workforce:{facilityId:randomUUID()}}],
  ["wrong workforce cell",{workforce:{tenantId:randomUUID()}}],
  ["issuer unavailable",{outage:true}],
 ]){
  const fixture=p03Fixture(overrides);
  await assert.rejects(()=>fixture.staff.bearerFor(fixture.request),undefined,label);
  assert.ok(fixture.revoked(),label);
 }
 for(const claims of [
  {medicuria_facility:randomUUID()},{medicuria_cell:randomUUID()},
  {medicuria_permissions:["m28:export_approve"]}
 ]){
  const fixture=p03Fixture({claims});
  await assert.rejects(()=>fixture.staff.bearerFor(fixture.request),/m28_staff_authorization_denied/);
 }
});

test("maker-checker suppression-policy admin form: wired to the policy routes, confirmations, no suggested values, EN/FR", () => {
 const src = read("components/analytics/SuppressionPolicies.tsx");
 assert.ok(/"GET","suppression-policies"/.test(src) && /"POST","suppression-policies"/.test(src) && /suppression-policies\/\$\{p\.id\}\/decision/.test(src));
 assert.ok(/expectedVersion:p\.version/.test(src) && /minCellFloor:Number\(cellFloor\)/.test(src) && /minFacilities:Number\(facilities\)/.test(src) && /governanceRef:gov\.trim\(\)/.test(src));
 assert.ok(/role="alertdialog"/.test(src) && /sp\.confirmApprove/.test(src) && /sp\.confirmReject/.test(src), "approve/reject need confirmation");
 assert.ok(/useState\(""\)/.test(src) && !/useState\("\d/.test(src), "no threshold is pre-filled or suggested");
 assert.ok(/intIn\(cellFloor,1,1000\)/.test(src) && /intIn\(facilities,2,1000\)/.test(src), "client bounds mirror the service");
 assert.ok(/<SuppressionPolicies\/>/.test(read("components/analytics/Exports.tsx")), "form is reachable from the exports workstation");
 assert.notEqual(i18n.dictionaries.fr["sp.title"], i18n.dictionaries.en["sp.title"]);
 for (const d of ["OPERATIONS", "CLINICAL", "FINANCIAL"]) assert.notEqual(i18n.enumLabel("fr", "domain", d), d);
 assert.notEqual(i18n.errorKey("invalid_policy"), "err.generic");
});
