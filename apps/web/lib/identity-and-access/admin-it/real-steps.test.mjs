// The drawn forms and steps of access and hospital set-up reach the service that owns the record, or say that they are only a note (audit 08, 09, 10).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.resolve(here, "../../..");
const ts = createRequire(path.join(web, "package.json"))("typescript");
const ok = data => ({ok: true, status: 200, data});

/** bindings.ts and its register files, run as the page runs them. `answers` gives what each address answers; every write is kept in `sent`. */
function app(answers = {}, noted = []) {
  const sent = [], at = p => Object.hasOwn(answers, p) ? answers[p] : undefined;
  const access = async (method, p, o = {}) => {
    if (method === "POST") { sent.push({path: p, body: o.body}); return at("POST " + p) ?? ok({status: "OK"}); }
    const a = at(p); return a === undefined ? {ok: false, status: 503, code: "unavailable"} : a.ok === false ? a : ok(a);
  };
  class OperationsError extends Error { constructor(code, status) { super(code); this.status = status; } }
  const operations = async (p, o) => {
    if (o) { sent.push({path: p, body: o.body}); const a = at("POST " + p); if (a?.refused) throw new OperationsError(a.refused, 409); return a ?? {version: (o.body.expectedVersion ?? 0) + 1}; }
    if (/^admin-registers\//.test(p)) return noted;
    const a = at(p); if (a === undefined) throw new OperationsError("unavailable", 503); return a;
  };
  let n = 0;
  const stubs = [
    [/facility-configuration\/api$/, {call: operations, OperationsError}], [/^\.\/client(\.ts)?$|^\.\.\/\.\.\/client$|\/identity-and-access\/client$/, {call: access, SCREENS: "screens"}],
    [/facility-profile$/, {showDate: v => String(v).slice(0, 10), showTime: v => String(v), facilityToday: () => "2026-12-24", facilityInstant: (d, t) => d + "T" + t + ":00.000Z", facilityCurrencyCode: () => "XAF"}],
    [/state-words$/, {stateWord: (_l, x) => String(x ?? "")}], [/viewer-access$/, {mayRead: () => true}], [/\/uuid$/, {uuidV4: () => "id-" + ++n}],
    [/billing-and-cashier\/client$/, {call: access}], [/access-people$/, {readPeople: async () => new Map(at("people") ?? [])}],
    [/\/(audit|privacy|integrations|content|offline|reliability|fleet)[^/]*\/client$|devices|intent-call/, {call: access, api: access}],
  ];
  const cache = new Map();
  const load = file => {
    if (cache.has(file)) return cache.get(file).exports;
    const module = {exports: {}}; cache.set(file, module);
    const js = ts.transpileModule(readFileSync(file, "utf8"), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true}}).outputText;
    new Function("require", "module", "exports", js)(name => {
      const local = name.startsWith("./") && file.includes("bindings");
      const stub = local ? null : stubs.find(([re]) => re.test(name)); if (stub) return stub[1];
      const base = path.resolve(path.dirname(file), name);
      const found = [base, base + ".ts", base + ".tsx", base + ".mjs", base + "/index.ts"].find(f => existsSync(f) && /\.(ts|tsx|mjs)$/.test(f));
      if (!found) return {};
      return /\.mjs$/.test(found) ? createRequire(import.meta.url)(found) : load(found);
    }, module, module.exports);
    return module.exports;
  };
  return {B: load(path.join(here, "bindings.ts")).BINDINGS, sent, load};
}
const ctx = {lang: "en", who: x => "who:" + x, patient: String};
const rows = async (b, c = ctx) => { const r = await b.read(); assert.equal(r.ok, true, r.code); return r.items.map(x => b.map(x, c)); };
const item = (id, recordType, status, fields = {}, version = 3) => ({id, recordType, status, version, fields});
const node = (id, status, more = {}) => ({id, key: id, recordType: "CONFIGURATION", status, version: 3, title: id, parentKey: null, departmentRef: "", effectiveAt: "", ...more});

