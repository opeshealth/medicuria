// SYNTHETIC DEMO ONLY. Gives every demo patient that already holds SYNTHETIC M32 authority evidence an active consent directive, through the
// app's own privacy BFF route with three different personas: directivemaker creates, directivechecker verifies against the evidence, and
// directiveactivator activates. Without an active directive every encounter disclosure is refused. No database writes: the only database access is a
// read-only SELECT that lists which patients hold evidence (M32 has no read API for it while the evidence issuer is unconfigured).
// Re-runnable: a patient that already has an active directive is skipped. Run: node deploy/synthetic/e2e/seed-demo-privacy.mjs
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const PURPOSE = "SYNTHETIC_E2E_CARE", RECIPIENT = "SYNTHETIC_CARE_TEAM", OPERATION = "READ";
const SQL = `SELECT subject_ref||'|'||proof_id||'|'||to_char(valid_until AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM medicuria_privacy.authority_evidence ` +
  `WHERE purpose='${PURPOSE}' AND recipient='${RECIPIENT}' AND operation='${OPERATION}' AND revoked_at IS NULL AND valid_until>now()+interval '1 hour' ORDER BY created_at DESC`;
const rows = execFileSync("docker", ["exec", "-u", "postgres", "medicuria-synthetic-pg-b-1", "psql", "-h", "/var/run/postgresql", "-d", "privacy_synthetic_test", "-At", "-c", SQL],
  {encoding: "utf8", env: {...process.env, MSYS_NO_PATHCONV: "1"}}).split(/\r?\n/).filter(Boolean).map(l => l.split("|"));
const evidence = new Map();
for (const [subject, proof, until] of rows) if (!evidence.has(subject)) evidence.set(subject, {proof, until});

const maker = await signIn("directivemaker"), checker = await signIn("directivechecker"), activator = await signIn("directiveactivator"), reader = await signIn("privacyintake");
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`); return r.data; };
const list = must(await reader.get("/api/privacy/proxy/directives?limit=100"), "list directives");
const items = Array.isArray(list) ? list : list.items ?? [];
let failed = 0;
for (const [subject, {proof, until}] of evidence) {
  try {
    const have = items.filter(d => d.subject_ref === subject && d.purpose === PURPOSE);
    if (have.some(d => d.status === "ACTIVE")) { console.log(`${subject}: already active`); continue; }
    let d = have.find(x => x.status === "VERIFIED") ?? have.find(x => x.status === "DRAFT");
    if (!d) d = must(await maker.post("/api/privacy/proxy/directives", {subjectRef: subject, purpose: PURPOSE, recipient: RECIPIENT, operation: OPERATION,
      effectiveAt: new Date(Date.now() - 60000).toISOString(), expiresAt: until}), "create");
    if (d.status !== "VERIFIED") d = must(await checker.post(`/api/privacy/proxy/directives/${d.id}/verify`, {expectedVersion: d.version, evidenceId: proof}), "verify");
    must(await activator.post(`/api/privacy/proxy/directives/${d.id}/activate`, {expectedVersion: d.version}), "activate");
    console.log(`${subject}: directive active until ${until} (SYNTHETIC)`);
  } catch (e) { failed++; console.log(`${subject}: FAILED ${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${evidence.size} patient(s) covered`);
process.exitCode = failed ? 1 : 0;
