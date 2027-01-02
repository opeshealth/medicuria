/**
 * A hospital at work, reading only: people sign in, open the page of their desk and leave it open, so that it reads its lists again by itself.
 * SCENARIO=smoke|normal|busy|peak|soak. How to run and read it: docs/spec/06-quality-and-release.md, section 9.
 */
import { sleep } from "k6";
import exec from "k6/execution";
import { DESKS, SCENARIOS, day, perPatient, seats, shell } from "./desks.js";
import { baseOptions, checkStack, keepSession, metrics, openPage, readAll, signIn } from "./session.js";

const NAME = __ENV.SCENARIO || "smoke", plan = SCENARIOS[NAME];
if (!plan) throw new Error("SCENARIO must be one of " + Object.keys(SCENARIOS).join(", "));
const smoke = NAME === "smoke", places = seats(plan.users), REOPEN = 600, KEEP = 60;

const limits = {
  page_ms: ["p(95)<1000"], list_ms: ["p(95)<1000"], signin_ms: ["p(95)<2000"],
  errors: ["rate<0.005"], signin_failed: ["rate<0.005"], sessions_ended: ["count<1"],
  // Without these a run in which nobody could sign in or read anything would look perfect.
  answers: ["count>0"], refused: ["rate<0.1"],
};
// One line for each desk and each address, so that the slow one is seen at once.
for (const [desk, d] of Object.entries(DESKS)) {
  limits["page_ms{desk:" + desk + "}"] = ["p(95)<1000"];
  limits["list_ms{desk:" + desk + "}"] = ["p(95)<1000"];
  // The commas, colons and brackets of k6's own notation cannot stand in a name.
  for (const x of [...d.reads(day(Date.now())), ...shell()]) if (!/[{}:,]/.test(x.id)) limits["list_ms{read:" + x.id + "}"] = ["p(95)<1000"];
}
export const options = {
  ...baseOptions, thresholds: limits,
  scenarios: {
    [NAME]: smoke ? { executor: "per-vu-iterations", vus: 1, iterations: 1, maxDuration: "10m" }
      : { executor: "ramping-vus", startVUs: 0, gracefulRampDown: "30s", gracefulStop: "30s",
        stages: [{ duration: plan.ramp, target: plan.users }, { duration: __ENV.HOLD || plan.hold, target: plan.users }] },
  },
};
export const setup = () => { checkStack(); };

let session = null, due = {}, seen = {}, reopenAt = 0, keepAt = 0;
/** Reads what is due, then what those answers lead to. False when the session is over. */
function beat(open, speak) {
  const now = Date.now(), d = DESKS[session.desk], all = [...d.reads(day(now)), ...shell()];
  let wave = all.filter(x => open || x.every && now >= (due[x.id] || 0));
  for (const x of wave) if (x.every) due[x.id] = now + x.every * 1000;
  while (wave.length) {
    const { bodies, ended } = readAll(session, wave, speak), next = [];
    if (ended) return false;
    wave.forEach((x, i) => {
      if (!bodies[i]) return;
      if (x.then) next.push(...x.then(bodies[i]));
      if (x.patients) for (const id of x.patients(bodies[i]).filter(p => !seen[p]).slice(0, 10)) { seen[id] = true; next.push(...perPatient(id)); }
    });
    wave = next;
  }
  return true;
}
function arrive(desk, seat, speak) {
  session = signIn(desk, seat); due = {}; seen = {};
  if (!session) return false;
  openPage(session, speak);
  const now = Date.now();
  reopenAt = now + REOPEN * 1000; keepAt = now + KEEP * 1000;
  return beat(true, speak);
}
export default function () {
  if (smoke) {
    // One person, every desk in turn: does each address answer at all?
    for (const desk of Object.keys(DESKS)) { arrive(desk, 0, true); sleep(1); }
    return;
  }
  const me = exec.vu.idInTest - 1, desk = places[me % places.length], seat = places.slice(0, me % places.length).filter(x => x === desk).length;
  const speak = me < Object.keys(DESKS).length;
  if (!session) {
    if (!arrive(desk, seat, speak)) { session = null; sleep(10); }
    return;
  }
  const next = Math.min(reopenAt, keepAt, ...Object.values(due));
  sleep(Math.max(0.05, (next - Date.now()) / 1000));
  let alive = true;
  if (Date.now() >= keepAt) { keepAt = Date.now() + KEEP * 1000; alive = keepSession(session); }
  const open = Date.now() >= reopenAt;
  if (alive && open) { reopenAt = Date.now() + REOPEN * 1000; openPage(session, speak); }
  if (alive) alive = beat(open, speak);
  if (!alive) { metrics.ended.add(1); session = null; }
}
