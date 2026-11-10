// M19 billing frontend verification: dictionaries, proxy allow-list, exact money handling and static UX rules.
// Run: node --test tests/m19_billing_frontend.test.mjs   (Node 22.18+ strips TypeScript types natively)
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "apps/web");
const imp = p => import(pathToFileURL(join(web, p)).href);
const i18n = await imp("lib/m19/i18n.ts");
const policy = await imp("lib/m19/proxy-policy.ts");
const fmt = await imp("lib/m19/format.ts");
const client = await imp("lib/m19/client.ts");
const U = "123e4567-e89b-42d3-a456-426614174000";

test("EN and FR dictionaries have identical keys and placeholders, none empty", () => {
 const en = Object.keys(i18n.dictionaries.en).sort(), fr = Object.keys(i18n.dictionaries.fr).sort();
 assert.deepEqual(fr, en);
 const ph = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
 for (const k of en) {
  assert.ok(i18n.dictionaries.en[k].trim() && i18n.dictionaries.fr[k].trim(), `empty ${k}`);
  assert.equal(ph(i18n.dictionaries.fr[k]), ph(i18n.dictionaries.en[k]), `placeholder mismatch ${k}`);
 }
 assert.notEqual(i18n.dictionaries.fr["tab.S04"], i18n.dictionaries.en["tab.S04"]);
});

test("every static translation key used by a component exists", () => {
 const keys = new Set(Object.keys(i18n.dictionaries.en));
 const dir = join(web, "components/m19");
 for (const f of readdirSync(dir).filter(x => x.endsWith(".tsx"))) {
  const src = readFileSync(join(dir, f), "utf8");
  for (const m of src.matchAll(/\bt\("([\w.]+)"[,)]/g)) assert.ok(keys.has(m[1]), `${f}: unknown key ${m[1]}`);
 }
 for (const s of ["DRAFT","CALCULATED","OPEN","ACTIVE","POSTED","INVOICED","ISSUED","SETTLED","CONFIRMED","APPROVED","INITIATED","UNKNOWN_PENDING_LOOKUP","REQUESTED","REVERSED","CANCELLED","FAILED","REJECTED","RETIRED","CLOSED"])
  assert.ok(keys.has("status." + s), `status ${s}`);
 for (const k of Object.keys(i18n.CONFIG_FIELDS)) assert.ok(keys.has("kind." + k), `kind ${k}`);
 for (const tab of ["S01","S02","S03","S04","S05","S06","S07"]) assert.ok(keys.has("tab." + tab));
});

test("the proxy allow-list exposes only the screens' routes and never the M20 ledger interface", () => {
 for (const p of ["accounts", `accounts/${U}`, "invoices", `invoices/${U}`, "payments", `payments/${U}/receipt`, "refunds", "shifts", "config/currencies", "ledger/trial-balance"])
  assert.ok(policy.isAllowed("GET", p), p);
 for (const p of ["accounts", `accounts/${U}/invoices`, "charges", `charges/${U}/post`, `invoices/${U}/issue`, "payments", `payments/${U}/lookup`, `payments/${U}/receipt/print`,
   `payments/${U}/refunds`, `refunds/${U}/decision`, `refunds/${U}/settle`, "shifts", `shifts/${U}/close`, "config/tender-types", "config/tariff-prices/CC1/approve", `config/tariff-prices/${U}/approve`, `disputes/${U}/resolve`])
  assert.ok(policy.isAllowed("POST", p), p);
 for (const p of [`ledger/invoices/${U}`, `ledger/invoices/${U}/allocations`, `ledger/allocations/${U}/settle`, "config/unknown", `invoices/${U}/../x`, "payments/x"])
  assert.ok(!policy.isAllowed("GET", p) && !policy.isAllowed("POST", p), p);
 assert.ok(!policy.isAllowed("DELETE", "accounts") && !policy.isAllowed("PUT", "accounts"));
 assert.ok(policy.isSafeSegments(["payments", U, "receipt", "print"]));
 assert.ok(!policy.isSafeSegments(["a", "b", "c", "d", "e"]) && !policy.isSafeSegments(["..", "x"]) && !policy.isSafeSegments(["a%2fb"]));
 assert.equal(policy.safeQuery(new URLSearchParams("status=OPEN&limit=50")).toString(), "status=OPEN&limit=50");
 assert.equal(policy.safeQuery(new URLSearchParams("evil=1")), null);
});

test("money is formatted and parsed exactly, with no floating point", () => {
 assert.equal(fmt.formatMinor(123456, 2, "XTS", "en"), "1,234.56 XTS");
 assert.equal(fmt.formatMinor(5, 2), "0.05");
 assert.equal(fmt.formatMinor(1234567, 0), "1,234,567");
 assert.equal(fmt.formatMinor(123456, 2, "", "fr"), "1 234,56");
 assert.equal(fmt.formatMinor(-5, 2), "-0.05");
 assert.equal(fmt.parseMajor("12.50", 2), 1250);
 assert.equal(fmt.parseMajor("12,5", 2), 1250);
 assert.equal(fmt.parseMajor("0.10", 2), 10);
 assert.equal(fmt.parseMajor("1.005", 2), null, "too many decimals is rejected, never rounded");
 assert.equal(fmt.parseMajor("12.5", 0), null);
 assert.equal(fmt.parseMajor("abc", 2), null);
 assert.equal(fmt.parseMajor("-1", 2), null);
 assert.equal(fmt.parseMajor("19.99", 2), 1999);
});

