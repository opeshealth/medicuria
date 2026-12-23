// The hospital jobs as demo accounts (docs/specs/SPEC-job-roles.md): the catalogue covers every existing account once, and the script
// gives a job exactly what its members hold together.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const init = "deploy/synthetic/init";
const rows = readFileSync(`${init}/job-accounts.catalog`, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => {
  const [key, label, members] = l.split("|"); const [own, head] = members.split(";");
  return { key, label, own: own.split(",").filter(Boolean), head: head.split(",").filter(Boolean) };
});
const catalogKeys = readFileSync(`${init}/personas.catalog`, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("|")[1]);
// Not staff jobs: a patient, a wall display and the test-only account (SPEC-job-roles, "Accounts that are not jobs").
// The access administrator job was retired on 22 December 2026 (0ddaa5e5a): its approver account stays for the browser checks, in no job.
const NOT_A_JOB = ["patient", "portalpatient", "queuedisplay", "revoked", "pharmacistdenied", "identityreviewer",
  // The HIV and tuberculosis follow-up is confidential: the hospital chooses the job that sees it (23 December 2026).
  "followupcare"];

test("37 jobs, each with a unique key and at least one member", () => {
  assert.equal(rows.length, 37);
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
  for (const r of rows) { assert.match(r.key, /^job[a-z]+$/); assert.ok(r.own.length > 0, r.key); assert.ok(r.label.length > 2); }
});

// Accounts that more than one job holds on purpose, and exactly which jobs (18-19 December, demo job grants for drawn menu items:
// the drawn doctor menu has health programmes, "Team & roster", reports and stock requests; drawn nurse, theatre nurse, blood bank and
// kitchen menus have staff self-service and stock requests). Anything else in two jobs is still refused.
const SHARED = {
  analyticsviewer: ["jobdoctor", "jobstatistician"],
  // Owner, 23 December 2026: whoever can be head of a department reads the activity log of that department.
  departmenthead: ["jobbiomedicalandfacilitiestechnician", "jobbloodbankscientist", "jobdietitian", "jobdoctor", "jobfinancemanager", "jobhrofficer", "jobinsuranceofficer", "joblaboratorymanager", "jobmedicaldirector", "jobmedicalrecordsofficer", "jobnurse", "jobpharmacist", "jobradiologist", "jobreceptionist", "jobspecialistdoctor", "jobstorekeeper", "jobsurgeon", "jobtransportofficer", "jobwardmanager"],
  // Owner decision of 21 December 2026 (9b08b7846): the laboratory manager also enters and verifies results.
  labtech: ["joblaboratorymanager", "joblaboratoryscientist"],
  // 22 December 2026: the scientist proposes a range or a test (lab:config_propose); only the manager approves (labconfigchecker stays with one job).
  labconfigmaker: ["joblaboratorymanager", "joblaboratoryscientist"],
  labverifier: ["joblaboratorymanager", "joblaboratoryscientist"],
  programmesclinician: ["jobdoctor", "jobspecialistdoctor"],
  rosterplanner: ["jobdoctor", "jobhrofficer"],
  staffselfservice: ["jobbloodbankscientist", "jobkitchenstaff", "jobnurse", "jobtheatrenurse"],
  storesrequester: ["jobdoctor", "jobnurse", "jobtheatrenurse"],
};

test("nothing is left out: every existing account is a member of exactly one job (or of exactly its named shared jobs), or is named as not a job", () => {
  const seen = new Map(), jobsOf = new Map();
  for (const r of rows) for (const m of [...r.own, ...r.head]) jobsOf.set(m, [...(jobsOf.get(m) || []), r.key]);
  for (const [m, jobs] of jobsOf) {
    if (SHARED[m]) assert.deepEqual([...jobs].sort(), SHARED[m], `${m} is shared by exactly ${SHARED[m].join(" and ")}`);
    else assert.equal(jobs.length, 1, `${m} is in ${jobs.join(" and ")}`);
    seen.set(m, jobs[0]);
  }
  const missing = catalogKeys.filter((k) => !seen.has(k) && !NOT_A_JOB.includes(k));
  assert.deepEqual(missing, []);
  for (const k of NOT_A_JOB) assert.ok(!seen.has(k), k);
});

