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
const amt = await imp("lib/m19/amount.ts");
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

test("clearance and the P11 receipt register: routes, states and the official mark", () => {
 assert.ok(policy.isAllowed("GET", `accounts/${U}/clearance`));
 for (const p of [`accounts/${U}/visit`, `accounts/${U}/coverages`, `coverages/${U}/decision`, `coverages/${U}/revoke`, `payments/${U}/verification`]) assert.ok(policy.isAllowed("POST", p), p);
 assert.ok(policy.isAllowed("POST", "config/clearance-policies") && policy.isAllowed("POST", `config/clearance-policies/${U}/approve`) && policy.isAllowed("GET", "print/templates") && policy.isAllowed("POST", `print/templates/${U}/approve`));
 assert.ok(!policy.isAllowed("POST", `print/receipts/${U}`));
 assert.deepEqual(i18n.buildConfigBody("clearance-policies", { routineCheck: "false", maxCoverageDays: "30", basisRef: "P" }).body, { routineCheck: false, maxCoverageDays: 30, basisRef: "P" });
 assert.ok(!policy.isAllowed("GET", `clearance/visits/${U}`), "the M03 read is service to service only");
 const java = readFileSync(join(root, "services/operations-core/src/main/java/org/medicuria/operations/billing/PaymentClearance.java"), "utf8");
 const states = [...java.slice(java.indexOf("static String state("), java.indexOf("private Decision derive")).matchAll(/"([A-Z_]+)"/g)].map(m => m[1]);
 assert.equal(new Set(states).size, 9);
 for (const l of ["en", "fr"]) for (const s of states) assert.ok(i18n.dictionaries[l]["clr.state." + s], l + s);
 for (const k of ["APPROVE", "REJECT", "REVOKE", "VERIFY"]) assert.ok(i18n.dictionaries.fr["clr.do." + k]);
 const s05 = readFileSync(join(web, "components/m19/Screens.tsx"), "utf8").split("export function S05")[1].split("export function S06")[0];
 assert.match(s05, /body:\{locale:lang\}/);assert.match(s05, /src=\{printDocumentSrc\(String\(printed\.documentId\)\)\}/);assert.doesNotMatch(s05, /srcDoc/);assert.match(s05, /s05\.notOfficial/);
 assert.ok(!/sandbox="[^"]*allow-scripts/.test(s05), "the stored document never runs scripts");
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

test("a drawer in another currency is explained in both languages, not shown as a raw code", () => {
 const ui = readFileSync(join(web, "components/m19/ui.tsx"), "utf8");
 assert.ok(ui.includes('failure.code==="shift_currency_mismatch"') && ui.includes('"conflict.shift_currency_mismatch"'));
 const svc = readFileSync(join(root, "services/operations-core/src/main/java/org/medicuria/operations/billing/CashierService.java"), "utf8");
 assert.ok(svc.includes('conflict("shift_currency_mismatch")'), "the service still sends this code");
 assert.match(i18n.translate("en", "conflict.shift_currency_mismatch"), /same currency/);
 assert.match(i18n.translate("fr", "conflict.shift_currency_mismatch"), /même devise/);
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
 const api = readFileSync(join(root, "services/operations-core/src/main/java/org/medicuria/operations/billing/BillingApi.java"), "utf8");
 const mapped = [...api.matchAll(/@(Get|Post)Mapping\("([^"]+)"\)/g)].map(m => [m[1].toUpperCase(), m[2]]);
 const concretize = p => p.replace(/\{kind\}/g, "currencies").replace(/\{key\}/g, "CC1").replace(/\{id\}/g, U);
 const browserFacing = mapped.filter(([, p]) => !p.startsWith("/ledger/invoices") && !p.startsWith("/ledger/accounts") && !p.startsWith("/ledger/allocations") && !p.startsWith("/ledger/encounters") && !p.startsWith("/ledger/claims") && !p.startsWith("/clearance/visits"));
 for (const [m, p] of browserFacing) assert.ok(policy.isAllowed(m, concretize(p).slice(1)), `${m} ${p} not allowed by the proxy policy`);
 for (const [m, p] of mapped.filter(x => !browserFacing.includes(x))) assert.ok(!policy.isAllowed(m, concretize(p).slice(1)), `${m} ${p} must not be browser reachable`);
});

test("M19 French text is written with its accents (no unaccented forms of common words)",()=>{
 const fr=Object.values(i18n.dictionaries.fr).join(" ");
 assert.ok(fr.length>3000,"the French dictionary was found");
 for(const wrong of ["ete","etre","etat","unite","configure","approuve","approuvee","Recu","recu","Reference","numero","differer","Especes","especes","Verifier","apres","Parametrage","creer","Cree","Reessayer","Reessayez","Emise","Echoue"])
  assert.ok(!new RegExp("(^|[^\\p{L}])"+wrong+"([^\\p{L}]|$)","u").test(fr),"unaccented French word: "+wrong);
 for(const right of ["été","être","état","unité","Reçu","Référence","numéro","Espèces","Vérifier","Paramétrage","Réessayer","Solde dû"])assert.ok(fr.includes(right),"accented French present: "+right);
 assert.ok(fr.includes("L'annulation comptabilise des"),"the present-tense verb 'comptabilise' is correct and stays unaccented");
 assert.equal(i18n.dictionaries.fr["s02.tax"],"Taxe","the noun 'Taxe' stays unaccented");
});

// ---- typed-amount safety: the screen never assumes a number of decimal places (5000 XAF must never be sent as 500000)
const refused = (input, decimals) => { const r = amt.toMinor(input, decimals); assert.equal(r.ok, false, `${input}/${decimals} must be refused`); assert.equal(amt.minorOrNull(r), null); return r.reason; };
const minorOf = (input, decimals) => { const r = amt.toMinor(input, decimals); assert.equal(r.ok, true, `${input}/${decimals} must be accepted`); assert.equal(r.decimals, decimals); return r.minor; };

test("a currency with no decimal places: 5000 stays 5000 and a decimal part is refused, never dropped", () => {
 assert.equal(minorOf("5000", 0), 5000);
 assert.equal(minorOf(" 5000 ", 0), 5000);
 assert.equal(minorOf("0", 0), 0);
 assert.equal(minorOf("0005000", 0), 5000);
 assert.equal(refused("5000.00", 0), "too_many_decimals");
 assert.equal(refused("5000,5", 0), "too_many_decimals");
 assert.equal(refused("5,000", 0), "too_many_decimals", "a thousands comma is not read as 5000 or as 5");
 const p = amt.amountProblem(amt.toMinor("5000.5", 0), "XAF", "ready", 0);
 assert.deepEqual([p.key, p.tone, p.blocked], ["amount.whole", "error", false]);
});

test("currencies with two and three decimal places convert exactly, and extra decimals are refused without rounding", () => {
 assert.equal(minorOf("5000", 2), 500000);
 assert.equal(minorOf("12.50", 2), 1250);
 assert.equal(minorOf("12,5", 2), 1250);
 assert.equal(minorOf("0.10", 2), 10);
 assert.equal(minorOf("0.07", 2), 7);
 assert.equal(minorOf("0.29", 2), 29, "0.29 * 100 is 28.999… in floating point");
 assert.equal(minorOf("19.99", 2), 1999);
 assert.equal(minorOf("1.15", 2), 115);
 assert.equal(refused("1.005", 2), "too_many_decimals");
 assert.equal(refused("1.999", 2), "too_many_decimals");
 assert.equal(minorOf("5000", 3), 5000000);
 assert.equal(minorOf("1.005", 3), 1005);
 assert.equal(minorOf("0.001", 3), 1);
 assert.equal(minorOf("12,5", 3), 12500);
 assert.equal(refused("1.0005", 3), "too_many_decimals");
 assert.equal(minorOf("1.2345", 4), 12345);
 const p = amt.amountProblem(amt.toMinor("1.005", 2), "XTS", "ready", 2);
 assert.deepEqual([p.key, p.vars.n, p.vars.currency], ["amount.tooManyDecimals", 2, "XTS"]);
});

test("unknown decimal places: the amount is refused and nothing can be sent; there is no default", () => {
 for (const d of [undefined, null, NaN, 2.5, -1, 5, "2", "0", {}, true]) assert.equal(refused("5000", d), "unknown_decimals", String(d));
 assert.equal(refused("", undefined), "unknown_decimals");
 assert.equal(amt.decimalsFor({}, "XAF"), null);
 assert.equal(amt.decimalsFor(null, "XAF"), null);
 assert.equal(amt.decimalsFor({ XAF: 0 }, ""), null);
 assert.equal(amt.decimalsFor({ XAF: 0 }, undefined), null);
 assert.equal(amt.decimalsFor({ XAF: 0 }, "XAF"), 0, "zero decimal places is a known value, not a missing one");
 assert.equal(amt.decimalsFor({ XAF: 0 }, "constructor"), null);
 assert.equal(amt.decimalsFor({ XAF: 0 }, "toString"), null);
 assert.equal(amt.decimalsFor({ XTS: 7 }, "XTS"), null);
 const map = amt.decimalsFromCurrencyList([
  { code: "XAF", minor_digits: 0, status: "ACTIVE" }, { code: "XTS", minor_digits: 2, status: "RETIRED" }, { code: "XXA", minor_digits: "3", status: "ACTIVE" },
  { code: "XXB", minor_digits: 2, status: "DRAFT" }, { code: "XXC", minor_digits: null, status: "ACTIVE" }, { code: "XXD", status: "ACTIVE" },
  { code: "XXE", minor_digits: 5, status: "ACTIVE" }, { code: "XXF", minor_digits: 1.5, status: "ACTIVE" }, { code: "xxg", minor_digits: 2, status: "ACTIVE" },
  { code: "XXH", minor_digits: "", status: "ACTIVE" }, { code: "XXI", minor_digits: 2 }, null, "XAF"]);
 assert.deepEqual(map, { XAF: 0, XTS: 2, XXA: 3 }, "only approved rows with a whole number of decimals from 0 to 4 are used; a missing value is never read as 0");
 for (const notAList of [undefined, null, {}, "x", 5]) assert.deepEqual(amt.decimalsFromCurrencyList(notAList), {});
 for (const c of ["XXB", "XXC", "XXD", "XXE", "XXH", "XXI"]) assert.equal(refused("5000", amt.decimalsFor(map, c)), "unknown_decimals", c);
 const why = (cur, state) => amt.amountProblem(amt.toMinor("5000", amt.decimalsFor(map, cur)), cur, state, amt.decimalsFor(map, cur));
 assert.deepEqual([why("", "ready").key, why("", "ready").blocked, why("", "ready").retry], ["amount.needCurrency", true, false]);
 assert.deepEqual([why("XOF", "loading").key, why("XOF", "loading").blocked, why("XOF", "loading").retry], ["amount.reading", true, false]);
 assert.deepEqual([why("XOF", "failed").key, why("XOF", "failed").blocked, why("XOF", "failed").retry], ["amount.listFailed", true, true]);
 assert.deepEqual([why("XOF", "ready").key, why("XOF", "ready").blocked, why("XOF", "ready").retry], ["amount.notListed", true, true]);
 assert.equal(why("XAF", "failed"), null, "decimals already read stay usable");
});

test("malformed amounts are refused and very large amounts stay exact up to the service limit", () => {
 for (const bad of ["abc", "-1", "+5", "1e3", "1 000", "1.", ".", ".5", "1.2.3", "1,2,3", "1,234.56", "0x10", "١٢", "5000 XAF"]) assert.equal(refused(bad, 2), "format", bad);
 assert.equal(refused("", 2), "empty");
 assert.equal(refused("   ", 0), "empty");
 assert.equal(minorOf("999999999999999", 0), 999999999999999);
 assert.equal(minorOf("9999999999999.99", 2), 999999999999999);
 assert.equal(minorOf("8765432109876.54", 2), 876543210987654);
 assert.equal(minorOf("123456789012.345", 3), 123456789012345);
 assert.equal(minorOf("1000000000000000", 0), 1000000000000000, "the service limit itself is accepted");
 assert.equal(minorOf("10000000000000.00", 2), 1000000000000000);
 assert.ok(Number.isSafeInteger(minorOf("1000000000000000", 0)));
 assert.equal(refused("1000000000000001", 0), "too_large");
 assert.equal(refused("10000000000000.01", 2), "too_large");
 assert.equal(refused("90071992547409.93", 2), "too_large", "beyond exact integers: refused, never approximated");
 assert.equal(refused("9".repeat(40), 0), "too_large");
 assert.equal(amt.MAX_MINOR_TEXT, "1000000000000000");
 const body = readFileSync(join(root, "services/operations-core/src/main/java/org/medicuria/operations/billing/Body.java"), "utf8");
 assert.ok(body.includes("l>=0&&l<=1_000_000_000_000_000L"), "the limit matches the billing service's own amount limit");
 for (const reason of ["empty", "format", "too_many_decimals", "too_large"]) {
  const p = amt.amountProblem({ ok: false, reason }, "XTS", "ready", 2);
  assert.ok(i18n.dictionaries.en[p.key] && i18n.dictionaries.fr[p.key], p.key);
 }
 for (const k of ["amount.needCurrency", "amount.reading", "amount.listFailed", "amount.notListed", "amount.retry", "amount.whole", "amount.readAs", "amount.positive", "field.required", "field.choose", "field.reference", "s02.qtyRule", "s02.sourceKindRule", "s04.overDue", "s04.receivedLow", "s06.overPayment", "setup.wholeNumber", "setup.instant"])
  assert.ok(i18n.dictionaries.en[k] && i18n.dictionaries.fr[k] && i18n.dictionaries.en[k] !== i18n.dictionaries.fr[k], k);
});

test("the billing screens convert typed amounts only through the safe function and keep every request body", () => {
 const dir = join(web, "components/m19");
 const screens = readFileSync(join(dir, "Screens.tsx"), "utf8");
 const ui = readFileSync(join(dir, "ui.tsx"), "utf8");
 const bench = readFileSync(join(dir, "BillingWorkbench.tsx"), "utf8");
 const all = screens + ui + bench;
 assert.ok(!/\?\?\s*2\b/.test(all), "no fallback to 2 decimal places");
 assert.ok(!all.includes("parseMajor"), "the old conversion that needed a caller-supplied default is not used by any screen");
 assert.ok(!/digits\[/.test(all), "decimal places are read only through decimalsFor");
 assert.ok(!all.includes("Number(c.minor_digits)"), "a missing number of decimals is never coerced to 0");
 assert.equal((screens.match(/useAmount\(/g) ?? []).length, 7, "credit limit, discount, payment, cash received, refund, opening float, counted cash");
 for (const id of ["clr-l", "s02-da", "s04-a", "s04-r", "s06-a", "s07-f", "s07-cc"]) assert.ok(screens.includes(`<AmountField id="${id}"`), id);
 for (const v of ["const lim=useAmount(limit,cur);const minor=lim.minor;", "discMinor=dlg?.kind===\"discount\"?discAmt.minor:null;", "const minor=amt.minor;const recMinor=received===\"\"?null:rec.minor;",
   "const amt=useAmount(amount,p?.currency);const minor=amt.minor;", "const fl=flAmt.minor;", "const cm=cmAmt.minor;"]) assert.ok(screens.includes(v), v);
 for (const b of ['body:{kind,limitMinor:kind==="CREDIT"?minor:undefined,basisRef:basis.trim(),validUntil:new Date(until).toISOString()}', "body:{discountMinor:discMinor,basisRef:basis.trim(),expectedVersion:dlg!.version}",
   "body:{invoiceId:inv,tenderCode:tender,amountMinor:minor,businessKey:bk.current,externalRef:ext.trim()||undefined,receivedMinor:isCash?recMinor:undefined}", "body:{amountMinor:minor,reason:reason.trim()}",
   "body:{currency:cur,openingFloatMinor:fl}", "body:{countedCashMinor:cm,varianceReason:why.trim()||undefined}"]) assert.ok(screens.includes(b), "request body kept: " + b);
 for (const guard of ["(kind===\"CREDIT\"&&(minor===null||minor<=0))", "disabled={discMinor===null||basis.trim()===\"\"}", "const bad=!invoice||!tt||minor===null||minor<=0", "if(bad||minor===null)return;",
   "const bad=!p||minor===null||minor<=0", "if(fl===null||!cur)return;", "disabled={cm===null}"]) assert.ok(screens.includes(guard), "nothing is sent without an exact amount: " + guard);
 const field = ui.split("export function AmountField")[1].split("export function FailureView")[0];
 assert.ok(field.includes("disabled={amount.decimals===null}"), "amount entry is disabled while the decimal places are not known");
 assert.ok(field.includes("onClick={reloadDigits}") && field.includes('t("amount.retry")'), "the cashier can read the currency list again");
 assert.ok(ui.includes('call<unknown>("GET","config/currencies"') && ui.includes('setDigitsState("failed")') && ui.includes("decimalsFromCurrencyList(r.data)"));
 assert.ok(ui.split("export function Money")[1].split("export function When")[0].includes("decimalsFor(digits,currency)"));
 assert.ok(screens.includes('error={kind!==""&&!kindOk?t("s02.sourceKindRule"):null}') && screens.includes("const kindOk=/^[A-Za-z0-9_.:-]{1,40}$/.test(kind);"), "the source type rule is explained and unchanged");
});