test("End now, Withdraw and Remove the access are asked of the service that holds the access", async () => {
  const {B, sent} = app({requests: {items: [{request_id: "r1", actor_id: "p1", permissions: ["a"], status: "APPROVED", shift_from: "2026-12-01T00:00:00Z", valid_until: "2026-12-11T00:00:00Z", reason: "night cover"}]},
    privileges: {items: [{privilege_id: "v1", subject_id: "p1", status: "APPROVED"}]}, audit: {items: []}});
  const [request] = await rows(B.requests);
  assert.deepEqual([request.st, request.v.why, request.v.days], ["ACTIVE", "night cover", "10"]);
  assert.equal(B.requests.acts.end.recordOnly, undefined);
  await B.requests.acts.end.run(request, {why: "work is done"}, ctx);
  const [privilege] = await rows(B.privileges);
  await B.privileges.acts.revoke.run(privilege, {why: "left the ward"}, ctx);
  assert.deepEqual(sent.map(x => x.path), ["access-requests/r1/end", "privileges/v1/withdrawal"]);
  for (const x of sent) assert.ok(x.body.commandId && x.body.reason.length >= 5);
});

test("a request whose access has ended reads Closed; an older answer without that word keeps its state", async () => {
  const base = {actor_id: "p1", permissions: [], status: "APPROVED"};
  const {B} = app({requests: {items: [{...base, request_id: "a", held: false}, {...base, request_id: "b", held: true}, {...base, request_id: "c"}]}});
  assert.deepEqual((await rows(B.requests)).map(r => r.st), ["CLOSED", "ACTIVE", "ACTIVE"]);
});

test("a new privilege and a renewal are real requests with a person and a procedure from the lists", async () => {
  const {B, sent} = app({people: [["p1", "Awa Test"]], procedures: {items: ["SUTURE"]}, audit: {items: []},
    privileges: {items: [{privilege_id: "v1", subject_id: "p1", status: "APPROVED", procedure_code: "SUTURE", credential_ref: "C1", evidence_ref: "E1"}]}});
  const form = await B.privileges.create.load();
  const pick = k => form.fields.find(f => f.k === k).opts;
  assert.match(pick("name"), /Awa Test/);
  const v = {name: pick("name"), proc: pick("proc"), cred: "Diploma 12", ev: "File 7", from: "2026-12-24", to: "2027-12-24"};
  assert.equal(B.privileges.create.check(v, ctx), null);
  assert.equal(B.privileges.create.check({...v, to: "2026-12-24"}, ctx), "dates");
  assert.deepEqual(await B.privileges.create.run(v, ctx), {ok: true});
  const [row] = await rows(B.privileges);
  await B.privileges.acts.renew.run(row, {nto: "2027-06-01"}, ctx);
  assert.deepEqual(sent.map(x => [x.path, x.body.subjectId, x.body.procedureCode, x.body.credentialRef]), [["privileges", "p1", "SUTURE", "Diploma 12"], ["privileges", "p1", "SUTURE", "C1"]]);
});

test("a list the form needs that was not read stops the form with a reason", async () => {
  assert.deepEqual(await app().B.privileges.create.load(), {code: "list_not_read"});
});

test("an empty procedure list is said as such, not as a list that could not be read", async () => {
  const people = [["p1", "Awa Test"]];
  assert.deepEqual(await app({people, procedures: {items: []}}).B.privileges.create.load(), {code: "no_procedures"});
  assert.deepEqual(await app({people}).B.privileges.create.load(), {code: "list_not_read"});
  assert.equal(app().load(path.join(here, "refusals.ts")).SAYS.no_procedures?.length, 2);
});

test("the lines added to an incident are read back for its history, newest first", async () => {
  const line = (text, at, kind = "NOTE") => ({kind, text, actorId: "p1", at});
  const {B} = app({"incidents/i1": {id: "i1", timeline: [line("Printer checked", "2026-12-24T08:00:00Z"), line("Printer replaced", "2026-12-24T09:00:00Z")]}});
  const read = await B.incidents.history("i1", ctx);
  assert.deepEqual(read.map(l => [l.by, l.what, l.note]), [["who:p1", "Added to the timeline", "Printer replaced"], ["who:p1", "Added to the timeline", "Printer checked"]]);
  assert.deepEqual(await B.incidents.history("gone", ctx), []);
});

test("a noted room keeps one language after its last step is read", async () => {
  const noted = [{recordRef: "r1", step: "start", toState: "DRAFT", values: {code: "CR1", name: "Room 1", parent: "Medicine|Médecine"}, actorId: "p1", recordedAt: "2026-12-24T08:00:00Z"}];
  const {B} = app({"M29/hierarchy": {nodes: []}}, noted);
  assert.equal((await rows(B.locations))[0].v.parent, "Medicine");
  assert.equal((await rows(B.locations, {...ctx, lang: "fr"}))[0].v.parent, "Médecine");
});

