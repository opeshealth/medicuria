// SYNTHETIC DEMO ONLY. Gives the demo's clinical staff a complete own profile through the app's own BFF routes (nothing is written to the database directly):
// contacts, emergency contact, languages and consultation points entered by the person, and licence, registration, qualification, certificate and speciality
// entries that the person enters as PENDING and the HR approver (a different person, nobody verifies their own entry) verifies.
// Needs seed-demo-roster.mjs to have linked each persona to its staff record first. Re-runnable: only what is missing is added.
// Every number below is invented ("SYN-..."): it is not a real licence and grants no clinical privilege (P03/M05 remain the authority).
// Run: node deploy/synthetic/e2e/seed-demo-profiles.mjs
import {signIn} from "./demo-session.mjs";

const ISSUER_REG = "Set-up entry, not a real certificate", ISSUER_NURSE = "Set-up entry, not a real certificate", ISSUER_UNI = "Set-up entry, not a real certificate", ISSUER_PHARM = "Set-up entry, not a real certificate", ISSUER_ALLIED = "Set-up entry, not a real certificate";
const doctor = (n, speciality) => [
  {kind: "REGISTRATION", title: "Medical practitioner registration", number: `SYN-MD-${n}`, issuer: ISSUER_REG, issuedOn: "2016-07-01", expiresOn: "2030-12-31"},
  {kind: "LICENCE", title: "Licence to practise medicine", number: `SYN-LP-${n}`, issuer: ISSUER_REG, issuedOn: "2024-01-01", expiresOn: "2028-12-31"},
  {kind: "QUALIFICATION", title: "Bachelor of Medicine and Surgery", issuer: ISSUER_UNI, issuedOn: "2015-06-30"},
  {kind: "CERTIFICATE", title: "Advanced cardiac life support", issuer: "Set-up entry, not a real certificate", issuedOn: "2025-03-01", expiresOn: "2027-03-01"},
  {kind: "SPECIALITY", title: speciality}];
const nurse = (n, speciality) => [
  {kind: "REGISTRATION", title: "Nurse registration", number: `SYN-RN-${n}`, issuer: ISSUER_NURSE, issuedOn: "2018-07-01", expiresOn: "2030-12-31"},
  {kind: "LICENCE", title: "Licence to practise nursing", number: `SYN-LN-${n}`, issuer: ISSUER_NURSE, issuedOn: "2024-01-01", expiresOn: "2028-12-31"},
  {kind: "QUALIFICATION", title: "Diploma in nursing", issuer: ISSUER_UNI, issuedOn: "2017-06-30"},
  {kind: "CERTIFICATE", title: "Basic life support", issuer: "Set-up entry, not a real certificate", issuedOn: "2025-03-01", expiresOn: "2027-03-01"},
  {kind: "SPECIALITY", title: speciality}];
const allied = (n, issuer, title, qualification, speciality) => [
  {kind: "REGISTRATION", title, number: `SYN-AH-${n}`, issuer, issuedOn: "2019-07-01", expiresOn: "2030-12-31"},
  {kind: "QUALIFICATION", title: qualification, issuer: ISSUER_UNI, issuedOn: "2018-06-30"},
  {kind: "SPECIALITY", title: speciality}];

