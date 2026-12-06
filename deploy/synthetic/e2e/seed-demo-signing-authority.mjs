// SYNTHETIC DEMO ONLY. Fills the M05 practitioner register and the clinical signing privileges through the app's own BFF routes, as the hospital's
// credentialing staff would: the credentialing clerk (credentialrecorder) registers each person and enters the licence, a different person
// (credentialverifier) verifies it and then grants the signing privileges. Nobody records, verifies or grants for themselves. No database writes.
// The service signs a note only for someone holding one of the privilege codes named in MEDICURIA_NOTE_SIGNING_CODES, so the codes below must match
// that setting (see deploy notes: note.sign=SYN_NOTE_SIGN;note.sign_amendment=SYN_NOTE_SIGN;note.cosign=SYN_NOTE_COSIGN).
// Every value says SYNTHETIC and none is clinically approved: the hospital's credentialing office must replace them with its own register.
// Re-runnable. Run: node deploy/synthetic/e2e/seed-demo-signing-authority.mjs
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const SIGN = "SYN_NOTE_SIGN", COSIGN = "SYN_NOTE_COSIGN";
// The active dose-administration policy (deploy/synthetic/init/seed-dose-policy.sh) names this privilege for the dose check, the witness and the administration.
const ADMINISTER = "SYNTHETIC_DEMO_ADMINISTER";
// persona, displayName, professionCode, privileges
const people = [
  ["clinician", "SYNTHETIC Doctor (consultations)", "PHYSICIAN", [SIGN, COSIGN]],
  ["prescriber", "SYNTHETIC Doctor (second physician)", "PHYSICIAN", [SIGN, COSIGN]],
  ["wardnurse", "SYNTHETIC Ward nurse", "NURSE", [ADMINISTER]],
  ["marnurse", "SYNTHETIC Administering nurse", "NURSE", [ADMINISTER]],
  ["marwitness", "SYNTHETIC Dose witness", "NURSE", [ADMINISTER]],
  ["triagenurse", "SYNTHETIC Triage nurse", "NURSE", []],
  ["wardmanager", "SYNTHETIC Ward manager", "NURSE", []],
];
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
let failed = 0;
const base = "/api/diagnoses/proxy/";

const recorder = await signIn("credentialrecorder"), verifier = await signIn("credentialverifier");
if (!recorder.actorId || !verifier.actorId) { console.log("FAILED: the account id could not be read from the session"); process.exit(1); }
const from = new Date(Date.now() - 86400000).toISOString(), until = new Date(Date.now() + 365 * 86400000).toISOString();

for (const [persona, displayName, professionCode, privileges] of people) {
  try {
    const who = await signIn(persona);
    if (!who.actorId) throw new Error("no account id");
    const id = who.actorId;
    const listed = must(await recorder.get(base + "practitioners/all"), "list").practitioners ?? [];
    if (!listed.some(p => p.practitionerId === id)) must(await recorder.post(base + "register/new", {commandId: randomUUID(), practitionerId: id, displayName, professionCode}), "register");
    let detail = must(await recorder.get(base + "practitioner/" + id), "read");
    let cred = detail.credentials.find(c => c.credentialCode === "SYN_MEDICAL_LICENCE" && ["VERIFIED", "UNVERIFIED"].includes(c.status));
    if (!cred) {
      must(await recorder.post(base + "credential/" + id, {commandId: randomUUID(), credentialCode: "SYN_MEDICAL_LICENCE", issuingBody: "SYNTHETIC Licensing Body",
        number: "SYN-" + persona.toUpperCase(), evidenceRef: "synthetic:demo:licence:" + persona, validFrom: from, validUntil: until}), "credential");
      detail = must(await recorder.get(base + "practitioner/" + id), "read");
      cred = detail.credentials.find(c => c.credentialCode === "SYN_MEDICAL_LICENCE" && c.status === "UNVERIFIED");
    }
    if (cred.status === "UNVERIFIED") must(await verifier.post(base + "verify/" + cred.credentialId, {outcome: "VERIFIED", evidenceRef: "synthetic:demo:verified:" + persona}), "verify");
    for (const code of privileges) {
      if (detail.privileges.some(g => g.privilegeCode === code && g.status === "ACTIVE")) continue;
      must(await verifier.post(base + "privilege/new", {commandId: randomUUID(), practitionerId: id, credentialId: cred.credentialId, privilegeCode: code,
        evidenceRef: "synthetic:demo:grant:" + persona, validFrom: cred.validFrom, validUntil: cred.validUntil}), "grant " + code);
    }
    console.log(`${persona}: registered${privileges.length ? ", licence verified, privileges " + privileges.join(" + ") : ""}`);
  } catch (e) { failed++; console.log(`${persona}: FAILED ${e.message}`); }
}
console.log(failed ? `${failed} person(s) failed` : "practitioner register and signing privileges in force");
process.exitCode = failed ? 1 : 0;