test("configuration bodies are built from explicit values only; nothing is pre-filled or guessed", () => {
 assert.deepEqual(i18n.buildConfigBody("currencies", {}).field, "code");
 const ok = i18n.buildConfigBody("currencies", { code: "XTS", minorDigits: "2" });
 assert.deepEqual(ok, { ok: true, body: { code: "XTS", minorDigits: 2 } });
 assert.equal(i18n.buildConfigBody("currencies", { code: "XTS", minorDigits: "2.5" }).ok, false);
 assert.equal(i18n.buildConfigBody("tariff-prices", { chargeCode: "C", currency: "XTS", unitPriceMinor: "100", effectiveFrom: "2026-01-01", basisRef: "b" }).field, "effectiveFrom");
 const t = i18n.buildConfigBody("tariff-prices", { chargeCode: "C", currency: "XTS", unitPriceMinor: "100", effectiveFrom: "2026-01-01T00:00:00Z", basisRef: "b" });
 assert.equal(t.ok, true);
 assert.ok(!("effectiveUntil" in t.body));
 for (const [kind, defs] of Object.entries(i18n.CONFIG_FIELDS)) for (const f of defs) assert.ok(f.label.en && f.label.fr, `${kind}.${f.name}`);
});

test("client classifies failures, including the fail-closed 422", () => {
 assert.equal(client.classify(422), "notconfigured");
 assert.equal(client.classify(403), "forbidden");
 assert.equal(client.classify(409), "conflict");
 assert.equal(client.classify(401), "unauthorized");
 assert.equal(client.classify(503), "unavailable");
 assert.equal(client.buildPath("invoices", { status: "OPEN", limit: 50, x: undefined }), "/api/m19/proxy/invoices?status=OPEN&limit=50");
 assert.ok(client.UUID_RE.test(U));
});

test("static UX rules: dangerous actions confirm, controls are native, no inert buttons, route and proxy are wired", () => {
 const dir = join(web, "components/m19");
 const screens = readFileSync(join(dir, "Screens.tsx"), "utf8");
 const ui = readFileSync(join(dir, "ui.tsx"), "utf8");
 const bench = readFileSync(join(dir, "BillingWorkbench.tsx"), "utf8");
 assert.ok(ui.includes("<dialog") && ui.includes("showModal"), "native modal dialog used for confirmations");
 for (const d of ["s01.close", "s02.reverse", "s03.cancel", "s03.issue", "s05.print", "s06.settle", "s07.close", "s04.submit"]) assert.ok(screens.includes(`t("${d}")`), d);
 assert.ok(!/<div[^>]*onClick/.test(screens + ui + bench), "no clickable divs");
 for (const m of (screens + ui + bench).matchAll(/<button\b[^>]*>/g)) assert.ok(/onClick|type="submit"/.test(m[0]), "inert button: " + m[0].slice(0, 80));
 assert.ok(/Idempotency|newKey/.test(screens), "writes carry an idempotency key");
 assert.ok(bench.includes('role="tablist"') && bench.includes("ArrowRight"), "keyboard-operable tabs");
 const route = readFileSync(join(web, "app/api/m19/proxy/[...segments]/route.ts"), "utf8");
 assert.ok(route.includes("opsCheckCsrf") && route.includes("opsCheckOrigin") && route.includes("isAllowed") && route.includes("/api/v1/operations/M19/billing/"));
 assert.ok(readFileSync(join(web, "app/workforce/revenue/billing/page.tsx"), "utf8").includes("BillingWorkbench"));
 for (const s of ["S01", "S02", "S03", "S04", "S05", "S06", "S07"]) assert.ok(bench.includes(`<${s}/>`), s);
});

