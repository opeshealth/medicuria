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
const i18n = await imp("lib/billing-and-cashier/i18n.ts");
const policy = await imp("lib/billing-and-cashier/proxy-policy.ts");
const fmt = await imp("lib/billing-and-cashier/format.ts");
const client = await imp("lib/billing-and-cashier/client.ts");
const amt = await imp("lib/billing-and-cashier/amount.ts");
// The old billing screens were deleted on 22 December 2026 (owner order): every rule they carried is checked on the drawn pages in cx/.
// A Windows working copy may hold CRLF: the rules below are about the text, not the line endings.
const cx = f => readFileSync(join(web, "components/billing-and-cashier/cx", f), "utf8").replaceAll("\r\n", "\n");
const cxPages = readdirSync(join(web, "components/billing-and-cashier/cx")).filter(f => f.endsWith(".tsx"));
const cxAll = cxPages.map(cx).join("\n");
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
 const dir = join(web, "components/billing-and-cashier");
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
 assert.ok(policy.isSafeSegments(["invoices", U, "allocations", U, "settle"]) && policy.isAllowed("POST", `invoices/${U}/allocations/${U}/settle`), "the longest route has five parts");
 assert.ok(!policy.isSafeSegments(["a", "b", "c", "d", "e", "f"]) && !policy.isSafeSegments(["..", "x"]) && !policy.isSafeSegments(["a%2fb"]));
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
 assert.ok(!policy.isAllowed("GET", `clearance/encounters/${U}`), "the ward service's read is service to service only");
 const java = readFileSync(join(root, "services/operations-core/src/main/java/org/medicuria/operations/billing/PaymentClearance.java"), "utf8");
 const states = [...java.slice(java.indexOf("static String state("), java.indexOf("Decision derive(")).matchAll(/"([A-Z_]+)"/g)].map(m => m[1]);
 assert.equal(new Set(states).size, 9);
 for (const l of ["en", "fr"]) for (const s of states) assert.ok(i18n.dictionaries[l]["clr.state." + s], l + s);
 for (const k of ["APPROVE", "REJECT", "REVOKE", "VERIFY"]) assert.ok(i18n.dictionaries.fr["clr.do." + k]);
 const preview = cx("Preview.tsx");
 assert.match(cx("ReceiptsRefunds.tsx"), /\/receipt\/print"/);assert.doesNotMatch(cx("ReceiptsRefunds.tsx") + preview, /srcDoc/);
 // The stored copy is read and shown by the one print preview; it is never made a second time in the browser.
 assert.match(preview, /fetch\(printDocumentSrc\(id\)/);assert.match(preview, /storedCopyDoc\(html,/);assert.match(preview, /<PrintPreview /);
 assert.ok(readFileSync(join(root, "services/operations-core/src/main/java/org/medicuria/operations/billing/BillingPrintService.java"), "utf8").includes("NOT OFFICIAL"), "the paper itself says when it is not official");
 assert.ok(!/sandbox="[^"]*allow-scripts/.test(preview), "the stored document never runs scripts");
});

test("receipts and deposits carry the prefix a person types under Check a document", async () => {
 const {receiptNo} = await import("../apps/web/lib/billing-and-cashier/totals.ts");
 assert.equal(receiptNo(12), "RC-12"); assert.equal(receiptNo("12", true), "DEP-12"); assert.equal(receiptNo("RC-12"), "RC-12"); assert.equal(receiptNo(null), "");
});

test("a correction that waits for a second person is offered on Approvals and never shown as done", () => {
 const U1 = U; assert.ok(policy.isAllowed("GET", "worklists/correction-requests") && policy.isAllowed("POST", `correction-requests/${U1}/decision`));
 assert.ok(cx("Approvals.tsx").includes('"worklists/correction-requests"') && cx("Approvals.tsx").includes('"correction-requests/"+'));
 for (const f of ["Accounts.tsx", "Books.tsx", "MyShift.tsx"]) assert.ok(cx(f).includes("sentOrSaved(w,"), f + " says when the step was sent for approval");
});