test("a job account holds what its members hold together, is a new person, and a second run changes nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "jobacc-"));
  for (const d of ["issuer", "clinical-core", "seed"]) mkdirSync(join(dir, d));
  const T = "11111111-1111-4111-8111-111111111111", F = "22222222-2222-4222-8222-222222222222", C = "33333333-3333-4333-8333-333333333333";
  const P = "aaaaaaaa-0000-4000-8000-00000000000";
  const persona = (k, n, ents) => `${k}|${k}|${P}${n}|${T}|${F}|${C}|${ents}`;
  writeFileSync(join(dir, "issuer/personas.txt"), [
    persona("clinician", 1, "medicuria-synthetic-clinical=;medicuria-synthetic-hr=staff:self_profile"),
    persona("maker", 2, "medicuria-synthetic-operations=m22:create,m22:count;medicuria-synthetic-hr=staff:self_profile"),
    persona("checker", 3, "medicuria-synthetic-operations=m22:approve,m22:count"),
    persona("other", 4, "medicuria-synthetic-operations=m19:refund_approve"),
    // The script always builds the two reviewer accounts (the hospital administrator and the hospital director), from these.
    persona("orgeditor", 5, "medicuria-synthetic-scheduling=m02:read"),
  ].join("\n") + "\n");
  const grant = (n, actor, caps, patients) => [`grant.${n}.actor=${actor}`, `grant.${n}.tenant=${T}`, `grant.${n}.facility=${F}`, `grant.${n}.capabilities=${caps}`,
    `grant.${n}.patients=${patients}`, `grant.${n}.facilityActive=true`, `grant.${n}.shiftActive=true`, `grant.${n}.revoked=false`].join("\n");
  const patient = "bbbbbbbb-0000-4000-8000-000000000001";
  writeFileSync(join(dir, "clinical-core/roster.txt"), ["schema=medicuria.synthetic-roster.v1", "synthetic=true", "patientScope=listed",
    grant(1, `${P}1`, "encounter:read,medication:prescribe", patient), grant(2, `${P}3`, "lab:verify", "")].join("\n") + "\n");
  writeFileSync(join(dir, "seed/ops_grants.txt"), "");
  writeFileSync(join(dir, "cat"), "jobstore|Storekeeper|maker;checker\njobdoc|Doctor|clinician;\njobhospitaldirector|Director|orgeditor;\n");
  const run = () => execFileSync("sh", [`${init}/job-accounts.sh`, dir, join(dir, "cat")], { encoding: "utf8" });
  run();
  const personas = () => Object.fromEntries(readFileSync(join(dir, "issuer/personas.txt"), "utf8").trim().split("\n").map((l) => { const f = l.split("|"); return [f[0], f]; }));
  let p = personas();
  assert.equal(Object.keys(p).length, 16);
  for (const reviewer of ["hospitalreviewer", "hospitalreviewer2", "hospitalreviewer3", "hospitalreviewer4", "hospitalreviewer5"]) assert.equal(p[reviewer][6], "medicuria-synthetic-scheduling=m02:read", reviewer);
  assert.equal(p.jobstore[6], "medicuria-synthetic-operations=m22:create,m22:count;medicuria-synthetic-hr=staff:self_profile");
  assert.equal(p.jobstore2[1], "Storekeeper, department head");
  // The head holds both halves and the checker's clinical capability; the other account's refund approval never leaks in.
  assert.equal(p.jobstore2[6], "medicuria-synthetic-operations=m22:create,m22:count,m22:approve;medicuria-synthetic-hr=staff:self_profile;medicuria-synthetic-clinical=");
  assert.equal(p.jobdoc2[1], "Doctor, colleague");
  const subs = Object.values(p).map((f) => f[2]);
  assert.equal(new Set(subs).size, subs.length, "every account is a different person");
  for (const f of Object.values(p)) { assert.equal(f.length, 7); assert.match(f[2], /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/); }
  const roster = readFileSync(join(dir, "clinical-core/roster.txt"), "utf8");
  const lines = roster.split(/\r?\n/);
  const field = (n, name) => lines.find((l) => l.startsWith(`grant.${n}.${name}=`)).split("=")[1];
  const grantOf = (sub) => { const n = lines.find((l) => l.endsWith(`.actor=${sub}`))?.split(".")[1]; return n && { caps: field(n, "capabilities"), patients: field(n, "patients") }; };
  assert.deepEqual(grantOf(p.jobdoc[2]), { caps: "encounter:read,medication:prescribe", patients: patient });
  assert.deepEqual(grantOf(p.jobstore2[2]), { caps: "lab:verify", patients: "" });
  assert.equal(grantOf(p.jobstore[2]), undefined, "no clinical grant where no member has one");
  const ops = readFileSync(join(dir, "seed/ops_grants.txt"), "utf8").trim().split("\n").sort();
  assert.deepEqual(ops, [`${p.jobstore[2]}|m22:create,m22:count`, `${p.jobstore2[2]}|m22:create,m22:count,m22:approve`].sort());
  const before = [readFileSync(join(dir, "issuer/personas.txt"), "utf8"), roster, readFileSync(join(dir, "seed/ops_grants.txt"), "utf8")];
  run();
  assert.deepEqual([readFileSync(join(dir, "issuer/personas.txt"), "utf8"), readFileSync(join(dir, "clinical-core/roster.txt"), "utf8"), readFileSync(join(dir, "seed/ops_grants.txt"), "utf8")], before);
  // The limit is the clinical service's own: a longer list would keep that service from starting.
  const max = Number(/byGrant\.size\(\)>(\d+)/.exec(readFileSync("services/clinical-core/src/main/java/org/medicuria/testdeployment/SyntheticRoster.java", "utf8"))[1]);
  assert.equal(Number(/^CLINICAL_GRANTS_MAX=(\d+)\r?$/m.exec(readFileSync(`${init}/job-accounts.sh`, "utf8"))[1]), max);
  const have = lines.filter((l) => /^grant\.\d+\.actor=/.test(l)).length;
  const more = (n) => Array.from({ length: n - have }, (_, i) => grant(500 + i, `cccccccc-0000-4000-8000-${String(i).padStart(12, "0")}`, "lab:verify", "")).join("\n") + "\n";
  writeFileSync(join(dir, "clinical-core/roster.txt"), roster + more(max)); run();
  writeFileSync(join(dir, "clinical-core/roster.txt"), roster + more(max + 1)); assert.throws(run, /more than 400 grants/);
  writeFileSync(join(dir, "clinical-core/roster.txt"), roster);
  // A member that does not exist stops the run.
  writeFileSync(join(dir, "cat"), "jobx|X|nobody;\n");
  assert.throws(run, /unknown member nobody/);
});