test("the proxy forwards only to routes the M19 service really serves", () => {
 const api = readFileSync(join(root, "services/operations-core/src/main/java/org/synqoria/operations/billing/BillingApi.java"), "utf8");
 const mapped = [...api.matchAll(/@(Get|Post)Mapping\("([^"]+)"\)/g)].map(m => [m[1].toUpperCase(), m[2]]);
 const concretize = p => p.replace(/\{kind\}/g, "currencies").replace(/\{key\}/g, "CC1").replace(/\{id\}/g, U);
 const browserFacing = mapped.filter(([, p]) => !p.startsWith("/ledger/invoices") && !p.startsWith("/ledger/accounts") && !p.startsWith("/ledger/allocations") && !p.startsWith("/ledger/encounters") && !p.startsWith("/ledger/claims"));
 for (const [m, p] of browserFacing) assert.ok(policy.isAllowed(m, concretize(p).slice(1)), `${m} ${p} not allowed by the proxy policy`);
 for (const [m, p] of mapped.filter(x => !browserFacing.includes(x))) assert.ok(!policy.isAllowed(m, concretize(p).slice(1)), `${m} ${p} must not be browser reachable`);
});

// ---- Navigation: the selected workbench follows the URL and browser history (unit + source contract; NOT a browser run) ----
const tabs = await imp("lib/m19/tab-url.mjs");
const readText = p => readFileSync(join(root, p), "utf8");

test("navigation: the seven billing screens and Setup are the only selectable workbenches", () => {
 assert.deepEqual([...tabs.TABS], ["S01", "S02", "S03", "S04", "S05", "S06", "S07", "setup"]);
});

test("navigation: a #hash selects its workbench (the legacy and shell-catalog form)", () => {
 for (const t of tabs.TABS) assert.equal(tabs.tabFromLocation("", `#${t}`), t);
 assert.equal(tabs.tabFromLocation("", "S04"), "S04", "hash without the leading #");
});

test("navigation: ?screen= and ?tab= are accepted as direct links, case-insensitively", () => {
 assert.equal(tabs.tabFromLocation("?screen=S03", ""), "S03");
 assert.equal(tabs.tabFromLocation("?tab=s05", ""), "S05");
 assert.equal(tabs.tabFromLocation("?screen=SETUP", ""), "setup");
 assert.equal(tabs.tabFromLocation("?other=1&screen=S07", ""), "S07");
});

test("navigation: a hash wins over a query, because it is the most recent in-page choice", () => {
 assert.equal(tabs.tabFromLocation("?screen=S03", "#S06"), "S06");
 assert.equal(tabs.tabFromLocation("?screen=S03", "#nonsense"), "S03", "an unknown hash falls through to a valid query");
});

test("navigation: unknown, empty or hostile values select nothing, so the caller uses its default", () => {
 for (const [s, h] of [["", ""], ["?screen=S99", ""], ["", "#S9"], ["?screen=", "#"], ["?screen=<script>", ""], ["", "#../../etc"], ["?screen=S01%00", ""], [undefined, undefined]])
  assert.equal(tabs.tabFromLocation(s, h), null, JSON.stringify([s, h]));
});

test("navigation: tabUrl keeps the path and unrelated query, drops screen/tab, and sets the hash", () => {
 assert.equal(tabs.tabUrl("/workforce/revenue/billing", "", "S03"), "/workforce/revenue/billing#S03");
 assert.equal(tabs.tabUrl("/workforce/revenue/billing", "?screen=S01&lang=fr", "S05"), "/workforce/revenue/billing?lang=fr#S05");
 assert.equal(tabs.tabUrl("/workforce/revenue/billing", "?tab=S02&screen=S02", "setup"), "/workforce/revenue/billing#setup");
 assert.throws(() => tabs.tabUrl("/x", "", "S99"), /unknown_tab/);
 assert.throws(() => tabs.tabUrl("/x", "", "javascript:alert(1)"), /unknown_tab/);
});

test("navigation: every M19 link in the shell catalog selects exactly its own workbench", () => {
 const catalog = JSON.parse(readText("apps/web/lib/app-shell/catalog.json"));
 const m19 = catalog.groups.flatMap(g => g.modules).find(m => m.id === "M19");
 assert.ok(m19, "M19 is in the shell catalog");
 assert.equal(m19.screens.length, 7);
 for (const s of m19.screens) {
  const url = new URL(s.route, "https://example.invalid");
  assert.equal(url.pathname, "/workforce/revenue/billing", `${s.id} lands on the billing page`);
  assert.equal(tabs.tabFromLocation(url.search, url.hash), s.id.replace("M19-", ""), `${s.id} selects its own tab`);
 }
});

test("navigation: the workbench follows the URL and browser history (source contract; not a browser run)", () => {
 const src = readText("apps/web/components/m19/BillingWorkbench.tsx");
 assert.match(src, /tabFromLocation\(window\.location\.search,window\.location\.hash\)/, "reads both the query and the hash");
 assert.match(src, /addEventListener\("hashchange"/, "follows hash changes");
 assert.match(src, /addEventListener\("popstate"/, "follows Back/Forward");
 assert.match(src, /removeEventListener\("hashchange"/);
 assert.match(src, /removeEventListener\("popstate"/);
 assert.match(src, /window\.history\.pushState\(/, "one history entry per choice");
 assert.doesNotMatch(src, /replaceState/, "replaceState would make Back skip workbenches");
 assert.match(src, /useSearchParams\(\)/, "reacts to ?screen= links");
 assert.match(src, /<Suspense fallback=\{null\}><Tabs/, "useSearchParams sits under a Suspense boundary so the page can stay static");
 assert.match(src, /aria-selected=\{tab===x\}/, "the selected tab is exposed to assistive technology");
 assert.match(src, /role="tabpanel" aria-labelledby=\{"m19-tab-"\+tab\}/, "the panel is labelled by the selected tab");
});
