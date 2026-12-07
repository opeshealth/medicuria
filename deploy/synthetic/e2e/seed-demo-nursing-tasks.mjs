// SYNTHETIC DEMO ONLY. Creates nursing tasks for the admitted care-scope patients named in PATIENTS and assigns them to the ward nurse, through the
// nursing BFF routes, as the ward nurse (the nurse planner is refused permission_denied on the bed read in this stack). The task categories are the hospital's active nursing task policies (seed-demo-staff-config.mjs).
// Tasks are left ASSIGNED (not performed), so the ward nurse's "my tasks" list has work. Assignment needs the assignee on a published shift: outside
// shift hours it is refused (assignee_not_on_shift) and the task stays PLANNED; set ASSIGN_ONLY=1 during a shift to assign the planned tasks.
// A refusal is printed with its code. No database writes.
// Every description is invented (SYNTHETIC): not a care instruction. Each run creates NEW tasks.
// Run: PATIENTS=id,id node deploy/synthetic/e2e/seed-demo-nursing-tasks.mjs
import {randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const planner = await signIn(process.env.CREATOR || "wardnurse"), nurse = await signIn("wardnurse"), N = "/api/nursing/proxy/";
const policies = ((await planner.get(N + "policies")).data?.policies ?? []).filter(p => p.status === "ACTIVE");
const TEXT = {OBSERVATION_ROUND: "Observation round: vital signs", MEDICATION_SUPPORT: "Support with oral medicines", WOUND_CARE: "Dressing check and change", MOBILISATION: "Assist walking in the ward", HYGIENE_AND_COMFORT: "Morning hygiene and comfort round"};
const HOURS = [1, 9, 10, 12, 14];
const stays = (await nurse.get("/api/beds/proxy/encounter-worklist")).data?.items ?? [];
if (process.env.ASSIGN_ONLY === "1") {
  // Assign every PLANNED task of the occupied wards to the ward nurse (run while the ward nurse is on a published shift).
  let refused = 0, done = 0;
  for (const w of ((await nurse.get("/api/beds/proxy/census")).data?.wards ?? []).filter(x => x.occupied > 0))
    for (const t of ((await nurse.get(N + `wards/${w.wardId}/tasks?limit=100`)).data?.tasks ?? []).filter(x => x.status === "PLANNED")) {
      const a = await planner.post(N + `tasks/${t.taskId}/assign`, {commandId: randomUUID(), expectedVersion: t.version, assigneeId: nurse.actorId});
      if (a.ok) done++; else { refused++; console.log(`task ${t.taskId}: assign REFUSED HTTP ${a.status} ${JSON.stringify(a.data).slice(0, 160)}`); }
    }
  console.log(`${done} task(s) assigned to wardnurse, ${refused} refused`);
  process.exit(refused ? 1 : 0);
}
let failed = 0, n = 0;
for (const patient of (process.env.PATIENTS || "").split(",").filter(Boolean)) {
  const open = stays.find(i => i.patientId === patient && (i.stage ?? i.status) === "ACTIVE");
  if (!open) { console.log(`${patient}: no open visit on the ward nurse's list`); failed++; continue; }
  for (let j = 0; j < 2; j++) {
    const p = policies[n % policies.length], due = new Date(Date.now() + HOURS[n % HOURS.length] * 3600000).toISOString(); n++;
    const made = await planner.post(N + `encounters/${open.encounterId}/tasks`, {commandId: randomUUID(), patientId: patient, categorySystem: p.categorySystem, categoryCode: p.categoryCode,
      categoryDisplay: (TEXT[p.categoryCode] ?? p.categoryCode).split(":")[0], description: (TEXT[p.categoryCode] ?? p.categoryCode) + " (SYNTHETIC demo task)", priority: "ROUTINE", dueAt: due});
    let state = made.ok ? "created" : `REFUSED HTTP ${made.status} ${JSON.stringify(made.data).slice(0, 200)}`;
    const id = made.data?.taskId ?? made.data?.id;
    if (made.ok && id) {
      const t = (await planner.get(N + "tasks/" + id)).data;
      const a = await planner.post(N + `tasks/${id}/assign`, {commandId: randomUUID(), expectedVersion: t?.version ?? t?.task?.version ?? 1, assigneeId: nurse.actorId});
      state = a.ok ? "created and assigned to wardnurse" : `created; assign REFUSED HTTP ${a.status} ${JSON.stringify(a.data).slice(0, 160)}`;
    }
    if (!state.startsWith("created and")) failed++;
    console.log(`${patient.slice(0, 8)} ${p.categoryCode} due ${due}: ${state}`);
  }
}
console.log(failed ? `${failed} task(s) not fully placed` : "nursing demo tasks in place");
process.exit(failed ? 1 : 0);
