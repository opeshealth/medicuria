/**
 * Writes, kept apart from the reads: each round registers one invented patient named TEST, records the arrival, opens the visit as a doctor and orders
 * one laboratory test. The records stay in the database of the test stack. It runs only with WRITE=TEST.
 * USERS (default 1) people do ROUNDS (default 3) rounds each: 3 patients unless more are asked for.
 */
import { sleep } from "k6";
import exec from "k6/execution";
import http from "k6/http";
import { WEB, baseOptions, checkStack, judge, metrics, post, signIn, uuid } from "./session.js";

if (__ENV.WRITE !== "TEST") throw new Error("This script writes records named TEST into the database. Start it with WRITE=TEST to confirm.");
const count = (v, standard, most) => { const n = Number(v || standard); if (!Number.isInteger(n) || n < 1 || n > most) throw new Error("USERS is 1 to 20 and ROUNDS is 1 to 100."); return n; };
const USERS = count(__ENV.USERS, 1, 20), ROUNDS = count(__ENV.ROUNDS, 3, 100);
const STEPS = ["register", "arrival", "open visit", "laboratory order"];
export const options = {
  ...baseOptions,
  scenarios: { writes: { executor: "per-vu-iterations", vus: USERS, iterations: ROUNDS, maxDuration: "60m" } },
  thresholds: {
    write_ms: ["p(95)<1000"], signin_ms: ["p(95)<2000"], errors: ["rate<0.005"], signin_failed: ["rate<0.005"], refused: ["rate<0.005"], answers: ["count>0"],
    ...Object.fromEntries(STEPS.map(s => ["write_ms{read:" + s + "}", ["p(95)<1000"]])),
  },
};
export const setup = () => { checkStack(); };

let desk = null, doctor = null, tests = [];
function send(session, name, path, body) {
  const res = post(session, path, body, name);
  return judge(res, { id: name }, session.desk, metrics.write, true) ? res : null;
}
export default function () {
  const me = exec.vu.idInTest - 1;
  if (!desk) desk = signIn("reception", me);
  if (!doctor) {
    doctor = signIn("doctor", me);
    if (doctor) {
      const res = http.get(WEB + "/api/lab/proxy/config/TEST", { jar: doctor.jar, redirects: 0, tags: { name: "laboratory tests" } });
      const list = res.status === 200 ? res.json().versions || [] : [];
      tests = list.filter(v => v.status === "ACTIVE" && (v.requiredAnalytes || []).length).map(v => v.testCode);
      if (!tests.length) console.warn("no active laboratory test was read: the order step is left out");
    }
  }
  if (!desk || !doctor) { sleep(5); return; }
  const n = exec.scenario.iterationInTest, two = v => String(v).padStart(2, "0");
  const made = send(desk, "register", "/api/registry/proxy/register", {
    commandId: uuid(), legalName: "TEST Load " + uuid().slice(0, 8), dateOfBirth: 1950 + n % 50 + "-" + two(1 + n % 12) + "-" + two(1 + n % 28), estimatedAgeYears: null,
    birthInformation: "KNOWN", language: n % 2 ? "en" : "fr", administrativeSex: n % 2 ? "female" : "male", duplicateReviewCleared: true, identityDocumentType: "NONE",
  });
  if (!made) { sleep(2); return; }
  const patientId = made.json().patientId, encounterId = uuid();
  sleep(1);
  send(desk, "arrival", "/api/clinical/triage/intake", { patientId, caseId: uuid(), commandId: uuid() });
  sleep(1);
  const open = send(doctor, "open visit", "/api/clinical/longitudinal/" + patientId + "/" + encounterId + "/provision", null);
  if (open && tests.length) send(doctor, "laboratory order", "/api/lab/proxy/orders", { commandId: uuid(), patientId, encounterId, priority: "ROUTINE", tests: [tests[n % tests.length]] });
  sleep(2);
}