test("Request access asks the identity service for the rights of one job for some days; a retry is the same request", async () => {
  const lists = {people: [["p1", "Awa Test"]], "staff-jobs": {jobs: [{code: "nurse", name_en: "Nurse", name_fr: "Infirmier", permissions: ["m1:read", "m2:write"]}]}, "my-authorities": {requestsAddToJob: true}};
  const {B, sent} = app({...lists, "POST requests": {ok: false, status: 0, code: "grant_admin_unavailable"}});
  const form = await B.requests.create.load(), pick = k => form.fields.find(f => f.k === k).opts;
  const v = {who: pick("who"), what: pick("what"), why: "covers the night shift", days: "3"};
  assert.equal(B.requests.create.recordOnly, undefined);
  assert.equal(B.requests.create.check(v, ctx), null);
  assert.equal(B.requests.create.check({...v, days: "0"}, ctx), "days");
  assert.equal(B.requests.create.check({...v, why: "no"}, ctx), "reason");
  await B.requests.create.run(v, ctx); await B.requests.create.run(v, ctx);
  assert.equal(sent.length, 2); assert.deepEqual(sent[0], sent[1]);
  const b = sent[0].body;
  assert.deepEqual([sent[0].path, b.actorId, b.permissions, b.reason], ["requests", "p1", ["m1:read", "m2:write"], "covers the night shift"]);
  assert.equal(Date.parse(b.validUntil) - Date.parse(b.shiftFrom), 3 * 86400000);
  assert.deepEqual(await app({...lists, "my-authorities": {}}).B.requests.create.load(), {code: "not_supported"});
});

test("a drawn form with no service is a note; a template and a competency are made on their own page, never as a note", () => {
  const {B} = app();
  assert.equal(B.messages.create.recordOnly, true);
  for (const page of ["templates", "competency"]) { assert.equal(B[page].create, undefined, page); assert.match(B[page].makeAt, /^\/workforce\/.*\?forms=open/, page); }
  const ui = readFileSync(path.join(web, "components/identity-and-access/admin-it/Register.tsx"), "utf8");
  assert.match(ui, /if\(binding\?\.makeAt\)\{router\.push\(binding\.makeAt\);return;\}/);
  assert.match(readFileSync(path.join(web, "components/content/Governance.tsx"), "utf8"), /id="competency-form"/);
  for (const page of ["requests", "facility", "locations", "services", "publications", "privileges", "reviews"]) assert.ok(!B[page].create.recordOnly, page);
});

test("the four hospital set-up forms make a real draft", async () => {
  const {B, sent} = app({"M29/hierarchy": {nodes: []}, "M29/items?limit=100": [], "config/currencies": [{code: "XAF", status: "ACTIVE", minor_digits: 0}]});
  await B.facility.create.load(); await B.services.create.load?.();
  const made = [];
  for (const [page, v] of [["facility", {name: "Bloc B", kind: "Department|Service", owner: "Head nurse", impact: "New rooms"}],
    ["locations", {code: "W-1", name: "Ward 1", parent: "Medicine|Médecine", type: "Ward|Salle", from: "2026-12-30", impact: "New beds"}],
    ["services", {name: "Plâtre", dept: "Surgery|Chirurgie", who: "Surgeon", price: "5000", impact: "New price"}],
    ["publications", {what: "Visiting\nhours", impact: "All wards", at: "2026-12-30", back: "Old hours"}]]) {
    assert.equal(B[page].create.check?.(v, ctx) ?? null, null, page);
    assert.deepEqual(await B[page].create.run(v, ctx), {ok: true}, page); made.push(sent.at(-1));
  }
  assert.ok(made.every(x => x.path === "M29/items" && x.body.commandId));
  assert.deepEqual(made.map(x => x.body.recordType), ["CONFIGURATION", "CONFIGURATION", "SERVICE", "CONFIGURATION"]);
  const [f, l, s, p] = made.map(x => x.body.fields);
  assert.deepEqual([f.owner, f.areaKind, l.locationRef, l.effectiveAt, l.departmentRef], ["Head nurse", "Department", "W-1", "2026-12-30T00:00:00.000Z", "Medicine"]);
  assert.deepEqual([s.serviceCode, s.amountMinor, s.currency, s.deliveredBy], ["platre", 5000, "XAF", "Surgeon"]);
  assert.deepEqual([p.title, p.rollbackPlan], ["Visiting hours", "Old hours"]);
  for (const x of [f, l, s, p]) for (const [k, v] of Object.entries(x)) if (/Ref$|schemaVersion|serviceCode/.test(k)) assert.match(v, /^[a-zA-Z0-9_.:/-]{1,160}$/, k);
});

