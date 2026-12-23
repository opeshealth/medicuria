// SYNTHETIC demo set-up. Four wards of four beds and who may admit, move and discharge there, through the application's own API:
//   node deploy/synthetic/init/create-demo-wards.mjs   (DEMO_WEB_ORIGIN names the web origin; create-demo-wards.sh <origin> calls this file)
// Why these exist beside W-01..W-12 of the seed: on an old database the ids of those wards are not canonical, so the bed routes refuse them; ids already
// stored are never rewritten. Safe to run again: what exists is kept. Nothing is deleted.
import {signIn} from "../e2e/demo-session.mjs";

const WARDS = [["MED-A", "Medical Ward A"], ["MED-B", "Medical Ward B"], ["SURG-A", "Surgical Ward A"], ["OBS-A", "Observation Unit A"]];
const BEDS = ["B-001", "B-002", "B-003", "B-004"], PRIVILEGES = ["ADMIT", "TRANSFER", "DISCHARGE"];
let failed = 0;
const why = r => `HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`;
/** Made now, or already there (409): both are what is wanted. */
const kept = (r, what) => { if (r.ok || r.status === 409) return true; failed++; console.log(`${what}: FAILED ${why(r)}`); return false; };

const manager = await signIn("wardmanager"), clerk = await signIn("wardclerk");
const occupancy = await manager.get("/api/beds/proxy/occupancy");
if (!occupancy.ok || !Array.isArray(occupancy.data?.wards)) { console.log("the wards could not be read: " + why(occupancy)); process.exit(1); }
for (const [code, name] of WARDS) {
  let ward = occupancy.data.wards.find(w => w.ward === code)?.wardId;
  if (!ward) {
    const made = await manager.post("/api/beds/proxy/ward", {code, name});
    if (!kept(made, `ward ${code}`)) continue;
    ward = made.data?.wardId ?? (await manager.get("/api/beds/proxy/occupancy")).data?.wards?.find(w => w.ward === code)?.wardId;
  }
  if (!ward) { failed++; console.log(`ward ${code}: FAILED it was accepted but is not in the list of wards`); continue; }
  for (const bed of BEDS) kept(await manager.post(`/api/beds/proxy/bed/${ward}`, {code: bed}), `bed ${bed} of ${code}`);
  // Nobody grants a ward right to themselves: the ward manager grants the ward clerk, and the ward clerk the ward manager.
  for (const [giver, taker] of [[manager, clerk], [clerk, manager]])
    for (const privilege of PRIVILEGES) kept(await giver.post(`/api/clinical/adt/wards/${ward}/staff-grants`, {staffId: taker.actorId, privilege}), `${privilege} on ${code} for ${taker.persona}`);
  console.log(`ward ${code} (${name}): ${ward}`);
}
console.log(failed ? `${failed} step(s) failed` : "wards, beds and ward rights in place");
process.exitCode = failed ? 1 : 0;
