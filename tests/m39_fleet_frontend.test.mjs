import {canonicalRedirect as canonicalRedirect, screenPath as screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
// M39 frontend verification: dictionaries, proxy allow-list, client behaviour, management-plane safety rules and static UX rules.
// Run: node --test tests/m39_fleet_frontend.test.mjs   (Node 22.18+ strips TypeScript types natively)
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "apps/web");
const imp = p => import(pathToFileURL(join(web, p)).href);
const i18n = await imp("lib/fleet/i18n.ts");
const policy = await imp("lib/fleet/proxy-policy.ts");
const client = await imp("lib/fleet/client.ts");
const read = p => readFileSync(join(web, p), "utf8");
const U = "123e4567-e89b-42d3-a456-426614174000";
const javaDir = join(root, "services/cell-lifecycle-core/src/main/java/org/medicuria/fleet");
const compDir = join(web, "components/fleet");
const tsx = () => readdirSync(compDir).filter(x => x.endsWith(".tsx"));

test("English and French dictionaries define exactly the same keys with matching placeholders", () => {
 const en = Object.keys(i18n.dictionaries.en).sort(), fr = Object.keys(i18n.dictionaries.fr).sort();
 assert.deepEqual(fr, en);
 const ph = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
 for (const k of en) {
  assert.ok(i18n.dictionaries.en[k].trim() && i18n.dictionaries.fr[k].trim(), `empty ${k}`);
  assert.equal(ph(i18n.dictionaries.fr[k]), ph(i18n.dictionaries.en[k]), `placeholder mismatch ${k}`);
 }
 assert.notEqual(i18n.dictionaries.fr["mg.intro"], i18n.dictionaries.en["mg.intro"]);
});