test("a fee is not sent when the currency was not read, and a code in use is refused before it is sent", async () => {
  const {B, sent} = app({"M29/hierarchy": {nodes: [node("W-1", "PUBLISHED")]}, "M29/items?limit=100": []});
  assert.equal((await B.services.create.run({name: "X", dept: "Surgery|Chirurgie", who: "Y", price: "5", impact: "z"}, ctx)).code, "fee");
  await B.locations.read();
  assert.equal(B.locations.create.check({code: "W-1", name: "x"}, ctx), "code_used");
  assert.equal(B.locations.create.check({code: "W 1", name: "x"}, ctx), "code");
  assert.equal(sent.length, 0);
});

test("Approve checks and then puts in force, each with the version the service gave", async () => {
  const {B, sent} = app({"M29/items?limit=100": [item("s1", "SERVICE", "SERVICE_DRAFT", {title: "Plaster"}), item("c1", "CONFIGURATION", "REVIEWED", {title: "Hours"})]});
  const list = await rows(B.publications);
  await B.publications.acts.ok.run(list[0], {}, ctx); await B.publications.acts.ok.run(list[1], {}, ctx);
  assert.deepEqual(sent.map(x => [x.path.split("/")[2], x.body.action, x.body.expectedVersion]),
    [["s1", "REVIEW_SERVICE", 3], ["s1", "PUBLISH_SERVICE", 4], ["c1", "PUBLISH", 3]]);
});

test("a refused check stops Approve", async () => {
  const items = {"M29/items?limit=100": [item("c1", "CONFIGURATION", "DRAFT", {title: "Hours"})]};
  const no = app({...items, "POST M29/items/c1/transitions": {refused: "maker_checker_denied"}});
  const [r] = await rows(no.B.publications);
  assert.deepEqual(await no.B.publications.acts.ok.run(r, {}, ctx), {ok: false, code: "maker_checker_denied"});
  assert.equal(no.sent.length, 1);
});

test("when only the second half of Approve fails, trying again goes on from there", async () => {
  const answers = {"M29/items?limit=100": [item("c1", "CONFIGURATION", "DRAFT", {title: "Hours"})]}, at = "POST M29/items/c1/transitions";
  const {B, sent} = app(answers);
  const [r] = await rows(B.publications);
  const push = sent.push.bind(sent);
  // The check is answered; the publication is refused once.
  sent.push = x => { answers[at] = x.body.action === "PUBLISH" && !answers.tried ? (answers.tried = true, {refused: "stale_version"}) : undefined; return push(x); };
  assert.deepEqual(await B.publications.acts.ok.run(r, {}, ctx), {ok: false, code: "stale_version"});
  assert.deepEqual(await B.publications.acts.ok.run(r, {}, ctx), {ok: true});
  assert.deepEqual(sent.map(x => x.body.action), ["REVIEW", "PUBLISH", "PUBLISH"]);
});

test("a place is In use only when published, and its closing is a real step", async () => {
  const {B, sent} = app({"M29/hierarchy": {nodes: [node("site", "PUBLISHED", {owner: "Director"}), node("ward", "DRAFT", {parentKey: "site", areaKind: "Ward"})]}, "M29/items?limit=100": []});
  const list = await rows(B.facility);
  assert.deepEqual(list.map(r => [r.st, r.v.parent, r.v.owner]), [["ACTIVE", "", "Director"], ["DRAFT", "site", ""]]);
  assert.deepEqual((await rows(B.locations)).map(r => r.key), ["ward"]);
  await B.facility.acts.retire.run(list[0], {why: "moved away"}, ctx);
  assert.deepEqual([sent[0].body.action, sent[0].body.expectedVersion, sent[0].body.fields.retiredReason], ["SUPERSEDE", 3, "moved away"]);
});