// persona sign-in name -> [staff number, profile, credentials]
const PEOPLE = {
  clinician: ["SYNJ-001", {preferredName: "Dr One", workPhone: "+000 100 0001", workEmail: "clinician@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Spouse", emergencyPhone: "+000 100 0101", languages: ["English", "French"], consultationPoints: ["Outpatient consultation room 1"]}, doctor("001", "General medicine")],
  prescriber: ["SYND-012", {preferredName: "Dr Prescriber", workPhone: "+000 100 0012", workEmail: "prescriber@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 100 0112", languages: ["English", "French"], consultationPoints: ["Outpatient consultation room 2"]}, doctor("012", "Internal medicine")],
  imagingreporter: ["SYND-007", {preferredName: "Dr Radiologist", workPhone: "+000 100 0007", workEmail: "radiologist@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Spouse", emergencyPhone: "+000 100 0107", languages: ["English", "French"], consultationPoints: []}, doctor("007", "Diagnostic radiology")],
  medauthorizer: ["SYND-011", {preferredName: "Dr Authorizer", workPhone: "+000 100 0011", workEmail: "authorizer@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Parent", emergencyPhone: "+000 100 0111", languages: ["English", "French"], consultationPoints: []}, doctor("011", "Clinical pharmacology")],
  wardnurse: ["SYNJ-002", {preferredName: "Ward Nurse", workPhone: "+000 100 0002", workEmail: "wardnurse@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Spouse", emergencyPhone: "+000 100 0102", languages: ["English", "French"], consultationPoints: []}, nurse("002", "Medical-surgical nursing")],
  triagenurse: ["SYND-001", {preferredName: "Triage Nurse", workPhone: "+000 100 0003", workEmail: "triage@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 100 0103", languages: ["English", "French"], consultationPoints: []}, nurse("003", "Emergency and triage nursing")],
  wardmanager: ["SYND-002", {preferredName: "Ward Manager", workPhone: "+000 100 0004", workEmail: "wardmanager@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Spouse", emergencyPhone: "+000 100 0104", languages: ["English", "French"], consultationPoints: []}, nurse("004", "Nursing management")],
  marnurse: ["SYND-009", {preferredName: "Medication Nurse", workPhone: "+000 100 0009", workEmail: "mednurse@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Parent", emergencyPhone: "+000 100 0109", languages: ["English", "French"], consultationPoints: []}, nurse("009", "Medication administration")],
  nursechecker: ["SYND-013", {preferredName: "Nursing Checker", workPhone: "+000 100 0013", workEmail: "nursechecker@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 100 0113", languages: ["English", "French"], consultationPoints: []}, nurse("013", "Nursing quality")],
  nurseplanner: ["SYND-014", {preferredName: "Nurse Planner", workPhone: "+000 100 0014", workEmail: "nurseplanner@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Spouse", emergencyPhone: "+000 100 0114", languages: ["English", "French"], consultationPoints: []}, nurse("014", "Care planning")],
  marwitness: ["SYND-010", {preferredName: "Dose Witness", workPhone: "+000 100 0010", workEmail: "witness@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Parent", emergencyPhone: "+000 100 0110", languages: ["English", "French"], consultationPoints: []}, nurse("010", "Medication administration")],
  pharmacist: ["SYND-003", {preferredName: "Pharmacist", workPhone: "+000 100 0005", workEmail: "pharmacist@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Spouse", emergencyPhone: "+000 100 0105", languages: ["English", "French"], consultationPoints: []}, allied("005", ISSUER_PHARM, "Pharmacist registration", "Bachelor of Pharmacy", "Clinical pharmacy")],
  labtech: ["SYND-004", {preferredName: "Laboratory Technician", workPhone: "+000 100 0006", workEmail: "labtech@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 100 0106", languages: ["English", "French"], consultationPoints: []}, allied("006", ISSUER_ALLIED, "Medical laboratory technologist registration", "Bachelor of Medical Laboratory Science", "Clinical chemistry")],
  imagingtech: ["SYND-006", {preferredName: "Radiographer", workPhone: "+000 100 0008", workEmail: "radiographer@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Spouse", emergencyPhone: "+000 100 0108", languages: ["English", "French"], consultationPoints: []}, allied("008", ISSUER_ALLIED, "Radiographer registration", "Bachelor of Radiography", "General radiography")],
  // The hospital jobs that need a professional registration on their profile (staff numbers from seed-demo-roster.mjs).
  jobdoctor: ["SYNK-008", {preferredName: "Dr Doctor", workPhone: "+000 200 0001", workEmail: "syntheticdoctor@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1001", languages: ["English", "French"], consultationPoints: ["Outpatient consultation room 1"]}, doctor("K008", "General medicine")],
  jobdoctor2: ["SYNK-038", {preferredName: "Dr Doctor Two", workPhone: "+000 200 0002", workEmail: "syntheticdoctortwo@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1002", languages: ["English", "French"], consultationPoints: ["Outpatient consultation room 2"]}, doctor("K038", "General medicine")],
  jobspecialistdoctor: ["SYNK-030", {preferredName: "Dr Specialist", workPhone: "+000 200 0003", workEmail: "syntheticspecialist@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1003", languages: ["English", "French"], consultationPoints: []}, doctor("K030", "Paediatrics")],
  jobsurgeon: ["SYNK-033", {preferredName: "Dr Surgeon", workPhone: "+000 200 0004", workEmail: "syntheticsurgeon@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1004", languages: ["English", "French"], consultationPoints: []}, doctor("K033", "General surgery")],
  jobanaesthetist: ["SYNK-002", {preferredName: "Dr Anaesthetist", workPhone: "+000 200 0005", workEmail: "syntheticanaesthetist@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1005", languages: ["English", "French"], consultationPoints: []}, doctor("K002", "Anaesthesia")],
  jobradiologist: ["SYNK-028", {preferredName: "Dr Radiologist Job", workPhone: "+000 200 0006", workEmail: "radiologist@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1006", languages: ["English", "French"], consultationPoints: []}, doctor("K028", "Diagnostic radiology")],
  jobmedicaldirector: ["SYNK-018", {preferredName: "Dr Medical Director", workPhone: "+000 200 0007", workEmail: "syntheticmedicaldirector@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1007", languages: ["English", "French"], consultationPoints: []}, doctor("K018", "Clinical governance")],
  jobnurse: ["SYNK-021", {preferredName: "Nurse", workPhone: "+000 200 0008", workEmail: "syntheticnurse@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1008", languages: ["English", "French"], consultationPoints: []}, nurse("K021", "Medical-surgical nursing")],
  jobnurse2: ["SYNK-040", {preferredName: "Nurse Two", workPhone: "+000 200 0009", workEmail: "syntheticnursetwo@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1009", languages: ["English", "French"], consultationPoints: []}, nurse("K040", "Medical-surgical nursing")],
  jobtriagenurse: ["SYNK-036", {preferredName: "Triage Nurse Job", workPhone: "+000 200 0010", workEmail: "triagenurse@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1010", languages: ["English", "French"], consultationPoints: []}, nurse("K036", "Emergency and triage nursing")],
  jobtheatrenurse: ["SYNK-034", {preferredName: "Theatre Nurse", workPhone: "+000 200 0011", workEmail: "synthetictheatrenurse@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1011", languages: ["English", "French"], consultationPoints: []}, nurse("K034", "Perioperative nursing")],
  jobwardmanager: ["SYNK-037", {preferredName: "Ward Manager Job", workPhone: "+000 200 0012", workEmail: "wardmanager@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1012", languages: ["English", "French"], consultationPoints: []}, nurse("K037", "Nursing management")],
  jobpharmacist: ["SYNK-023", {preferredName: "Pharmacist Job", workPhone: "+000 200 0013", workEmail: "pharmacist@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1013", languages: ["English", "French"], consultationPoints: []}, allied("K023", ISSUER_PHARM, "Pharmacist registration", "Bachelor of Pharmacy", "Hospital pharmacy")],
  jobpharmacist2: ["SYNK-041", {preferredName: "Pharmacist Two", workPhone: "+000 200 0014", workEmail: "syntheticpharmacisttwo@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1014", languages: ["English", "French"], consultationPoints: []}, allied("K041", ISSUER_PHARM, "Pharmacist registration", "Bachelor of Pharmacy", "Hospital pharmacy")],
  joblaboratoryscientist: ["SYNK-017", {preferredName: "Laboratory Scientist", workPhone: "+000 200 0015", workEmail: "syntheticlaboratoryscientist@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1015", languages: ["English", "French"], consultationPoints: []}, allied("K017", ISSUER_ALLIED, "Medical laboratory scientist registration", "Bachelor of Medical Laboratory Science", "Clinical laboratory")],
  joblaboratoryscientist2: ["SYNK-039", {preferredName: "Laboratory Scientist Two", workPhone: "+000 200 0016", workEmail: "syntheticlaboratoryscientisttwo@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1016", languages: ["English", "French"], consultationPoints: []}, allied("K039", ISSUER_ALLIED, "Medical laboratory scientist registration", "Bachelor of Medical Laboratory Science", "Clinical laboratory")],
  jobradiographer: ["SYNK-027", {preferredName: "Radiographer Job", workPhone: "+000 200 0017", workEmail: "radiographer@hospital.example", city: "Not recorded", country: "Not recorded", emergencyName: "Not recorded", emergencyRelationship: "Sibling", emergencyPhone: "+000 200 1017", languages: ["English", "French"], consultationPoints: []}, allied("K027", ISSUER_ALLIED, "Radiographer registration", "Bachelor of Radiography", "Diagnostic imaging")],
};