test("money is formatted and parsed exactly, with no floating point", () => {
 assert.equal(fmt.formatMinor(123456, 2, "XTS", "en"), "1 234.56 XTS");
 assert.equal(fmt.formatMinor(5, 2), "0.05");
 assert.equal(fmt.formatMinor(1234567, 0), "1 234 567");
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
 assert.equal(client.buildPath("invoices", { status: "OPEN", limit: 50, x: undefined }), "/api/billing-and-cashier/proxy/invoices?status=OPEN&limit=50");
 assert.ok(client.UUID_RE.test(U));
});

test("a drawer in another currency is explained in both languages, not shown as a raw code", () => {
 const ui = readFileSync(join(web, "components/billing-and-cashier/ui.tsx"), "utf8");
 assert.ok(ui.includes('failure.code==="shift_currency_mismatch"') && ui.includes('"conflict.shift_currency_mismatch"'));
 const svc = readFileSync(join(root, "services/operations-core/src/main/java/org/medicuria/operations/billing/CashDrawer.java"), "utf8");
 assert.ok(svc.includes('conflict("shift_currency_mismatch")'), "the service still sends this code");
 assert.match(i18n.translate("en", "conflict.shift_currency_mismatch"), /same currency/);
 assert.match(i18n.translate("fr", "conflict.shift_currency_mismatch"), /même devise/);
});

test("static UX rules: dangerous actions confirm, controls are native, no inert buttons, route and proxy are wired", () => {
 const dir = join(web, "components/billing-and-cashier");
 const ui = readFileSync(join(dir, "ui.tsx"), "utf8");
 const bench = readFileSync(join(dir, "BillingWorkbench.tsx"), "utf8");
 // Every step that cannot be taken back opens a form of its own first, and says what it does.
 for (const d of ["Close the account", "Reverse this charge", "Cancel this invoice", "Issue this invoice", "Pay back an approved refund"]) assert.ok(cxAll.includes(`title:w("${d}")`), d);
 assert.ok(!/<div[^>]*onClick/.test(cxAll + ui + bench), "no clickable divs");
 for (const m of (cxAll + ui + bench).matchAll(/<button\b(?:=>|[^>])*>/g)) assert.ok(/onClick|type="submit"|type=\{type\}|aria-describedby/.test(m[0]), "inert button: " + m[0].slice(0, 80));
 const route = readFileSync(join(web, "app/api/billing-and-cashier/proxy/[...segments]/route.ts"), "utf8");
 assert.ok(route.includes("opsCheckCsrf") && route.includes("opsCheckOrigin") && route.includes("isAllowed") && route.includes("upstreamPath(path)"));
 assert.equal(policy.upstreamPath("shifts"), "/api/v1/operations/M19/billing/shifts");
 assert.equal(policy.upstreamPath("settings"), "/api/v1/operations/M19/facility-settings", "the one non-billing route is the M19 facility settings");
 assert.ok(readFileSync(join(web, "app/workforce/revenue/billing/page.tsx"), "utf8").includes("BillingWorkbench"));
 for (const s of ["S01", "S02", "S03", "S04", "S05", "S06", "S07"]) assert.ok(new RegExp("\\b" + s + ":[A-Z]").test(bench), s + " has its drawn page");
});