test("a room kept only in this list keeps its own steps; any other note offers no step of a service that does not know it", async () => {
  const note = (ref, values) => ({stepId: "s", recordRef: ref, step: "start", fromState: null, toState: "DRAFT", values, reason: null, actorId: "a", recordedAt: "2026-12-20T10:00:00Z"});
  const {B, sent} = app({"M29/hierarchy": {nodes: []}, "M29/items?limit=100": [], requests: {items: []}}, [note("n1", {name: "Old room"})]);
  const [room] = await rows(B.locations);
  assert.equal(room.note, true); assert.ok(!room.without?.includes("use"));
  await B.locations.acts.use.run(room, {}, ctx);
  assert.equal(sent[0].path, "admin-registers/locations/n1/steps");
  const [asked] = await rows(B.requests);
  assert.deepEqual([...asked.without].sort(), ["end", "no", "ok"]);
});

test("sign-ins with a staff ID are listed; ending them says it covers every device", async () => {
  const {B, sent} = app({sessions: {items: []}, "sign-ins": {sign_ins: [{person_id: "p1", name: "Awa Test", device: "Phone", signed_in_at: "2026-12-24T08:00:00Z", signed_out_at: null, device_blocked: false},
    {person_id: "p1", name: "Awa Test", device: "Computer", signed_in_at: "2026-12-24T07:00:00Z", signed_out_at: "2026-12-24T07:30:00Z", device_blocked: true}]}});
  const list = await rows(B.sessions);
  assert.deepEqual(list.map(r => [r.st, r.v.device]), [["ACTIVE", "Phone"], ["HELD", "Computer"]]);
  assert.notEqual(list[0].key, list[1].key);
  await B.sessions.acts.end.run(list[0], {why: "end of shift"}, ctx);
  assert.equal(sent[0].path, "sign-ins/p1/end");
  assert.match(B.sessions.acts.end.about[0], /every device/);
});

test("the older sign-in service gives the list as before", async () => {
  const {B} = app({sessions: {items: [{session_ref: "x", actor_id: "p1", active: true}]}});
  assert.deepEqual((await rows(B.sessions)).map(r => r.key), ["x"]);
});

test("a waiting change of an account or a role names who decides when it is not this person", async () => {
  const {B} = app({accounts: {items: [{account_id: "a1", subject_id: "p1", status: "SUSPENDED"}]}, audit: {items: []}, profiles: {items: [{profile_code: "JOB", name_en: "Nurse", name_fr: "Infirmier", permissions: ["a", "b"], active: true, usable: true}]},
    lifecycle: {accountChanges: [{account_id: "a1", change_id: "c1", status: "PROPOSED", can_be_decided_by_you: false, decision_block: "HUMAN_RESOURCES_DECIDES"}],
      roles: [{definition_id: "d1", name: "New", status: "PROPOSED", version: 1, can_be_decided_by_you: true, decision_block: null}]}});
  const [a] = await rows(B.accounts);
  assert.equal(a.st, "SUBMITTED"); assert.equal(a.decides.ok[0], "Human Resources"); assert.equal(a.change, true);
  const [job, role] = await rows(B.roles);
  assert.equal(job.fixed, true); assert.equal(job.short.can, "2 permissions"); assert.equal(role.decides, undefined);
});

