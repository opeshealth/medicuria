// SYNTHETIC DEMO ONLY. Gives the demo's clinical personas a real HR identity and a published, independently reviewed roster, through the app's own BFF
// routes, so shift-bound nursing and ward commands (which read the M24 shift-authority feed) can find the person on shift. Nothing is written to the database
// directly. Re-runnable: it only adds what is missing, and each re-run extends the roster to cover today and the next 14 days.
//   1. The HR officer (hrofficer) creates the departments, positions, staff records (status ONBOARDING) and the ACTIVATE change of each one.
//   2. The HR approver (hrapprover, a different person) approves each ACTIVATE change. A person still filed as "Clinical staff" by an earlier
//      run is moved to the real job and department by a TRANSFER, asked and approved the same way.
//   3. Each persona asks to link its own sign-in to its staff record (me/account-link); the HR approver approves every link (nobody approves their own).
//   4. The HR officer drafts shift templates and a roster with one shift per person per day and submits it; the HR approver reviews and publishes it.
// Shift pattern (facility time zone): 06:00-19:00 each day. The first day starts 03:00 so the shift is already running when the script is run in the early
// morning; the minimum rest (11 h, set for the demo by MEDICURIA_HR_MIN_REST_HOURS) is kept on purpose. Outside those hours no one is on shift, and shift-bound
// commands rightly answer not_on_shift. Re-run with the facility day shift moved by editing DAY_START if the demo is used at other hours.
// Run: node deploy/synthetic/e2e/seed-demo-roster.mjs
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";
import {jobOf} from "./demo-jobs.mjs";