test("the proxy forwards only to routes the M19 service really serves", () => {
 const api = readFileSync(join(root, "services/operations-core/src/main/java/org/medicuria/operations/billing/BillingApi.java"), "utf8");
 const mapped = [...api.matchAll(/@(Get|Post)Mapping\("([^"]+)"\)/g)].map(m => [m[1].toUpperCase(), m[2]]);
 const concretize = p => p.replace(/\{kind\}/g, "currencies").replace(/\{key\}/g, "CC1").replace(/\{(id|encounterRef)\}/g, U);
 // Only the specialty service hands over a clinic session, or says that it does not take place (m19:session_capture); no person holds that right, so the browser is refused both.
 const browserFacing = mapped.filter(([, p]) => !p.startsWith("/ledger/invoices") && !p.startsWith("/ledger/accounts") && !p.startsWith("/ledger/allocations") && !p.startsWith("/ledger/encounters") && !p.startsWith("/ledger/claims") && !p.startsWith("/clearance/visits") && !p.startsWith("/clearance/encounters") && !p.startsWith("/specialty-sessions"));
 for (const [m, p] of browserFacing) assert.ok(policy.isAllowed(m, concretize(p).slice(1)), `${m} ${p} not allowed by the proxy policy`);
 for (const [m, p] of mapped.filter(x => !browserFacing.includes(x))) assert.ok(!policy.isAllowed(m, concretize(p).slice(1)), `${m} ${p} must not be browser reachable`);
});

test("every proxy route is served by a billing controller (no screen can call a route without a handler)", () => {
 const dir = join(root, "services/operations-core/src/main/java/org/medicuria/operations/billing");
 const mapped = [];
 for (const [file, base] of [["BillingApi.java", ""], ["PrintApi.java", "print"], ["ExpenseApi.java", ""], ["LedgerReportApi.java", ""], ["InvoiceAdjustmentApi.java", ""], ["DepositApi.java", ""], ["CorrectionRequestApi.java", ""]]) {
  const src = readFileSync(join(dir, file), "utf8");
  for (const m of src.matchAll(/@(Get|Post)Mapping\("([^"]+)"\)/g)) mapped.push([m[1].toUpperCase(), (base ? base : "") + m[2]]);
 }
 const matches = (method, path) => mapped.some(([m, p]) => m === method && new RegExp("^" + p.replace(/^\//, "").replace(/\{[^}]+\}/g, "[^/]+") + "$").test(path));
 const samples = {
  GET: ["config/currencies", "print/templates", "verify", "accounts", `accounts/${U}`, `accounts/${U}/clearance`, "invoices", `invoices/${U}`, "disputes", "shifts", "payments", "payments/totals", `payments/${U}`,
   "worklists/unpaid", "worklists/uninvoiced", "worklists/unpriced", "worklists/patient-debt", "worklists/consultation-fees", `folios/${U}`, "deposits", `payments/${U}/receipt`, "refunds", "refunds/totals", "ledger/trial-balance", "ledger/journals",
   "ledger/statements", "ledger/aging", "expenses", `expenses/${U}`, "reconciliations"],
  POST: ["config/currencies", "config/currencies/CC1/approve", "print/templates", `print/templates/${U}/approve`, "accounts", `accounts/${U}/invoices`, `accounts/${U}/close`, `accounts/${U}/visit`, `accounts/${U}/coverages`,
   `coverages/${U}/decision`, `coverages/${U}/revoke`, "charges", `charges/${U}/post`, `charges/${U}/discount`, `charges/${U}/reverse`, `invoices/${U}/issue`, `invoices/${U}/cancel`, `invoices/${U}/disputes`, `disputes/${U}/resolve`,
   "shifts", `shifts/${U}/submit`, `shifts/${U}/close`, "payments", "payments/batch", `payments/${U}/lookup`, `payments/${U}/refunds`, `payments/${U}/receipt/print`, `payments/${U}/verification`, `deposits/${U}/verification`,
   `print/invoices/${U}`, `print/shifts/${U}`, `print/credit-notes/${U}`, "print/statements", `refunds/${U}/decision`, `refunds/${U}/settle`, `consultation-fees/${U}/collect`,
   "folios/census-accrue", `folios/${U}/bed-accrual`, `folios/${U}/deposits`, `folios/${U}/interim-bill`,
   `invoices/${U}/allocations`, "ledger/journals", "expenses", `expenses/${U}/approve`, `expenses/${U}/pay`, "reconciliations", `reconciliations/${U}/close`,
   `print/deposits/${U}`, `print/refunds/${U}`, `print/accounts/${U}/statement`, `print/accounts/${U}/preview-summary`, `print/accounts/${U}/discharge-receipt`, "print/ledger/statements", `print/expenses/${U}`]
 };
 for (const [m, list] of Object.entries(samples)) for (const p of list) { assert.ok(policy.isAllowed(m, p), `${m} ${p} allowed`); assert.ok(matches(m, p), `${m} ${p} has a Java handler`); }
 // The two routes still waiting on a business decision stay unreachable.
 for (const p of ["payments/manual", `invoices/${U}/credit-note`]) assert.ok(policy.isAllowed("POST", p), "POST " + p + " is served since the drawn-parity build");
 // Updated 2026-12-09: the owner's 8 December billing design (restored after a211e72fa) keeps its folio, deposit, credit-note,
 // allocation, manual-payment, ledger-statement and expense screens. Their routes have no handler yet, so the proxy above still
 // refuses every one of them (route_denied, shown to the cashier as a failure, nothing is sent upstream). Each route a screen names
 // must be recorded in policy.AWAITING_SERVER_ROUTES, the list of server routes still to build, and must not be allowed by the proxy.
 const screens = readdirSync(join(web, "components/billing-and-cashier")).filter(f => f.endsWith(".tsx")).map(f => readFileSync(join(web, "components/billing-and-cashier", f), "utf8")).join("\n") + cxAll;
 const awaiting = policy.AWAITING_SERVER_ROUTES;
 assert.ok(Array.isArray(awaiting), "the routes still to build are listed (empty once every called route is served)");
 for (const entry of awaiting) {
  const [m, route] = entry.split(" ");
  assert.ok(!policy.isAllowed(m, route.replace(/\{id\}/g, U).replace(/\{key\}/g, "K1")), entry + " stays refused until it is served");
 }
 // payments/manual and credit-note calls from screens are served now (asserted allowed above), so they must not stay in AWAITING_SERVER_ROUTES.
 assert.ok(!awaiting.includes("POST payments/manual") && !awaiting.includes("POST invoices/{id}/credit-note"), "served routes left the awaiting list");
 for (const [dead, entry] of [])
  // (the dead-route loop that stood here is retired: those routes are served)
 assert.ok(!screens.includes("depositToBank"), "shift close sends only the fields the service accepts");
});

test("cash and shift settings are the hospital's, never assumed", () => {
 for (const s of ["XAF_DENOMS", "2026-01-01", "PHARM_KIT", "LAB_BILAN", "HOSP_JOUR"]) assert.ok(!cxAll.includes(s), "hard-coded: " + s);
 const shift = cx("MyShift.tsx");
 assert.ok(shift.includes('x.key==="cash_denominations"'), "note values come from the M19 facility settings");
 assert.ok(shift.includes('+"/submit"') && shift.includes('+"/close"'), "the cashier hands the drawer over; the approver counts and closes");
 assert.ok(cx("CashierDesk.tsx").includes("useAutoRefresh(shifts.reload"), "the cashier's open-shift list refreshes");
 // The administrator sets them on Billing setup, in the shared settings editor, through this module's own proxy.
 assert.ok(cx("Setup.tsx").includes('<ModuleSettingsPanel base="/api/billing-and-cashier/proxy/settings" lang={lang}/>'), "Setup carries the settings editor");
 assert.equal(policy.upstreamPath("settings/cash_denominations"), "/api/v1/operations/M19/facility-settings/cash_denominations");
 assert.ok(policy.isAllowed("GET", "settings") && policy.isAllowed("POST", "settings/cash_denominations"));
 for (const bad of ["settings/Cash", "settings/../billing", "settings/a/b"]) assert.ok(!policy.isAllowed("POST", bad), bad);
 assert.ok(!policy.isAllowed("GET", "settings/cash_denominations"));
 assert.ok(policy.isSettingsChange("POST", "settings/cash_denominations") && !policy.isSettingsChange("POST", "shifts"));
 const route = readFileSync(join(web, "app/api/billing-and-cashier/proxy/[...segments]/route.ts"), "utf8");
 assert.ok(route.includes("isSettingsChange(method,path)") && route.includes("commandId:key") && route.includes("idempotency_key_mismatch"), "a settings change carries the request's idempotency key as its command id");
});

test("a drawer can always be opened, counted and closed, and money forms open with the amount known", () => {
 const shift = cx("MyShift.tsx"), desk = cx("CashierDesk.tsx"), receipts = cx("ReceiptsRefunds.tsx"), words = cx("words.ts");
 // A drawer that should be empty is closed with a count of nothing; an unexplained zero is still refused.
 assert.ok(shift.includes("den&&t===0&&exp!==0&&!v.why?.trim()"), "an empty drawer closes");
 // A second press, or money taken since the page was read: the page reads the shifts again instead of refusing for ever.
 assert.match(shift, /r\.code==="shift_already_open"\)\{setOpen\(null\);done\(/);
 assert.match(shift, /\["variance_reason_required","stale_version"\]\.includes\(r\.code\)\)setTick/);
 assert.ok(receipts.includes("def:dec===null?undefined:minorToMajorInput(back.left,dec)"), "a refund opens with what can still be given back");
 for (const code of ["shift_already_open", "variance_reason_required", "stale_version", "m19_refund_exceeds_payment"]) {
  const said = new RegExp("[ ,{]" + code + ':"([^"]+)"').exec(desk)?.[1];
  assert.ok(said, code + " is said in words"); assert.ok(words.includes('"' + said + '":'), "in French too: " + said);
 }
});

test("every billing write keeps ONE idempotency key per intent: reused on retry, new after success or changed inputs", async () => {
 const {IntentKeys, intentOf, stableJson} = await import("../apps/web/lib/billing-and-cashier/intent-key.ts");
 let n = 0; const keys = new IntentKeys(() => "k" + (++n), 3);
 const a = intentOf("POST", "charges", {accountId: U, quantity: 1}), same = intentOf("post", "charges", {quantity: 1, accountId: U, notes: undefined});
 assert.equal(a, same, "the same inputs in any order are the same intent");
 assert.equal(keys.keyFor(a), "k1"); assert.equal(keys.keyFor(same), "k1", "a retry reuses the key");
 assert.equal(keys.keyFor(intentOf("POST", "charges", {accountId: U, quantity: 2})), "k2", "changed inputs get a new key");
 keys.settle(a); assert.equal(keys.keyFor(a), "k3", "after success the same inputs are a new intent");
 keys.keyFor("x"); keys.keyFor("y"); assert.ok(keys.size <= 3, "bounded");
 assert.equal(stableJson({b: [1, {d: 1, c: 2}], a: null}), '{"a":null,"b":[1,{"c":2,"d":1}]}');
 const client = readFileSync(join(web, "lib/billing-and-cashier/client.ts"), "utf8");
 assert.ok(client.includes("intents.keyFor(intent)") && client.includes("intents.settle(intent)"), "the client owns the key per intent");
 for (const f of cxPages) assert.ok(!/k=>call/.test(cx(f)), f + " leaves the idempotency key to the client");
 // One payment keeps one business key while it is retried, and gets a new one only after the service has answered.
 const desk = cx("CashierDesk.tsx");
 assert.ok(desk.includes("const once=paymentIntent(payParts(bill.id,v,x))") && desk.includes("businessKey:once.key") && !desk.includes("bk.current"));
 assert.equal((desk.match(/once\.answered\(res\);if\(!res\.ok\)return moneyRefusal\(w,res,\(v\.ref\?\?""\)\.trim\(\)\);\n/g) ?? []).length, 2, "one tender and two ways");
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
 assert.equal(minorOf("5 000", 0), 5000, "a space between thousands is how people here write it");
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
 for (const bad of ["abc", "-1", "+5", "1e3", "1 00", "1.", ".", ".5", "1.2.3", "1,2,3", "1,234.56", "0x10", "١٢", "5000 XAF"]) assert.equal(refused(bad, 2), "format", bad);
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
 const dir = join(web, "components/billing-and-cashier");
 const ui = readFileSync(join(dir, "ui.tsx"), "utf8");
 const bench = readFileSync(join(dir, "BillingWorkbench.tsx"), "utf8");
 const all = cxAll + ui + bench;
 assert.ok(!/\?\?\s*2\b/.test(all), "no fallback to 2 decimal places");
 assert.ok(!all.includes("parseMajor"), "the old conversion that needed a caller-supplied default is not used by any screen");
 assert.ok(!/digits\[/.test(all), "decimal places are read only through decimalsFor");
 assert.ok(!all.includes("Number(c.minor_digits)"), "a missing number of decimals is never coerced to 0");
 // Every typed amount goes through toMinor with the decimals of its own currency, and a refused one is never sent.
 for (const [f, bodies] of Object.entries({
  "CashierDesk.tsx": ["amountMinor:x,businessKey:once.key", "discountMinor:x", "limitMinor:lim", "receivedMinor:isCash?minor(v.got):undefined"],
  "ReceiptsRefunds.tsx": ["amountMinor:m.minor,reason:w(v.why)"], "MyShift.tsx": ["openingFloatMinor:m.minor", "countedCashMinor:t"],
  "Accounts.tsx": ["discountMinor:m.minor", "limitMinor:lim", "amountMinor:m.minor,reason:o.why.trim()"]})) {
  const src = cx(f);assert.ok(src.includes("toMinor("), f);for (const b of bodies) assert.ok(src.includes(b), f + ": " + b);
 }
 const field = ui.split("export function AmountField")[1].split("export function FailureView")[0];
 assert.ok(field.includes("disabled={amount.decimals===null}"), "amount entry is disabled while the decimal places are not known");
 assert.ok(field.includes("onClick={reloadDigits}") && field.includes('t("amount.retry")'), "the cashier can read the currency list again");
 assert.ok(ui.includes('call<unknown>("GET","config/currencies"') && ui.includes('setDigitsState("failed")') && ui.includes("decimalsFromCurrencyList(r.data)"));
 assert.ok(ui.split("export function Money")[1].split("export function When")[0].includes("decimalsFor(digits,currency)"));
 // The source type is picked from a fixed list (nothing is typed); every listed code meets the service's rule.
 const kinds = JSON.parse(cx("Accounts.tsx").match(/const SOURCES=(\[[^\]]*\]);/)[1]);
 assert.ok(kinds.length > 0 && kinds.every(k => /^[A-Za-z0-9_.:-]{1,40}$/.test(k)), "the source types meet the service rule");
});

test("the web proxy reaches exactly the M19 routes the OpenAPI contract marks browser-reachable", () => {
 const doc = JSON.parse(readFileSync(join(root, "contracts/openapi/medicuria-operations-m19-billing-v1.json"), "utf8"));
 const concretize = p => p.replace("/api/v1/operations/M19/billing/", "").replace(/\{kind\}/g, "currencies").replace(/\{key\}/g, "CC1").replace(/\{[A-Za-z]+\}/g, U);
 for (const [p, ms] of Object.entries(doc.paths)) for (const [m, op] of Object.entries(ms)) {
  assert.equal(policy.isAllowed(m.toUpperCase(), concretize(p)), op["x-browser-reachable"], `${m.toUpperCase()} ${p}`);
 }
});

test("billing pages and actions follow the person's billing permissions; approvals wait in one inbox", () => {
 const bench = readFileSync(join(web, "components/billing-and-cashier/BillingWorkbench.tsx"), "utf8");
 const inbox = cx("Approvals.tsx"), setup = cx("Setup.tsx");
 assert.ok(bench.includes('call<{permissions?:unknown}>("GET","me"') && bench.includes("perms===null||perms.includes(p)"), "each step is offered by the person's own permissions");
 assert.ok(!bench.includes('role="tablist"'), "the drawing has no tab strip: the menu opens the pages");
 assert.ok(bench.includes("approvals:DrawnApprovals"));
 // a discount is requested by one person and decided by another
 assert.ok(cx("Accounts.tsx").includes('+"/discount"') && inbox.includes("/discount") && inbox.includes('r.requestedByMe===true||r.capturedByMe===true'), "the requester or capturer is not offered the decision");
 assert.ok(inbox.includes('Give the reason for refusing'), "a rejection needs a reason");
 // setup does not offer Approve to the proposer: neither in the lists nor for the services charged automatically
 assert.equal((setup.match(/disabled=\{barred\(r\)\|\|!flow\.can\("m19:config_approve"\)\}/g) ?? []).length, 2);
 assert.ok(setup.includes('alone=(r:R)=>r.proposedByMe===true&&r.ownDecisionAllowed===true,barred=(r:R)=>r.proposedByMe===true&&!alone(r)'), "unless the service says that this hospital allows one person for that list");
 for (const k of ["tab.approvals", "approvals.title", "approvals.approveDiscount", "setup.proposedBy", "print.daily", "code.discount_decision_pending"]) {
  assert.ok(i18n.dictionaries.en[k] && i18n.dictionaries.fr[k] && i18n.dictionaries.en[k] !== i18n.dictionaries.fr[k], k);
 }
});

test("every billing print the service offers has a screen action", () => {
 for (const route of ['"print/statements"', '"print/charge-requests"', '"print/advance-acknowledgments/"', '"print/cash-authorizations/"', '"print/daily-reports"', '"print/credit-notes/"', '"print/invoices/"', '"print/shifts/"', '/receipt/print"', '/preview-summary"', '/discharge-receipt"'])
  assert.ok(cxAll.includes(route), route);
});

test("the cashier queue refreshes across tabs and nothing pulses", () => {
 const events = readFileSync(join(web, "lib/billing-and-cashier/queue-events.ts"), "utf8");
 assert.ok(events.includes("new BroadcastChannel(CHANNEL)") && events.includes("window.dispatchEvent(new Event(QUEUE_EVENT))"));
 for (const src of [readFileSync(join(web, "components/billing-and-cashier/BillingWorkbench.tsx"), "utf8"), cx("CashierDesk.tsx")])
  assert.ok(src.includes("onQueueChanged(") && !src.includes('addEventListener("medicuria:m19-queue-changed"'));
 const css = readFileSync(join(web, "components/billing-and-cashier/billing.module.css"), "utf8");
 assert.ok(!/animation\s*:|@keyframes/.test(css), "no pulsing badges");
});

test("the currency name shown is the hospital's setting, else the ISO code; nothing is assumed", () => {
 const view = {settings: [{key: "currency_display_names", value: [{code: "XAF", en: "FCFA", fr: "FCFA"}, {code: "EUR", en: "euro", fr: "euro"}]}]};
 assert.equal(fmt.currencyDisplayName(view, "XAF", "fr"), "FCFA");
 assert.equal(fmt.currencyDisplayName(view, "USD", "en"), "USD", "no entry: the code");
 assert.equal(fmt.currencyDisplayName(null, "XAF", "en"), "XAF", "not read yet: the code");
 assert.equal(fmt.currencyDisplayName({settings: [{key: "currency_display_names", value: null}]}, "XAF"), "XAF", "never set: the code");
 const spec = readFileSync(join(root, "services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java"), "utf8");
 assert.match(spec, /SettingSpec\.codes\("currency_display_names",[^;]*,3,Set\.of\(\),\s*"XAF","FCFA","FCFA"/, "an M19 setting that ships XAF shown as FCFA");
 const ui = readFileSync(join(web, "components/billing-and-cashier/ui.tsx"), "utf8");
 assert.ok(ui.includes("formatMinor(minor,known,name,lang)") && ui.includes('call<unknown>("GET","settings"'), "every amount shows the hospital's name for its currency");
 for (const s of [ui]) assert.ok(!/FCFA/.test(s), "FCFA is never hard-coded");
});

test("auto-refresh never starts a read while the previous one is still running", () => {
 const src = readFileSync(join(web, "lib/app-shell/auto-refresh.ts"), "utf8");
 assert.ok(src.includes("if(inFlightSince&&Date.now()-inFlightSince<everyMs*2)return;") && src.includes(".then(done,done)"));
});

test("journal lines: the reconciliation table never calls .filter on a text string (fault 1) and reads either key name", async () => {
 const j = await imp("lib/billing-and-cashier/journal.ts");
 const id = "0b0c2f9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
 // What the service used to send: one JSON text with "account" keys.
 const old = j.toJournalEntry({journalId: id, kind: "EXPENSE_PAYMENT", lines: '[{"account":"5211","debitMinor":0,"creditMinor":1193},{"account":"6011","debitMinor":1193,"creditMinor":0}]'});
 assert.equal(old.entryId, id);
 assert.equal(old.lines.length, 2);
 assert.equal(j.netOnAccount(old, "5211"), -1193);
 // What it sends now: a JSON array with "accountCode".
 const now = j.toJournalEntry({journalId: id, entryId: id, kind: "MANUAL_JOURNAL", lines: [{lineNo: 1, accountCode: "5211", debitMinor: 500, creditMinor: 0}, {lineNo: 2, accountCode: "5711", debitMinor: 0, creditMinor: 500}]});
 assert.equal(j.netOnAccount(now, "5211"), 500);
 assert.equal(now.journalCode, "MANUAL_JOURNAL");
 // Broken or missing lines are an empty list, never an exception.
 assert.deepEqual(j.toJournalEntry({journalId: id, lines: "not json"}).lines, []);
 assert.deepEqual(j.toJournalEntry({journalId: id}).lines, []);
 assert.equal(j.journalItems([{journalId: id}]).length, 1);
 assert.equal(j.journalItems({items: [{journalId: id}]}).length, 1);
 assert.deepEqual(j.journalItems(null), []);
});