test("every state of the IT services reads as a state of the drawing and offers the step the service takes from it", async () => {
  const {B} = app({}), {actsFor} = await import("./model.ts"), {SPEC} = await import("./spec.ts");
  const offered = (page, raw, role = "it") => actsFor(SPEC.screens[page], B[page].map({id: "x", ...raw}, ctx), role).map(a => a.id);
  const wanted = [
    ["recovery", "state", {PLANNED: ["ok", "no"], VALIDATING: ["open"], REOPENED: [], ABORTED: []}, "director"],
    ["recovery", "state", {AUTHORIZED: ["run"], FENCED: ["run"], DB_RESTORED: ["run"], OBJECTS_RECONCILED: ["run"], AUDIT_RECOVERED: ["run"], EFFECTS_RECONCILED: ["run"], VALIDATING: ["valid"], REOPENED: []}],
    ["backups", "status", {RECORDED: ["verify"], VERIFIED: [], VERIFICATION_FAILED: []}],
    ["partners", "status", {PENDING: ["ok", "no"], VERIFIED: ["ok", "no"], ENABLED: ["off"], RETIRED: []}],
    ["apps", "status", {REQUESTED: ["ok", "no"], APPROVED: ["rotate", "revoke"]}],
    ["mappings", "status", {DRAFT: ["test"], VALIDATED: ["pub"], APPROVED: ["new"]}],
    ["integration", "status", {QUARANTINED: ["retry"], ACCEPTED: []}],
    ["replay", "status", {REQUESTED: ["ok", "no"], APPROVED_PENDING_DELIVERY: [], DENIED: []}],
    ["transfers", "status", {PROPOSED: ["freeze"], FROZEN: ["fence"], APPROVED: ["move"], FENCED: [], COMPLETED: [], ABORTED: []}],
    ["associations", "state", {PENDING_VERIFICATION: ["check"], ACTIVE: ["end"], ENDED: []}],
    ["rollout", "status", {CANARY: ["all", "back"], PROGRESSING: ["all", "back"], STOPPED: [], COMPLETED: []}],
    ["enrolments", "state", {ENROLLED: ["send"], MAPPED: [], ACTIVE: ["cred", "end"], RETIRED: []}],
    ["provisioning", "status", {APPROVED: ["install"], APPLIED: [], ROLLED_BACK: []}],
    ["fleet", "state", {QUALIFIED: [], ACTIVE: ["qual", "move"]}],
    ["sync", "status", {APPLIED: [], CONFLICT: []}],
    ["health", "health", {UNHEALTHY: ["inc", "ok"], HEALTHY: []}],
  ];
  for (const [page, field, states, role] of wanted) for (const [state, steps] of Object.entries(states)) {
    assert.deepEqual(offered(page, {[field]: state}, role), steps, page + " " + state + " " + (role ?? "it"));
    assert.ok(SPEC.st[B[page].map({id: "x", [field]: state}, ctx).st], page + " " + state + " is a word of the drawing");
  }
});

test("a main button whose form is on the page opens it for a person with the right; without it the step stays a note", async () => {
  const {B} = app({}), {WORK_RIGHTS} = await import("../../app-shell/work-rights.mjs"), {SPEC} = await import("./spec.ts");
  const named = Object.entries(B).flatMap(([page, b]) => (b.working ?? []).map(step => page + "." + step));
  for (const page of ["partners", "apps", "mappings", "associations", "transfers", "recovery", "provisioning", "rollout"]) assert.ok(named.includes(page + ".create"), page);
  for (const id of named) {
    const [page, step] = id.split(".");
    assert.ok(WORK_RIGHTS["form." + id], id + " names its right");
    assert.ok(step === "create" ? SPEC.screens[page].create : SPEC.screens[page].acts.some(a => a.id === step), id);
    assert.equal((step === "create" ? B[page].create : B[page].acts[step]).recordOnly, true, id + " has no other wire");
  }
  const ui = readFileSync(path.join(web, "components/identity-and-access/admin-it/Register.tsx"), "utf8");
  assert.match(ui, /!row\?\.note&&binding\?\.working\?\.includes\(step\)&&mayForm\("form\."\+page\+"\."\+step\)\?older:null/);
});

test("Open an incident declares it for the service; Approve approves the application on the version that was read", async () => {
  const {B, sent} = app({});
  const h = B.health.map({id: "s1", serviceKey: "clinical-core", name: "Records", health: "UNHEALTHY"}, ctx);
  assert.equal(B.health.acts.inc.check({why: "no answer"}, ctx), "sev");
  assert.deepEqual(await B.health.acts.inc.run(h, {sev: "High", why: "no answer"}, ctx), {ok: true});
  await B.apps.acts.ok.run(B.apps.map({id: "a1", status: "REQUESTED", version: 4}, ctx), {}, ctx);
  assert.deepEqual(sent.map(x => [x.path, x.body]), [["incidents", {title: "Records", severity: "SEV2", serviceKey: "clinical-core", impact: "no answer"}],
    ["developer_apps/a1/approve", {expectedVersion: 4, proofId: null}]]);
});

test("Restore opens the working form; the planner and the approver of a recovery are not offered to reopen it", async () => {
  const {B} = app({}), {stepsFor} = await import("./who-decides.ts"), {SPEC} = await import("./spec.ts");
  assert.ok(B.recovery.working.includes("run"));
  const r = B.recovery.map({id: "r1", state: "VALIDATING", plannedBy: "P1", authorizedBy: "D1"}, ctx);
  const ids = me => stepsFor("recovery", SPEC.screens.recovery, r, "director", {may: () => true, authorities: null, me}).offered.map(a => a.id);
  assert.deepEqual([ids("d1"), ids("p1"), ids("d2"), ids(null)], [[], [], ["open"], ["open"]]);
});