let failed = 0;
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 240)}`); return r.data; };
async function step(name, fn) { try { console.log(`${name}: ${await fn()}`); } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); } }
const hr = "/api/hr/proxy/";
const approver = await signIn("hrapprover");

for (const [persona, [staffNumber, profile, credentials]] of Object.entries(PEOPLE)) {
  const me = await signIn(persona);
  await step(`profile ${persona} (${staffNumber})`, async () => {
    const mine = must(await me.get(hr + "me/profile"), "profile");
    if (!mine.linked) throw new Error("not linked to a staff record yet: run seed-demo-roster.mjs first");
    if (mine.employment?.staffNumber !== staffNumber) throw new Error(`linked to ${mine.employment?.staffNumber}, expected ${staffNumber}`);
    if (!mine.profile?.workPhone) must(await me.post(hr + "me/profile", {expectedVersion: mine.profile?.version ?? 0, ...profile}), "save profile");
    const have = (must(await me.get(hr + "me/profile"), "profile").credentials ?? []).filter(c => c.status !== "WITHDRAWN" && c.status !== "REJECTED");
    let added = 0;
    for (const c of credentials) {
      if (have.some(h => h.kind === c.kind && h.title === c.title)) continue;
      must(await me.post(hr + "me/credentials", {issuedOn: null, expiresOn: null, documentRef: "", number: "", issuer: "", ...c}), "add " + c.title);
      added++;
    }
    return `saved, ${added} credential(s) added`;
  });
}
await step("verify pending credentials", async () => {
  const queue = must(await approver.get(hr + "profile-reviews"), "reviews").credentials ?? [];
  let done = 0;
  for (const c of queue) {
    if (!c.title || c.own) continue;
    if (!Object.values(PEOPLE).some(([n]) => n === c.staffNumber)) continue;
    must(await approver.post(hr + `credentials/${c.id}/decision`, {expectedVersion: c.version, approve: true, note: "Set-up entry, no document was seen"}), "verify " + c.title);
    done++;
  }
  return `${done} verified`;
});
process.exit(failed ? 1 : 0);