test("every translation key used by a component exists, including the dynamic families", () => {
 const keys = new Set(Object.keys(i18n.dictionaries.en));
 for (const f of tsx()) {
  const src = readFileSync(join(compDir, f), "utf8");
  for (const m of src.matchAll(/\bt\("([\w.]+)"/g)) assert.ok(keys.has(m[1]), `${f}: unknown key ${m[1]}`);
  for (const m of src.matchAll(/(?:title|intro|message)="([\w.]+)"/g)) if (m[1].includes(".")) assert.ok(keys.has(m[1]), `${f}: unknown key ${m[1]}`);
 }
 for (const s of ["PROVISIONING", "QUALIFIED", "ACTIVE", "DRAINING", "FENCED", "MIGRATING", "RETIRED", "FAILED"]) assert.ok(keys.has(`enum.cell.${s}`), s);
 for (const s of ["PREPARED", "COPYING", "CAUGHT_UP", "FROZEN", "FENCED", "VERIFIED", "SWITCHED", "OBSERVING", "RETIRED", "ROLLED_BACK", "FAILED"]) assert.ok(keys.has(`enum.mig.${s}`), s);
 for (const s of ["COPY", "CATCH_UP", "FREEZE", "FENCE", "VERIFY", "SWITCH", "OBSERVE", "RETIRE"]) assert.ok(keys.has(`enum.step.${s}`), s);
 for (const s of ["DATABASE", "NETWORK", "IDENTITY", "STORAGE", "CAPACITY", "MONITORING", "BACKUP", "MIGRATION_COMPAT"]) assert.ok(keys.has(`enum.check.${s}`), s);
 for (const s of ["DEDICATED_DATABASE", "DEDICATED_CLUSTER", "IN_REGION_ONLY", "IN_COUNTRY_ONLY", "SAME_CONTINENT", "SMALL", "STANDARD", "LARGE"]) assert.ok(keys.has(`pr.${s}`), s);
});

test("server error codes users can hit have translated messages", () => {
 const codes = new Set();
 for (const f of ["FleetService", "RoutingService", "ReleaseService", "MigrationService", "CellFenceService", "Platform", "domain/Domain"])
  for (const m of readFileSync(join(javaDir, `${f}.java`), "utf8").matchAll(/"([a-z]+(?:_[a-z]+)*)"/g)) codes.add(m[1]);
 const must = ["permission_denied", "tenant_scope_denied", "approver_must_be_independent", "completer_must_be_independent", "stale_version", "invalid_transition", "duplicate_record", "reason_required",
  "not_qualified", "qualification_incomplete", "stale_placement_epoch", "incompatible_release", "evidence_mismatch", "verification_failed", "irreversible", "rollout_stopped", "stage_not_open",
  "stage_incomplete", "health_gate_failed", "migration_in_progress", "residency_violation", "route_unavailable", "route_in_migration", "lag_too_high", "cell_fence_pending", "cell_databases_invalid", "evidence_required", "invalid_provisioning", "invalid_pagination"];
 for (const c of must) { assert.ok(codes.has(c), `server no longer emits ${c}`); assert.notEqual(i18n.errorKey(c), "err.generic", c); }
 assert.equal(i18n.errorKey("brand_new_code"), "err.generic");
 assert.equal(i18n.translate("fr", "common.page", {page: 2, pages: 5}), "Page 2 sur 5");
 assert.equal(i18n.detectLang(null, "fr-CM"), "fr");
 assert.equal(i18n.safetyLabel("en", "BACKUP"), "Backup");
});

test("proxy allow-list admits only documented browser routes and never health reports or routing lookups", () => {
 for (const p of ["tenants", "cells", `cells/${U}`, `cells/${U}/qualifications`, "provisioning-requests", "routes", "releases", "rollouts", `rollouts/${U}`, "migrations", `migrations/${U}`]) assert.ok(policy.isAllowed("GET", p), p);
 for (const p of ["provisioning-requests", `provisioning-requests/${U}/decision`, `provisioning-requests/${U}/application`, `provisioning-requests/${U}/rollback`, `cells/${U}/transition`, `cells/${U}/qualifications`,
  `qualifications/${U}/checks`, `qualifications/${U}/completion`, "releases", `releases/${U}/decision`, "rollouts", `rollouts/${U}/advance`, `rollouts/${U}/stop`, `rollouts/${U}/cells/${U}/evidence`,
  "routes", `routes/${U}/switch`, "migrations", `migrations/${U}/steps`, `migrations/${U}/rollback`]) assert.ok(policy.isAllowed("POST", p), p);
 for (const p of [`cells/${U}/health`, "../x", "actuator/health", `migrations/${U}/delete`, "migrations/not-a-uuid/steps", `rollouts/${U}/cells/not-a-uuid/evidence`]) assert.ok(!policy.isAllowed("POST", p), p);
 for (const p of ["routing/acme.prod", `cells/${U}/health`, `cells/${U}/fence-orders`, `fence-orders/${U}/confirmation`]) assert.ok(!policy.isAllowed("GET", p) && !policy.isAllowed("POST", p), p);
 assert.ok(!policy.isAllowed("GET", `migrations/${U}/steps`), "mutations are not readable");
 assert.ok(!policy.isAllowed("PUT", "routes") && !policy.isAllowed("DELETE", `cells/${U}`));
 // The cell-evidence route has five segments; it must pass the shape check or rollout evidence could never be recorded.
 assert.ok(policy.isSafeSegments(["rollouts", U, "cells", U, "evidence"]) && !policy.isSafeSegments(["a", "b", "c", "d", "e", "f"]) && !policy.isSafeSegments(["a", ".."]) && !policy.isSafeSegments([]));
 assert.ok(policy.safeQuery(new URLSearchParams("state=ACTIVE&page=0&size=15&tenantId=" + U)));
 assert.equal(policy.safeQuery(new URLSearchParams("cell=x")), null);
 assert.equal(policy.safeQuery(new URLSearchParams("tenants=*")), null);
});

test("client call() never throws and sends idempotency + CSRF on writes", async () => {
 const realFetch = globalThis.fetch, realNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
 try {
  Object.defineProperty(globalThis, "navigator", {value: {onLine: false}, configurable: true});
  assert.equal((await client.call("GET", "cells")).kind, "offline");
  Object.defineProperty(globalThis, "navigator", {value: {onLine: true}, configurable: true});
  let seen;
  globalThis.fetch = async (url, init) => { seen = {url, init}; return new Response(JSON.stringify({error: "stale_placement_epoch", details: []}), {status: 409}); };
  const r = await client.call("POST", `migrations/${U}/steps`, {body: {}, key: U});
  assert.equal(r.kind, "conflict"); assert.equal(r.code, "stale_placement_epoch");
  assert.equal(seen.init.headers["Idempotency-Key"], U); assert.equal(seen.init.credentials, "same-origin");
  assert.match(String(seen.url), /^\/api\/fleet\/proxy\/migrations\//);
  globalThis.fetch = async () => { throw new TypeError("net"); };
  assert.equal((await client.call("GET", "cells")).kind, "unavailable");
  assert.deepEqual([401, 403, 404, 409, 422, 500].map(client.classify), ["unauthorized", "forbidden", "notfound", "conflict", "invalid", "unavailable"]);
 } finally {
  globalThis.fetch = realFetch;
  if (realNav) Object.defineProperty(globalThis, "navigator", realNav); else delete globalThis.navigator;
 }
});

test("the five canonical routes, hub and guarded proxy exist", () => {
 // The old folder addresses redirect to the registered readable address (commit ac03920fc). That address is
 // rewritten (next.config.ts) to the shared workstation renderer, which must still render the same component,
 // so no screen goes missing.
 const renderer = read("app/workforce/clinical/[screenId]/page.tsx")+read("app/workforce/clinical/[screenId]/screens.tsx"); // the page chooses a screen; screens.tsx loads it
 const config = read("next.config.ts");
 assert.match(config, /destination:screen\.route\.startsWith\("\/portal\/"\)\?[^:]+:"\/workforce\/clinical\/"\+screen\.id/);
 for (const [dir, comp, id] of [["fleet", "Fleet", "M39-S01"], ["provisioning", "Provisioning", "M39-S02"], ["qualification", "Qualification", "M39-S03"], ["releases", "Releases", "M39-S04"], ["migration", "Migration", "M39-S05"]]) {
  // The old address has no page file of its own: the proxy redirects it to the registered address.
  assert.ok(!existsSync(join(web, `app/workforce/fleet/${dir}/page.tsx`)), dir);
  assert.equal(canonicalRedirect(`/workforce/fleet/${dir}`, ""), screenPath(id), dir);
  assert.match(renderer, new RegExp(`(?:import ${comp} from |const ${comp}=nextDynamic\\(\\(\\)=>import\\()"\\.\\./\\.\\./\\.\\./\\.\\./components/fleet/${comp}"`)); // static or lazy import of the same module
  assert.match(renderer, new RegExp(`"${id}":${comp},`));
  assert.ok(existsSync(join(web, `components/fleet/${comp}.tsx`)));
 }
 assert.ok(existsSync(join(web, "app/workforce/fleet/page.tsx")));
 const proxy = read("app/api/fleet/proxy/[...segments]/route.ts");
 for (const needle of ["isAllowed", "opsCheckCsrf", "opsCheckOrigin", "Idempotency-Key", 'redirect:"error"', "no-store", "MEDICURIA_FLEET_API_ORIGIN", "/api/v1/fleet/"]) assert.ok(proxy.includes(needle), needle);
});

test("safety rules: evidence, current epoch, independent approval and honest limits are wired into the screens", () => {
 const mig = read("components/fleet/Migration.tsx");
 assert.ok(/expectedEpoch/.test(mig) && /mg\.switchNote/.test(mig) && /mg\.irreversible/.test(mig) && /sourceDigest/.test(mig));
 const rel = read("components/fleet/Releases.tsx");
 assert.ok(/artifactDigest:evDigest/.test(rel) && /\/evidence/.test(rel) && /advance/.test(rel));
 const q = read("components/fleet/Qualification.tsx");
 assert.ok(/ql\.missing/.test(q) && /completion/.test(q));
 const prov = read("components/fleet/Provisioning.tsx");
 assert.ok(/executorResult/.test(prov) && /DEDICATED_DATABASE/.test(prov) && !/SHARED/.test(prov));
 const all = tsx().map(f => readFileSync(join(compDir, f), "utf8")).join("\n");
 assert.ok(!/\/health|routing\//.test(all.replace(/fl\.health|enum\.health|\.health\b|health\b/g, "")), "browser code must not report health or fetch signed routing decisions");
});

test("static UX rules (no glow, no scaling, no clipping, approved palette, 44px targets)", () => {
 const css = read("components/fleet/fleet.module.css");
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
 const ui = read("components/fleet/ui.tsx");
 assert.ok(/aria-describedby=\{why\?id:undefined\}/.test(ui) && /disabled=\{!!why\} busy=\{busy\}/.test(ui));
 assert.ok(/role="alert"/.test(ui) && /role="status"/.test(ui) && /htmlFor=\{id\}/.test(ui));
});

test("cell configuration screen: proxy allow-list, route, confirmations, settings parsing and EN/FR", async () => {
 for (const p of [`cells/${U}/configs`]) assert.ok(policy.isAllowed("GET", p), p);
 for (const p of [`cells/${U}/configs`, `cells/${U}/configs/rollback`, `configs/${U}/decision`]) assert.ok(policy.isAllowed("POST", p), p);
 for (const p of [`configs/${U}`, `configs/${U}/decision`, "configs", `cells/${U}/configs/x`]) assert.ok(!policy.isAllowed("GET", p), p);
 for (const p of ["configs", `configs/not-a-uuid/decision`, `configs/${U}/delete`, `cells/${U}/configs/rollback/x`]) assert.ok(!policy.isAllowed("POST", p), p);
 assert.ok(policy.isSafeSegments(["cells", U, "configs", "rollback"]));
 assert.ok(!existsSync(join(web, "app/workforce/fleet/configuration/page.tsx")) && /"M39-S06":\{module:"M39",Component:Configuration\}/.test(read("app/workforce/clinical/[screenId]/page.tsx")));
 const src = read("components/fleet/Configuration.tsx");
 assert.ok(/role="alertdialog"/.test(src) && /cf\.confirmApprove/.test(src) && /cf\.confirmReject/.test(src) && /cf\.confirmRollback/.test(src), "dangerous actions need confirmation");
 assert.ok(/configs\/\$\{c\.id\}\/decision/.test(src) && /expectedVersion:c\.version/.test(src) && /configs\/rollback/.test(src));
 assert.notEqual(i18n.dictionaries.fr["cf.intro"], i18n.dictionaries.en["cf.intro"]);
 for (const c of ["invalid_config", "cell_not_configurable"]) assert.notEqual(i18n.errorKey(c), "err.generic", c);
 for (const v of ["DRAFT", "APPROVED", "SUPERSEDED", "REJECTED"]) assert.ok(`enum.cfg.${v}` in i18n.dictionaries.en && `enum.cfg.${v}` in i18n.dictionaries.fr, v);
 assert.equal(i18n.enumLabel("fr", "cfg", "SUPERSEDED"), "Remplacée");
});