test("a held message that was already asked for is not offered again, until a failed delivery is advised to be sent again", async () => {
  const messages = {items: ["a", "b", "c", "d", "e"].map(id => ({id, status: "QUARANTINED"}))};
  const ask = (id, message_id, status) => ({id, message_id, status});
  const answers = {messages, replay_requests: {items: [ask("q1", "b", "REQUESTED"), ask("q2", "c", "APPROVED_PENDING_DELIVERY"), ask("q3", "d", "APPROVED_PENDING_DELIVERY"), ask("q4", "e", "DENIED")]},
    dead_letters: {items: [{replay_id: "q3", resolution: "REPLAY_RECOMMENDED"}, {replay_id: "q2", resolution: null}]}};
  const again = async a => (await rows(app(a).B.integration)).filter(r => r.also?.includes("retry")).map(r => r.key);
  assert.deepEqual(await again(answers), ["a", "d", "e"]);
  // Not known is not the same as not asked.
  assert.deepEqual(await again({messages}), []);
});

test("Test and send marks the device as mapped and Remove retires it, on the version that was read", async () => {
  const {B, sent} = app({}), r = B.enrolments.map({device_id: "d1", state: "ENROLLED", version: 5}, ctx);
  await B.enrolments.acts.send.run(r, {}, ctx); await B.enrolments.acts.end.run(r, {why: "broken screen"}, ctx);
  assert.deepEqual(sent.map(x => [x.path, x.body.action, x.body.expectedVersion, x.body.reasonCode]),
    [["devices/d1/actions", "MARK_MAPPED", 5, null], ["devices/d1/actions", "RETIRE", 5, "broken_screen"]]);
});

test("a rollout is stopped, not rolled back, and a transfer shows the version its fencing asks for", async () => {
  const {B} = app({}), {stepLabel} = await import("./model.ts"), {SPEC} = await import("./spec.ts");
  const back = SPEC.screens.rollout.acts.find(a => a.id === "back");
  assert.deepEqual([stepLabel("rollout", back, "en"), stepLabel("rollout", back, "fr")], ["Stop the rollout", "Arrêter le déploiement"]);
  assert.deepEqual(B.transfers.map({id: "t", status: "FROZEN", currentHeadVersion: 7}, ctx).extra, [["Last source version", "7"]]);
});

