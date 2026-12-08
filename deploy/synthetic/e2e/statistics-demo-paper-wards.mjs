// SYNTHETIC DEMO ONLY. Puts ONE real ward of the demo on a paper register for the statistician workspace, by changing the hospital setting
// `stat_paper_register_wards` of the analytics service through the web tier, as the persona that may change the analytics settings (the analytics
// engineer). The ward code is not written here: it is taken from the wards the inpatient figures of the demo name. The previous value is PRINTED
// before anything is changed and kept in a small file, so that --restore puts it back.
//   node deploy/synthetic/e2e/statistics-demo-paper-wards.mjs                 set the first ward (alphabetical) of last month's inpatient figures
//   node deploy/synthetic/e2e/statistics-demo-paper-wards.mjs --ward=CODE     set that ward (it must be one the inpatient figures name)
//   node deploy/synthetic/e2e/statistics-demo-paper-wards.mjs --show          print the value in force and the wards found; change nothing
//   node deploy/synthetic/e2e/statistics-demo-paper-wards.mjs --restore       put back the value kept by the last run
//   options: --state=<file> where the previous value is kept (default: the system temp folder); --force to set again although a previous value is still kept
// Effect on the demo: every figure of that ward reads "Missing" until the statistician enters its total from the register, and the facility totals are
// marked partial. Run --restore to undo it.
import {existsSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {signIn} from "./demo-session.mjs";

const KEY = "stat_paper_register_wards", SETTINGS = "/api/analytics/proxy/facility-settings";
const flags = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith("--")).map(a => { const [k, ...v] = a.slice(2).split("="); return [k, v.length ? v.join("=") : true]; }));
const STATE = typeof flags.state === "string" ? flags.state : join(tmpdir(), "medicuria-demo-stat-paper-wards.previous.json");
const ZONE = process.env.STAT_ZONE || "Africa/Douala";
const say = o => console.log(JSON.stringify(o));
const end = (message, code = 1) => { say({result: code ? "STOPPED" : "DONE", message}); process.exit(code); };
const brief = d => (typeof d === "string" ? d : JSON.stringify(d ?? null)).slice(0, 220);

const editor = await signIn("analyticsengineer");
async function inForce() {
  const r = await editor.get(SETTINGS);
  if (r.status !== 200 || !Array.isArray(r.data?.settings)) end(`The hospital settings of the analytics service could not be read as the analytics engineer: HTTP ${r.status} ${brief(r.data)}`);
  const setting = r.data.settings.find(s => s?.key === KEY);
  if (!setting) end(`This stack has no setting ${KEY}: the analytics service deployed here is older than the paper-register feature.`);
  return {value: Array.isArray(setting.value) ? setting.value : [], version: Number(setting.version ?? 0), canEdit: r.data.canEdit === true};
}
async function change(value, expectedVersion, reason) {
  const r = await editor.post(`${SETTINGS}/${KEY}`, {value, expectedVersion, reason});
  if (!r.ok) end(`The setting was not changed: HTTP ${r.status} ${brief(r.data)}`);
  return (r.data?.settings ?? []).find(s => s?.key === KEY) ?? null;
}

const now = await inForce();
// The previous value is printed before anything else is done.
say({setting: KEY, previousValue: now.value, version: now.version, canEdit: now.canEdit});

if (flags.restore) {
  if (!existsSync(STATE)) end(`No kept value at ${STATE}: nothing to restore. The value in force is printed above.`);
  const kept = JSON.parse(readFileSync(STATE, "utf8"));
  if (kept?.setting !== KEY || !Array.isArray(kept.value)) end(`The file ${STATE} does not hold a value of ${KEY}; it was left alone.`);
  if (!now.canEdit) end("The analytics engineer may not change the hospital settings in this stack, so nothing was restored.");
  const after = await change(kept.value, now.version, "SYNTHETIC demo: paper-register wards put back as before the demonstration");
  rmSync(STATE);
  say({result: "RESTORED", setting: KEY, value: after?.value ?? kept.value, version: after?.version ?? null, replaced: now.value});
  process.exit(0);
}

// The wards the demo really has: the ward codes of the inpatient figures (aggregates only), read as the statistician for last month and for today.
const stat = await signIn("analyticsviewer");
const day = d => d.toISOString().slice(0, 10), t = new Date();
const first = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1));
const wards = new Set();
for (const [from, to] of [[day(first), day(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)))], [day(t), day(t)]]) {
  const r = await stat.get(`/api/statistics/inpatient?from=${from}&to=${to}&zone=${encodeURIComponent(ZONE)}`);
  if (r.status !== 200 || !Array.isArray(r.data?.rows)) { say({note: `inpatient figures ${from} to ${to} not readable as the statistician: HTTP ${r.status} ${brief(r.data?.error ?? r.data)}`}); continue; }
  for (const row of r.data.rows) if (typeof row?.breakdown?.ward === "string" && /^[A-Za-z0-9._-]{1,40}$/.test(row.breakdown.ward)) wards.add(row.breakdown.ward);
}
const found = [...wards].sort();
say({wardsInTheInpatientFigures: found});
if (flags.show) process.exit(0);
if (!found.length) end("The inpatient figures name no ward, so no real ward can be chosen. Nothing was changed.");
const ward = typeof flags.ward === "string" ? flags.ward : found[0];
if (!wards.has(ward)) end(`Ward ${ward} is not one the inpatient figures name (${found.join(", ")}). Nothing was changed.`);
if (!now.canEdit) end("The analytics engineer may not change the hospital settings in this stack (the service answers canEdit false). Nothing was changed.");
if (existsSync(STATE) && !flags.force) end(`A previous value is still kept at ${STATE} from an earlier run. Run with --restore first, or with --force to keep that file and set the ward again.`);
if (now.value.length === 1 && now.value[0]?.code === ward) end(`Ward ${ward} is already the only paper-register ward. Nothing was changed.`, 0);

// Kept before the change, so a failed change still leaves the value to go back to. With --force the first kept value stays: it is the one from before the demonstration.
if (!existsSync(STATE)) writeFileSync(STATE, JSON.stringify({setting: KEY, value: now.value, version: now.version, keptAt: new Date().toISOString(), web: process.env.DEMO_WEB_ORIGIN || "default"}, null, 1));
// The aggregate figures carry the ward code only, so the code is also its name here; an administrator can give it its real name on the settings screen.
const after = await change([{code: ward, en: ward, fr: ward}], now.version, "SYNTHETIC demo: one ward on a paper register for the statistician demonstration");
say({result: "SET", setting: KEY, value: after?.value ?? null, version: after?.version ?? null, previousValue: now.value, keptIn: STATE, undo: "node deploy/synthetic/e2e/statistics-demo-paper-wards.mjs --restore"});
process.exit(0);
