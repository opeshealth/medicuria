// Drawing 15 record pages: Attach, Correct details and the added-to History reach the V1240 service through the operations proxy.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";

const here = new URL(".", import.meta.url);
const read = p => readFileSync(new URL(p, here), "utf8");
const trail = read("record-trail.ts");
const register = read("../../../components/identity-and-access/admin-it/Register.tsx");
const proxy = read("../../../app/api/operations/proxy/[...segments]/route.ts");
const sql = read("../../../../../services/operations-core/db/migration/V1240__admin_record_attachments_and_corrections.sql");
const api = read("../../../../../services/operations-core/src/main/java/org/medicuria/operations/AdminRecordApi.java");
const contract = read("../../../../../contracts/openapi/medicuria-operations-admin-records-v1.yaml");

test("the record page no longer says the attachments service is not connected", () => {
  assert.ok(!register.includes("The attachments service is not connected to this page yet."));
  assert.match(register, /attachFile\(page,r\.key,f,maxBytes\)/);
  assert.match(register, /correctRecord\(page,r\.key,v,/);
  assert.match(register, /<Timeline lines=\{log\}/);
});

test("every web route is a contract path, a Spring mapping and a proxy allow-list entry", () => {
  for (const p of ["", "/attachments", "/corrections", "/attachments/{attachment}"]) assert.ok(contract.includes("/admin-records/{register}/{ref}" + p + ":"), p);
  for (const m of ["@GetMapping(BASE)", "@PostMapping(BASE+\"/attachments\")", "@GetMapping(BASE+\"/attachments/{attachment}\")", "@PostMapping(BASE+\"/corrections\")"]) assert.ok(api.includes(m), m);
  assert.match(proxy, /extraPost\.push\(adminRecordAttach,new RegExp\("\^"\+adminRecord\+"\/corrections\$"\)\)/);
  const adminRecord = new RegExp("^admin-records/[a-z][a-z0-9-]{1,47}/[A-Za-z0-9._:|-]{1,80}$");
  assert.ok(adminRecord.test("admin-records/accounts/3f1c2b7e-0000-4000-8000-000000000001"));
  assert.ok(!adminRecord.test("admin-records/accounts/../../M19"));
});

test("a record key the proxy would refuse is reduced to the safe alphabet, never percent-encoded", () => {
  assert.match(trail, /\/\^\[A-Za-z0-9\._:-\]\{1,80\}\$\/\.test\(key\)/);
  assert.ok(!trail.includes("encodeURIComponent(recordRef"));
});

test("one command id per intent, kept after a lost reply", () => {
  assert.match(trail, /if\(!\/unavailable\|answer_lost\|\^5\/\.test\(code\)\)intents\.delete\(intent\)/);
});

test("V1240 is append-only with FORCE RLS and an outbox in the same schema", () => {
  for (const t of ["admin_record_attachments", "admin_record_corrections", "admin_record_outbox"]) assert.ok(sql.includes("'" + t + "'"), t);
  assert.match(sql, /FORCE ROW LEVEL SECURITY/);
  assert.match(sql, /BEFORE UPDATE OR DELETE ON medicuria_operations\.admin_record_attachments/);
  assert.match(sql, /BEFORE UPDATE OR DELETE ON medicuria_operations\.admin_record_corrections/);
  assert.match(sql, /size_bytes<=max_bytes_setting/);
  assert.ok(!/GRANT[^;]*(UPDATE|DELETE)[^;]*admin_record/.test(sql));
});

test("drawn steps with no module service (V1241): every wired step is in the server catalogue and allowed by the proxy", () => {
  const bindings = read("bindings.ts");
  const store = read("../../../../../services/operations-core/src/main/java/org/medicuria/operations/AdminStepStore.java");
  const catalogue = JSON.parse(read("../../../../../services/operations-core/src/main/resources/admin-register-catalogue.json"));
  const v1241 = read("../../../../../services/operations-core/db/migration/V1241__admin_register_steps.sql");
  const wired = {reviews: ["keep", "start"], emergency: ["close"], devices: ["fix", "diag"], integration: ["hold"], fleet: ["qual", "move", "done"]};
  for (const [reg, steps] of Object.entries(wired)) {
    assert.ok(bindings.includes('withSteps("' + reg + '"'), reg);
    for (const st of steps) assert.ok(st === "start" ? catalogue[reg].create : catalogue[reg].steps[st], reg + "." + st);
  }
  assert.ok(new RegExp("^admin-registers/[a-z][a-z0-9-]{1,47}/[A-Za-z0-9._:-]{1,80}/steps$").test("admin-registers/fleet/3f1c2b7e-0000-4000-8000-000000000001/steps"));
  assert.match(proxy, /extraPost\.push\(\/\^admin-registers/);
  assert.match(v1241, /CHECK\(subject_actor_id IS NULL OR subject_actor_id<>actor_id\)/);
  assert.match(v1241, /FORCE ROW LEVEL SECURITY/);
  assert.match(store, /"admin_step_second_person"\)==1/);
  assert.match(store, /self_approval_denied/);
  assert.match(v1241, /CHECK\(NOT approval OR creator_actor_id IS NULL OR creator_actor_id<>actor_id\)/);
  assert.match(bindings, /export const BINDINGS:Record<string,Binding>=Object\.fromEntries\(Object\.entries\(RAW_BINDINGS\)/);
});

test("a step the system does not carry out says so, and the operational steps with a service are real", () => {
  const withSteps = read("bindings/with-steps.ts"), integrations = read("bindings/integrations.ts");
  const reliability = read("bindings/reliability.ts"), sessions = read("bindings/sessions.ts");
  const text = read("text.ts");
  assert.match(text, /recordOnly:"Write a note"/);
  assert.match(text, /recordOnly:"Écrire une note"/);
  assert.match(withSteps, /recordOnly:!RECORD_IS_THE_STEP\.has\(register\+"\."\+step\)/);
  assert.match(register, /id:"note",label:t\.recordOnly/);
  assert.ok(!/" — "\+t\.recordOnly/.test(register), "a note never carries the name of a step");
  assert.match(integrations, /integPost\("replay_requests",\{messageId:row\.key/);
  assert.match(reliability, /"recoveries\/"\+row\.key\+"\/authorization"/);
  assert.match(reliability, /"backups\/"\+row\.key\+"\/artifact-verification"/);
  assert.match(sessions, /wfPost\("block\|"\+row\.key,"devices\/block",\{kind:"BLOCK"/);
  assert.ok(!/lost:\{recordOnly:true/.test(sessions));
});

test("transfers, new hospital set-up and version rollout use their own services", () => {
  const offline = read("bindings/offline.ts"), fleet = read("bindings/fleet.ts");
  for (const p of ['"transfers/"+row.key+"/freeze"', '"transfers/"+row.key+"/fence"', '"transfers/"+row.key+"/completion"',
    '"provisioning-requests/"+row.key+"/decision"', '"provisioning-requests/"+row.key+"/application"', '"rollouts/"+row.key+"/advance"', '"rollouts/"+row.key+"/stop"'])
    assert.ok((p.startsWith('"transfers/') ? offline : fleet).includes(p), p);
});

test("Renew secret is a credential reference (V403), Renew credentials is a gateway key for a second person, and the two record-only steps say why", () => {
  const integrations = read("bindings/integrations.ts"), devices = read("bindings/devices.ts"), withSteps = read("bindings/with-steps.ts");
  const v403 = read("../../../../../services/integration-management-core/db/migration/V403__m35_developer_app_credential_references.sql");
  const policy = read("../../integrations/proxy-policy.ts");
  assert.match(integrations, /integPost\("developer_apps\/"\+row\.key\+"\/credentials",\{credentialRef:/);
  assert.match(devices, /devPost\("gateways\/"\+g\+"\/keys",\{publicKey:/);
  assert.match(withSteps, /"sync\.send":\["The server cannot push/);
  assert.match(withSteps, /"rollout\.start":\["Starting a rollout needs/);
  assert.match(policy, /\^developer_apps\/"\+uuid\+"\/credentials\$/);
  assert.match(v403, /m35_credential_append_only/);
  assert.match(v403, /FORCE ROW LEVEL SECURITY/);
  assert.ok(!/secret_value|secret text|password/i.test(v403.replace(/secret store|usable secret|the secret itself|never the secret/gi, "")));
});

/** record-trail.ts run as the page runs it, with every request it sends to the operations service kept in `sent`. */
function runTrail() {
  const ts = createRequire(new URL("../../../package.json", here))("typescript");
  const sent = [];
  const stubs = {
    "../../facility-configuration/api": {OperationsError: class extends Error {}, call: async (path, init) => { sent.push({path, body: init.body}); return {}; }},
    "../../uuid": {uuidV4: () => "00000000-0000-4000-8000-000000000001"},
  };
  const module = {exports: {}};
  const js = ts.transpileModule(trail, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
  new Function("require", "module", "exports", js)(name => stubs[name], module, module.exports);
  return {...module.exports, sent};
}

test("a correction typed on several lines is sent on one line: the service refuses a line break in a value or a reason", async () => {
  const {correctRecord, sent} = runTrail();
  const answer = await correctRecord("facility", "K1", {name: "Medicine\r\nBlock B", note: "one\n\ntwo\tthree", kind: "Ward"}, "Wrong name\non the door\n");
  assert.deepEqual(answer, {ok: true});
  assert.deepEqual(sent[0].body.corrected, {name: "Medicine Block B", note: "one two three", kind: "Ward"});
  assert.equal(sent[0].body.reason, "Wrong name on the door");
  // Line breaks alone are still no reason.
  assert.deepEqual(await correctRecord("facility", "K1", {name: "x"}, "\n\n\n\n\n\n"), {ok: false, code: "reason"});
  assert.equal(sent.length, 1);
});
