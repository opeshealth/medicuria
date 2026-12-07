// SYNTHETIC DEMO ONLY. Gives the demo's clinical personas a real HR identity and a published, independently reviewed roster, through the app's own BFF
// routes, so shift-bound nursing and ward commands (which read the M24 shift-authority feed) can find the person on shift. Nothing is written to the database
// directly. Re-runnable: it only adds what is missing, and each re-run extends the roster to cover today and the next 14 days.
//   1. The HR officer (hrofficer) creates the department, position, staff records (status ONBOARDING) and the ACTIVATE change of each one.
//   2. The HR approver (hrapprover, a different person) approves each ACTIVATE change.
//   3. Each persona asks to link its own sign-in to its staff record (me/account-link); the HR approver approves every link (nobody approves their own).
//   4. The HR officer drafts shift templates and a roster with one shift per person per day and submits it; the HR approver reviews and publishes it.
// Shift pattern (facility time zone): 06:00-19:00 each day. The first day starts 03:00 so the shift is already running when the script is run in the early
// morning; the minimum rest (11 h, set for the demo by MEDICURIA_HR_MIN_REST_HOURS) is kept on purpose. Outside those hours no one is on shift, and shift-bound
// commands rightly answer not_on_shift. Re-run with the facility day shift moved by editing DAY_START if the demo is used at other hours.
// Run: node deploy/synthetic/e2e/seed-demo-roster.mjs
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const DAY_START = "06:00", DAY_MINUTES = 780, EARLY_START = "03:00", EARLY_MINUTES = 960, DAYS_AHEAD = 14, MIN_REST_H = 11;
const DEPT = {code: "SYNDEMO", name: "SYNTHETIC Demo Clinical Department"}, POSITION = {code: "SYNDEMOSTAFF", title: "SYNTHETIC Demo Clinical Staff"};
// persona sign-in name, staff number, given name, family name. SYNJ-001 and SYNJ-002 keep the numbers earlier workflow testing used; they are created like the others when missing.
const PEOPLE = [
  ["clinician", "SYNJ-001", "Doctor"], ["wardnurse", "SYNJ-002", "Ward Nurse"],
  ["triagenurse", "SYND-001", "Triage Nurse"], ["wardmanager", "SYND-002", "Ward Manager"], ["pharmacist", "SYND-003", "Pharmacist"],
  ["labtech", "SYND-004", "Laboratory Technician"], ["labverifier", "SYND-005", "Laboratory Verifier"], ["imagingtech", "SYND-006", "Radiographer"],
  ["imagingreporter", "SYND-007", "Radiologist"], ["registrar", "SYND-008", "Receptionist"], ["marnurse", "SYND-009", "Medication Nurse"],
  ["marwitness", "SYND-010", "Dose Witness"], ["medauthorizer", "SYND-011", "Prescription Authorizer"], ["prescriber", "SYND-012", "Prescriber"],
  ["nursechecker", "SYND-013", "Nursing Checker"], ["nurseplanner", "SYND-014", "Nurse Planner"], ["admissionapprover", "SYND-015", "Admission Approver"],
  ["wardclerk", "SYND-016", "Ward Clerk"], ["pharmtech", "SYND-017", "Pharmacy Technician"], ["dietitian", "SYND-018", "Dietitian"],
].map(([persona, staffNumber, family]) => ({persona, staffNumber, given: "SYNTHETIC", family}));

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

const staffByNumber = async () => new Map(must(await officer.get(hr + "staff?size=100"), "staff list").items.map(s => [s.staffNumber, s]));
for (const p of PEOPLE.filter(p => p.family)) {
  await step(`staff ${p.staffNumber} (${p.persona})`, async () => {
    if ((await staffByNumber()).has(p.staffNumber)) return "already exists";
    must(await officer.post(hr + "staff", {staffNumber: p.staffNumber, givenName: p.given, familyName: p.family, departmentId: dept.id, positionId: pos.id, hireDate: today, classification: "STANDARD"}), "onboard");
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
    if (!change) change = must(await officer.post(hr + `staff/${s.id}/changes`, {expectedVersion: s.version, kind: "ACTIVATE", effectiveDate: today, reason: "SYNTHETIC demo: activate for roster"}), "request");
    must(await approver.post(hr + `changes/${change.id}/decision`, {expectedVersion: change.version, approve: true, note: "SYNTHETIC demo approval"}), "approve");
    return "approved";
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
    must(await approver.post(hr + `account-links/${pending.id}/decision`, {expectedVersion: pending.version, approve: true, note: "SYNTHETIC demo link"}), "approve link");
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

await step("roster", async () => {
  const list = must(await officer.get(hr + "rosters?size=100"), "rosters").items.filter(r => r.departmentCode === DEPT.code && r.status === "PUBLISHED");
  const covered = list.reduce((m, r) => r.periodEnd > m ? r.periodEnd : m, "");
  const target = addDays(today, DAYS_AHEAD);
  if (covered >= target) {
    // A person activated after the roster was published (e.g. created by a later run) has no shift: revise the newest roster and add the missing day shifts.
    const latest = list.reduce((m, r) => !m || r.periodEnd > m.periodEnd || (r.periodEnd === m.periodEnd && r.revision > m.revision) ? r : m, null);
    const full = must(await officer.get(hr + `rosters/${latest.id}`), "roster"), staff = await staffByNumber();
    const has = new Set((full.shifts ?? []).map(s => s.staffId));
    const missing = PEOPLE.map(p => staff.get(p.staffNumber)).filter(s => s && s.status === "ACTIVE" && !has.has(s.id));
    if (!missing.length) return `already published to ${covered}`;
    const draft = must(await officer.post(hr + `rosters/${latest.id}/revise`, {expectedVersion: latest.version}), "revise");
    let added = 0;
    for (const s of missing) for (let d = latest.periodStart > today ? latest.periodStart : addDays(today, 1); d <= latest.periodEnd; d = addDays(d, 1)) {
      must(await officer.post(hr + `rosters/${draft.id}/shifts`, {templateId: day.id, staffId: s.id, date: d, overtime: false}), `shift ${s.staffNumber} ${d}`); added++;
    }
    let r = must(await officer.get(hr + `rosters/${draft.id}`), "roster");
    r = must(await officer.post(hr + `rosters/${draft.id}/submit`, {expectedVersion: r.version ?? draft.version}), "submit");
    must(await approver.post(hr + `rosters/${draft.id}/review`, {expectedVersion: r.version, approve: true, note: "SYNTHETIC demo roster"}), "review");
    return `revised to ${covered}: ${added} day shifts added for ${missing.map(s => s.staffNumber).join(", ")}`;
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
  must(await approver.post(hr + `rosters/${roster.id}/review`, {expectedVersion: r.version, approve: true, note: "SYNTHETIC demo roster"}), "review");
  return `published ${start}..${end} (${added} shifts, ${skipped} skipped for rest or overlap), drafted by hrofficer, reviewed by hrapprover`;
});

console.log(failed ? `${failed} step(s) failed` : "roster seed complete");
process.exit(failed ? 1 : 0);