const DAY_START = "06:00", DAY_MINUTES = 780, EARLY_START = "03:00", EARLY_MINUTES = 960, DAYS_AHEAD = 14, MIN_REST_H = 11;
// The roster stays one department (one roster for everybody); each person's own job and department come from demo-jobs.mjs.
const DEPT = {code: "SYNDEMO", name: "Clinical services"}, POSITION = {code: "SYNDEMOSTAFF", title: "Clinical staff"};
// persona sign-in name, staff number, given name, family name. SYNJ-001 and SYNJ-002 keep the numbers earlier workflow testing used; they are created like the others when missing.
const PEOPLE = [
  ["clinician", "SYNJ-001", "Doctor"], ["wardnurse", "SYNJ-002", "Ward Nurse"],
  ["triagenurse", "SYND-001", "Triage Nurse"], ["wardmanager", "SYND-002", "Ward Manager"], ["pharmacist", "SYND-003", "Pharmacist"],
  ["labtech", "SYND-004", "Laboratory Technician"], ["labverifier", "SYND-005", "Laboratory Verifier"], ["imagingtech", "SYND-006", "Radiographer"],
  ["imagingreporter", "SYND-007", "Radiologist"], ["registrar", "SYND-008", "Receptionist"], ["marnurse", "SYND-009", "Medication Nurse"],
  ["marwitness", "SYND-010", "Dose Witness"], ["medauthorizer", "SYND-011", "Prescription Authorizer"], ["prescriber", "SYND-012", "Prescriber"],
  ["nursechecker", "SYND-013", "Nursing Checker"], ["nurseplanner", "SYND-014", "Nurse Planner"], ["admissionapprover", "SYND-015", "Admission Approver"],
  ["wardclerk", "SYND-016", "Ward Clerk"], ["pharmtech", "SYND-017", "Pharmacy Technician"], ["dietitian", "SYND-018", "Dietitian"],
  // The hospital jobs (init/job-accounts.catalog): one staff record per job account, so the people who sign in by job have a name, a staff number and a shift.
  ["jobanaesthetist", "SYNK-002", "Anaesthetist"], ["jobbillingandinsuranceofficer", "SYNK-003", "Billing officer"],
  ["jobbiomedicalandfacilitiestechnician", "SYNK-004", "Biomedical and facilities technician"], ["jobbloodbankscientist", "SYNK-005", "Blood bank scientist"], ["jobcashier", "SYNK-006", "Cashier"],
  ["jobdietitian", "SYNK-007", "Dietitian"], ["jobdoctor", "SYNK-008", "Doctor"], ["jobdriverambulancecrew", "SYNK-009", "Driver / ambulance crew"],
  ["jobfinancemanager", "SYNK-010", "Finance manager"], ["jobgateattendant", "SYNK-011", "Gate attendant"], ["jobhrofficer", "SYNK-012", "HR officer"],
  ["jobhospitaldirector", "SYNK-013", "Hospital director"], ["jobitadministrator", "SYNK-014", "IT administrator"], ["jobkitchenstaff", "SYNK-015", "Kitchen staff"],
  ["joblaboratorymanager", "SYNK-016", "Laboratory manager"], ["joblaboratoryscientist", "SYNK-017", "Laboratory scientist"], ["jobmedicaldirector", "SYNK-018", "Medical director"],
  ["jobmedicalrecordsofficer", "SYNK-019", "Medical records officer"], ["jobmortuaryattendant", "SYNK-020", "Mortuary attendant"], ["jobnurse", "SYNK-021", "Nurse"],
  ["jobpayrollofficer", "SYNK-022", "Payroll officer"], ["jobpharmacist", "SYNK-023", "Pharmacist"], ["jobpharmacytechnician", "SYNK-024", "Pharmacy technician"],
  ["jobprivacyandauditofficer", "SYNK-025", "Privacy and audit officer"], ["jobprocurementofficer", "SYNK-026", "Procurement officer"], ["jobradiographer", "SYNK-027", "Radiographer"],
  ["jobradiologist", "SYNK-028", "Radiologist"], ["jobreceptionist", "SYNK-029", "Receptionist"], ["jobspecialistdoctor", "SYNK-030", "Specialist doctor"],
  ["jobstatistician", "SYNK-031", "Statistician"], ["jobstorekeeper", "SYNK-032", "Storekeeper"], ["jobsurgeon", "SYNK-033", "Surgeon"],
  ["jobtheatrenurse", "SYNK-034", "Theatre nurse"], ["jobtransportofficer", "SYNK-035", "Transport officer"], ["jobtriagenurse", "SYNK-036", "Triage nurse"],
  ["jobwardmanager", "SYNK-037", "Ward manager"], ["jobdoctor2", "SYNK-038", "Doctor Colleague"], ["joblaboratoryscientist2", "SYNK-039", "Laboratory scientist Colleague"],
  ["jobnurse2", "SYNK-040", "Nurse Colleague"], ["jobpharmacist2", "SYNK-041", "Pharmacist Colleague"], ["jobradiologist2", "SYNK-042", "Radiologist Colleague"],
  ["jobinsuranceofficer", "SYNK-043", "Insurance officer"], ["jobinsuranceofficer2", "SYNK-044", "Insurance officer Head"],
  ["midwife", "SYNK-045", "Midwife"], ["recoverynurse", "SYNK-046", "Recovery nurse"], ["sterilisationtech", "SYNK-047", "Sterilisation technician"],
  // The demo sign-ins for hospital titles (init/demo-titles.catalog); left out below on a stack that does not have them.
  ["titleantenatalmidwife", "SYNK-048", "Midwife, antenatal care"], ["titlegynaecologist", "SYNK-049", "Gynaecologist"], ["titlepaediatrician", "SYNK-050", "Paediatrician"],
  ["titlecardiologist", "SYNK-051", "Cardiologist"], ["titledermatologist", "SYNK-052", "Dermatologist"], ["titlerheumatologist", "SYNK-053", "Rheumatologist"], ["titledentist", "SYNK-054", "Dentist"],
  ["titlegeneralpractitioner", "SYNK-055", "General practitioner"], ["titleemergencydoctor", "SYNK-056", "Emergency doctor"], ["titlestudentdoctor", "SYNK-057", "Student doctor"],
  ["titlesurfacetechnician", "SYNK-058", "Surface technician"], ["titlecustomerservice", "SYNK-059", "Customer service"],
].map(([persona, staffNumber, family]) => ({persona, staffNumber, given: "Staff", family}));
for (const p of [...PEOPLE].filter(p => p.persona.startsWith("title")))
  if (!await signIn(p.persona).then(() => true, () => false)) { PEOPLE.splice(PEOPLE.indexOf(p), 1); console.log(`${p.persona}: no such sign-in on this stack, left out`); }

