// The server logs keep no patient data, and the access check of the demo (access-refusals-check.mjs) names accounts that exist.
// Plain text only, no container: node --test deploy/synthetic/e2e/no-patient-data-in-logs.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { SERVICES, otherHospital, personasOf, verdict } from "./access-refusals-check.mjs";

const root = new URL("../../../", import.meta.url);
const text = (path) => readFileSync(new URL(path, root), "utf8").replaceAll("\r\n", "\n");
// A slow statement without its values, and a refused row without its content.
const SETTINGS = { log_parameter_max_length: "0", log_parameter_max_length_on_error: "0", log_error_verbosity: "terse" };
// Every PostgreSQL server of ours: the part of the file that starts it.
const SERVERS = [
  ["deploy/synthetic/compose.yaml", /\n  postgres:\n[\s\S]*?\n    environment:/],
  ["deploy/synthetic/ha/node.sh", /[\s\S]*/],
  ["deploy/synthetic/restore-drill.sh", /CID="\$\(POSTGRES_PASSWORD=[\s\S]*?\)"/],
  ["deploy/release/deploy.sh", /postgres -c fsync=off[\s\S]*?\/dev\/null/],
];
for (const [path, part] of SERVERS) test(`${path} starts PostgreSQL without values in its log`, () => {
  const found = part.exec(text(path))?.[0];
  assert.ok(found, "the part that starts the server was not found");
  for (const [name, value] of Object.entries(SETTINGS)) assert.match(found, new RegExp(`\\b${name}(=|: *)["']?${value}\\b`), name);
});

test("no service writes a database message or an unnamed failure in its log", () => {
  let handlers = 0;
  for (const entry of readdirSync(new URL("services/", root), { withFileTypes: true })) {
    const base = `services/${entry.name}/src/main/java/`;
    let files;
    try { files = readdirSync(new URL(base, root), { recursive: true }); } catch { continue; }
    for (const file of files.map((f) => String(f).replaceAll("\\", "/")).filter((f) => f.endsWith(".java"))) {
      const source = text(base + file);
      if (source.includes('"unhandled_exception",e)')) assert.match(source, /instanceof java\.sql\.SQLException s\)\{database=true/, file + " logs a failure whole");
      for (const m of source.matchAll(/@ExceptionHandler\((?:org\.springframework\.dao\.)?DataAccessException\.class\)[^{]*\{([\s\S]*?)\n ? ? ?\}/g)) {
        handlers++;
        assert.match(m[1], /logFailure\(/, file + " answers a database failure without a word in the log");
      }
    }
  }
  assert.ok(handlers >= 18, `only ${handlers} handlers found`);
});

test("the access check names listed accounts and covers every service once", () => {
  const listed = new Set(text("deploy/synthetic/init/personas.catalog").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("|")[1]));
  assert.deepEqual(personasOf(SERVICES).filter((p) => !listed.has(p)), []);
  const compose = text("deploy/synthetic/compose.e2e.yaml");
  const audiences = [...new Set([...compose.matchAll(/^ {6}MEDICURIA_([A-Z_]+)_OIDC_AUDIENCE: medicuria-synthetic-/gm)].map((m) => m[1]))];
  for (const s of SERVICES) assert.ok(audiences.includes(s.env), s.env);
  assert.equal(new Set(SERVICES.map((s) => s.env)).size, SERVICES.length);
});

test("the access check alters the hospital and accepts only the expected refusal", () => {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const altered = otherHospital([part({ alg: "RS256" }), part({ sub: "a", medicuria_facility: "one" }), "signature"].join(".")).split(".");
  const claims = JSON.parse(Buffer.from(altered[1], "base64url").toString("utf8"));
  assert.equal(claims.sub, "a");
  assert.notEqual(claims.medicuria_facility, "one");
  assert.equal(altered[2], "signature");
  assert.deepEqual([403, 200, 400, 503].map((s) => verdict(s, 403)), ["ok", "FAILED", "NOT PROVEN", "NOT PROVEN"]);
});

test("the clinical service and the backup service log a failure by its class and SQLSTATE only", () => {
  const sources = (base) => readdirSync(new URL(base, root), { recursive: true }).map((f) => String(f).replaceAll("\\", "/")).filter((f) => f.endsWith(".java")).map((f) => [f, text(base + f)]);
  const silent = [];
  let logged = 0;
  for (const [file, source] of sources("services/clinical-core/src/main/java/")) for (const line of source.split("\n")) {
    const answer = /catch ?\([^)]*(?:Exception|AdmissionUnavailable) (\w+)\) ?\{(.*\b503\b.*)$/.exec(line);
    if (!answer || file.endsWith("persistence/RestrictedRecords.java") || file.endsWith("testdeployment/SyntheticRoster.java")) continue; // neither answers a request
    if (answer[2].includes(`FailureLog.logFailure(${answer[1]});`)) logged++; else silent.push(`${file}: ${line.trim()}`);
  }
  assert.deepEqual(silent, []);
  assert.ok(logged >= 60, `only ${logged} handlers found`);
  const helper = text("services/clinical-core/src/main/java/org/medicuria/http/FailureLog.java");
  assert.ok(!helper.includes("getMessage") && !/log\([^;]*,e\)/.test(helper), "the helper logs a message");
  assert.ok(!/cleanly",e\)/.test(text("services/clinical-core/src/main/java/org/medicuria/events/ClinicalOutboxRunner.java")), "stopAll logs a failure whole");
  for (const [file, source] of sources("services/reliability-core/src/main/java/")) for (const line of source.split("\n"))
    assert.ok(!/\.(?:warn|error)\(.*(?:getMessage\(\)|getCause\(\)|,e\))/.test(line), file + ": " + line.trim());
});

test("every database address of the services asks for no row values in an error", () => {
  const files = ["compose.yaml", "compose.e2e.yaml", "compose.live.yaml", "compose.ha.yaml", "compose.staff-signin.yaml", "compose.identity.yaml"].map((f) => "deploy/synthetic/" + f)
    .concat(readdirSync(new URL("deploy/synthetic/init/", root)).filter((f) => f.endsWith(".sh")).map((f) => "deploy/synthetic/init/" + f), "deploy/production/chart/medicuria/templates/_helpers.tpl");
  let addresses = 0;
  for (const file of files) for (const line of text(file).split("\n")) {
    if (/^\s*#/.test(line) || line.includes("sed -n")) continue; // a comment, or a script that reads the backup list
    for (const [address] of line.matchAll(/jdbc:postgresql:\/\/(?:\{\{.*?\}\}|[^\s"'])*/g)) { addresses++; if (line.includes("MEDICURIA_TEST_DB_URL")) continue; assert.match(address, /[?&]logServerErrorDetail=false$/, `${file}: ${address}`); }
  }
  assert.ok(addresses >= 37, `only ${addresses} addresses found`);
  // clinical-core adds it itself: the version before refuses an address with an option, and has to start after going back.
  assert.match(text("services/clinical-core/src/main/java/org/medicuria/testdeployment/SyntheticDeploymentConfig.java"), /url\+="\?logServerErrorDetail=false"/);
  // Two addresses are made in the code: backups (the list of targets is also read by scripts) and the nutrition delivery.
  for (const file of ["reliability-core/src/main/java/org/medicuria/reliability/BackupConfig.java", "clinical-core/src/main/java/org/medicuria/events/nutrition/NutritionDeliveryMain.java"])
    assert.match(text("services/" + file), /setProperty\("logServerErrorDetail","false"\)/, file);
});