test("a step on a record opens the list of the working page, a new record its form, and a device its enrolment form", () => {
  const older = readFileSync(path.join(web, "components/identity-and-access/admin-it/OlderForms.tsx"), "utf8");
  const bench = readFileSync(path.join(web, "components/devices-and-gateways/M36Workbench.tsx"), "utf8");
  assert.match(older, /MAKES=new Set\(\["create","new"\]\)/);
  assert.match(older, /if\(!MAKES\.has\(step\)\)\{\s+const list=/);
  assert.match(bench, /data-older-form="create">\{models\.state==="ready"[^]*?legend=\{t\.enrol\}/);
  assert.ok(bench.indexOf('legend={t.proposeModel}') < bench.indexOf('data-older-form="create"'));
});

test("a held message whose planned tries ran out of time before the first one is offered for sending again", async () => {
  const base = {messages: {items: [{id: "m1", status: "QUARANTINED", event_type: "LAB_RESULT"}]}, dead_letters: {items: []},
    replay_requests: {items: [{id: "q1", message_id: "m1", status: "APPROVED_PENDING_DELIVERY"}]}};
  const plan = status => ({items: [{id: "s1", replay_id: "q1", status}]}), none = {items: []};
  const offered = async more => { const [m] = await rows(app({...base, ...more}).load(path.join(here, "bindings/integrations.ts")).MESSAGES); return !!m.also?.includes("retry"); };
  assert.equal(await offered({delivery_schedules: plan("EXPIRED"), delivery_attempts: none}), true);
  assert.equal(await offered({delivery_schedules: plan("PENDING"), delivery_attempts: none}), false);
  assert.equal(await offered({delivery_schedules: plan("EXPIRED"), delivery_attempts: {items: [{id: "t1", replay_id: "q1"}]}}), false);
  assert.equal(await offered({delivery_schedules: plan("EXPIRED")}), false, "attempts that could not be read free nothing");
});

test("Suspend and Resume of a partner and Revoke of an application are done by the service, and the reason is kept", async () => {
  const {B, sent} = app({});
  const p = B.partners.map({id: "p1", partner_code: "LAB", status: "ENABLED", version: 4}, ctx);
  assert.equal(B.partners.acts.off.recordOnly, undefined);
  assert.equal(B.partners.acts.off.check({why: "no"}, ctx), "reason");
  assert.deepEqual(await B.partners.acts.off.run(p, {why: "contract\nended"}, ctx), {ok: true, text: "Partner suspended."});
  const back = B.partners.map({id: "p1", partner_code: "LAB", status: "SUSPENDED", version: 5}, ctx);
  assert.equal((await B.partners.acts.on.run(back, {why: "contract renewed"}, {...ctx, lang: "fr"})).text, "Partenaire réactivé.");
  await B.apps.acts.revoke.run(B.apps.map({id: "a1", status: "APPROVED", version: 2}, ctx), {why: "key was lost"}, ctx);
  assert.deepEqual(sent.map(x => [x.path, x.body.expectedVersion, x.body.reason]), [
    ["partners/p1/suspend", 4, undefined], ["admin-registers/partners/p1/steps", undefined, "contract ended"],
    ["partners/p1/enable", 5, undefined], ["admin-registers/partners/p1/steps", undefined, "contract renewed"],
    ["developer_apps/a1/suspend", 2, undefined], ["admin-registers/apps/a1/steps", undefined, "key was lost"]]);
});

test("a refused suspension writes nothing; a reason that could not be kept is said", async () => {
  const row = B => B.partners.map({id: "p1", status: "ENABLED", version: 4}, ctx);
  const no = app({"POST partners/p1/suspend": {ok: false, status: 409, error: "version_conflict"}});
  assert.deepEqual(await no.B.partners.acts.off.run(row(no.B), {why: "contract ended"}, ctx), {ok: false, code: "version_conflict"});
  assert.equal(no.sent.length, 1);
  const half = app({"POST admin-registers/partners/p1/steps": {refused: "permission_denied"}});
  assert.equal((await half.B.partners.acts.off.run(row(half.B), {why: "contract ended"}, ctx)).text, "Partner suspended. The reason could not be kept.");
});

test("a step that was only a note is called a note in the history, in both languages", async () => {
  const noted = [{stepId: "s", recordRef: "c1", step: "no", fromState: "SUBMITTED", toState: "REJECTED", values: {}, reason: "not ready", actorId: "a", recordedAt: "2026-12-20T10:00:00Z"}];
  const {B} = app({"M29/items?limit=100": [item("c1", "CONFIGURATION", "REVIEWED", {title: "Hours"})]}, noted);
  const line = async lang => (await rows(B.publications, {...ctx, lang}))[0];
  assert.deepEqual([(await line("en")).log[0].what, (await line("fr")).log[0].what, (await line("en")).st], ["Note (Refuse)", "Note (Refuser)", "SUBMITTED"]);
});

test("a button that opens a working form opens it at the record, and every such page marks its records", () => {
  const src = p => readFileSync(path.join(web, "components", p), "utf8");
  assert.match(src("identity-and-access/admin-it/Register.tsx"), /opens\(a\.id,row\)!\(a\.id,row\.key\)/);
  for (const p of ["integrations/IntegrationWorkbench.tsx", "offline/Conflicts.tsx", "reliability/Recovery.tsx", "devices-and-gateways/M36Workbench.tsx"]) assert.match(src(p), /data-record-id=\{/, p);
  assert.match(src("facility-configuration/M29Impact.tsx"), /addEventListener\(OPEN_RECORD,open\)/);
  assert.match(src("identity-and-access/GrantAdminWorkbench.tsx"), /data-older-form="role"/);
});

test("the recovery page says in both languages that the restore is a command on the server", () => {
  const ui = readFileSync(path.join(web, "components/identity-and-access/admin-it/Register.tsx"), "utf8");
  assert.match(ui, /Restoring a server is a command run on the server itself/);
  assert.match(ui, /La restauration d’un serveur est une commande lancée sur le serveur/);
  assert.equal(ui.match(/page==="recovery"&&<RestoreNotice/g).length, 2, "on the list and on the record");
});