let failed = 0;
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 240)}`); return r.data; };
async function step(name, fn) { try { console.log(`${name}: ${await fn()}`); } catch (e) { failed++; console.log(`${name}: FAILED ${e.message}`); } }
const hr = "/api/hr/proxy/";

// ---- time helpers (facility zone comes from M02; the roster service uses the same zone)
const officer = await signIn("hrofficer"), approver = await signIn("hrapprover");
const zone = (await (await signIn("scheduler")).get("/api/scheduling/proxy/facility/settings")).data?.timeZone || "UTC";
const parts = (d, tz) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", {timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"}).formatToParts(d).map(p => [p.type, p.value]));
const localDate = d => { const p = parts(d, zone); return `${p.year}-${p.month}-${p.day}`; };
const localMinutes = d => { const p = parts(d, zone); return Number(p.hour) * 60 + Number(p.minute); };
const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
// local wall time in the facility zone to a UTC instant
function toInstant(date, hhmm) {
  const guess = Date.parse(`${date}T${hhmm}:00Z`);
  const p = parts(new Date(guess), zone), shown = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  return guess - (shown - guess);
}
const now = new Date(), today = localDate(now);

// ---- 1. department, position, staff records
let dept, pos;
await step("department and position", async () => {
  let org = must(await officer.get(hr + "organisation"), "organisation");
  dept = org.departments.find(d => d.code === DEPT.code);
  if (!dept) must(await officer.post(hr + "departments", {...DEPT}), "create department");
  org = must(await officer.get(hr + "organisation"), "organisation");
  dept = org.departments.find(d => d.code === DEPT.code);
  pos = org.positions.find(p => p.code === POSITION.code);
  if (!pos) must(await officer.post(hr + "positions", {...POSITION, departmentId: dept.id}), "create position");
  org = must(await officer.get(hr + "organisation"), "organisation");
  pos = org.positions.find(p => p.code === POSITION.code);
  return `${dept.code} / ${pos.code}`;
});
if (!dept || !pos) { console.log("cannot continue without department and position"); process.exit(1); }

const places = new Map(); // persona -> {departmentId, positionId, departmentCode, title}
await step("jobs and departments", async () => {
  const read = async () => must(await officer.get(hr + "organisation"), "organisation");
  const jobs = PEOPLE.map(p => [p.persona, jobOf(p.persona)]).filter(([, j]) => j);
  let org = await read();
  for (const d of new Map(jobs.map(([, j]) => [j.dept.code, j.dept])).values())
    if (!org.departments.some(x => x.code === d.code)) must(await officer.post(hr + "departments", d), "create department " + d.code);
  org = await read();
  for (const [, j] of new Map(jobs.map(([, j]) => [j.position.code, [0, j]])).values())
    if (!org.positions.some(x => x.code === j.position.code))
      must(await officer.post(hr + "positions", {...j.position, departmentId: org.departments.find(x => x.code === j.dept.code).id}), "create position " + j.position.code);
  org = await read();
  for (const [persona, j] of jobs) {
    const position = org.positions.find(x => x.code === j.position.code);
    places.set(persona, {departmentId: position.departmentId, positionId: position.id, title: position.title});
  }
  return `${places.size} people have a job and a department`;
});

// The staff list is paged (100 at most per page); with the job accounts the demo has more than one page.
const staffByNumber = async () => {
  const all = new Map();
  for (let page = 0; page < 20; page++) {
    const items = must(await officer.get(hr + `staff?size=100&page=${page}`), "staff list").items;
    for (const s of items) all.set(s.staffNumber, s);
    if (items.length < 100) break;
  }
  return all;
};
for (const p of PEOPLE.filter(p => p.family)) {
  await step(`staff ${p.staffNumber} (${p.persona})`, async () => {
    if ((await staffByNumber()).has(p.staffNumber)) return "already exists";
    must(await officer.post(hr + "staff", {staffNumber: p.staffNumber, givenName: p.given, familyName: p.family, departmentId: places.get(p.persona)?.departmentId ?? dept.id, positionId: places.get(p.persona)?.positionId ?? pos.id, hireDate: today, classification: "STANDARD"}), "onboard");
    return "created (ONBOARDING)";
  });
}

// ---- 2. ACTIVATE: officer requests, approver decides
for (const p of PEOPLE) {
  await step(`activate ${p.staffNumber}`, async () => {
    const s = (await staffByNumber()).get(p.staffNumber);
    if (!s) throw new Error("staff record missing");
    if (s.status === "ACTIVE") return "already ACTIVE";
    const changes = must(await officer.get(hr + "changes?status=REQUESTED&size=100"), "changes").items ?? [];
    let change = changes.find(c => c.staffId === s.id && c.kind === "ACTIVATE");
    if (!change) change = must(await officer.post(hr + `staff/${s.id}/changes`, {expectedVersion: s.version, kind: "ACTIVATE", effectiveDate: today, reason: "Set-up: activate for the roster"}), "request");
    must(await approver.post(hr + `changes/${change.id}/decision`, {expectedVersion: change.version, approve: true, note: "Set-up approval"}), "approve");
    return "approved";
  });
}

// Only a person still filed under the shared "Clinical staff" position is moved: a job HR gave since is kept.
for (const p of PEOPLE) {
  await step(`job ${p.staffNumber}`, async () => {
    const s = (await staffByNumber()).get(p.staffNumber), place = places.get(p.persona);
    if (!s || !place) throw new Error("staff record or job missing");
    if (s.departmentCode !== DEPT.code || s.positionTitle !== pos.title) return `${s.positionTitle}, kept`;
    if (s.status !== "ACTIVE") return `not moved (${s.status})`;
    const waiting = must(await officer.get(hr + "changes?status=REQUESTED&size=100"), "changes").items ?? [];
    let change = waiting.find(c => c.staffId === s.id && c.kind === "TRANSFER");
    if (!change) change = must(await officer.post(hr + `staff/${s.id}/changes`, {expectedVersion: s.version, kind: "TRANSFER", effectiveDate: today, reason: "Set-up: real job and department",
      toDepartmentId: place.departmentId, toPositionId: place.positionId}), "request transfer");
    must(await approver.post(hr + `changes/${change.id}/decision`, {expectedVersion: change.version, approve: true, note: "Set-up approval"}), "approve transfer");
    return place.title;
  });
}

// ---- 3. account links: each persona asks for its own link, the approver (a different person) decides
for (const p of PEOPLE) {
  await step(`link ${p.persona} -> ${p.staffNumber}`, async () => {
    const me = await signIn(p.persona);
    const prof = must(await me.get(hr + "me/profile"), "profile");
    if (prof.linked) return prof.employment?.staffNumber === p.staffNumber ? "already linked" : `already linked to ${prof.employment?.staffNumber}`;
    if (!prof.linkRequest || prof.linkRequest.status !== "REQUESTED")
      must(await me.post(hr + "me/account-link", {staffNumber: p.staffNumber}), "request link");
    else if (prof.linkRequest.staffNumber !== p.staffNumber) throw new Error(`pending request is for ${prof.linkRequest.staffNumber}`);
    const pending = must(await approver.get(hr + "profile-reviews"), "reviews").links.find(l => l.staffNumber === p.staffNumber);
    if (!pending) throw new Error("request not visible to the approver");
    must(await approver.post(hr + `account-links/${pending.id}/decision`, {expectedVersion: pending.version, approve: true, note: "Set-up link"}), "approve link");
    return "linked";
  });
}

// ---- 4. templates and roster
let day, early;
await step("shift templates", async () => {
  const get = async () => must(await officer.get(hr + "shift-templates"), "templates");
  for (const [code, start, minutes] of [["SYNDEMODAY", DAY_START, DAY_MINUTES], ["SYNDEMOEARLY", EARLY_START, EARLY_MINUTES]])
    if (!(await get()).some(t => t.code === code)) must(await officer.post(hr + "shift-templates", {code, startTime: start, durationMinutes: minutes}), "create " + code);
  const all = await get();
  day = all.find(t => t.code === "SYNDEMODAY"); early = all.find(t => t.code === "SYNDEMOEARLY");
  return "SYNDEMODAY " + DAY_START + " / SYNDEMOEARLY " + EARLY_START;
});

/** Who approves a roster is a setting of the hospital (department_roster_approver): the hospital director as shipped, otherwise human resources. */
async function approve(id, version) {
  const say = who => who.post(hr + `rosters/${id}/review`, {expectedVersion: version, approve: true, note: "Set-up roster"});
  const r = await say(approver);
  must(r.status === 403 ? await say(await signIn("hospitaldirector")) : r, "review");
}

await step("roster", async () => {
  const own = must(await officer.get(hr + "rosters?size=100"), "rosters").items.filter(r => r.departmentCode === DEPT.code);
  // Only the rosters that follow on from today without a gap count: a tester's roster months ahead does not give anybody a shift today.
  let covered = "";
  const list = own.filter(r => r.status === "PUBLISHED").sort((x, y) => x.periodStart < y.periodStart ? -1 : 1)
    .filter(r => { const joins = r.periodStart <= (covered ? addDays(covered, 1) : today) && r.periodEnd >= today; if (joins && r.periodEnd > covered) covered = r.periodEnd; return joins; });
  const target = addDays(today, DAYS_AHEAD);
  // An earlier run that stopped before the approval left its own roster waiting: it is approved now.
  const waiting = covered ? null : own.find(r => r.status === "SUBMITTED" && r.revision === 1 && r.periodStart <= today && r.periodEnd >= today);
  if (waiting) { await approve(waiting.id, waiting.version); return `published ${waiting.periodStart}..${waiting.periodEnd}, prepared by an earlier run`; }
  if (covered >= target) {
    // A person activated after the roster was published (e.g. created by a later run) has no shift: revise the newest roster and add the missing day shifts.
    // Every roster period still running, in its newest revision (not only the last one), so a person added later works from tomorrow on.
    const periods = new Map();
    for (const r of list) { const k = r.periodStart + ".." + r.periodEnd, m = periods.get(k); if (!m || r.revision > m.revision) periods.set(k, r); }
    const staff = await staffByNumber(), from = addDays(today, 1), done = [];
    for (const latest of [...periods.values()].filter(r => r.periodEnd >= from).sort((a, b) => a.periodStart < b.periodStart ? -1 : 1)) {
      // A change of this roster that somebody prepared already waits for its decision: it is left as it is.
      if (own.some(r => r.periodStart === latest.periodStart && ["DRAFT", "SUBMITTED"].includes(r.status))) { done.push(`${latest.periodStart}: left, a change of it is waiting`); continue; }
      const full = must(await officer.get(hr + `rosters/${latest.id}`), "roster");
      const has = new Set((full.shifts ?? []).map(s => s.staffId));
      const missing = PEOPLE.map(p => staff.get(p.staffNumber)).filter(s => s && s.status === "ACTIVE" && !has.has(s.id));
      if (!missing.length) continue;
      const draft = must(await officer.post(hr + `rosters/${latest.id}/revise`, {expectedVersion: latest.version}), "revise");
      let added = 0;
      for (const s of missing) for (let d = latest.periodStart > today ? latest.periodStart : from; d <= latest.periodEnd; d = addDays(d, 1)) {
        must(await officer.post(hr + `rosters/${draft.id}/shifts`, {templateId: day.id, staffId: s.id, date: d, overtime: false}), `shift ${s.staffNumber} ${d}`); added++;
      }
      let r = must(await officer.get(hr + `rosters/${draft.id}`), "roster");
      r = must(await officer.post(hr + `rosters/${draft.id}/submit`, {expectedVersion: r.version ?? draft.version}), "submit");
      await approve(draft.id, r.version);
      done.push(`${latest.periodStart}..${latest.periodEnd}: ${added} day shifts for ${missing.length} people`);
    }
    return done.length ? "revised " + done.join("; ") : `already published to ${covered}`;
  }
  const start = covered ? addDays(covered, 1) : today, end = target;
  const staff = await staffByNumber();
  const dates = []; for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);
  // Shifts of the same person on other published rosters (e.g. the earlier Journey roster) must not overlap or break the minimum rest.
  const others = [];
  for (const r of must(await officer.get(hr + "rosters?size=100&status=PUBLISHED"), "rosters").items.filter(r => r.departmentCode !== DEPT.code)) {
    const full = must(await officer.get(hr + `rosters/${r.id}`), "roster");
    for (const s of full.shifts ?? []) if (s.staffId) others.push({staffId: s.staffId, a: Date.parse(s.startsAt), b: Date.parse(s.endsAt)});
  }
  const roster = must(await officer.post(hr + "rosters", {departmentId: dept.id, periodStart: start, periodEnd: end}), "create roster");
  let added = 0, skipped = 0;
  const rest = MIN_REST_H * 3600000;
  for (const p of PEOPLE) {
    const s = staff.get(p.staffNumber);
    if (!s || s.status !== "ACTIVE") continue;
    for (const d of dates) {
      const useEarly = d === today && localMinutes(now) < 19 * 60 && localMinutes(now) >= 0;
      if (d === today && localMinutes(now) >= 19 * 60) { skipped++; continue; }
      const tpl = useEarly ? early : day;
      const a = toInstant(d, useEarly ? EARLY_START : DAY_START), b = a + (useEarly ? EARLY_MINUTES : DAY_MINUTES) * 60000;
      if (others.some(o => o.staffId === s.id && a < o.b + rest && o.a < b + rest)) { skipped++; continue; }
      must(await officer.post(hr + `rosters/${roster.id}/shifts`, {templateId: tpl.id, staffId: s.id, date: d, overtime: false}), `shift ${p.staffNumber} ${d}`);
      added++;
    }
  }
  let r = must(await officer.get(hr + `rosters/${roster.id}`), "roster");
  r = must(await officer.post(hr + `rosters/${roster.id}/submit`, {expectedVersion: r.version ?? roster.version}), "submit");
  await approve(roster.id, r.version);
  return `published ${start}..${end} (${added} shifts, ${skipped} skipped for rest or overlap), drafted by hrofficer, approved by a second person`;
});

console.log(failed ? `${failed} step(s) failed` : "roster seed complete");
process.exit(failed ? 1 : 0);
